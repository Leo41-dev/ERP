import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { AcikIsCubugu, AcikIslerSaglayici, AcikPencereler, CikisDugmesi, TamSayfalar } from "@/components/AcikIsler";
import { BildirimSaglayici } from "@/components/Pencere";
import { Tema } from "@/components/Tema";
import { KisayolSaglayici, Tus } from "@/components/Tus";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { ROL_AD } from "@/lib/bicim";
import { denemeMi } from "@/lib/deneme";
import { isleriBul } from "@/lib/isler";
import { kisayollari } from "@/lib/kisayol";
import { kisayolHaritasi } from "@/lib/kisayolAyar";
import { YENI_SATIS, gorur, menuOgeleri } from "@/lib/moduller";
import { yetkiIste } from "@/lib/oturum";
import { lisansDurumu } from "@/lib/lisans";
import { lisansUyarisi } from "@/lib/lisans/hesap";
import { yetkiVar } from "@/lib/yetki";
import { cikisEylemi } from "./eylem";
import { GenelArama } from "./GenelArama";
import { IsSaglayici, IsTakibi, IsTakibiDugmesi } from "./IsTakibi";
import { KisayolDinleyici } from "./KisayolDinleyici";
import { Menu } from "./Menu";
import { YeniPencere } from "./YeniPencere";
import { SilindiBildirimi } from "./SilindiBildirimi";

/** pencere: @pencere yuvası; form sayfaları uygulama içinden açılınca buradan AcikPencereler'e geçer, alttaki ekranın üstünde görünür */
export default async function PanelDuzeni({ children, pencere }: { children: ReactNode; pencere: ReactNode }) {
  const k = await yetkiIste();
  const [isler, cerez, lisans, ad, tuslar] = await Promise.all([isleriBul(k), cookies(), lisansDurumu(), uygulamaAdi(), kisayolHaritasi()]);
  const kisayollar = kisayollari(k, tuslar);
  const ayarYetkisi = yetkiVar(k, "ayarlar");
  const uyari = lisansUyarisi(lisans, ayarYetkisi);
  return (
    <KisayolSaglayici liste={kisayollar}>
    <AcikIslerSaglayici key={k.id} kullaniciId={k.id}>
    <BildirimSaglayici>
      <IsSaglayici ilk={isler} sabitAcik={cerez.get("is_takibi")?.value !== "kapali"}>
      <div className="min-h-screen bg-zinc-50">
        <Tema />
        <header id="ust-cubuk" className="sticky top-0 z-30 border-b-2 border-marka bg-zinc-950 text-zinc-100">
          {denemeMi() && <p className="bg-amber-400 px-4 py-0.5 text-center text-xs font-semibold text-amber-950">DENEME: örnek veriler. Burada yaptıklarınız gerçek kayıtlarınıza geçmez. Çıkmak için Dosya → Gerçek programa dön.</p>}
          {uyari && (
            <p role="status" className={`px-4 py-1 text-center text-xs font-medium ${uyari.onemli ? "bg-red-600 text-white" : "bg-blue-50 text-blue-900"}`}>
              {uyari.metin} {ayarYetkisi ? <Link href="/ayarlar/lisans" className="underline">Lisans anahtarı gir</Link> : "Yöneticinize haber verin."}
            </p>
          )}
          <div className="mx-auto flex max-w-[120rem] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 lg:px-6">
            <Link href="/" className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-semibold text-white"><span aria-hidden className="flex h-7 w-7 items-center justify-center rounded-lg bg-marka text-sm font-bold ring-1 ring-inset ring-white/15">{ad.trim().charAt(0).toLocaleUpperCase("tr-TR")}</span>{ad}</Link>
            <div className="order-last w-full min-w-0"><Menu ogeler={menuOgeleri(k, k.menu).filter((o) => !o.ustteYok)} /></div>
            <div className="ml-auto flex min-w-0 items-center gap-3 max-sm:w-full max-sm:flex-wrap max-sm:justify-between max-sm:gap-y-2 sm:shrink-0">
              <GenelArama />
              <IsTakibiDugmesi />
              {gorur(k, YENI_SATIS) && <Link href={YENI_SATIS.href} className="whitespace-nowrap rounded-md bg-marka px-3 py-1.5 text-sm font-medium text-white ring-1 ring-inset ring-white/15 hover:bg-marka-koyu">{yetkiVar(k, "satis.fatura") ? "Satış / fatura" : YENI_SATIS.ad}<Tus href={YENI_SATIS.href} /></Link>}
              <div className="text-right text-xs leading-tight">
                <Link href="/hesabim" className="block whitespace-nowrap text-zinc-100 hover:text-white hover:underline" title={`${ROL_AD[k.rol]} · Hesabım, şifre değiştirme`}>{k.adSoyad}</Link>
                <div className="flex flex-wrap justify-end gap-x-2 whitespace-nowrap text-zinc-400 sm:flex-nowrap">
                  <YeniPencere className="hover:text-white" />
                  <Link href="/menu" title="Üst menünün sırasını değiştir, kullanmadıklarını kaldır" aria-label="Menüyü düzenle" className="hover:text-white">Menü<span className="max-sm:hidden">yü düzenle</span></Link>
                  <Link href="/yardim" title="Kısayollar ve kullanım" className="hover:text-white">Yardım</Link>
                  <form action={cikisEylemi}><CikisDugmesi className="hover:text-white" /></form>
                </div>
              </div>
            </div>
          </div>
          <AcikIsCubugu />
        </header>
        <div className="flex">
        <main className="mx-auto w-full min-w-0 max-w-[120rem] flex-1 p-4 lg:px-6 lg:py-5">
          <Suspense>
            <SilindiBildirimi />
          </Suspense>
          <TamSayfalar />
          {children}
        </main>
        <IsTakibi />
        </div>
      </div>
      <KisayolDinleyici liste={kisayollar} />
      <AcikPencereler />
      {pencere}
      </IsSaglayici>
    </BildirimSaglayici>
    </AcikIslerSaglayici>
    </KisayolSaglayici>
  );
}

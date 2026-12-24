import { cookies } from "next/headers";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { BildirimSaglayici } from "@/components/Pencere";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { ROL_AD } from "@/lib/bicim";
import { isleriBul } from "@/lib/isler";
import { YENI_SATIS, gorur, menuOgeleri } from "@/lib/moduller";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { cikisEylemi } from "./eylem";
import { IsSaglayici, IsTakibi, IsTakibiDugmesi } from "./IsTakibi";
import { Menu } from "./Menu";
import { SilindiBildirimi } from "./SilindiBildirimi";

/** pencere: @pencere yuvası; form sayfaları uygulama içinden açılınca burada, alttaki ekranın üstünde görünür */
export default async function PanelDuzeni({ children, pencere }: { children: ReactNode; pencere: ReactNode }) {
  const k = await yetkiIste();
  const [isler, cerez] = await Promise.all([isleriBul(k), cookies()]);
  return (
    <BildirimSaglayici>
      <IsSaglayici ilk={isler} sabitAcik={cerez.get("is_takibi")?.value !== "kapali"}>
      <div className="min-h-screen bg-zinc-50">
        <header id="ust-cubuk" className="sticky top-0 z-30 border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-[120rem] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 lg:flex-nowrap lg:px-6">
            <Link href="/" className="shrink-0 whitespace-nowrap text-sm font-semibold">{await uygulamaAdi()}</Link>
            <div className="order-last w-full min-w-0 lg:order-none lg:w-auto lg:flex-1"><Menu ogeler={menuOgeleri(k)} /></div>
            <div className="ml-auto flex shrink-0 items-center gap-3">
              <IsTakibiDugmesi />
              {gorur(k, YENI_SATIS) && <Link href={YENI_SATIS.href} className="whitespace-nowrap rounded-md bg-blue-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-600">{yetkiVar(k, "satis.fatura") ? "Satış / fatura" : YENI_SATIS.ad}</Link>}
              <div className="text-right text-xs leading-tight">
                <p className="whitespace-nowrap text-zinc-700" title={ROL_AD[k.rol]}>{k.adSoyad}</p>
                <form action={cikisEylemi}><button className="text-zinc-500 hover:text-zinc-900">Çıkış yap</button></form>
              </div>
            </div>
          </div>
        </header>
        <div className="flex">
        <main className="mx-auto w-full min-w-0 max-w-[120rem] flex-1 p-4 lg:px-6 lg:py-5">
          <Suspense>
            <SilindiBildirimi />
          </Suspense>
          {children}
        </main>
        <IsTakibi />
        </div>
      </div>
      {pencere}
      </IsSaglayici>
    </BildirimSaglayici>
  );
}

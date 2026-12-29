"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { useState } from "react";
import { sifirlamadan } from "@/components/form";
import type { OdemeHesaplari } from "@/lib/finans";
import { OdemeSatirlari, yeniOdeme, type Odeme } from "@/components/OdemeSatirlari";
import { Alan, Buton, Girdi, HataKutusu, Kart } from "@/components/ui";
import { DepoAlani } from "@/components/DepoAlani";
import type { DepoSecimi } from "@/lib/depo";
import { sayi } from "@/lib/normalize";
import { geriOdemeOnerisi, iadeKesintisi } from "@/lib/satis/iade";
import type { IadeDurumu } from "./eylem";

export type IadeKalem = { id: number; aciklama: string; arac: boolean; stoklu: boolean; miktar: number; kalan: number; birim: number; kesinti: number };
const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
const virgul = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

/** alinan: elde olan para (tahsilat − önceki geri ödemeler); bekleyen: tahsil edilmemiş senet / çek; acik: iade öncesi kalan alacak */
export function IadeFormu({ eylem, kalemler, alinan, bekleyen, acik, tescilli, hesaplar, depolar }: { depolar: DepoSecimi | null; hesaplar: OdemeHesaplari; eylem: (d: IadeDurumu, f: FormData) => Promise<IadeDurumu>; kalemler: IadeKalem[]; alinan: number; bekleyen: number; acik: number; tescilli: boolean }) {
  const [durum, gonder, bekliyor] = useFormEylemi(eylem);
  const h = durum?.hatalar ?? {};
  const tekAracli = kalemler.length === 1 && kalemler[0].arac;
  const [secim, setSecim] = useState<Record<number, string>>(() => Object.fromEntries(kalemler.map((k) => [k.id, tekAracli ? "1" : ""])));
  const [tutarElle, setTutarElle] = useState("");
  const [odemeler, setOdemeler] = useState<Odeme[] | null>(null);

  const hesap = kalemler.reduce((t, k) => t + Math.min(sayi(secim[k.id]) ?? 0, k.kalan) * k.birim, 0);
  const tutar = sayi(tutarElle) ?? hesap;
  const kesinti = iadeKesintisi(kalemler.map((k) => ({ kesinti: k.kesinti, miktar: k.miktar, iade: Math.min(sayi(secim[k.id]) ?? 0, k.kalan) })), hesap ? tutar / hesap : 0);
  const oneri = geriOdemeOnerisi({ cariIade: tutar - kesinti, acik, eldeki: alinan, bekleyen });
  const liste = odemeler ?? [yeniOdeme(hesaplar, "HAVALE", oneri ? virgul(oneri) : "")];
  const geriToplam = liste.reduce((t, o) => t + (sayi(o.tutar) ?? 0), 0);
  const aracSecili = kalemler.some((k) => k.arac && (sayi(secim[k.id]) ?? 0) > 0);

  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={durum?.genel} />
      <Kart baslik="İade edilen kalemler" sag={<span className="text-sm font-semibold">{tl(hesap)}</span>}>
        <div className="space-y-2">
          {kalemler.map((k) => (
            <div key={k.id} className="grid grid-cols-[1fr_7rem_8rem] items-center gap-2 text-sm">
              <span>
                {k.aciklama}
                <span className="block text-xs text-zinc-500">{k.miktar.toLocaleString("tr-TR")} adet satıldı{k.kalan < k.miktar ? `, ${(k.miktar - k.kalan).toLocaleString("tr-TR")} iade edilmiş` : ""} · birim {tl(k.birim)}</span>
              </span>
              {k.arac ? (
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={secim[k.id] === "1"} disabled={!k.kalan} onChange={(e) => setSecim({ ...secim, [k.id]: e.target.checked ? "1" : "" })} />
                  İade al
                  <input type="hidden" name={`iade_${k.id}`} value={secim[k.id]} />
                </label>
              ) : (
                <Girdi name={`iade_${k.id}`} inputMode="decimal" placeholder={`en çok ${k.kalan.toLocaleString("tr-TR")}`} value={secim[k.id]} onChange={(e) => setSecim({ ...secim, [k.id]: e.target.value })} disabled={!k.kalan} aria-label="İade adedi" />
              )}
              <span className="text-right">{tl(Math.min(sayi(secim[k.id]) ?? 0, k.kalan) * k.birim)}</span>
            </div>
          ))}
        </div>
        {h.kalemler && <p className="mt-2 text-xs text-red-600">{h.kalemler}</p>}
        {kalemler.some((k) => k.stoklu && (sayi(secim[k.id]) ?? 0) > 0) && (
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" name="stogaAl" defaultChecked /> İade edilen ürünler satılabilir durumda, stoğa geri alınsın
          </label>
        )}
        {kalemler.some((k) => k.stoklu && (sayi(secim[k.id]) ?? 0) > 0) && <DepoAlani secim={depolar} etiket="Ürünlerin gireceği depo" className="mt-3 max-w-60" hata={h.depo} />}
        {aracSecili && (
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" name="ikinciEl" defaultChecked={tescilli} /> Araç stoğa 2. el olarak dönsün
          </label>
        )}
      </Kart>

      <Kart baslik="İade bilgileri">
        <div className="grid gap-3 md:grid-cols-3">
          <Alan etiket="İade nedeni" hata={h.neden} className="md:col-span-3"><Girdi name="neden" required placeholder="Arıza, beden uymadı, müşteri vazgeçti..." /></Alan>
          <Alan etiket="İade tutarı (kesinti varsa düşürün)" hata={h.tutar}><Girdi name="tutar" inputMode="decimal" placeholder={virgul(hesap)} value={tutarElle} onChange={(e) => setTutarElle(e.target.value)} /></Alan>
          <Alan etiket="İade faturası no (varsa)"><Girdi name="faturaNo" className="uppercase" /></Alan>
        </div>
        <p className="mt-2 text-xs text-zinc-500">İade tutarı müşterinin cari hesabına alacak yazılır. İadenin belgesini siz fatura olarak kesmezsiniz: müşteri vergi mükellefiyse iade faturasını o keser, numarasını buraya yazın; bireysel müşteriye gider pusulası düzenlenir, iadeyi kaydedince yazdırabilirsiniz.</p>
        {kesinti > 0 && <p className="mt-1 text-xs text-zinc-500">Tevkifat ve stopaj alıcıda kaldığı için cariye {tl(tutar - kesinti)} alacak yazılır ({tl(kesinti)} kesinti payı düşülür).</p>}
      </Kart>

      <Kart baslik="Müşteriye geri ödeme" sag={<span className="text-sm text-zinc-600">{tl(geriToplam)} · alınan {tl(alinan)}</span>}>
        <OdemeSatirlari hesaplar={hesaplar}
          odemeler={liste}
          guncelle={(a, alan, d) => setOdemeler(liste.map((o) => (o.anahtar === a ? { ...o, [alan]: d } : o)))}
          sil={(a) => setOdemeler(liste.filter((o) => o.anahtar !== a))}
        />
        {h.odemeler && <p className="mt-2 text-xs text-red-600">{h.odemeler}</p>}
        {bekleyen > 0 && <p className="mt-2 text-xs text-zinc-600">{tl(bekleyen)} tutarında tahsil edilmemiş senet / çek var; öneriye katılmadı. Müşteriye geri verirseniz Tahsilat ekranından iptal edin.</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Buton type="button" tur="ikincil" onClick={() => setOdemeler([...liste, yeniOdeme(hesaplar, "NAKIT")])}>Ödeme satırı ekle</Buton>
          <span className="text-xs text-zinc-500">Önerilen tutar, iadeden sonra müşterinin fazla ödediği kısımdır. Para iade edilmeyecekse (cariye mahsup) tutarı silin.</span>
        </div>
      </Kart>

      <FormAlt><Buton type="submit" tur="tehlike" disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : `İadeyi kaydet · ${tl(tutar)}`}</Buton></FormAlt>
    </form>
  );
}

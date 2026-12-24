"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani } from "@/components/ui";
import type { AkisDurum } from "./eylem";

export type SurecBilgi = { musteriAd: string; telefon: string; eposta: string; kaynak: string; ilgi: string; not: string; sonrakiTarih: string; sonrakiNot: string };

export function SurecFormu({ eylem, ilk, kaynaklar, oneriler, dugme }: { eylem: (d: AkisDurum, f: FormData) => Promise<AkisDurum>; ilk?: Partial<SurecBilgi>; kaynaklar: string[]; oneriler: string[]; dugme: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(eylem);
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.hata} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Kart baslik="Müşteri">
          <div className="grid gap-3 md:grid-cols-2">
            <Alan etiket="Ad soyad / unvan" hata={h.musteriAd} className="md:col-span-2"><Girdi name="musteriAd" defaultValue={ilk?.musteriAd} required className="uppercase" /></Alan>
            <Alan etiket="Telefon" hata={h.telefon}><Girdi name="telefon" defaultValue={ilk?.telefon} inputMode="tel" placeholder="5xx xxx xx xx" /></Alan>
            <Alan etiket="E-posta" hata={h.eposta}><Girdi name="eposta" type="email" defaultValue={ilk?.eposta} /></Alan>
            <Alan etiket="Bizi nereden buldu" className="md:col-span-2">
              <Girdi name="kaynak" list="akis-kaynak" defaultValue={ilk?.kaynak} />
              <datalist id="akis-kaynak">{kaynaklar.map((x) => <option key={x} value={x} />)}</datalist>
            </Alan>
          </div>
        </Kart>
        <Kart baslik="Görüşme">
          <div className="grid gap-3 md:grid-cols-2">
            <Alan etiket="İlgilendiği araç / ürün" className="md:col-span-2">
              <Girdi name="ilgi" list="akis-ilgi" defaultValue={ilk?.ilgi} />
              <datalist id="akis-ilgi">{oneriler.map((x) => <option key={x} value={x} />)}</datalist>
            </Alan>
            <Alan etiket="Not" className="md:col-span-2"><MetinAlani name="not" rows={2} defaultValue={ilk?.not} placeholder="Bütçe, takas, ne zaman almak istiyor..." /></Alan>
            <Alan etiket="Ne zaman aranacak" hata={h.sonrakiTarih}><Girdi name="sonrakiTarih" type="date" defaultValue={ilk?.sonrakiTarih} /></Alan>
            <Alan etiket="Ne yapılacak"><Girdi name="sonrakiNot" defaultValue={ilk?.sonrakiNot} placeholder="Teklif için ara" /></Alan>
          </div>
        </Kart>
      </div>
      {d?.uyari && <><p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{d.uyari}</p><input type="hidden" name="ayniOnay" value="1" /></>}
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : dugme}</Buton></FormAlt>
    </form>
  );
}

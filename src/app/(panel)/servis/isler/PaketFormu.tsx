"use client";
import { useState } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { UyumluModeller } from "@/app/(panel)/stok/UrunDetayAlanlari";
import { UrunSecici } from "@/components/UrunSecici";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { tl, yuzde } from "@/lib/bicim";
import { sayi } from "@/lib/normalize";
import type { BakimAraligi } from "@/lib/servisPaketHesap";
import { secenekli } from "@/lib/vergi";
import { paketKaydet } from "./eylem";

type Kalem = { urunId: number | null; aciklama: string; miktar: number; birimFiyat: number | null; kdvOrani: number; kartFiyati: number | null };
type Satir = { no: number; urunId: number | null; aciklama: string; miktar: string; fiyat: string; kdv: string; kart: number | null };
const virgul = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));
let sonNo = 0;
const satir = (x?: Kalem): Satir => ({ no: ++sonNo, urunId: x?.urunId ?? null, aciklama: x?.aciklama ?? "", miktar: virgul(x?.miktar ?? 1), fiyat: virgul(x?.birimFiyat ?? null), kdv: String(x?.kdvOrani ?? 0.2), kart: x?.kartFiyati ?? null });

export function PaketFormu({ id, ad, aktif, iz, kalemler, kdvOranlari, bakim, modeller, secili }: { bakim?: BakimAraligi; modeller: { id: number; ad: string }[]; secili: number[]; id: number | null; ad: string; aktif: boolean; iz?: string; kalemler: Kalem[]; kdvOranlari: string[] }) {
  const [d, gonder, bekliyor] = useFormEylemi(paketKaydet.bind(null, id));
  const [l, setL] = useState(() => [...kalemler.map(satir), satir()]);
  // son satır dolunca altına boş satır gelir
  const degis = (no: number, y: Partial<Satir>) => setL((x) => { const s = x.map((a) => (a.no === no ? { ...a, ...y } : a)); return s[s.length - 1].aciklama ? [...s, satir()] : s; });
  const toplam = l.reduce((t, x) => t + (x.aciklama ? (sayi(x.miktar) ?? 0) * (sayi(x.fiyat) ?? x.kart ?? 0) : 0), 0);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel ?? d?.hatalar?.kalemler} />
      {iz && <input type="hidden" name="iz" value={iz} />}
      <div className="flex flex-wrap items-end gap-4">
        <Alan etiket="İşin adı" hata={d?.hatalar?.ad} className="min-w-72 flex-1"><Girdi name="ad" defaultValue={ad} placeholder="Ör. CFORCE 450 yıllık bakım" autoFocus required /></Alan>
        {id && <Alan etiket="Durum" className="w-40"><Secim name="aktif" defaultValue={aktif ? "1" : "0"}><option value="1">Kullanılıyor</option><option value="0">Pasif</option></Secim></Alan>}
      </div>
      <div className="space-y-2">
        <div className="hidden grid-cols-[1fr_5rem_9rem_6rem_3rem] gap-2 text-xs text-zinc-500 md:grid"><span>Parça ya da işçilik</span><span>Miktar</span><span>Birim fiyat</span><span>KDV</span></div>
        {l.map((x) => (
          <div key={x.no} className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_5rem_9rem_6rem_3rem]">
            <input type="hidden" name="urunId" value={x.urunId ?? ""} />
            <UrunSecici name="aciklama" className="col-span-2 md:col-span-1" deger={x.aciklama} secili={!!x.urunId} placeholder="Parça, yağ, işçilik ya da barkod..." onYazi={(s) => degis(x.no, { aciklama: s, urunId: null, kart: null })} onSec={(u) => degis(x.no, { aciklama: u.ad, urunId: u.id, kart: u.satisFiyati, kdv: String(u.kdvOrani) })} />
            <Girdi name="miktar" inputMode="decimal" value={x.miktar} onChange={(e) => degis(x.no, { miktar: e.target.value })} aria-label="Miktar" />
            <Girdi name="birimFiyat" inputMode="decimal" value={x.fiyat} onChange={(e) => degis(x.no, { fiyat: e.target.value })} placeholder={x.kart ? tl(x.kart) : ""} aria-label="Birim fiyat (vergiler dahil)" />
            <Secim name="kdvOrani" value={x.kdv} onChange={(e) => degis(x.no, { kdv: e.target.value })} aria-label="KDV">{secenekli(kdvOranlari, x.kdv).map((o) => <option key={o} value={o}>{yuzde(Number(o))}</option>)}</Secim>
            {x.aciklama ? <button type="button" className="text-xs text-red-600 hover:underline" onClick={() => setL((a) => a.filter((y) => y.no !== x.no))}>Çıkar</button> : <span />}
          </div>
        ))}
      </div>
      <p className="flex flex-wrap justify-between gap-2 text-sm text-zinc-600"><span>Fiyatı boş bırakırsanız stok kartının o günkü satış fiyatı kullanılır.</span><b className="text-zinc-900">{tl(toplam)}</b></p>
      <div className="grid gap-4 border-t border-zinc-100 pt-4 md:grid-cols-2">
        <div>
          <div className="grid grid-cols-[1fr_1fr_6rem] gap-2">
            <Alan etiket="Sonraki bakım, kaç ay sonra" hata={d?.hatalar?.bakimAy}><Girdi name="bakimAy" inputMode="numeric" defaultValue={bakim?.bakimAy ?? ""} placeholder="Ör. 12" /></Alan>
            <Alan etiket="ya da kaç km / saat sonra" hata={d?.hatalar?.bakimSayac}><Girdi name="bakimSayac" inputMode="numeric" defaultValue={bakim?.bakimSayac ?? ""} placeholder="Ör. 2000" /></Alan>
            <Alan etiket="Birim"><Secim name="bakimBirim" defaultValue={bakim?.bakimBirim ?? "km"}><option value="km">km</option><option value="saat">saat</option></Secim></Alan>
          </div>
          <p className="mt-2 text-xs text-zinc-500">Yazarsanız iş eklenince servis kaydının sonraki bakımı kendiliğinden dolar. Bakım işi değilse boş bırakın.</p>
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-zinc-600">Hangi modeller için</p>
          <UyumluModeller modeller={modeller} ilk={secili} not="Servis kaydında bu modellerin işleri listenin başında çıkar. Her araca uyuyorsa boş bırakın." />
        </div>
      </div>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

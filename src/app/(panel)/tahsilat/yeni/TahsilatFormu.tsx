"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { useState } from "react";
import { sifirlamadan } from "@/components/form";
import { DovizSecimi } from "@/components/DovizSecimi";
import type { OdemeHesaplari } from "@/lib/finans";
import { OdemeSatirlari, yeniOdeme, type Odeme } from "@/components/OdemeSatirlari";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { para, sayi } from "@/lib/normalize";
import { SatisBelgesi } from "@/components/SatisBelgesi";
import { fisOnerilir } from "@/lib/satis/belge";
import { tahsilatKaydet } from "../eylem";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

type AcikSatis = { id: number; formNo: number; belgeNo: string | null; kalan: number; aciklama: string; odemeIzi?: string; /** faturası bekleyen satışta dolu; engel: fatura şartsa nedeni, eskiler: önceki ödemelerin hepsi yazar kasadan mı */ belge: { engel: string | null; eskiler: boolean } | null; doviz?: { kur: number; acik: number } | null };
const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });

/** servis: kapora bu servis kaydına ayrılır, satış seçilmez. kapora: siparişten gelindi; para eski borca sayılmasın diye dağıtma işaretsiz açılır */
export function TahsilatFormu({ cariId, satislar, secili, servis = null, kapora = false, bugun, hesaplar }: { servis?: { id: number; no: string; odemeIzi: string } | null; kapora?: boolean; hesaplar: OdemeHesaplari; cariId: number; satislar: AcikSatis[]; secili: number | null; bugun: string }) {
  const [durum, gonder, bekliyor] = useFormEylemi(tahsilatKaydet);
  const h = durum?.hatalar ?? {};
  const ilk = satislar.find((s) => s.id === secili);
  const [satisId, setSatisId] = useState(ilk ? String(ilk.id) : "");
  const [odemeler, setOdemeler] = useState<Odeme[]>([yeniOdeme(ilk ? String(ilk.kalan).replace(".", ",") : "")]);
  const toplam = odemeler.reduce((t, o) => t + (sayi(o.tutar) ?? 0), 0);
  const secilen = satislar.find((s) => String(s.id) === satisId);
  // dövizli satışın kalanı bugünün kuruyla değişir
  const [kur, setKur] = useState<number | null>(null);
  const kalan = secilen && (kur && secilen.doviz && kur !== secilen.doviz.kur ? para(secilen.doviz.acik * kur) : secilen.kalan);
  const kurDegisti = (k: number | null) => {
    setKur(k);
    const s = secilen?.doviz;
    // öneri olarak gelen tutar, elle değiştirilmediyse yeni kurla yenilenir
    if (s && k && odemeler.length === 1 && [secilen.kalan, ...(kur ? [para(s.acik * kur)] : [])].includes(sayi(odemeler[0].tutar) ?? -1)) setOdemeler([{ ...odemeler[0], tutar: String(k === s.kur ? secilen.kalan : para(s.acik * k)).replace(".", ",") }]);
  };

  const satisSec = (id: string) => {
    setSatisId(id);
    const s = satislar.find((x) => String(x.id) === id);
    // tek ödeme satırı boşsa satışın kalanı önerilir
    if (s && odemeler.length === 1) setOdemeler([{ ...odemeler[0], tutar: String(s.kalan).replace(".", ",") }]);
  };

  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <input type="hidden" name="cariId" value={cariId} />
      <input type="hidden" name="odemeIzi" value={servis?.odemeIzi ?? secilen?.odemeIzi ?? ""} />
      <HataKutusu mesaj={durum?.genel} />
      <Kart>
        <div className="grid gap-3 md:grid-cols-3">
          {servis ? <div className="text-sm md:col-span-2"><input type="hidden" name="servisId" value={servis.id} /><b>Servis {servis.no}</b> için kapora<p className="mt-1 text-xs text-zinc-500">Para bu servise ayrılır, müşterinin eski borcuna sayılmaz. Teslimde ücretten kendiliğinden düşer.</p></div> : <Alan etiket="Hangi satış için" className="md:col-span-2">
            <Secim name="satisId" value={satisId} onChange={(e) => satisSec(e.target.value)}>
              <option value="">Satışa bağlı değil (genel tahsilat, kapora, eski bakiye)</option>
              {satislar.map((s) => <option key={s.id} value={s.id}>Satış {belgeNoGoster(s.belgeNo, s.formNo)} · {s.aciklama} · kalan {tl(s.kalan)}</option>)}
            </Secim>
          </Alan>}
          <Alan etiket="Tahsilat tarihi"><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} /></Alan>
          {!servis && !satisId && satislar.length > 0 && !satislar.some((s) => s.doviz) && (
            <label className="flex items-center gap-2 text-sm md:col-span-3"><input type="checkbox" name="dagit" value="1" defaultChecked={!kapora} /> Açık satışlardan düş, en eskisinden başla ({satislar.length} satış). {kapora ? "Kapora siparişe kalsın diye işaretsizdir; eski borcuna sayılacaksa işaretleyin." : "Kapora alıyorsanız işareti kaldırın."}</label>
          )}
          {!servis && <DovizSecimi cariId={cariId} satisId={satisId || null} tutar={toplam || null} className="md:col-span-3" onDegis={(d) => kurDegisti(d?.kur ?? null)} />}
        </div>
      </Kart>
      <Kart baslik="Ödeme" sag={<span className={`text-sm ${kalan !== undefined && toplam - kalan >= 0.01 ? "text-amber-600" : "text-zinc-600"}`}>{tl(toplam)}{kalan !== undefined ? ` / kalan ${tl(kalan)}` : ""}</span>}>
        <OdemeSatirlari hesaplar={hesaplar}
          odemeler={odemeler}
          guncelle={(a, d) => setOdemeler((l) => l.map((o) => (o.anahtar === a ? { ...o, ...d } : o)))}
          kalan={kalan === undefined ? 0 : para(kalan - toplam)}
          sil={(a) => setOdemeler((l) => l.filter((o) => o.anahtar !== a))}
        />
        {h.odemeler && <p className="mt-2 text-xs text-red-600">{h.odemeler}</p>}
        <Buton type="button" tur="ikincil" className="mt-3" onClick={() => setOdemeler((l) => [...l, yeniOdeme()])}>Ödeme satırı ekle</Buton>
        {secilen?.belge && <div key={secilen.id} className="mt-4"><SatisBelgesi engel={secilen.belge.engel} fisOner={fisOnerilir({ eskiler: secilen.belge.eskiler, kalan: kalan ?? 0, odemeler: odemeler.map((o) => ({ tutar: sayi(o.tutar) ?? 0, yazarKasa: !!hesaplar.yontemler.find((y) => String(y.id) === o.yontem)?.yazarKasa })) })} /></div>}
        <Alan etiket="Açıklama" className="mt-4"><Girdi name="aciklama" defaultValue={kapora ? "Kapora" : undefined} placeholder="Kapora, kalan ödeme, taksit..." /></Alan>
      </Kart>
      <FormAlt><Buton type="submit" disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : `${servis ? "Kaporayı" : "Tahsilatı"} kaydet · ${tl(toplam)}`}</Buton></FormAlt>
    </form>
  );
}

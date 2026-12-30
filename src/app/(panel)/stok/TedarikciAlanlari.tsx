"use client";
import { useState } from "react";
import { UrunSecici } from "@/components/UrunSecici";
import { Alan, Buton, Girdi, Secim } from "@/components/ui";
import type { FiyatBirimi } from "@/lib/tedarikciHesap";

export type FormSatiriTedarikci = { tedarikciId: string; kod: string; fiyat: string; birim: FiyatBirimi; bilgi?: string /* son alış, yalnız maliyeti görene */ };
export type DegisenParca = { id: number; kod: string; ad: string };

/** Ürünün alındığı firmalar: her birinin kendi kodu ve verdiği fiyat. Seçili yuvarlak, siparişin varsayılan firmasıdır. */
export function TedarikciSatirlari({ ilk, ana: ilkAna, tedarikciler, fiyatli, dovizli, hata }: { ilk: FormSatiriTedarikci[]; ana: string; tedarikciler: { id: number; unvan: string }[]; fiyatli: boolean; dovizli: boolean; hata?: string }) {
  const [satirlar, setSatirlar] = useState(() => (ilk.length ? ilk : [{ tedarikciId: "", kod: "", fiyat: "", birim: "TRY" as const }]).map((x, no) => ({ ...x, no })));
  const [ana, setAna] = useState(ilkAna);
  const guncelle = (no: number, d: Partial<FormSatiriTedarikci>) => setSatirlar((l) => l.map((x) => (x.no === no ? { ...x, ...d } : x)));
  const sil = (no: number) => setSatirlar((l) => l.filter((x) => x.no !== no));
  const ekle = () => setSatirlar((l) => [...l, { tedarikciId: "", kod: "", fiyat: "", birim: "TRY" as const, no: Math.max(-1, ...l.map((x) => x.no)) + 1 }]);
  const doviz = fiyatli && (dovizli || ilk.some((x) => x.birim !== "TRY"));
  const izgara = !fiyatli ? "grid-cols-[2rem_1fr_10rem_auto]" : doviz ? "grid-cols-[2rem_1fr_7.5rem_6.5rem_4.5rem_auto]" : "grid-cols-[2rem_1fr_8rem_7rem_auto]";
  const dolu = satirlar.filter((x) => x.tedarikciId);
  const secili = dolu.some((x) => x.tedarikciId === ana) ? ana : dolu.length === 1 ? dolu[0].tedarikciId : "";
  return (
    <div>
      <input type="hidden" name="t_ana" value={secili} />
      {satirlar.length > 0 && <div className={`mb-1 grid gap-2 text-xs font-medium text-zinc-600 ${izgara}`}><span>Ana</span><span>Tedarikçi</span><span>Tedarikçideki kodu</span>{fiyatli && <span className={doviz ? "col-span-2" : ""}>Teklif fiyatı</span>}<span /></div>}
      <div className="space-y-2">
        {satirlar.map((x, i) => (
          <div key={x.no}>
            <div className={`grid items-center gap-2 ${izgara}`}>
              <input type="radio" checked={!!x.tedarikciId && secili === x.tedarikciId} disabled={!x.tedarikciId} onChange={() => setAna(x.tedarikciId)} aria-label={`${i + 1}. tedarikçi ana tedarikçi olsun`} className="mx-auto" />
              <Secim name="t_id" value={x.tedarikciId} onChange={(e) => guncelle(x.no, { tedarikciId: e.target.value, bilgi: undefined })} aria-label={`${i + 1}. tedarikçi`}>
                <option value="">Seçilmedi</option>
                {tedarikciler.map((t) => <option key={t.id} value={t.id} disabled={String(t.id) !== x.tedarikciId && satirlar.some((y) => y.tedarikciId === String(t.id))}>{t.unvan}</option>)}
              </Secim>
              <Girdi name="t_kod" value={x.kod} onChange={(e) => guncelle(x.no, { kod: e.target.value })} aria-label={`${i + 1}. tedarikçinin ürün kodu`} className="font-mono uppercase" />
              {fiyatli && <Girdi name="t_fiyat" inputMode="decimal" value={x.fiyat} onChange={(e) => guncelle(x.no, { fiyat: e.target.value })} aria-label={`${i + 1}. tedarikçinin teklif fiyatı`} />}
              {fiyatli && (doviz
                ? <Secim name="t_para" value={x.birim} onChange={(e) => guncelle(x.no, { birim: e.target.value as FiyatBirimi })} aria-label={`${i + 1}. fiyatın para birimi`} className="!px-1"><option value="TRY">TL</option><option value="USD">USD</option><option value="EUR">EUR</option></Secim>
                : <input type="hidden" name="t_para" value={x.birim} />)}
              <Buton type="button" tur="ikincil" aria-label={`${i + 1}. tedarikçiyi sil`} onClick={() => sil(x.no)}>Sil</Buton>
            </div>
            {x.bilgi && <p className="ml-10 mt-0.5 text-xs text-zinc-500">{x.bilgi}</p>}
          </div>
        ))}
        <Buton type="button" tur="ikincil" onClick={ekle}>Tedarikçi ekle</Buton>
      </div>
      {hata && <p className="mt-1 text-xs text-red-600">{hata}</p>}
      <p className="mt-2 text-xs text-zinc-500">{fiyatli ? "Alış faturası kaydedilince firma ve son alış fiyatı kendiliğinden işlenir. Teklif fiyatını (KDV hariç) yalnız firma yeni fiyat verdiyse yazın." : "Alış faturası kaydedilince firma kendiliğinden eklenir."}</p>
    </div>
  );
}

/** Üreticinin kodu değişen parça: yerine geçen kart. Seçilmeden bırakılan yazı kayıtta uyarı verir. */
export function YerineGecen({ ilk, hata }: { ilk: DegisenParca | null; hata?: string }) {
  const [secili, setSecili] = useState(ilk);
  const [yazi, setYazi] = useState(ilk ? `${ilk.kod} · ${ilk.ad}` : "");
  return (
    <Alan etiket="Yerine geçen yeni parça" hata={hata} className="md:col-span-3">
      <input type="hidden" name="yeniUrunId" value={secili?.id ?? ""} />
      <UrunSecici name="yeniUrunYazi" mod="yeni" deger={yazi} secili={!!secili} placeholder="Bu parçanın kodu değiştiyse yeni parçayı arayın" onYazi={(s) => { setYazi(s); setSecili(null); }} onSec={(u) => { if (u.tur === "HIZMET") return; setSecili(u); setYazi(`${u.kod} · ${u.ad}`); }} />
    </Alan>
  );
}

"use client";

const TURLER = [
  ["YENI", "Yeni alış", "tedarikçi borcuna yazılır"],
  ["ACILIS", "Açılış stoğu", "borç yazılmaz"],
] as const;

/** Araç girişinde tedarikçi borcunun yazılıp yazılmayacağı: açılış stoğunun borcu cari açılış bakiyesiyle gelir */
export function GirisTuru({ deger, degistir, yeni, hata }: { deger: string; degistir: (v: string) => void; yeni?: string; hata?: string }) {
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-zinc-600">Giriş türü</legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        {TURLER.map(([kod, ad, aciklama]) => (
          <label key={kod} className="flex items-center gap-2">
            <input type="radio" name="girisTuru" value={kod} checked={deger === kod} onChange={() => degistir(kod)} />
            <span>{ad} <span className="text-zinc-500">({kod === "YENI" ? (yeni ?? aciklama) : aciklama})</span></span>
          </label>
        ))}
      </div>
      {hata && <p className="mt-1 text-xs text-red-600">{hata}</p>}
    </fieldset>
  );
}

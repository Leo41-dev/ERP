"use client";
import { useState } from "react";
import { Alan, Girdi } from "./ui";

/** Satış kaydedilirken mali belge seçimi: fatura kesilecek ya da KDV'li fişi verildi. engel: bu satışa fiş yetmiyorsa nedeni. */
export function SatisBelgesi({ engel }: { engel: string | null }) {
  const [secim, setSecim] = useState<"FATURA" | "FIS">("FATURA");
  const fis = secim === "FIS" && !engel;
  const secenek = (deger: "FATURA" | "FIS", ad: string, aciklama: string, secili: boolean, kapali = false) => (
    <label className={`flex flex-1 gap-2 rounded-md border p-2.5 text-sm ${secili ? "border-zinc-900 bg-zinc-50" : "border-zinc-200"} ${kapali ? "text-zinc-400" : "cursor-pointer"}`}>
      <input type="radio" name="belge" value={deger} checked={secili} disabled={kapali} onChange={() => setSecim(deger)} className="mt-0.5" />
      <span><span className="block font-medium">{ad}</span><span className="block text-xs text-zinc-500">{aciklama}</span></span>
    </label>
  );
  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        {secenek("FATURA", "Fatura kesilecek", "Fatura kesilecekler listesine düşer", !fis)}
        {secenek("FIS", "KDV'li fişi verildi", engel ?? "Yalnız kayıt için, fatura kesilmez", fis, !!engel)}
      </div>
      {fis && <Alan etiket="Fiş no (isteğe bağlı)"><Girdi name="fisNo" className="uppercase" /></Alan>}
      {secim === "FIS" && engel && <p className="text-xs text-amber-700">Fiş seçimi kaldırıldı: {engel}</p>}
    </div>
  );
}

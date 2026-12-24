"use client";
import { useState } from "react";

/**
 * Satışın belgesi ve kartın nasıl çekileceği. Tik açık gelir, kararı kullanıcı verir. Fişin yetmediği satışta (fisEngeli)
 * kapatılamaz, böylece ne faturası ne fişi olan satış oluşmaz. engel: fatura şartsa nedeni.
 */
export function SatisBelgesi({ engel, kartli }: { engel: string | null; kartli: boolean }) {
  const [acik, setAcik] = useState(true);
  const fatura = !!engel || acik;
  return (
    <div className={`rounded-md p-3 text-sm ${fatura ? "bg-amber-50 text-amber-900" : "bg-green-50 text-green-900"}`}>
      <input type="hidden" name="belge" value={fatura ? "FATURA" : "FIS"} />
      <label className={`flex items-center gap-2 font-medium ${engel ? "" : "cursor-pointer"}`}>
        <input type="checkbox" checked={fatura} disabled={!!engel} onChange={(e) => setAcik(e.target.checked)} />
        E-arşiv / e-fatura kesilecek
      </label>
      {kartli && <p className="mt-2 text-base font-semibold">{fatura ? "Kartı KDV'siz çekin" : "Kartı KDV'li çekin"}</p>}
      <p className="mt-0.5 text-xs">{engel ?? (fatura ? "Kart KDV'li çekilip fişi verilecekse tiki kapatın." : "KDV'li fişi yeterli, satış yalnız kayıt için tutulur.")}</p>
    </div>
  );
}

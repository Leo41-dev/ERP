"use client";
import { useState } from "react";

/** Satışın belgesi: tik açık gelir, kararı kullanıcı verir; kapatılırsa satış fişlidir. engel: fatura şartsa nedeni, tik kapatılamaz. */
export function SatisBelgesi({ engel, ilk = true }: { engel: string | null; ilk?: boolean }) {
  const [acik, setAcik] = useState(ilk);
  const fatura = !!engel || acik;
  return (
    <div>
      <input type="hidden" name="belge" value={fatura ? "FATURA" : "FIS"} />
      <label className={`flex items-center gap-2 text-sm ${engel ? "" : "cursor-pointer"}`}>
        <input type="checkbox" checked={fatura} disabled={!!engel} onChange={(e) => setAcik(e.target.checked)} />
        E-arşiv / e-fatura kesilecek
      </label>
      {engel && <p className="mt-0.5 pl-6 text-xs text-zinc-500">{engel}</p>}
    </div>
  );
}

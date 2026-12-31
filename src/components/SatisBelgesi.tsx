"use client";
import { useState } from "react";

/**
 * Satışın belgesi: tik açık gelir, kararı kullanıcı verir; kapatılırsa satış fişlidir. engel: fatura şartsa nedeni, tik kapatılamaz.
 * fisOner: ödeme girilen ekranda, ödeme yazar kasadan geçiyorsa tik kapalı gelir; kullanıcı tike dokunduysa seçimi değişmez.
 */
export function SatisBelgesi({ engel, ilk = true, fisOner = false }: { engel: string | null; ilk?: boolean; fisOner?: boolean }) {
  const [ilkHal] = useState(ilk);
  const [secim, setSecim] = useState<boolean | null>(null);
  const fatura = !!engel || (secim ?? (ilkHal && !fisOner));
  return (
    <div>
      <input type="hidden" name="belge" value={fatura ? "FATURA" : "FIS"} />
      <label className={`flex items-center gap-2 text-sm ${engel ? "" : "cursor-pointer"}`}>
        <input type="checkbox" checked={fatura} disabled={!!engel} onChange={(e) => setSecim(e.target.checked)} />
        E-arşiv / e-fatura kesilecek
      </label>
      {engel && <p className="mt-0.5 pl-6 text-xs text-zinc-500">{engel}</p>}
    </div>
  );
}

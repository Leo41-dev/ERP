"use client";
import { Alan, Secim } from "@/components/ui";
import type { DepoSecimi } from "@/lib/depo";

/** Formdaki depo seçimi. secim null ise (birden fazla depo kapalı ya da tek depo var) hiçbir şey göstermez. */
export function DepoAlani({ secim, etiket = "Depo", ad = "depoId", className, deger, onDegis, hata }: { secim?: DepoSecimi | null; etiket?: string; ad?: string; className?: string; deger?: number; onDegis?: (id: number) => void; hata?: string }) {
  if (!secim) return null;
  return (
    <Alan etiket={etiket} className={className} hata={hata}>
      <Secim name={ad} {...(onDegis ? { value: deger ?? secim.secili, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onDegis(Number(e.target.value)) } : { defaultValue: secim.secili })}>
        {secim.depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>)}
      </Secim>
    </Alan>
  );
}

import type { ReactNode } from "react";
import { BelgeLogosu } from "@/components/BelgeKimligi";
import { belgeKimligi } from "@/lib/belgeKimligi";

export function IzinSayfasi({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto max-w-[190mm] bg-white p-6 text-[12px] leading-relaxed text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 14mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .belge + .belge { break-before: page; margin-top: 3rem; } @media print { .belge + .belge { margin-top: 0; } }`}</style>
      {children}
    </main>
  );
}

export function Kutucuk({ secili, children }: { secili: boolean; children: ReactNode }) {
  return <p className="flex items-start gap-2"><span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center border border-zinc-800 text-[11px] leading-none">{secili ? "X" : ""}</span><span>{children}</span></p>;
}

/** Belge başlığı; metin müşterinin imzaladığı haliyle kaldığı için firma adı yazılmaz, yalnız logo basılır */
export async function IzinBasligi({ children }: { children: ReactNode }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-4 border-b border-zinc-800 pb-2">
      <h1 className="text-[16px] font-bold">{children}</h1>
      <BelgeLogosu kimlik={await belgeKimligi(null)} className="max-h-[14mm] max-w-[45mm]" />
    </div>
  );
}

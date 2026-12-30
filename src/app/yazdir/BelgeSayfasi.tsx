import Link from "next/link";
import type { ReactNode } from "react";
import { YazdirButon } from "@/components/YazdirButon";
import type { Duzen } from "@/lib/belgeDuzeni/hesap";
import { yetkiVar, type Yetkili } from "@/lib/yetki";

/** Ayarları değiştirebilene belgenin düzenleyicisine giden bağlantı; kâğıda çıkmaz */
export const DuzenleBagi = ({ k, belge }: { k: Yetkili; belge: string }) => (yetkiVar(k, "ayarlar") ? <Link href={`/ayarlar/yazdirma?belge=${belge}`} className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-50">✎ Bu belgeyi düzenle</Link> : null);

/** Düzenlenebilen belgenin sayfası: kâğıt boyu düzenden gelir; secenek kâğıda çıkmayan sol üst köşedir */
export function BelgeSayfasi({ k, duzen, secenek, children }: { k: Yetkili; duzen: Duzen; secenek?: ReactNode; children: ReactNode }) {
  const a5 = duzen.kagit === "A5";
  return (
    <main className={`mx-auto bg-white p-6 text-zinc-900 print:max-w-none print:p-0 ${a5 ? "max-w-[148mm]" : "max-w-[210mm]"}`}>
      <style>{`@page { size: ${a5 ? "A5" : "A4"}; margin: ${a5 ? 8 : 10}mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; } @media print { .sayfa + .sayfa { break-before: page; } }`}</style>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
        <div>{secenek}</div>
        <div className="flex items-center gap-2"><DuzenleBagi k={k} belge={duzen.belge} /><YazdirButon /></div>
      </div>
      {children}
    </main>
  );
}

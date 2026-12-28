import type { ReactNode } from "react";
import { YazdirButon } from "@/components/YazdirButon";

export const kenar = "border border-zinc-800 px-2 py-1";
type Firma = { unvan: string; adres: string | null; vergiDairesi: string | null; vkn: string; telefon: string | null } | null;

/** Yazdırılan finans belgelerinin kâğıt düzeni; sol üstteki seçenekler kâğıda çıkmaz */
export function BelgeKagidi({ boy, secenek, children }: { boy: "A4" | "A5"; secenek?: ReactNode; children: ReactNode }) {
  return (
    <main className={`mx-auto bg-white p-6 text-[11px] text-zinc-900 print:p-0 ${boy === "A4" ? "max-w-[210mm]" : "max-w-[148mm]"}`}>
      <style>{`@page { size: ${boy}; margin: ${boy === "A4" ? 12 : 8}mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; }`}</style>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 print:hidden"><div>{secenek}</div><YazdirButon /></div>
      {children}
    </main>
  );
}

/** Firma adı ve bilgisi, sağda numara ve tarih, altta belge başlığı */
export function BelgeUstu({ ad, firma, sag, baslik }: { ad: string; firma: Firma; sag: ReactNode; baslik: string }) {
  return (
    <table className="w-full border-collapse">
      <tbody>
        <tr>
          <td className={kenar}>
            <p className="text-[13px] font-bold">{ad}</p>
            {firma && <p className="text-[10px] text-zinc-600">{[firma.unvan, firma.adres, [firma.vergiDairesi, firma.vkn].filter(Boolean).join(" / "), firma.telefon].filter(Boolean).join(" · ")}</p>}
          </td>
          <td className={`${kenar} w-[34%]`}>{sag}</td>
        </tr>
        <tr><th colSpan={2} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>{baslik}</th></tr>
      </tbody>
    </table>
  );
}

/** Yan yana imza kutuları */
export function Imzalar({ alanlar }: { alanlar: { baslik: string; ad?: string | null }[] }) {
  return (
    <table className="mt-2 w-full table-fixed border-collapse">
      <tbody>
        <tr>{alanlar.map((a) => <th key={a.baslik} className={`${kenar} bg-zinc-200`}>{a.baslik}</th>)}</tr>
        <tr>{alanlar.map((a) => <td key={a.baslik} className={`${kenar} h-16 text-center align-bottom`}>{a.ad ?? ""}</td>)}</tr>
      </tbody>
    </table>
  );
}

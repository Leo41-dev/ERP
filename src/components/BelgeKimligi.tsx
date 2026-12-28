/* eslint-disable @next/next/no-img-element */
import { belgeKimligi, type Kimlik } from "@/lib/belgeKimligi";

/** Yazdırılan belgede firma logosu; yüklenmemişse hiçbir şey basmaz */
export function BelgeLogosu({ kimlik, className }: { kimlik: Kimlik; className: string }) {
  return kimlik.logoId ? <img src={`/logo/${kimlik.logoId}`} alt="" decoding="sync" className={`block shrink-0 object-contain ${className}`} /> : null;
}

/** Yazdırılan belgelerin sol üst köşesi: logo, başlık, unvan, adres ve vergi bilgisi. Yeni belge de bunu kullanır. */
export async function BelgeKimligi({ firmaId, boy = "normal" }: { firmaId: number | null; boy?: "normal" | "kucuk" }) {
  const kimlik = await belgeKimligi(firmaId);
  const f = kimlik.firma;
  const bilgi = f && [kimlik.unvan, f.adres, f.telefon && `Tel: ${f.telefon}`, f.eposta, [f.vergiDairesi, f.vkn].filter(Boolean).join(" / ")].filter(Boolean).join(" · ");
  return (
    <div className="flex items-center gap-3">
      <BelgeLogosu kimlik={kimlik} className={boy === "kucuk" ? "max-h-[12mm] max-w-[32mm]" : "max-h-[16mm] max-w-[45mm]"} />
      <div className="min-w-0">
        <p className={`font-bold ${boy === "kucuk" ? "text-[13px]" : "text-[15px]"}`}>{kimlik.baslik}</p>
        {bilgi && <p className="text-[10px] text-zinc-600">{bilgi}</p>}
      </div>
    </div>
  );
}

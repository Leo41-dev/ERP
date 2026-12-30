/* eslint-disable @next/next/no-img-element */

export type KimlikBilgisi = { logoId: number | null; baslik: string; unvan: string | null; firma: { adres: string | null; telefon: string | null; eposta: string | null; vergiDairesi: string | null; vkn: string } | null };

/** Yazdırılan belgede firma logosu; yüklenmemişse hiçbir şey basmaz */
export function BelgeLogosu({ kimlik, className }: { kimlik: Pick<KimlikBilgisi, "logoId">; className: string }) {
  return kimlik.logoId ? <img src={`/logo/${kimlik.logoId}`} alt="" decoding="sync" className={`block shrink-0 object-contain ${className}`} /> : null;
}

/** Belgenin sol üst köşesi. Sunucuda BelgeKimligi, belge düzenleyicisinin önizlemesinde doğrudan bu kullanılır. */
export function KimlikGorunumu({ kimlik, boy = "normal", logo = true }: { kimlik: KimlikBilgisi; boy?: "normal" | "kucuk"; logo?: boolean }) {
  const f = kimlik.firma;
  const bilgi = f && [kimlik.unvan, f.adres, f.telefon && `Tel: ${f.telefon}`, f.eposta, [f.vergiDairesi, f.vkn].filter(Boolean).join(" / ")].filter(Boolean).join(" · ");
  return (
    <div className="flex items-center gap-3">
      {logo && <BelgeLogosu kimlik={kimlik} className={boy === "kucuk" ? "max-h-[12mm] max-w-[32mm]" : "max-h-[16mm] max-w-[45mm]"} />}
      <div className="min-w-0">
        <p className={`font-bold ${boy === "kucuk" ? "text-[13px]" : "text-[15px]"}`}>{kimlik.baslik}</p>
        {bilgi && <p className="text-[10px] text-zinc-600">{bilgi}</p>}
      </div>
    </div>
  );
}

/** Termal fişin ortalanmış firma bilgisi */
export function RuloKimligi({ kimlik, logo = true }: { kimlik: KimlikBilgisi; logo?: boolean }) {
  const f = kimlik.firma;
  return (
    <>
      {logo && <BelgeLogosu kimlik={kimlik} className="mx-auto mb-1 max-h-[18mm] max-w-[50mm] grayscale" />}
      <p className="text-[1.15em] font-bold">{kimlik.baslik}</p>
      {kimlik.unvan && <p>{kimlik.unvan}</p>}
      {f?.adres && <p>{f.adres}</p>}
      {f?.telefon && <p>Tel: {f.telefon}</p>}
      {f && <p>{[f.vergiDairesi, f.vkn].filter(Boolean).join(" / ")}</p>}
    </>
  );
}

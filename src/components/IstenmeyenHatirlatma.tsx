"use client";
import { useEffect, useState } from "react";
import type { IstenmeyenOzeti } from "@/app/(panel)/servis/istenmeyen/route";

/** Randevu ve kabul formunda: seçilen aracın önceki gelişinde müşterinin istemediği işler. Bekleyen iş yoksa görünmez. */
export function IstenmeyenHatirlatma({ cariId, aracId, seriNo, plaka, cihaz, marka, model }: { cariId?: number | null; aracId?: number | null; seriNo?: string; plaka?: string; cihaz?: string; marka?: string; model?: string }) {
  const [l, setL] = useState<IstenmeyenOzeti[]>([]);
  const sorgu = cariId || aracId || (seriNo ?? "").trim().length > 4 || (plaka ?? "").trim().length > 4
    ? new URLSearchParams({ cari: String(cariId ?? ""), arac: String(aracId ?? ""), seri: seriNo ?? "", plaka: plaka ?? "", cihaz: cihaz ?? "", marka: marka ?? "", model: model ?? "" }).toString() : "";
  useEffect(() => {
    setL([]);
    if (!sorgu) return;
    let gecerli = true;
    // yazarken her tuşta sorulmaz
    const t = setTimeout(async () => {
      const r = await fetch(`/servis/istenmeyen?${sorgu}`).catch(() => null);
      const y = r?.ok ? await r.json().catch(() => []) : [];
      if (gecerli) setL(y);
    }, 300);
    return () => { gecerli = false; clearTimeout(t); };
  }, [sorgu]);
  if (!l.length) return null;
  return (
    <div role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <p className="font-medium">Bu araca önerilmiş, müşteri istememişti. Yeniden sorun:</p>
      <ul className="mt-1 space-y-0.5">{l.map((x) => <li key={x.id}>{x.aciklama}{x.tutar && ` · ${x.tutar}`} <span className="text-xs text-amber-800">({x.tarih}{x.neden && `, ${x.neden}`})</span></li>)}</ul>
    </div>
  );
}

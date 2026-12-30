"use client";
import { useEffect, useState } from "react";
import type { ServisArama } from "@/app/(panel)/servis/ara/route";
import { cihazAdi, type Cihaz } from "@/lib/cihazHesap";

export const servisAra = async (sorgu: string): Promise<ServisArama> => {
  const r = await fetch(`/servis/ara?${sorgu}`).catch(() => null);
  return r?.ok ? r.json() : { musteriler: [], cihazlar: [] };
};
const gun = (s: string) => s.slice(0, 10).split("-").reverse().join(".");

/** Seçilen müşterinin bizden aldığı ya da servise getirdiği araçlar; basılan araç forma dolar. Bilinen aracı yoksa görünmez. */
export function MusteriAraclari({ cariId, secili, onSec, onBaska }: { cariId: number; secili?: string; onSec: (c: Cihaz) => void; onBaska: () => void }) {
  const [liste, setListe] = useState<Cihaz[]>([]);
  useEffect(() => {
    let gecerli = true;
    setListe([]);
    servisAra(`cari=${cariId}`).then((l) => { if (gecerli) setListe(l.cihazlar); });
    return () => { gecerli = false; };
  }, [cariId]);
  if (!liste.length) return null;
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-zinc-600">Bu müşterinin araçları: gelen aracı seçin</p>
      <div className="flex flex-wrap gap-2">
        {liste.map((a) => (
          <button key={a.anahtar} type="button" aria-pressed={secili === a.anahtar} onClick={() => onSec(a)} className={`rounded-md border px-3 py-2 text-left text-sm ${secili === a.anahtar ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>
            <span className="block font-medium">{cihazAdi(a)}</span>
            <span className="block text-xs opacity-70">{[a.plaka ?? a.seriNo, a.sonServis ? `son servis ${gun(a.sonServis)}` : "servise hiç gelmedi"].filter(Boolean).join(" · ")}</span>
          </button>
        ))}
        <button type="button" onClick={onBaska} className="rounded-md border border-dashed border-zinc-400 px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-50">Başka araç</button>
      </div>
    </div>
  );
}

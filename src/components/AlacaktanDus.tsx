"use client";
import { useState, useTransition } from "react";
import { alacakGeriAl, alacaktanDus } from "@/app/(panel)/tahsilat/eylem";
import { Buton } from "./ui";

/** Müşterinin bizdeki parasını satışlardan düşen ya da geri alan düğme */
export function AlacaktanDus({ yazi, geriAl, cariId, satisId }: { yazi: string } & ({ geriAl: true; satisId: number; cariId?: undefined } | { geriAl?: undefined; cariId: number; satisId?: number })) {
  const [bekliyor, baslat] = useTransition();
  const [hata, setHata] = useState<string | null>(null);
  const bas = () => baslat(async () => { setHata((await (geriAl ? alacakGeriAl(satisId) : alacaktanDus(cariId, satisId))).hata ?? null); });
  return (
    <span>
      {geriAl
        ? <button type="button" disabled={bekliyor} onClick={bas} className="text-xs text-zinc-600 underline hover:text-zinc-900">{bekliyor ? "Geri alınıyor..." : yazi}</button>
        : <Buton type="button" tur="ikincil" disabled={bekliyor} onClick={bas}>{bekliyor ? "Kaydediliyor..." : yazi}</Buton>}
      {hata && <span role="alert" className="ml-2 text-xs text-red-600">{hata}</span>}
    </span>
  );
}

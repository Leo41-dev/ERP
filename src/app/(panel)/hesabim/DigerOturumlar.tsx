"use client";
import { useState, useTransition } from "react";
import { Buton } from "@/components/ui";
import { oturumlariKapat } from "./eylem";

export function DigerOturumlar({ sayi }: { sayi: number }) {
  const [kapandi, setKapandi] = useState(false);
  const [bekliyor, basla] = useTransition();
  if (kapandi) return <p className="text-sm text-green-700">Diğer oturumlar kapatıldı. Yalnız bu ekran açık.</p>;
  if (!sayi) return <p className="text-sm text-zinc-600">Hesabınız yalnız bu ekranda açık.</p>;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-zinc-600">Hesabınız {sayi} yerde daha açık. Bir bilgisayarda açık unuttuysanız buradan kapatın.</p>
      <Buton type="button" tur="ikincil" disabled={bekliyor} onClick={() => basla(async () => { await oturumlariKapat(); setKapandi(true); })}>Diğerlerini kapat</Buton>
    </div>
  );
}

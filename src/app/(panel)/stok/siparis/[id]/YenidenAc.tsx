"use client";
import { useState, useTransition } from "react";
import { Buton } from "@/components/ui";

export function YenidenAc({ eylem }: { eylem: () => Promise<{ hata?: string }> }) {
  const [hata, setHata] = useState<string>();
  const [bekliyor, basla] = useTransition();
  return <span className="flex items-center gap-2">{hata && <span className="text-sm text-red-700">{hata}</span>}<Buton type="button" tur="ikincil" disabled={bekliyor} onClick={() => basla(async () => setHata((await eylem()).hata))}>Yeniden aç</Buton></span>;
}

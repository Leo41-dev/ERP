"use client";
import { useTransition } from "react";
import { farkliKisiler } from "../[id]/birlestir/eylem";

export function FarkliButonu({ a, b }: { a: number; b: number }) {
  const [bekliyor, basla] = useTransition();
  return <button type="button" disabled={bekliyor} onClick={() => basla(() => farkliKisiler(a, b))} title="Bu iki kart bir daha önerilmez" className="text-xs text-zinc-600 hover:underline disabled:opacity-50">Farklı kişiler</button>;
}

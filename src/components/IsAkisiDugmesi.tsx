"use client";
import Link from "next/link";
import { useTransition } from "react";
import { kayittanSurec } from "@/app/(panel)/akis/eylem";
import { Buton } from "./ui";

/** Satış ve teklif kartında: bağlı süreci açar ya da kaydı iş akışına alır */
export function IsAkisiDugmesi({ tur, id, surecId }: { tur: "satis" | "teklif"; id: number; surecId: number | null }) {
  const [bekliyor, basla] = useTransition();
  if (surecId) return <Link href={`/akis/${surecId}`} className="inline-flex items-center rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50">İş akışı</Link>;
  return <Buton type="button" tur="ikincil" disabled={bekliyor} onClick={() => basla(() => kayittanSurec(tur, id))}>İş akışına al</Buton>;
}

"use client";
import { useActionState } from "react";
import type { AyarDurum } from "../eylem";

/** Depo satırındaki küçük işlem; yapılamıyorsa nedenini altında yazar */
export function DepoDugmesi({ eylem, children }: { eylem: (d: AyarDurum) => Promise<AyarDurum>; children: React.ReactNode }) {
  const [d, gonder, bekliyor] = useActionState(eylem, undefined);
  return (
    <form action={gonder}>
      <button disabled={bekliyor} className="text-xs text-zinc-500 hover:text-zinc-900 disabled:opacity-50">{children}</button>
      {d?.hata && <p role="alert" className="mt-1 max-w-56 text-xs text-red-600">{d.hata}</p>}
    </form>
  );
}

"use client";
import { useActionState } from "react";
import { sifirlamadan } from "@/components/form";
import { Buton, Girdi, HataKutusu } from "@/components/ui";
import type { PusulaDurumu } from "./eylem";

export function NumaraFormu({ eylem, no }: { eylem: (d: PusulaDurumu, f: FormData) => Promise<PusulaDurumu>; no: string | null }) {
  const [d, gonder, bekliyor] = useActionState(eylem, undefined);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="block text-xs text-zinc-600">
          Kâğıdın üzerindeki numara
          <Girdi name="no" defaultValue={no ?? ""} placeholder="Boşsa sıradaki verilir" className="mt-1 block !w-48 uppercase" />
        </label>
        <Buton disabled={bekliyor} tur={no ? "ikincil" : "ana"}>{no ? "Numarayı düzelt" : "Numara ver"}</Buton>
      </div>
      <HataKutusu mesaj={d?.hata} />
    </form>
  );
}

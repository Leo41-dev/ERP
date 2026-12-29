import Link from "next/link";
import type { DuzeltmeEngeli as Engel } from "@/lib/duzeltmeKural";
import { Kart } from "./ui";

/** Düzeltilemeyen kayıtta nedeni ve doğru yol */
export function DuzeltmeEngeli({ e }: { e: NonNullable<Engel> }) {
  return (
    <Kart>
      <p className="text-sm text-zinc-700">{e.neden}</p>
      {/* pencere içinden başka ekrana tam geçiş */}
      {e.yol && <Link href={e.yol} replace className="mt-3 inline-block text-sm font-medium underline">{e.yolAd ?? "Aç"}</Link>}
    </Kart>
  );
}

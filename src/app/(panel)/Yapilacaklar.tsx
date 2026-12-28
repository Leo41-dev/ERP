"use client";
import Link from "next/link";
import { MODULLER } from "@/lib/moduller";
import { useIsler } from "./IsTakibi";

/** Bu modüllerde bekleyen işlerin sayıları; iş takibi listesi ve menü rozetleriyle aynı veriden, birlikte tazelenir */
export function Yapilacaklar({ moduller }: { moduller: string[] }) {
  const gruplar = useIsler().veri.gruplar.filter((g) => moduller.includes(g.modul));
  if (!gruplar.length) return <p className="text-sm text-zinc-500">Bekleyen iş yok.</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {gruplar.map((g) => (
        <li key={g.kod}>
          <Link href={g.adet === 1 ? g.isler[0].href : g.href ?? MODULLER.find((m) => m.ad === g.modul)!.ana.href} className="flex items-center gap-2 rounded-md border border-zinc-200 px-2.5 py-1.5 text-sm hover:border-zinc-400">
            {g.ad}<span className={`font-semibold tabular-nums ${g.gec ? "text-red-700" : ""}`}>{g.adet}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

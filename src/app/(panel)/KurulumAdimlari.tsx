import Link from "next/link";
import { Kart } from "@/components/ui";
import { kurulumBul } from "@/lib/kurulum";
import { KURULUM_HEPSI } from "@/lib/kurulumHesap";
import type { Yetkili } from "@/lib/yetki";
import { kurulumAtla } from "./ayarlar/eylem";

/** İlk kurulum: özetin üstünde durur, yapılacak adım kalmayınca kendiliğinden kaybolur */
export async function KurulumAdimlari({ k }: { k: Yetkili }) {
  const adimlar = await kurulumBul(k);
  if (!adimlar) return null;
  const biten = adimlar.filter((x) => x.tamam);
  const kalan = adimlar.filter((x) => !x.tamam);
  return (
    <Kart
      baslik="İlk kurulum"
      className="mb-6"
      sag={
        <div className="flex items-center gap-4 text-xs text-zinc-500">
          <span>{biten.length} / {adimlar.length} tamam</span>
          <form action={kurulumAtla.bind(null, KURULUM_HEPSI)}><button className="hover:text-zinc-900" title="Ayarlar → Genel'den yeniden açılır">Kapat</button></form>
        </div>
      }
    >
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kalan.map((x) => (
          <li key={x.a} className="flex flex-col rounded-md border border-zinc-200 p-3">
            <p className="text-sm font-medium">{x.ad}</p>
            <p className="mb-3 mt-0.5 text-xs text-zinc-500">{x.aciklama}</p>
            <div className="mt-auto flex items-center gap-3">
              <Link href={x.href} className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium hover:bg-zinc-50">{x.dugme}</Link>
              {x.excel && <Link href={x.excel} className="text-xs font-medium text-blue-700 hover:underline">Excel&apos;den yükle</Link>}
              <form action={kurulumAtla.bind(null, x.a)} className="ml-auto"><button className="text-xs text-zinc-500 hover:text-zinc-900" aria-label={`${x.ad} adımı gerekmiyor`}>Gerekmiyor</button></form>
            </div>
          </li>
        ))}
      </ol>
      {biten.length > 0 && <p className="mt-3 text-xs text-zinc-500">Tamamlanan: {biten.map((x) => x.ad).join(", ")}</p>}
    </Kart>
  );
}

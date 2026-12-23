import Link from "next/link";

export type ZincirAdimi = { ad: string; deger: string; href?: string; bos?: boolean; yeniSekme?: boolean };

/** Bir işlemin belgeleri sırasıyla: teklif → satış → fatura → tahsilat → iade. Olmayan adım soluk gösterilir. */
export function BelgeZinciri({ adimlar }: { adimlar: ZincirAdimi[] }) {
  return (
    <nav aria-label="Belge zinciri" className="mb-4 flex flex-wrap items-center gap-1.5 text-sm">
      {adimlar.map((a, i) => {
        const icerik = (
          <span className={`inline-flex items-baseline gap-1.5 rounded-md border px-2.5 py-1 ${a.bos ? "border-dashed border-zinc-300 text-zinc-400" : "border-zinc-300 bg-white text-zinc-800"}`}>
            <span className="text-xs text-zinc-500">{a.ad}</span>
            <span className="font-medium">{a.deger}</span>
          </span>
        );
        return (
          <span key={a.ad} className="inline-flex items-center gap-1.5">
            {i > 0 && <span aria-hidden className="text-zinc-400">→</span>}
            {a.href && !a.bos ? <Link href={a.href} target={a.yeniSekme ? "_blank" : undefined} className="hover:[&>span]:border-zinc-500">{icerik}</Link> : icerik}
          </span>
        );
      })}
    </nav>
  );
}

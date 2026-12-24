import type { ReactNode } from "react";
import { EtiketSayfasi } from "@/components/UrunEtiketi";
import { YazdirButon } from "@/components/YazdirButon";
import { tarih } from "@/lib/bicim";
import { sayfadaki, sayfala, sayfaOlcusu, type EtiketUrun, type Sablon } from "@/lib/etiketHesap";

/** Etiket baskı sayfası (ürün ve araç): kağıt boyutu şablondan gelir. children üst çubukta görünür. */
export function EtiketBaski({ s, etiketler, bos = 0, firma, children }: { s: Sablon; etiketler: EtiketUrun[]; bos?: number; firma: string; children?: ReactNode }) {
  const sayfalar = sayfala(etiketler, sayfadaki(s), bos);
  const o = sayfaOlcusu(s);
  const [en, boy] = s.dondur ? [o.boy, o.en] : [o.en, o.boy];
  const bugun = tarih(new Date());
  const olcu = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
  return (
    <main className="min-h-screen bg-zinc-100 print:bg-white">
      <style>{`
@page { size: ${en}mm ${boy}mm; margin: 0 }
.etiket-sayfa { margin: 0 auto 12px; box-shadow: 0 1px 6px rgba(0,0,0,.2); break-after: page; break-inside: avoid; }
.etiket-sayfa:last-child { break-after: auto; }
.etiket-hucre { outline: 1px dashed #d4d4d8; }
@media print { .etiket-sayfa { margin: 0; box-shadow: none; } .etiket-hucre { outline: none; } }
`}</style>
      <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3 text-sm print:hidden">
        <b>{etiketler.length.toLocaleString("tr-TR")} etiket{sayfalar.length !== etiketler.length ? `, ${sayfalar.length} sayfa` : ""}</b>
        {children}
        <YazdirButon />
        <span className="text-xs text-zinc-500">Yazdırırken kağıt boyutu {olcu(en)}×{olcu(boy)} mm, ölçek %100, kenar boşluğu yok olmalı. Baskı kayıyorsa şablondaki kaydırmayı değiştirin.</span>
      </div>
      <div>
        {sayfalar.map((h, i) => <EtiketSayfasi key={i} s={s} hucreler={h} firma={firma} tarih={bugun} cerceve={s.kagit === "TABAKA"} />)}
      </div>
    </main>
  );
}

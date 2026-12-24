import { EtiketSayfasi } from "@/components/UrunEtiketi";
import { YazdirButon } from "@/components/YazdirButon";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { tarih } from "@/lib/bicim";
import { etiketSablonlari, etiketUrunleri } from "@/lib/etiket";
import { EN_COK_ETIKET, istekOku, sayfadaki, sayfala, sayfaOlcusu } from "@/lib/etiketHesap";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Ürün etiketi" };

/** Etiket baskısı: ?s=<şablon>&u=<ürün>:<adet>&bos=<ilk sayfada atlanacak hücre> */
export default async function UrunEtiketiYazdir({ searchParams }: { searchParams: Promise<{ s?: string; u?: string | string[]; bos?: string }> }) {
  await yetkiIste("stok.gor");
  const p = await searchParams;
  const istek = istekOku(p.u);
  const [sablonlar, urunler, firma] = await Promise.all([etiketSablonlari(), etiketUrunleri(istek.map((x) => x.id)), uygulamaAdi()]);
  const s = sablonlar.find((x) => x.id === Number(p.s)) ?? sablonlar[0];
  const adet = new Map(istek.map((x) => [x.id, x.adet]));
  const etiketler = urunler.flatMap((u) => Array<typeof u>(adet.get(u.id) ?? 1).fill(u)).slice(0, EN_COK_ETIKET);
  if (!s || !etiketler.length) return <main className="p-8 text-sm text-zinc-600">{s ? "Yazdırılacak ürün seçilmedi." : "Etiket şablonu tanımlı değil."}</main>;

  const sayfalar = sayfala(etiketler, sayfadaki(s), Math.floor(Number(p.bos)) || 0);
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
        <span className="text-zinc-600">{s.ad}</span>
        <YazdirButon />
        <span className="text-xs text-zinc-500">Yazdırırken kağıt boyutu {olcu(en)}×{olcu(boy)} mm, ölçek %100, kenar boşluğu yok olmalı. Baskı kayıyorsa şablondaki kaydırmayı değiştirin.</span>
      </div>
      <div>
        {sayfalar.map((h, i) => <EtiketSayfasi key={i} s={s} hucreler={h} firma={firma} tarih={bugun} cerceve={s.kagit === "TABAKA"} />)}
      </div>
    </main>
  );
}

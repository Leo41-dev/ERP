import { EtiketBaski } from "@/components/EtiketBaski";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { etiketSablonlari, etiketUrunleri } from "@/lib/etiket";
import { EN_COK_ETIKET, istekOku, sablonAdi } from "@/lib/etiketHesap";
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

  return <EtiketBaski s={s} etiketler={etiketler} bos={Math.floor(Number(p.bos)) || 0} firma={firma}><span className="text-zinc-600">{sablonAdi(s)}</span></EtiketBaski>;
}

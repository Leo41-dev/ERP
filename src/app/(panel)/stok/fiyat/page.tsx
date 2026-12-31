import Link from "next/link";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { Etiket, Girdi, Hucre, SayfaBaslik, Secim, Tablo } from "@/components/ui";
import { tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, type Suzgecler } from "@/lib/liste";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { urunFiltresi } from "@/lib/stokTanim";
import { fiyatUrunleri } from "@/lib/topluFiyat";
import { FiyatFormu, GeriAl } from "./FiyatFormu";

export const metadata = { title: "Toplu fiyat değiştir" };
const SINIR = 5000;

export default async function TopluFiyat({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.fiyat");
  const p = await searchParams;
  const maliyet = maliyetGorur(k);
  const giris = Number(p.giris) > 0 ? await db.stokGiris.findUnique({ where: { id: Number(p.giris) || -1 }, select: { id: true, girisNo: true, faturaNo: true } }) : null;
  const [urunler, gruplar, markalar, adet] = await Promise.all([
    fiyatUrunleri({ ...urunFiltresi(p), aktif: true, ...(giris ? { girisler: { some: { girisId: giris.id } } } : {}) }, maliyet, db, SINIR + 1),
    db.urunGrubu.findMany({ orderBy: { ad: "asc" } }),
    db.urunMarkasi.findMany({ orderBy: { ad: "asc" } }),
    db.topluFiyat.count(),
  ]);
  const d = dilimle(adet, p.sayfa);
  const gecmis = await db.topluFiyat.findMany({ orderBy: { id: "desc" }, skip: d.skip, take: d.take, omit: { satirlar: true } });
  return (
    <>
      <SayfaBaslik baslik="Toplu fiyat değiştir" aciklama="Önce ürünleri süzün, sonra değişikliği yazın. Yeni fiyatları listede görmeden hiçbir şey kaydedilmez." sag={<Link href="/stok" className="text-sm text-zinc-600 hover:underline">Stok listesi</Link>} />
      <SuzgecFormu yol="/stok/fiyat" p={p} suz={["q", "grup", "marka"]} koru={["giris"]}>
        <Girdi name="q" defaultValue={p.q} placeholder="Ad, kod, parça no, marka, raf" className="!w-auto min-w-64 flex-1" />
        <Secim name="grup" defaultValue={p.grup ?? ""} className="!w-48" aria-label="Grup"><option value="">Tüm gruplar</option>{gruplar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}</Secim>
        <Secim name="marka" defaultValue={p.marka ?? ""} className="!w-48" aria-label="Marka"><option value="">Tüm markalar</option>{markalar.map((g) => <option key={g.id} value={g.id}>{g.ad}</option>)}</Secim>
      </SuzgecFormu>
      {giris && <p className="mb-4 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">Yalnız {giris.faturaNo ? `${giris.faturaNo} numaralı alış faturasındaki` : `${giris.girisNo} numaralı stok girişindeki`} ürünler. <Link href="/stok/fiyat" className="underline">Bütün ürünler</Link></p>}
      {urunler.length > SINIR
        ? <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">Bir seferde en çok {SINIR.toLocaleString("tr-TR")} ürün değiştirilir. Grup ya da marka seçerek listeyi daraltın.</p>
        : <FiyatFormu key={JSON.stringify([p.q, p.grup, p.marka, giris?.id, gecmis[0]?.id, gecmis.filter((x) => x.iptalZamani).length])} urunler={urunler} maliyet={maliyet} />}
      {adet > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-semibold">Yapılan değişiklikler</h2>
          <ListeOzeti d={d} birim="değişiklik" />
          <Tablo basliklar={["Tarih", "Değişiklik", "Ürün", "Yapan", "Durum", ""]}>
            {gecmis.map((t) => (
              <tr key={t.id} className={t.iptalZamani ? "text-zinc-400" : ""}>
                <Hucre>{tarihSaat(t.tarih)}</Hucre>
                <Hucre>{t.aciklama}</Hucre>
                <Hucre>{t.adet}</Hucre>
                <Hucre>{t.kaydeden}</Hucre>
                <Hucre><Etiket renk={t.iptalZamani ? "gri" : "yesil"}>{t.iptalZamani ? `Geri alındı · ${t.iptalEden}` : "Uygulandı"}</Etiket></Hucre>
                <Hucre>{!t.iptalZamani && <GeriAl id={t.id} />}</Hucre>
              </tr>
            ))}
          </Tablo>
          <Sayfalar yol="/stok/fiyat" p={p} d={d} />
        </section>
      )}
    </>
  );
}

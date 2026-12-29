import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { depoSecimi } from "@/lib/depo";
import { yetkiVar } from "@/lib/yetki";
import { urunTanimlari } from "@/lib/stokTanim";
import { urunKaydet } from "../eylem";
import { UrunFormu } from "../UrunFormu";
import { urunFormDegerleri, URUN_FORM_ALANLARI } from "../formDegerleri";

export const metadata = { title: "Yeni ürün" };

export default async function YeniUrun({ searchParams }: { searchParams: Promise<{ ad?: string; barkod?: string; kopya?: string }> }) {
  const k = await yetkiIste("stok.kart");
  const maliyet = maliyetGorur(k);
  const p = await searchParams;
  // karttan kopyalama: stok kodu, barkod, fotoğraf ve miktar yeni üründe farklı olacağı için gelmez
  const kopyaId = Number(p.kopya);
  const kaynak = Number.isInteger(kopyaId) && kopyaId > 0 ? await db.urun.findUnique({ where: { id: kopyaId }, include: URUN_FORM_ALANLARI }) : null;
  const kopya = kaynak && kaynak.tur !== "ARAC" ? urunFormDegerleri(kaynak, maliyet) : null;
  const tanim = await urunTanimlari(db, kopya?.secili);
  return (
    <>
      <SayfaBaslik baslik="Yeni ürün kartı" aciklama={kaynak && kopya ? `${kaynak.kod} · ${kaynak.ad} kartından kopyalandı. Adı ve farklı olan alanları değiştirin.` : undefined} />
      <UrunFormu
        eylem={urunKaydet.bind(null, null)}
        yeni
        depolar={await depoSecimi(k)}
        {...tanim}
        yonetici={yetkiVar(k, "ayarlar")}
        {...kopya?.alanlar}
        // maliyeti göremeyen kâr oranıyla fiyat kuramaz; kopyada satış fiyatı elle girilmiş sayılır
        v={{ ...kopya?.v, ...(maliyet ? {} : { fiyatTipi: undefined }), kod: undefined, aktif: true, ad: p.ad ?? kopya?.v.ad, barkod: p.barkod }}
        maliyetGoster={maliyet}
      />
    </>
  );
}

import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { depoSecimi } from "@/lib/depo";
import { yetkiVar } from "@/lib/yetki";
import { urunTanimlari } from "@/lib/stokTanim";
import { urunKaydet } from "../eylem";
import { UrunFormu } from "../UrunFormu";
import { dovizAcik } from "@/lib/doviz";
import { urunTedarikcileri } from "@/lib/urunTedarikci";
import { tedarikciFormu, urunFormDegerleri, URUN_FORM_ALANLARI } from "../formDegerleri";

export const metadata = { title: "Yeni ürün" };

export default async function YeniUrun({ searchParams }: { searchParams: Promise<{ ad?: string; barkod?: string; kopya?: string; yerine?: string }> }) {
  const k = await yetkiIste("stok.kart");
  const maliyet = maliyetGorur(k);
  const p = await searchParams;
  // karttan kopyalama: stok kodu, barkod, fotoğraf ve miktar yeni üründe farklı olacağı için gelmez
  // yerine: eski kartın yerine geçecek parça. Kodlar da yenisinde farklıdır; aramada eski kod bağ üzerinden bulunur
  const kopyaId = Number(p.yerine ?? p.kopya);
  const kaynak = Number.isInteger(kopyaId) && kopyaId > 0 ? await db.urun.findUnique({ where: { id: kopyaId }, include: URUN_FORM_ALANLARI }) : null;
  const kopya = kaynak && kaynak.tur !== "ARAC" ? urunFormDegerleri(kaynak, maliyet) : null;
  const yerine = p.yerine && kaynak && kaynak.tur !== "ARAC" && kaynak.tur !== "HIZMET" ? { id: kaynak.id, kod: kaynak.kod, ad: kaynak.ad } : undefined;
  const [tanim, kaynakTedarikcileri, dovizli] = await Promise.all([urunTanimlari(db, kopya?.secili), kopya ? urunTedarikcileri(db, kopyaId, false) : [], dovizAcik()]);
  return (
    <>
      <SayfaBaslik baslik={yerine ? "Yerine geçen yeni parça" : "Yeni ürün kartı"} aciklama={yerine ? `${yerine.kod} · ${yerine.ad} kartının yerine geçecek. Yeni parça kodunu yazın; eski kodla aranınca bu kart çıkar, eldeki eski stok kendi kartında kalır.` : kaynak && kopya ? `${kaynak.kod} · ${kaynak.ad} kartından kopyalandı. Adı ve farklı olan alanları değiştirin.` : undefined} />
      <UrunFormu
        eylem={urunKaydet.bind(null, null)}
        yeni
        depolar={await depoSecimi(k)}
        {...tanim}
        yonetici={yetkiVar(k, "ayarlar")}
        {...kopya?.alanlar}
        // maliyeti göremeyen kâr oranıyla fiyat kuramaz; kopyada satış fiyatı elle girilmiş sayılır
        v={{ ...kopya?.v, ...(maliyet ? {} : { fiyatTipi: undefined }), kod: undefined, aktif: true, ad: p.ad ?? kopya?.v.ad, barkod: p.barkod, ...(yerine ? { ureticiKodu: undefined, esdegerKodlar: undefined } : {}) }}
        urunTedarikcileri={tedarikciFormu(kaynakTedarikcileri.map((x) => (yerine ? { ...x, kod: null } : x)))}
        dovizli={dovizli}
        yerine={yerine}
        maliyetGoster={maliyet}
      />
    </>
  );
}

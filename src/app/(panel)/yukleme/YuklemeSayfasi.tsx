import { SayfaBaslik } from "@/components/ui";
import { tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { kdvOranlari } from "@/lib/vergi";
import { yetkiVar } from "@/lib/yetki";
import { alanlari, type YuklemeTuru } from "@/lib/yukleme/alanlar";
import { YUKLEME_YETKISI, geriAlabilir } from "@/lib/yukleme/kaydet";
import { YuklemeEkrani } from "./YuklemeEkrani";

/** Ürün ve müşteri listelerindeki "Excel'den yükle" */
export async function YuklemeSayfasi({ tur }: { tur: YuklemeTuru }) {
  const k = await yetkiIste(YUKLEME_YETKISI[tur]);
  const [gecmis, kdv] = await Promise.all([db.topluYukleme.findMany({ where: { tur }, orderBy: { id: "desc" }, take: 10 }), kdvOranlari(db)]);
  return (
    <>
      <SayfaBaslik baslik={tur === "URUN" ? "Excel'den ürün yükle" : "Excel'den müşteri yükle"} />
      <YuklemeEkrani
        tur={tur}
        alanlar={alanlari(tur, yetkiVar(k, "maliyet")).map(({ a, ad, zorunlu }) => ({ a, ad, zorunlu }))}
        kdvOranlari={kdv}
        gecmis={gecmis.map((y) => ({ id: y.id, dosyaAdi: y.dosyaAdi, adet: y.adet, zaman: tarihSaat(y.zaman), kaydeden: y.kaydeden, geriAlma: y.geriAlma && tarihSaat(y.geriAlma), geriAlinabilir: geriAlabilir(k, y) }))}
      />
    </>
  );
}

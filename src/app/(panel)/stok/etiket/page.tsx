import { SayfaBaslik } from "@/components/ui";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { tarih } from "@/lib/bicim";
import { etiketSablonlari, etiketUrunleri } from "@/lib/etiket";
import { istekOku } from "@/lib/etiketHesap";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { EtiketBas } from "./EtiketBas";

export const metadata = { title: "Etiket bas" };

/** Ürün barkod etiketi: /stok/etiket?u=<ürün>:<adet>&u=<ürün>:<adet> (adet yazılmazsa 1) */
export default async function EtiketEkrani({ searchParams }: { searchParams: Promise<{ u?: string | string[] }> }) {
  const k = await yetkiIste("stok.gor");
  const istek = istekOku((await searchParams).u);
  const [sablonlar, urunler, firma] = await Promise.all([etiketSablonlari(), etiketUrunleri(istek.map((x) => x.id)), uygulamaAdi()]);
  const adet = new Map(istek.map((x) => [x.id, x.adet]));
  return (
    <>
      <SayfaBaslik baslik="Etiket bas" aciklama="Ürünleri ve adetlerini seçin, önizlemeyi görüp yazdırın." />
      <EtiketBas
        sablonlar={sablonlar}
        ilk={urunler.map((u) => ({ u, adet: adet.get(u.id) ?? 1 }))}
        firma={firma}
        tarih={tarih(new Date())}
        barkodVerebilir={yetkiVar(k, "stok.kart")}
        ayarYetkisi={yetkiVar(k, "ayarlar")}
      />
    </>
  );
}

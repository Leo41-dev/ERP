import { db } from "@/lib/db";
import { Kart } from "@/components/ui";
import { KOR_SAYIM } from "@/lib/malKabul";
import { kabulAyarKaydet } from "../../stok/kabul/eylem";
import { AyarFormu } from "../Formlar";
import { TanimKarti } from "../ortak";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Ayarlar · Stok" };

export default async function StokAyarlari() {
  await yetkiIste("ayarlar");
  const [gruplar, markalar, kor] = await Promise.all([
    db.urunGrubu.findMany({ orderBy: { ad: "asc" }, include: { _count: { select: { urunler: true } } } }),
    db.urunMarkasi.findMany({ orderBy: { ad: "asc" }, include: { _count: { select: { urunler: true } } } }),
    db.ayar.findUnique({ where: { anahtar: KOR_SAYIM } }),
  ]);
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Parça, aksesuar ve hizmet kartlarında seçilen tanımlar. Ad değişikliği bağlı bütün ürünlerde görünür; pasif kayıt yeni kartlarda çıkmaz.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <TanimKarti tur="urunGrubu" baslik="Ürün grupları" ipucu="Yeni grup (ör. FİLTRE)" liste={gruplar} />
        <TanimKarti tur="urunMarkasi" baslik="Ürün markaları" ipucu="Yeni marka (ör. MOTUL)" liste={markalar} />
        <Kart baslik="Mal kabul">
          <AyarFormu key={kor?.deger ?? ""} eylem={kabulAyarKaydet} buton="Kaydet">
            <label className="flex flex-1 items-start gap-2 text-sm"><input type="checkbox" name="korSayim" defaultChecked={kor?.deger === "1"} className="mt-1" /><span>Kör sayım: alış fiyatı görme yetkisi olmayan personel (varsayılan: depo) belgede yazan miktarı sayım bitene kadar görmez, gerçekten saymış olur</span></label>
          </AyarFormu>
        </Kart>
      </div>
    </>
  );
}

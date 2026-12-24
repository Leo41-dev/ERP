import { notFound } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { urunTanimlari } from "@/lib/stokTanim";
import { urunKaydet } from "../../eylem";
import { UrunFormu } from "../../UrunFormu";

export const metadata = { title: "Ürünü düzenle" };

const yaz = (v: unknown) => (v === null || v === undefined ? undefined : String(v).replace(".", ","));

export default async function UrunDuzenle({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.kart");
  const id = Number((await params).id);
  const u = Number.isInteger(id) ? await db.urun.findUnique({ where: { id }, include: { vergiler: true } }) : null;
  if (!u || u.tur === "ARAC") notFound();
  // formun verisi tarayıcıya gider: maliyeti göremeyene alış fiyatı, kâr oranı ve ortalama maliyet hiç gönderilmez
  const maliyet = maliyetGorur(k);
  const tanim = await urunTanimlari(db, { ...u, vergiIdler: u.vergiler.map((x) => x.vergiId) });
  return (
    <>
      <SayfaBaslik baslik={`${u.kod} · düzenle`} />
      <UrunFormu
        eylem={urunKaydet.bind(null, u.id)}
        {...tanim}
        yonetici={yetkiVar(k, "ayarlar")}
        seciliVergiler={u.vergiler.map((x) => ({ vergiId: x.vergiId, deger: Number(x.deger) }))}
        bazMaliyet={!maliyet || u.ortMaliyet === null ? null : Number(u.ortMaliyet)}
        maliyetGoster={maliyet}
        v={{
          ad: u.ad, tur: u.tur, kod: u.kod, barkod: u.barkod ?? undefined, grupId: u.grupId ? String(u.grupId) : undefined, markaId: u.markaId ? String(u.markaId) : undefined, birim: u.birim, raf: u.raf ?? undefined,
          kritikStok: yaz(u.kritikStok), satisFiyati: yaz(u.satisFiyati), kdvOrani: String(Number(u.kdvOrani)), otvOrani: String(Number(u.otvOrani)), fiyatTipi: u.fiyatTipi, karOrani: !maliyet || u.karOrani === null ? undefined : yaz(Math.round(Number(u.karOrani) * 10000) / 100), alisFiyati: maliyet ? yaz(u.alisFiyati) : undefined, not: u.not ?? undefined, aktif: u.aktif,
        }}
      />
    </>
  );
}

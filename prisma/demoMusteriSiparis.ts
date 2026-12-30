// Örnek müşteri siparişleri (`npm run demo:musterisiparis`): yalnızca hiç müşteri siparişi yokken çalışır.
// Biri gelmiş ve müşterisi aranacak, biri yolda, biri servisteki araç için ve siparişi verilecek. Stok ve cari değişmez.
import { Prisma, PrismaClient } from "@prisma/client";
import { stokAyir, talepleriSipariseBagla } from "../src/lib/musteriSiparis";

const db = new PrismaClient();
const dec = (n: number) => new Prisma.Decimal(n);
const gunOnce = (g: number) => new Date(Date.now() - g * 86_400_000);
const gun = (g: number) => new Date(`${gunOnce(g).toISOString().slice(0, 10)}T00:00:00.000Z`);

async function main() {
  if (await db.musteriSiparisi.count()) return console.log("Müşteri siparişi var, örnek eklenmedi.");
  const cariler = await db.cari.findMany({ where: { rol: "MUSTERI", telefon: { not: null }, tip: "BIREYSEL" }, orderBy: { id: "asc" }, take: 2 });
  const gozluk = await db.urun.findUnique({ where: { kod: "AK-00006" } });
  const servis = await db.servisKaydi.findFirst({ where: { durum: "PARCA_BEKLIYOR" }, orderBy: { id: "asc" } });
  if (cariler.length < 2 || !gozluk) return console.log("Örnek müşteri ya da ürün yok, müşteri siparişi eklenmedi.");
  await db.$transaction(async (tx) => {
    const ekle = (no: number, g: number, soz: number, cariId: number, satir: Prisma.MusteriSiparisSatiriUncheckedCreateWithoutSiparisInput, servisId?: number) =>
      tx.musteriSiparisi.create({ data: { belgeNo: `DEMO-MSP-${no}`, cariId, servisId, tarih: gun(g), sozTarihi: gun(soz), olusturan: "Demo", olusturma: gunOnce(g), satirlar: { create: satir } } });
    await ekle(1, 8, -1, cariler[0].id, { sira: 1, urunId: gozluk.id, ad: gozluk.ad, birim: gozluk.birim, miktar: dec(2), fiyat: gozluk.satisFiyati });
    await stokAyir(tx, gozluk.id, {});
    await ekle(2, 2, -7, cariler[1].id, { sira: 1, ad: "CFMOTO DEBRİYAJ BALATASI", birim: "Takım", miktar: dec(1), fiyat: dec(3600) });
    await talepleriSipariseBagla(tx);
    if (servis) await ekle(3, 1, -10, servis.cariId, { sira: 1, ad: "ARKA AMORTİSÖR SAĞ", birim: "Adet", miktar: dec(1), not: "Garanti kapsamında" }, servis.id);
  });
  console.log("Örnek müşteri siparişleri eklendi.");
}

main().finally(() => db.$disconnect());

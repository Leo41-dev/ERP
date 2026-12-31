// Örnek ikinci depo ve dolarla izlenen tedarikçi (`npm run demo:depo`, demoStok ve demoFinans'tan sonra): iki ayar açılır,
// şubeye transfer, dövizli alış ve kısmi ödeme yazılır. Yalnız tek depo varken çalışır; deneme ve demo veritabanı içindir.
// Kurlar uydurmadır.
import { Prisma, PrismaClient } from "@prisma/client";
import { dovizeCevir } from "../src/lib/doviz/hesap";
import { para } from "../src/lib/normalize";
import { stokHareketYaz } from "../src/lib/stok";

const db = new PrismaClient();
const dec = (n: number) => new Prisma.Decimal(n);
const gunOnce = (g: number) => new Date(Date.now() - g * 86_400_000);
const gun = (g: number) => new Date(new Date(Date.now() + 3 * 3_600_000 - g * 86_400_000).toISOString().slice(0, 10));
/** g gün önceki örnek dolar kuru */
const usdKur = (g: number) => para(44 - g * 0.05);

async function main() {
  const urunler = await db.urun.findMany({ where: { kod: { in: ["YP-00006", "YP-00012", "YP-00013"] } }, orderBy: { kod: "asc" } });
  if ((await db.depo.count()) !== 1 || urunler.length !== 3) return console.log("Örnek depo atlandı: birden fazla depo var ya da örnek ürünler yok.");
  await db.$transaction(async (tx) => {
    for (const anahtar of ["stok.cokluDepo", "doviz.cari"]) await tx.ayar.upsert({ where: { anahtar }, update: { deger: "1" }, create: { anahtar, deger: "1" } });
    const ana = await tx.depo.findFirstOrThrow(), sube = await tx.depo.create({ data: { ad: "Şube Depo", adres: "Örnek Mah. Deneme Sk. No:2 İzmit / Kocaeli" } });
    const [buji, on, arka] = urunler;

    // merkezden şubeye dört buji
    const tr = await tx.depoTransfer.create({ data: { belgeNo: "DEMO-TRF-1", tarih: gunOnce(4), kaynakId: ana.id, hedefId: sube.id, teslimEden: "Deniz Depocu", teslimAlan: "Şube görevlisi", kaydeden: "Demo", kalemler: { create: { sira: 1, urunId: buji.id, miktar: dec(4) } } } });
    const ortak = { urunId: buji.id, tur: "TRANSFER" as const, transferId: tr.id, tarih: gunOnce(4), aciklama: `Depo transferi ${tr.belgeNo}`, kaydeden: "Demo" };
    await stokHareketYaz(tx, { ...ortak, miktar: -4, depoId: ana.id });
    await stokHareketYaz(tx, { ...ortak, miktar: 4, depoId: sube.id });

    for (let g = 30; g >= 0; g--) for (const [paraBirimi, kur] of [["USD", usdKur(g)], ["EUR", para(usdKur(g) * 1.16)]] as const) {
      await tx.dovizKuru.upsert({ where: { paraBirimi_tarih: { paraBirimi, tarih: gun(g) } }, update: {}, create: { paraBirimi, tarih: gun(g), kur: dec(kur), kaynak: "ELLE", kaydeden: "Demo" } });
    }
    // şubeye giren dolarlı alış, bir kısmı daha yüksek kurla ödenmiş: cari kartında yazılacak kur farkı görünür
    const ted = await tx.cari.create({ data: { unvan: "ÖRNEK LASTİK İTHALAT A.Ş.", tip: "KURUMSAL", rol: "TEDARIKCI", dovizBirimi: "USD", not: "Demo verisi" } });
    const satirlar = [{ urun: on, miktar: 6, fiyat: 3900 }, { urun: arka, miktar: 6, fiyat: 4200 }];
    const ara = satirlar.reduce((t, x) => t + x.miktar * x.fiyat, 0), toplam = para(ara * 1.2), alisKuru = usdKur(18);
    const g = await tx.stokGiris.create({ data: { tedarikciId: ted.id, faturaNo: "ORN2026000000088", tarih: gunOnce(18), araToplam: dec(ara), kdvToplam: dec(para(ara * 0.2)), genelToplam: dec(toplam), kaynak: "ELLE", kaydeden: "Demo", not: "Demo verisi" } });
    await tx.cariHareket.create({ data: { cariId: ted.id, tarih: gunOnce(18), alacak: dec(toplam), aciklama: `Alış faturası ${g.faturaNo}`, stokGirisId: g.id, doviz: "USD", kur: dec(alisKuru), dovizAlacak: dec(dovizeCevir(toplam, alisKuru)) } });
    for (const [i, x] of satirlar.entries()) {
      await tx.stokGirisKalemi.create({ data: { girisId: g.id, sira: i + 1, urunId: x.urun.id, miktar: dec(x.miktar), birimFiyat: dec(x.fiyat), kdvOrani: dec(0.2), tutar: dec(x.miktar * x.fiyat) } });
      await stokHareketYaz(tx, { urunId: x.urun.id, tur: "ALIS", miktar: x.miktar, birimMaliyet: x.fiyat, tarih: gunOnce(18), stokGirisId: g.id, kaydeden: "Demo", depoId: sube.id });
    }
    // aynı lastiği TL ile veren ikinci firma: karşılaştırmada dolar fiyatı günün kuruyla çevrilir
    const yerli = await tx.cari.findFirst({ where: { unvan: "ÖRNEK MOTOR PARÇA TİC. LTD. ŞTİ." }, select: { id: true } });
    for (const [x, tlFiyat] of [[on, 4150], [arka, 4390]] as const) {
      await tx.urunTedarikci.create({ data: { urunId: x.id, tedarikciId: ted.id, kod: x === on ? "MX-26912" : "MX-261112" } });
      if (yerli) await tx.urunTedarikci.create({ data: { urunId: x.id, tedarikciId: yerli.id, fiyat: dec(tlFiyat), fiyatZamani: gunOnce(1) } });
      await tx.urun.update({ where: { id: x.id }, data: { tedarikciId: ted.id, tedarikciKodu: x === on ? "MX-26912" : "MX-261112", kodArama: x === on ? "MX26912" : "MX261112" } });
    }
    const hesap = await tx.finansHesabi.create({ data: { ad: "ZİRAAT BANKASI USD", tur: "BANKA", banka: "Ziraat Bankası", sube: "Kartepe", paraBirimi: "USD", acilisBakiye: dec(5_000), acilisTarihi: gun(60) } });
    const odenen = 500, kur = usdKur(3), belgeNo = "DEMO-TDY-USD-1";
    const h = await tx.hesapHareketi.create({ data: { hesapId: hesap.id, tarih: gunOnce(3), cikis: dec(odenen), aciklama: `Tedarikçi ödemesi · ${ted.unvan}`, belgeNo, cariId: ted.id, kaynak: "MANUEL", kaydeden: "Demo" } });
    await tx.cariHareket.create({ data: { cariId: ted.id, tarih: gunOnce(3), borc: dec(para(odenen * kur)), aciklama: `Hesaptan ödeme (${hesap.ad})`, hesapHareketiId: h.id, doviz: "USD", kur: dec(kur), dovizBorc: dec(odenen) } });
  }, { timeout: 60_000 });
  console.log("Örnek ikinci depo ve dolarlı tedarikçi eklendi.");
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());

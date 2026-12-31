// Örnek parça/aksesuar stoğu (`npm run demo:stok`): yalnızca hiç ürün kartı yokken çalışır.
// Demo veritabanının stok ekranları boş görünmesin diye; gerçek kurulumda kullanılmaz.
import { Prisma, PrismaClient, type UrunTur } from "@prisma/client";
import { kodAramaMetni } from "../src/lib/urunDetay";
import { yerineGecir } from "../src/lib/parcaDegisimi";
import { stokHareketYaz } from "../src/lib/stok";

const dec = (n: number) => new Prisma.Decimal(n);
const gunOnce = (g: number) => new Date(Date.now() - g * 86_400_000);
/** Yalnız gün tutan alanlar için (Türkiye günü); eksi sayı ileri tarih */
const gun = (g: number) => new Date(new Date(Date.now() + 3 * 3_600_000 - g * 86_400_000).toISOString().slice(0, 10));

// kod, ad, tür, grup, birim, raf, kritik, alış (KDV hariç), satış (KDV dahil), açılış, gelen, çıkan
const URUNLER: [string, string, UrunTur, string, string, string, number | null, number, number, number, number, number][] = [
  ["YP-00001", "MOTUL 7100 4T 10W40 1 LT", "YEDEK_PARCA", "YAĞ", "Adet", "A1", 24, 420, 690, 30, 48, 51],
  ["YP-00002", "MOTUL 7100 4T 10W50 4 LT", "YEDEK_PARCA", "YAĞ", "Adet", "A1", 6, 1550, 2450, 4, 12, 12],
  ["YP-00003", "CFMOTO YAĞ FİLTRESİ 0800-011300", "YEDEK_PARCA", "FİLTRE", "Adet", "B2", 10, 145, 320, 12, 20, 25],
  ["YP-00004", "BRP CAN-AM YAĞ FİLTRESİ 420956123", "YEDEK_PARCA", "FİLTRE", "Adet", "B2", 8, 360, 650, 6, 10, 9],
  ["YP-00005", "CFMOTO HAVA FİLTRESİ CFORCE 625", "YEDEK_PARCA", "FİLTRE", "Adet", "B3", 4, 520, 980, 3, 6, 6],
  ["YP-00006", "NGK BUJİ DCPR8E", "YEDEK_PARCA", "ATEŞLEME", "Adet", "B4", 12, 165, 340, 20, 0, 14],
  ["YP-00007", "ÖN FREN BALATASI CFORCE 450/625", "YEDEK_PARCA", "FREN", "Takım", "C1", 4, 690, 1250, 6, 4, 7],
  ["YP-00008", "ARKA FREN BALATASI CFORCE 450/625", "YEDEK_PARCA", "FREN", "Takım", "C1", 4, 640, 1150, 5, 0, 2],
  ["YP-00009", "CAN-AM V KAYIŞI 422280652", "YEDEK_PARCA", "AKTARMA", "Adet", "C3", 2, 4100, 6900, 3, 0, 2],
  ["YP-00010", "CFMOTO V KAYIŞI 0180-055000", "YEDEK_PARCA", "AKTARMA", "Adet", "C3", 2, 2650, 4500, 2, 2, 3],
  ["YP-00011", "YUASA YTX20L-BS AKÜ", "YEDEK_PARCA", "ELEKTRİK", "Adet", "D1", 3, 3200, 5200, 4, 3, 5],
  ["YP-00012", "MAXXIS BIGHORN 26X9-12 ÖN LASTİK", "YEDEK_PARCA", "LASTİK", "Adet", "E1", 4, 3900, 6400, 8, 0, 3],
  ["YP-00013", "MAXXIS BIGHORN 26X11-12 ARKA LASTİK", "YEDEK_PARCA", "LASTİK", "Adet", "E1", 4, 4200, 6900, 8, 0, 5],
  ["AK-00001", "WARN VRX 25 VİNÇ", "AKSESUAR", "VİNÇ", "Adet", "F1", 1, 14500, 23900, 2, 2, 2],
  ["AK-00002", "KAR KÜREĞİ SETİ 152 CM", "AKSESUAR", "KAR EKİPMANI", "Takım", "F2", 1, 16800, 27500, 1, 3, 1],
  ["AK-00003", "ARKA ÇANTA 124 LT", "AKSESUAR", "ÇANTA", "Adet", "F3", 2, 4300, 7400, 3, 2, 3],
  ["AK-00004", "KASK MX SİYAH L", "AKSESUAR", "EKİPMAN", "Adet", "G1", 2, 2400, 4200, 5, 0, 3],
  ["AK-00005", "KASK MX SİYAH M", "AKSESUAR", "EKİPMAN", "Adet", "G1", 2, 2400, 4200, 4, 0, 1],
  ["AK-00006", "MX GÖZLÜK ŞEFFAF CAM", "AKSESUAR", "EKİPMAN", "Adet", "G2", 3, 650, 1250, 10, 0, 6],
  ["AK-00007", "MX ELDİVEN L", "AKSESUAR", "EKİPMAN", "Çift", "G2", 4, 480, 950, 12, 0, 9],
  ["AK-00008", "EL KORUMA (HANDGUARD) SETİ", "AKSESUAR", "KORUMA", "Takım", "F4", 2, 1650, 2950, 4, 0, 2],
  ["AK-00009", "LED SİS FARI SETİ", "AKSESUAR", "AYDINLATMA", "Takım", "F4", 2, 1900, 3400, 2, 2, 4],
  ["DG-00001", "ZİNCİR VE GRES SPREYİ 400 ML", "DIGER", "SARF", "Adet", "A2", 10, 210, 420, 24, 0, 18],
  ["DG-00002", "RADYATÖR SUYU (ANTİFRİZ) 3 LT", "DIGER", "SARF", "Adet", "A2", 6, 280, 520, 10, 12, 18],
];
// ürün koduna göre marka
const MARKA: Record<string, string> = {
  "YP-00001": "MOTUL", "YP-00002": "MOTUL", "YP-00003": "CFMOTO", "YP-00004": "BRP", "YP-00005": "CFMOTO", "YP-00006": "NGK", "YP-00007": "CFMOTO", "YP-00008": "CFMOTO",
  "YP-00009": "BRP", "YP-00010": "CFMOTO", "YP-00011": "YUASA", "YP-00012": "MAXXIS", "YP-00013": "MAXXIS", "AK-00001": "WARN", "DG-00001": "MOTUL",
};
const HIZMETLER: [string, string, number][] = [["HZ-00001", "PERİYODİK BAKIM İŞÇİLİĞİ", 3500], ["HZ-00002", "LASTİK MONTAJ VE BALANS (4 TEKER)", 1200], ["HZ-00003", "AKSESUAR MONTAJ İŞÇİLİĞİ (SAAT)", 900]];

/** Kısmen gelmiş ve yolda olan sipariş, teslimi yapılmış mal kabul, kapanmış sayım, tedarikçiye iade */
async function satinalmaOrnekleri(tx: Prisma.TransactionClient, tedarikciId: number, girisId: number) {
  const urunler = await tx.urun.findMany({ select: { id: true, kod: true, ad: true, birim: true, alisFiyati: true, miktar: true } });
  const urun = (kod: string) => urunler.find((x) => x.kod === kod)!;
  const satir = (kod: string, miktar: number, i: number) => { const u = urun(kod); return { sira: i + 1, urunId: u.id, ad: u.ad, birim: u.birim, miktar: dec(miktar), birimFiyat: u.alisFiyati }; };

  // kalanı gecikmiş sipariş: bir ürün tam, biri eksik, biri hasarlı geldi
  const siparis = await tx.satinalmaSiparisi.create({
    data: { belgeNo: "DEMO-SIP-1", tedarikciId, tarih: gun(12), beklenenTarih: gun(5), not: "Kargo ile, öğleden önce teslim.", olusturan: "Demo", olusturma: gunOnce(12), satirlar: { create: ([["YP-00006", 24], ["AK-00009", 4], ["DG-00002", 12]] as const).map(([k, m], i) => satir(k, m, i)) } },
    include: { satirlar: { orderBy: { sira: "asc" } } },
  });
  const gelen = [[24, 0], [2, 0], [12, 1]];
  const kabul = await tx.malKabul.create({
    data: {
      belgeNo: "DEMO-MKB-1", durum: "TAMAMLANDI", tedarikciId, tarih: gun(4), irsaliyeNo: "IRS2026000000118", teslimEden: "Kargo", acan: "Demo", olusturma: gunOnce(4), tamamlayan: "Demo", tamamlanma: gunOnce(4), siparisId: siparis.id,
      satirlar: { create: siparis.satirlar.map((x, i) => ({ sira: x.sira, urunId: x.urunId, belgeAdi: x.ad, birim: x.birim, beklenen: x.miktar, gelen: dec(gelen[i][0]), hasarli: dec(gelen[i][1]), birimFiyat: x.birimFiyat, kdvOrani: x.kdvOrani, siparisSatiriId: x.id, not: gelen[i][1] ? "Bidonun kapağı kırık" : null })) },
    },
  });
  for (const [i, x] of siparis.satirlar.entries()) await stokHareketYaz(tx, { urunId: x.urunId!, tur: "ALIS", miktar: gelen[i][0] - gelen[i][1], birimMaliyet: Number(x.birimFiyat), tarih: gunOnce(4), malKabulId: kabul.id, aciklama: `Mal kabul ${kabul.belgeNo} · irsaliye ${kabul.irsaliyeNo}`, kaydeden: "Demo" });

  await tx.satinalmaSiparisi.create({
    data: { belgeNo: "DEMO-SIP-2", tedarikciId, tarih: gun(1), beklenenTarih: gun(-6), olusturan: "Demo", olusturma: gunOnce(1), satirlar: { create: [satir("YP-00002", 12, 0), satir("YP-00011", 4, 1), { sira: 3, ad: "CFMOTO DEBRİYAJ BALATASI", birim: "Takım", miktar: dec(2), not: "İlk kez alınıyor, fiyat sorulacak" }] } },
  });

  const sayilan: [string, number][] = [["DG-00001", -1], ["AK-00006", 1], ["AK-00007", 0], ["YP-00001", 0]];
  const sayim = await tx.sayim.create({ data: { aciklama: "Aylık raf sayımı", durum: "KAPALI", baslangic: gunOnce(3), kapanis: gunOnce(3), kapatan: "Demo", kaydeden: "Demo" } });
  for (const [kod, fark] of sayilan) {
    const { id, miktar } = await tx.urun.findUniqueOrThrow({ where: { kod }, select: { id: true, miktar: true } });
    await tx.sayimSatiri.create({ data: { sayimId: sayim.id, urunId: id, sistem: miktar, sayilan: miktar.plus(fark) } });
    if (fark) await stokHareketYaz(tx, { urunId: id, tur: "SAYIM", miktar: fark, sayimId: sayim.id, tarih: gunOnce(3), aciklama: `Sayım ${sayim.sayimNo}: ${sayim.aciklama}`, kaydeden: "Demo" });
  }

  const kalem = await tx.stokGirisKalemi.findFirstOrThrow({ where: { girisId, urun: { kod: "YP-00001" } } });
  const adet = 2, ara = adet * Number(kalem.birimFiyat);
  const iade = await tx.alisIade.create({ data: { belgeNo: "DEMO-AIA-1", stokGirisId: girisId, tarih: gun(2), neden: "Ambalajı açılmış geldi", araToplam: dec(ara), kdvToplam: dec(ara * 0.2), genelToplam: dec(ara * 1.2), kaydeden: "Demo", kalemler: { create: { girisKalemiId: kalem.id, stoktan: dec(adet), tutar: dec(ara) } } } });
  await stokHareketYaz(tx, { urunId: kalem.urunId, tur: "ALIS_IADE", miktar: -adet, birimMaliyet: Number(kalem.birimFiyat), alisIadeId: iade.id, tarih: gunOnce(2), aciklama: `Tedarikçiye iade ${iade.belgeNo}`, kaydeden: "Demo" });
  await tx.cariHareket.create({ data: { cariId: tedarikciId, tarih: gunOnce(2), borc: dec(ara * 1.2), aciklama: `Alış iadesi ${iade.belgeNo}`, alisIadeId: iade.id } });
}

/** Aynı parçayı veren ikinci firma (elle yazılmış teklif fiyatları) ve kodu değişen kayışın yerine geçen kart */
async function tedarikciOrnekleri(tx: Prisma.TransactionClient, tedarikciId: number, alinanlar: number[]) {
  await tx.urunTedarikci.createMany({ data: alinanlar.map((urunId) => ({ urunId, tedarikciId })) });
  await tx.urun.updateMany({ where: { id: { in: alinanlar } }, data: { tedarikciId } });
  const ikinci = await tx.cari.create({ data: { unvan: "ÖRNEK YAĞ VE FİLTRE DAĞITIM A.Ş.", tip: "KURUMSAL", rol: "TEDARIKCI", not: "Demo verisi" } });
  for (const [kod, fiyat, firmaKodu] of [["YP-00001", 398, "MT-104091"], ["YP-00002", 1590, "MT-104092"], ["YP-00003", 132.5, "CF-0113"], ["YP-00004", 372, "BR-6123"], ["DG-00002", 265, "AF-3"]] as const) {
    const u = await tx.urun.findUniqueOrThrow({ where: { kod }, select: { id: true } });
    await tx.urunTedarikci.create({ data: { urunId: u.id, tedarikciId: ikinci.id, kod: firmaKodu, fiyat: dec(fiyat), fiyatZamani: gunOnce(6) } });
    await tx.urun.update({ where: { id: u.id }, data: { kodArama: kodAramaMetni([firmaKodu]) } });
  }
  const { id: eskiId, grupId, markaId } = await tx.urun.findUniqueOrThrow({ where: { kod: "YP-00010" } });
  const yeni = await tx.urun.create({ data: { kod: "YP-00014", ad: "CFMOTO V KAYIŞI 0180-055000-A", tur: "YEDEK_PARCA", grupId, markaId, birim: "Adet", raf: "C3", kritikStok: dec(2), alisFiyati: dec(2780), satisFiyati: dec(4700), kdvDahil: true, kdvOrani: dec(0.2), tedarikciId, tedarikciler: { create: { tedarikciId, fiyat: dec(2780), fiyatZamani: gunOnce(2) } } } });
  await yerineGecir(tx, eskiId, yeni.id);
}

/** Aynı faturayla alınan iki araçtan biri tedarikçiye iade edilmiş */
async function aracIadeOrnegi(tx: Prisma.TransactionClient) {
  const [modeller, konum] = await Promise.all([tx.aracModeli.findMany({ orderBy: { id: "asc" }, take: 1 }), tx.konum.findFirst({ orderBy: { id: "asc" } })]);
  const ted = await tx.cari.create({ data: { unvan: "ÖRNEK ATV İTHALAT A.Ş.", tip: "KURUMSAL", rol: "TEDARIKCI", not: "Demo verisi" } });
  const faturaNo = "ORN2026000000077", tutar = 360_000, oranlar = { kdvOrani: dec(0.2), otvOrani: dec(0.25) };
  const fatura = await tx.aracAlisFaturasi.create({ data: { tedarikciId: ted.id, faturaNo, tarih: gun(10), kaydeden: "Demo" } });
  const araclar: { id: number; sase: string }[] = [];
  for (const [sase, renk] of [["LCEDEMO200001", "SİYAH"], ["LCEDEMO200002", "YEŞİL"]]) {
    const a = await tx.arac.create({
      data: { sase, renk, motorNo: `DM${sase.slice(-6)}`, modelId: modeller[0]?.id, konumId: konum?.id, yil: gun(0).getUTCFullYear(), gelisTarihi: gun(10), tedarikciId: ted.id, alisFaturaNo: faturaNo, alisSekli: "FATURA", satisFiyati: dec(465_000), ...oranlar, alisKalemi: { create: { faturaId: fatura.id, sase, tutar: dec(tutar), ...oranlar } }, maliyetler: { create: [{ tur: "ALIS", tutar: dec(240_000) }, { tur: "OTV", tutar: dec(60_000) }] } },
    });
    araclar.push(a);
  }
  await tx.cariHareket.create({ data: { cariId: ted.id, tarih: gun(10), alacak: dec(tutar * araclar.length), aciklama: `Araç alış faturası ${faturaNo} · ${araclar.length} araç`, aracAlisId: fatura.id } });
  const x = araclar[1];
  const iade = await tx.aracAlisIade.create({ data: { belgeNo: "DEMO-AIA-2", tedarikciId: ted.id, faturaId: fatura.id, alisFaturaNo: faturaNo, tarih: gun(3), neden: "Nakliyede hasar görmüş", genelToplam: dec(tutar), kaydeden: "Demo", kalemler: { create: { aracId: x.id, sase: x.sase, tutar: dec(tutar), ...oranlar } } } });
  await tx.arac.update({ where: { id: x.id }, data: { durum: "IADE" } });
  await tx.cariHareket.create({ data: { cariId: ted.id, tarih: gun(3), borc: dec(tutar), aciklama: `Araç iadesi ${iade.belgeNo} · ${x.sase}`, aracAlisIadeId: iade.id } });
}

/** Biri satıştan hazırlanmış, biri faturası beklenen iki sevk irsaliyesi */
async function irsaliyeOrnekleri(tx: Prisma.TransactionClient) {
  const [satis, urun] = await Promise.all([
    tx.satis.findFirst({ where: { tur: "ARAC", durum: "FATURALANDI" }, orderBy: { tarih: "desc" }, include: { kalemler: { where: { aracId: { not: null } }, include: { arac: { select: { sase: true } } } } } }),
    tx.urun.findFirst({ where: { kod: "YP-00003" }, select: { id: true, ad: true, birim: true } }),
  ]);
  if (!satis || !urun) return;
  const ortak = { teslimAdresi: "ÖRNEK MAH. DENEME SK. NO:1", teslimIl: "KOCAELİ", teslimIlce: "İZMİT", teslimPosta: "41100", plaka: "41ORN41", soforAd: "ÖRNEK ŞOFÖR", hazirlayan: "Demo" };
  await tx.irsaliye.create({ data: { ...ortak, belgeNo: "DEMO-IRS-1", tur: "SATIS", cariId: satis.cariId, firmaId: satis.firmaId, satisId: satis.id, satistan: true, duzenleme: satis.tarih, sevk: satis.tarih, kalemler: { create: satis.kalemler.map((x, i) => ({ sira: i + 1, aracId: x.aracId, satisKalemiId: x.id, aciklama: `${x.aciklama} ŞASE ${x.arac!.sase}`, miktar: x.miktar })) } } });
  const i = await tx.irsaliye.create({ data: { ...ortak, belgeNo: "DEMO-IRS-2", tur: "SATIS", cariId: satis.cariId, firmaId: satis.firmaId, stokDusen: true, duzenleme: gunOnce(2), sevk: gunOnce(2), kalemler: { create: { sira: 1, urunId: urun.id, aciklama: urun.ad, miktar: 2, birim: urun.birim } } } });
  await stokHareketYaz(tx, { urunId: urun.id, tur: "IRSALIYE", miktar: -2, irsaliyeId: i.id, tarih: gunOnce(2), aciklama: "Faturası kesilmemiş sevk", kaydeden: "Demo" });
}

async function main() {
  const db = new PrismaClient();
  try {
    if ((await db.urun.count()) > 0) return console.log("Örnek stok atlandı: ürün kartları zaten var.");
    await db.$transaction(async (tx) => {
      const ted = await tx.cari.create({ data: { unvan: "ÖRNEK MOTOR PARÇA TİC. LTD. ŞTİ.", tip: "KURUMSAL", rol: "TEDARIKCI", not: "Demo verisi" } });
      const grupId = new Map<string, number>(), markaId = new Map<string, number>();
      for (const ad of new Set([...URUNLER.map((u) => u[3]), "SERVİS"])) grupId.set(ad, (await tx.urunGrubu.upsert({ where: { ad }, update: {}, create: { ad } })).id);
      for (const ad of new Set(Object.values(MARKA))) markaId.set(ad, (await tx.urunMarkasi.upsert({ where: { ad }, update: {}, create: { ad } })).id);
      const gelenler: { urunId: number; miktar: number; fiyat: number }[] = [];
      const cikanlar: { urunId: number; miktar: number }[] = [];
      for (const [i, [kod, ad, tur, grup, birim, raf, kritik, alis, satis, acilis, gelen, cikan]] of URUNLER.entries()) {
        const u = await tx.urun.create({
          data: { kod, ad, tur, grupId: grupId.get(grup), markaId: MARKA[kod] ? markaId.get(MARKA[kod]) : undefined, birim, raf, kritikStok: kritik === null ? null : dec(kritik), alisFiyati: dec(alis), satisFiyati: dec(satis), kdvDahil: true, kdvOrani: dec(0.2), barkod: `2000000${String(i + 1).padStart(5, "0")}` },
        });
        await stokHareketYaz(tx, { urunId: u.id, tur: "ACILIS", miktar: acilis, birimMaliyet: alis * 0.95, tarih: gunOnce(60), aciklama: "Açılış stoğu", kaydeden: "Demo" });
        if (gelen) gelenler.push({ urunId: u.id, miktar: gelen, fiyat: alis });
        if (cikan) cikanlar.push({ urunId: u.id, miktar: cikan });
      }
      const ara = gelenler.reduce((t, x) => t + x.miktar * x.fiyat, 0);
      const g = await tx.stokGiris.create({
        data: { tedarikciId: ted.id, faturaNo: "ORN2026000000042", tarih: gunOnce(20), araToplam: dec(ara), kdvToplam: dec(ara * 0.2), genelToplam: dec(ara * 1.2), kaynak: "ELLE", kaydeden: "Demo", not: "Demo verisi" },
      });
      await tx.cariHareket.create({ data: { cariId: ted.id, tarih: gunOnce(20), alacak: dec(ara * 1.2), aciklama: `Alış faturası ${g.faturaNo}`, stokGirisId: g.id } });
      for (const [i, x] of gelenler.entries()) {
        await tx.stokGirisKalemi.create({ data: { girisId: g.id, sira: i + 1, urunId: x.urunId, miktar: dec(x.miktar), birimFiyat: dec(x.fiyat), kdvOrani: dec(0.2), tutar: dec(x.miktar * x.fiyat) } });
        await stokHareketYaz(tx, { urunId: x.urunId, tur: "ALIS", miktar: x.miktar, birimMaliyet: x.fiyat, tarih: gunOnce(20), stokGirisId: g.id, kaydeden: "Demo" });
      }
      // geçmiş satışlar ve servis kullanımı tek bir çıkışla özetlenir; hareket dökümü dolu görünsün diye
      for (const x of cikanlar) await stokHareketYaz(tx, { urunId: x.urunId, tur: "CIKIS", miktar: -x.miktar, tarih: gunOnce(5), aciklama: "Demo: önceki satışlar ve servis kullanımı", kaydeden: "Demo" });
      for (const [kod, ad, fiyat] of HIZMETLER) await tx.urun.create({ data: { kod, ad, tur: "HIZMET", grupId: grupId.get("SERVİS"), birim: "Adet", satisFiyati: dec(fiyat), kdvDahil: true, kdvOrani: dec(0.2) } });
      await satinalmaOrnekleri(tx, ted.id, g.id);
      await tedarikciOrnekleri(tx, ted.id, gelenler.map((x) => x.urunId));
      await aracIadeOrnegi(tx);
      await irsaliyeOrnekleri(tx);
    }, { timeout: 60_000 });
    console.log(`Örnek stok yüklendi (${URUNLER.length} ürün, ${HIZMETLER.length} hizmet).`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });

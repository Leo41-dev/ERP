// Örnek kasa / banka hesapları (`npm run demo:finans`): yalnızca hiç hesap yokken çalışır.
// Mevcut tahsilat ve iade ödemeleri varsayılan hesaplara işlenir, birkaç örnek masraf ve virman eklenir.
// Demo veritabanı içindir; gerçek kurulumda hesaplar Kasa ve Banka sayfalarından açılır.
import { Prisma, PrismaClient, type OdemeYontem } from "@prisma/client";

const db = new PrismaClient();
const dec = (n: number) => new Prisma.Decimal(n);
const gunOnce = (g: number) => new Date(Date.now() - g * 86_400_000);

async function main() {
  if (await db.finansHesabi.count()) return console.log("Hesap var, örnek finans verisi eklenmedi.");
  const acilisTarihi = gunOnce(120);
  const kasa = await db.finansHesabi.create({ data: { ad: "MERKEZ KASA", tur: "KASA", acilisBakiye: dec(25_000), acilisTarihi } });
  const banka = await db.finansHesabi.create({ data: { ad: "ZİRAAT BANKASI TL", tur: "BANKA", banka: "Ziraat Bankası", sube: "Kartepe", iban: "TR000001000000000000000001", acilisBakiye: dec(350_000), acilisTarihi } });
  const pos = await db.finansHesabi.create({ data: { ad: "ZİRAAT POS", tur: "POS", banka: "Ziraat Bankası", acilisTarihi } });
  const varsayilan: Partial<Record<OdemeYontem, number>> = { NAKIT: kasa.id, KART: pos.id, HAVALE: banka.id, CEK: banka.id, SENET: kasa.id };
  for (const [y, id] of Object.entries(varsayilan)) {
    await db.odemeTanimi.updateMany({ where: { tur: y as OdemeYontem }, data: { hesapId: id } });
  }
  // mevcut tahsilatlar: senet/çek yalnızca tahsil edildiyse
  const tahsilatlar = await db.tahsilat.findMany({ where: { hesapId: null }, include: { cari: { select: { unvan: true } }, satis: { select: { formNo: true, durum: true } } } });
  for (const t of tahsilatlar) {
    const portfoy = t.yontem === "SENET" || t.yontem === "CEK";
    if (portfoy && !t.tahsilTarihi) continue;
    const hesapId = varsayilan[t.yontem];
    if (!hesapId) continue;
    const iptal = t.iptalZamani ?? (t.satis?.durum === "IPTAL" ? new Date() : null);
    await db.tahsilat.update({ where: { id: t.id }, data: { hesapId } });
    await db.hesapHareketi.create({
      data: {
        hesapId, tarih: portfoy ? t.tahsilTarihi! : t.tarih, giris: t.tutar, cariId: t.cariId, tahsilatId: t.id, kaynak: "TAHSILAT", kaydeden: t.kaydeden,
        aciklama: `Tahsilat${t.satis ? `, satış ${t.satis.formNo}` : ""} · ${t.cari.unvan}`,
        ...(iptal ? { iptalZamani: iptal, iptalNedeni: t.iptalNedeni ?? "Satış iptali" } : {}),
      },
    });
  }
  const geriOdemeler = await db.geriOdeme.findMany({ where: { hesapId: null }, include: { iade: { include: { satis: { select: { cariId: true, formNo: true } } } } } });
  for (const g of geriOdemeler) {
    const hesapId = varsayilan[g.yontem];
    if (!hesapId) continue;
    await db.geriOdeme.update({ where: { id: g.id }, data: { hesapId } });
    await db.hesapHareketi.create({ data: { hesapId, tarih: g.iade.tarih, cikis: g.tutar, cariId: g.iade.satis.cariId, geriOdemeId: g.id, kaynak: "GERI_ODEME", aciklama: `İade ödemesi ${g.iade.iadeNo}, satış ${g.iade.satis.formNo}` } });
  }
  // POS'ta biriken kart tahsilatları bankaya geçer (virman) ve komisyon kesilir
  const posToplam = (await db.hesapHareketi.aggregate({ where: { hesapId: pos.id, iptalZamani: null }, _sum: { giris: true } }))._sum.giris;
  const kat = async (ad: string) => (await db.finansKategori.findFirst({ where: { ad } }))?.id ?? null;
  if (posToplam && Number(posToplam) > 0) {
    const tutar = Math.round(Number(posToplam) * 0.6);
    const ortak = { tarih: gunOnce(3), aciklama: "POS blokesi çözüldü", virmanNo: "demo-pos-1", kaynak: "VIRMAN" as const, kaydeden: "Demo" };
    await db.hesapHareketi.create({ data: { ...ortak, hesapId: pos.id, cikis: dec(tutar) } });
    await db.hesapHareketi.create({ data: { ...ortak, hesapId: banka.id, giris: dec(tutar) } });
    await db.hesapHareketi.create({ data: { hesapId: pos.id, tarih: gunOnce(3), cikis: dec(Math.round(tutar * 0.019)), aciklama: "POS komisyonu", kategoriId: await kat("Banka masrafı ve komisyon"), kaydeden: "Demo" } });
  }
  // KDV'li yazılanlar KDV raporunda indirilecek KDV'ye girer
  const masraflar: [number, number, string, string, number, number?][] = [
    [banka.id, 25, "Kira", "Dükkân kirası", 45_000, 0.2],
    [banka.id, 12, "Elektrik, su, doğalgaz", "Elektrik faturası", 6_850, 0.2],
    [kasa.id, 6, "Kargo ve nakliye", "Parça kargosu", 740, 0.2],
    [banka.id, 2, "Diğer gider", "Öğle yemeği firması", 18_500, 0.1],
  ];
  for (const [hesapId, g, k, aciklama, tutar, kdv] of masraflar) {
    await db.hesapHareketi.create({ data: { hesapId, tarih: gunOnce(g), cikis: dec(tutar), aciklama, kategoriId: await kat(k), kaydeden: "Demo", ...(kdv ? { kdvOrani: dec(kdv), kdvTutar: dec(Math.round((tutar * kdv * 100) / (1 + kdv)) / 100) } : {}) } });
  }
  // tedarikçiye verilmiş, ödenmeyi bekleyen örnek çekler
  const tedarikci = await db.cari.findFirst({ where: { rol: { in: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] } }, orderBy: { id: "asc" } });
  const cek = await db.odemeTanimi.findFirst({ where: { tur: "CEK", aktif: true } });
  if (tedarikci && cek) {
    if (!(await db.cariHareket.count({ where: { acilisCariId: tedarikci.id } }))) await db.cariHareket.create({ data: { cariId: tedarikci.id, acilisCariId: tedarikci.id, tarih: acilisTarihi, alacak: dec(120_000), aciklama: "Açılış bakiyesi" } });
    const odeme = await db.hesapHareketi.create({ data: { belgeSeriNo: "DEMO-TDY-1", hesapId: banka.id, tarih: gunOnce(10), cikis: dec(25_000), aciklama: "Alış faturasına mahsuben", cariId: tedarikci.id, kaydeden: "Demo" } });
    await db.cariHareket.create({ data: { cariId: tedarikci.id, tarih: odeme.tarih, borc: odeme.cikis, aciklama: `Hesaptan ödeme (${banka.ad}): ${odeme.aciklama}`, hesapHareketiId: odeme.id } });
    for (const [i, gun] of [[1, 2], [2, 32], [3, 62]]) {
      const vade = new Date(new Date(Date.now() + gun * 86_400_000).toISOString().slice(0, 10));
      const e = await db.verilenEvrak.create({ data: { belgeNo: "DEMO-CEK-1", cariId: tedarikci.id, tarih: gunOnce(5), yontem: "CEK", tanimId: cek.id, tutar: dec(15_000), vade, evrakNo: `000${i}`, hesapId: banka.id, kaydeden: "Demo" } });
      await db.cariHareket.create({ data: { cariId: tedarikci.id, tarih: e.tarih, borc: e.tutar, aciklama: `${cek.ad} ${e.evrakNo} verildi`, verilenEvrakId: e.id } });
    }
  }
  // müşterilerden alınmış örnek çekler: elde, vadesi geçmiş, bankada ve karşılıksız çıkmış
  const cekliler = await db.cari.findMany({ where: { rol: "MUSTERI" }, orderBy: { id: "asc" }, take: 3 });
  if (cek && cekliler.length) for (const [i, [gun, yer, karsiliksiz]] of ([[20, false, false], [-2, false, false], [6, true, false], [-4, true, true]] as const).entries()) {
    const cariId = cekliler[i % cekliler.length].id, vade = new Date(new Date(Date.now() + gun * 86_400_000).toISOString().slice(0, 10)), no = `410${i + 1}`, neden = "Bankadan karşılıksız döndü";
    const t = await db.tahsilat.create({ data: {
      belgeNo: `DEMO-MKB-${i + 1}`, cariId, tarih: gunOnce(12), yontem: "CEK", tanimId: cek.id, tutar: dec(8_000 + i * 2_500), vade, evrakNo: no, evrakBanka: "Örnek Bankası", kesideci: "Örnek Ticaret Ltd.", kaydeden: "Demo",
      ...(yer ? { evrakYeri: "TAHSILDE" as const, evrakYerId: banka.id, evrakYerTarihi: gunOnce(8) } : {}), ...(karsiliksiz ? { evrakSonuc: "KARSILIKSIZ" as const, iptalZamani: gunOnce(2), iptalNedeni: neden } : {}),
    } });
    await db.cariHareket.create({ data: { cariId, tarih: t.tarih, alacak: t.tutar, tahsilatId: t.id, aciklama: `Tahsilat (${cek.ad} ${no}, vade ${vade.toISOString().slice(0, 10).split("-").reverse().join(".")})` } });
    if (karsiliksiz) await db.cariHareket.create({ data: { cariId, tarih: gunOnce(2), borc: t.tutar, aciklama: `${cek.ad} ${no} karşılıksız çıktı: ${neden}` } });
  }
  // sonra ödenecek masraf faturası ve cariler arası virman (cari fişi)
  if (tedarikci && cekliler.length > 1) {
    const [borclu, alacakli] = cekliler, kdv = 0.2, tutar = 9_600;
    const masraf = await db.cariFisi.create({ data: { belgeNo: "DEMO-CFS-1", tur: "MASRAF", tarih: gunOnce(4), cariId: tedarikci.id, tutar: dec(tutar), kategoriId: await kat("Kargo ve nakliye"), kdvOrani: dec(kdv), kdvTutar: dec(Math.round((tutar * kdv * 100) / (1 + kdv)) / 100), faturaNo: "ORN2026000000017", vade: new Date(new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10)), aciklama: "Araç nakliyesi", kaydeden: "Demo" } });
    await db.cariHareket.create({ data: { cariId: tedarikci.id, tarih: masraf.tarih, alacak: masraf.tutar, aciklama: "Masraf faturası DEMO-CFS-1 · Kargo ve nakliye · fatura ORN2026000000017 · Araç nakliyesi", cariFisId: masraf.id } });
    const virman = await db.cariFisi.create({ data: { belgeNo: "DEMO-CFS-2", tur: "VIRMAN", tarih: gunOnce(3), cariId: borclu.id, karsiCariId: alacakli.id, tutar: dec(1_500), aciklama: "Ortak alınan parçanın payı", kaydeden: "Demo" } });
    const ortak = { tarih: virman.tarih, cariFisId: virman.id };
    await db.cariHareket.createMany({ data: [{ ...ortak, cariId: borclu.id, borc: virman.tutar, aciklama: `Cari virman DEMO-CFS-2 · karşı cari ${alacakli.unvan} · Ortak alınan parçanın payı` }, { ...ortak, cariId: alacakli.id, alacak: virman.tutar, aciklama: `Cari virman DEMO-CFS-2 · karşı cari ${borclu.unvan} · Ortak alınan parçanın payı` }] });
  }
  // hazır verideki eksikler: açıklamasız tahsilat satırları ve vergisi ayrılmamış teklif toplamları (fiyatlar vergiler dahil)
  await db.$executeRaw`UPDATE "CariHareket" h SET aciklama = 'Tahsilat' || coalesce(' (satış ' || s."formNo" || ')', '') FROM "Tahsilat" t LEFT JOIN "Satis" s ON s.id = t."satisId" WHERE t.id = h."tahsilatId" AND h.aciklama IS NULL`;
  await db.$executeRaw`
    UPDATE "Teklif" t SET "araToplam" = x.matrah, "otvToplam" = x.otv, "kdvToplam" = t."genelToplam" - x.matrah - x.otv
    FROM (SELECT "teklifId", round(sum(tutar / (1 + "otvOrani") / (1 + "kdvOrani")), 2) AS matrah, round(sum(tutar / (1 + "otvOrani") / (1 + "kdvOrani") * "otvOrani"), 2) AS otv FROM "TeklifKalemi" GROUP BY 1) x
    WHERE x."teklifId" = t.id AND t."otvToplam" = 0 AND t."kdvToplam" = 0`;
  // ödemesi kalan satışlara vade: üçte biri vadesiz kalır, kalanların bir bölümünün vadesi geçmiştir
  await db.$executeRaw`
    UPDATE "Satis" s SET vade = (s.tarih + make_interval(days => 15 + (s.id % 5) * 15))::date
    WHERE s.durum IN ('KAYITLI', 'FATURALANDI') AND s.vade IS NULL AND s.id % 3 <> 0
      AND s."genelToplam" - s."kesintiToplam" - (SELECT coalesce(sum(t.tutar), 0) FROM "Tahsilat" t WHERE t."satisId" = s.id AND t."iptalZamani" IS NULL) >= 0.01`;
  // en borçlu müşteride limit aşılmış, sonrakinde yer var
  const borclular = await db.cariHareket.groupBy({ by: ["cariId"], where: { cari: { rol: "MUSTERI" } }, _sum: { borc: true, alacak: true } });
  const bakiyeler = borclular.map((x) => ({ id: x.cariId, bakiye: Number(x._sum.borc ?? 0) - Number(x._sum.alacak ?? 0) })).sort((a, b) => b.bakiye - a.bakiye).slice(0, 2);
  for (const [i, x] of bakiyeler.entries()) if (x.bakiye > 0) await db.cari.updateMany({ where: { id: x.id, riskLimiti: null }, data: { riskLimiti: Math.max(1000, Math.round((x.bakiye * (i ? 1.5 : 0.8)) / 1000) * 1000) } });
  // tekrarlayan giderler: ikisi de yarın ödenecek, elektriğin tutarı her ay değişir
  const kira = await db.finansKategori.findFirst({ where: { tur: "GIDER", ad: "Kira" } }), fatura = await db.finansKategori.findFirst({ where: { tur: "GIDER", ad: { not: "Kira" } }, orderBy: { id: "asc" } });
  const yarin = new Date(new Date(Date.now() + 86_400_000).toISOString().slice(0, 10));
  if (kira && fatura) await db.tekrarlayanGider.createMany({ data: [
    { ad: "DÜKKÂN KİRASI", kategoriId: kira.id, hesapId: banka.id, tutar: dec(45_000), ilkTarih: yarin, kaydeden: "Demo" },
    { ad: "ELEKTRİK", kategoriId: fatura.id, hesapId: banka.id, ilkTarih: yarin, kaydeden: "Demo" },
  ] });
  console.log(`Örnek finans verisi: 3 hesap, ${tahsilatlar.length} tahsilat ve ${geriOdemeler.length} iade ödemesi işlendi.`);
}

main().finally(() => db.$disconnect());

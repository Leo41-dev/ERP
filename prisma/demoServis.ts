// Örnek teknik servis verisi (`npm run demo:servis`): yalnızca hiç servis kaydı yokken çalışır.
// Satılmış araçlara garanti, bir servis teknisyeni ve farklı aşamalarda servis kayıtları ekler.
// Parçalar gerçek akıştaki gibi stoktan düşer; teslim edilen ücretli kayıtlar SERVIS satışı ve tahsilat oluşturur.
import { Prisma, PrismaClient, type ServisDurum } from "@prisma/client";
import { kalemHesapla } from "../src/lib/satis/hesap";
import { sifreOzetle } from "../src/lib/sifre";
import { stokHareketYaz } from "../src/lib/stok";

const db = new PrismaClient();
const dec = (n: number) => new Prisma.Decimal(n);
// fişlerde görünen örnek imza (elle atılmış gibi duran bir çizgi, kimsenin imzası değil)
const IMZA = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAUAAAABaAQAAAADh0bJOAAACm0lEQVR42u2WPW7cMBCFKTCAmgBMmY4+SBCdJRcxtdhiS19JCxe+BoVcgCULgszMG8qivFrLZYrdQj+7n8mZN2+GVuWLH/UAH+AD/AQMwxfB6RBM8sV4CI7K0jWrIzApZXBzd8BzffUq9nSL90Cv+rqzKfwU1B15lJIlMr1eGOz2QYoMoZWgS3njHfQ+SHF5rDEZASezDwZb8xydgKPdB72T3zIv+7boHc0NOPGqBiEIiOV9dwNeOSEtMLLuRDP3ETzXJ1iBwIyk/abgAC/Y35WR77R9gvxzsM26K+it7GigAoPJwCXdCr5ATIOFMv3qsafPvRTNbMHcQ49sFzcGx7FrKtsWLBr+TwSqBjTkELsFT6x7iUNJ3wBG+0pX3qDbgtNUBIzfASYzS25wZwNKJYIr/tcgQVcQFmhAFLB4+v5ZlNazyMp/zODfBTQC5i4LOM5NkxA4VzBZqXvSWVw2/eEUV9C7S7PimaxRQQR9XcEwCBgQoyZrZHFi1BLzAkYroO/FE5Sj9CQ7D4lUMJlXCemMUrPNa/N2ousC5l7AK/xrWSVJNbPQ0a5+1AKeZ9SN7Ibe4C62vN8KnmY8XgAObB1UvcSfPe+3gpOAfeDYn1VZnOt/d5DhHQxPiMgw6KGJSDo6LvJpBeMPgBagx9jr5MIv0wrKlMg2curibrYu6crL+7W5IENJQ6TbJONt6pAzT7fQdCGsX0GJPSiZhDRoquIAMZOSS+59jmXitMw/MVWdPfwcBaylDTJaKfzcgMhUwI+f0bQgDBZd3AG9Kg2IERHLHkjt34CYXvsg6dWAYjwX9k7FuAHH++D2nGFRovPHINczDddjkOdYst0xyI2RlT4GuTHycnB+BqLjd46r2/PaNDPh8b/ZA/z/wX9qgOErU4F6dQAAAABJRU5ErkJggg==", "base64");
const SORUMLULUK = "Ürününüz kabul tarihinden itibaren en geç yasal azami tamir süresi içinde onarılarak teslim edilir. Garanti süresi içindeki onarımlarda işçilik ve parça ücreti alınmaz. Garanti dışı işlemlerde ücret, onayınız alınmadan işleme başlanmaz.";
const gunOnce = (g: number, saat = 10) => { const d = new Date(Date.now() - g * 86_400_000); d.setUTCHours(saat - 3, 0, 0, 0); return d; };

type Ornek = {
  gun: number; durum: ServisDurum; arac?: number; cari?: { unvan: string; telefon: string }; cihaz: string; marka?: string; model?: string; plaka?: string; sayac?: number; birim?: "km" | "saat";
  sikayet: string; tespit?: string; islem?: string; garanti?: boolean; tahmini?: number; teknisyen?: boolean | "kerem"; istenmeyen?: { ad: string; fiyat: number; neden: string }; teslimAlinanlar?: string; gorsel?: string;
  kalemler?: { kod?: string; ad?: string; miktar: number; fiyat?: number; garanti?: boolean }[]; onay?: string; bakimGun?: number; odeme?: "NAKIT" | "KART" | "ACIK";
};

const ORNEKLER: Ornek[] = [
  { gun: 38, durum: "TESLIM", arac: 1, cihaz: "ATV", sayac: 1850, sikayet: "Periyodik bakım (2.000 km).", tespit: "Yağ ve filtreler değişti, fren ve zincir kontrolü yapıldı.", islem: "Motor yağı, yağ filtresi, hava filtresi değişti. Genel kontrol.", teknisyen: true,
    kalemler: [{ kod: "YP-00002", miktar: 1 }, { kod: "YP-00003", miktar: 1 }, { kod: "YP-00005", miktar: 1 }, { kod: "HZ-00001", miktar: 1 }], bakimGun: 14, odeme: "KART",
    istenmeyen: { ad: "ARKA FREN BALATASI DEĞİŞİMİ", fiyat: 1850, neden: "Bir sonraki bakımda bakalım dedi" } },
  { gun: 31, durum: "TESLIM", arac: 4, cihaz: "UTV", sayac: 96, birim: "saat", sikayet: "Gaz kesince sarsıntı, V kayışından ses geliyor.", tespit: "V kayışı aşınmış, garanti kapsamında değişti.", islem: "V kayışı değiştirildi, varyatör temizlendi.", garanti: true, teknisyen: true,
    kalemler: [{ kod: "YP-00009", miktar: 1, garanti: true }, { kod: "HZ-00003", miktar: 2, garanti: true }] },
  { gun: 26, durum: "TESLIM", cari: { unvan: "OKAN DEMİRTAŞ", telefon: "5326660011" }, cihaz: "ATV", marka: "POLARIS", model: "SPORTSMAN 570", plaka: "41ABD123", sayac: 6400, sikayet: "Ön lastikler aşınmış, akü zayıf.", tespit: "İki ön lastik ve akü değişmeli.", islem: "Ön lastikler ve akü değişti, balans yapıldı.", teknisyen: true, onay: "Telefonla onay verdi.",
    kalemler: [{ kod: "YP-00012", miktar: 2 }, { kod: "YP-00011", miktar: 1 }, { kod: "HZ-00002", miktar: 1 }], odeme: "ACIK" },
  { gun: 22, durum: "IPTAL", cari: { unvan: "SERKAN UYSAL", telefon: "5357770022" }, cihaz: "Motosiklet", marka: "HONDA", model: "CRF 250", sikayet: "Debriyaj kayıyor.", tespit: "Debriyaj seti gerekli, fiyat verildi.", tahmini: 8500 },
  { gun: 24, durum: "ONARIMDA", cari: { unvan: "ORMAN İŞLETME ŞEFLİĞİ", telefon: "2623330044" }, cihaz: "UTV", marka: "CFMOTO", model: "UFORCE 1000", plaka: "41AFC870", sayac: 210, birim: "saat", sikayet: "4x4 devreye girmiyor, ön diferansiyelden ses.", tespit: "Ön diferansiyel aktüatörü arızalı. Parça geldi.", teknisyen: "kerem", tahmini: 14500, onay: "Yazılı onay, e-posta ile.",
    kalemler: [{ ad: "ÖN DİFERANSİYEL AKTÜATÖRÜ", miktar: 1, fiyat: 11200 }, { kod: "HZ-00003", miktar: 3 }] },
  { gun: 15, durum: "PARCA_BEKLIYOR", arac: 9, cihaz: "UTV", sayac: 1340, sikayet: "Arka sağ amortisörden yağ kaçırıyor.", tespit: "Amortisör garanti kapsamında değişecek, distribütörden sipariş edildi.", garanti: true, teknisyen: true },
  { gun: 9, durum: "ONAY_BEKLIYOR", cari: { unvan: "BARIŞ KILIÇ", telefon: "5051230099" }, cihaz: "ATV", marka: "KYMCO", model: "MXU 700", sayac: 4200, sikayet: "Soğukta geç çalışıyor, rölantide stop ediyor.", tespit: "Enjektör ve buji kirli, yakıt pompası zayıf. Pompa değişimi öneriliyor.", tahmini: 7800, teknisyen: "kerem", teslimAlinanlar: "1 anahtar, ruhsat", gorsel: "Sol ön çamurlukta çatlak" },
  { gun: 5, durum: "INCELEME", arac: 1, cihaz: "ATV", sayac: 1990, sikayet: "Gösterge paneli zaman zaman kapanıyor.", teknisyen: true, teslimAlinanlar: "1 anahtar" },
  { gun: 3, durum: "HAZIR", arac: 16, cihaz: "ATV", sayac: 2950, sikayet: "Fren balataları ve genel bakım.", tespit: "Ön ve arka balata bitmiş.", islem: "Ön ve arka balatalar değişti, fren hidroliği tamamlandı.", teknisyen: true, onay: "Kabulde onay verdi.",
    kalemler: [{ kod: "YP-00007", miktar: 1 }, { kod: "YP-00008", miktar: 1 }, { kod: "HZ-00003", miktar: 1 }] },
  { gun: 1, durum: "KABUL", cari: { unvan: "EMRE YAVUZ", telefon: "5420004455" }, cihaz: "Jet ski", marka: "SEA-DOO", model: "SPARK 90", sayac: 64, birim: "saat", sikayet: "Kışlık bakım ve muhafaza.", tahmini: 6500, teslimAlinanlar: "Römork, kapak" },
  { gun: 0, durum: "KABUL", arac: 20, cihaz: "ATV", sayac: 1200, sikayet: "Vinç montajı ve periyodik bakım." },
];

/** Parası ödenmiş ilk servis satışından fazla gelen filtre geri alınır; ödemesi aynı yöntemle geri verilir */
async function parcaIadesi() {
  const s = await db.satis.findFirst({
    where: { tur: "SERVIS", tahsilatlar: { some: { hesapId: { not: null } } }, kalemler: { some: { urun: { kod: "YP-00005" } } } }, orderBy: { id: "asc" },
    include: { kalemler: { where: { urun: { kod: "YP-00005" } }, take: 1 }, tahsilatlar: { take: 1 } },
  });
  const kalem = s?.kalemler[0], tahsilat = s?.tahsilatlar[0];
  if (!s || !kalem || !tahsilat) return;
  const tarih = gunOnce(2, 15), tutar = Number(kalem.tutar), ortak = { cariId: s.cariId, tarih, satisId: s.id };
  await db.$transaction(async (tx) => {
    const iade = await tx.iade.create({ data: { satisId: s.id, tarih, tutar: dec(tutar), otvToplam: dec(0), kdvToplam: dec(Math.round((tutar - tutar / (1 + Number(kalem.kdvOrani))) * 100) / 100), neden: "Müşteri kendi filtresini taktırdı", kaydeden: "Demo", kalemler: { create: { satisKalemiId: kalem.id, miktar: kalem.miktar, tutar: dec(tutar) } } } });
    const geri = await tx.geriOdeme.create({ data: { iadeId: iade.id, yontem: tahsilat.yontem, tanimId: tahsilat.tanimId, tutar: dec(tutar), hesapId: tahsilat.hesapId } });
    await tx.cariHareket.create({ data: { ...ortak, alacak: dec(tutar), aciklama: `İade ${iade.iadeNo} (satış ${s.formNo})`, iadeId: iade.id } });
    await tx.cariHareket.create({ data: { ...ortak, borc: dec(tutar), aciklama: `İade ödemesi ${iade.iadeNo} (satış ${s.formNo})`, iadeId: iade.id, geriOdemeId: geri.id } });
    await tx.hesapHareketi.create({ data: { hesapId: tahsilat.hesapId!, tarih, cikis: dec(tutar), cariId: s.cariId, geriOdemeId: geri.id, kaynak: "GERI_ODEME", aciklama: `İade ödemesi ${iade.iadeNo}, satış ${s.formNo}`, kaydeden: "Demo" } });
    const cikis = await tx.stokHareketi.findFirst({ where: { urunId: kalem.urunId!, tur: "SERVIS" }, orderBy: { id: "asc" }, select: { birimMaliyet: true } });
    await stokHareketYaz(tx, { urunId: kalem.urunId!, tur: "IADE", miktar: Number(kalem.miktar), birimMaliyet: cikis?.birimMaliyet ? Number(cikis.birimMaliyet) : null, satisId: s.id, satisKalemiId: kalem.id, iadeId: iade.id, tarih, kaydeden: "Demo" });
  });
}

async function main() {
  if (await db.servisKaydi.count()) return console.log("Servis kaydı var, örnek servis verisi eklenmedi.");
  const teknisyen = (await db.kullanici.findUnique({ where: { kullaniciAdi: "mehmet" } }))
    ?? await db.kullanici.create({ data: { kullaniciAdi: "mehmet", adSoyad: "Mehmet Usta", rol: "SERVIS", sifreOzet: await sifreOzetle("servis12345") } });
  const kerem = (await db.kullanici.findUnique({ where: { kullaniciAdi: "kerem" } }))
    ?? await db.kullanici.create({ data: { kullaniciAdi: "kerem", adSoyad: "Kerem Usta", rol: "SERVIS", sifreOzet: await sifreOzetle("servis12345") } });
  // öbür rollerin ekranını görmek isteyen için; giriş ekranında yazar
  for (const [kullaniciAdi, adSoyad, rol, sifre] of [["zeynep", "Zeynep Muhasebe", "MUHASEBE", "muhasebe12345"], ["deniz", "Deniz Depo", "DEPO", "depo12345"]] as const)
    if (!(await db.kullanici.findUnique({ where: { kullaniciAdi } }))) await db.kullanici.create({ data: { kullaniciAdi, adSoyad, rol, sifreOzet: await sifreOzetle(sifre) } });
  const kabulEden = (await db.kullanici.findFirst({ where: { rol: "SATIS" }, orderBy: { id: "asc" } })) ?? teknisyen;
  const firma = await db.firma.findFirst({ where: { varsayilan: true } });
  if (firma && !firma.telefon) await db.firma.update({ where: { id: firma.id }, data: { telefon: "0262 000 00 00" } });
  const yontemler = await db.odemeTanimi.findMany({ orderBy: { sira: "asc" } });

  let n = 0;
  for (const o of ORNEKLER) {
    const kabul = gunOnce(o.gun, 9 + (n % 7));
    // araç: satılmış araçsa sahibi ve garantisi (satıştan itibaren 2 yıl)
    const arac = o.arac ? await db.arac.findUnique({ where: { id: o.arac }, include: { model: { include: { marka: true } }, garanti: true, kalemler: { where: { satis: { durum: { in: ["KAYITLI", "FATURALANDI"] } } }, include: { satis: true }, take: 1 } } }) : null;
    if (o.arac && !arac?.kalemler[0]) continue;
    let cariId: number;
    if (arac) {
      const satis = arac.kalemler[0].satis;
      cariId = satis.cariId;
      if (!arac.garanti) {
        const bitis = new Date(satis.tarih); bitis.setUTCFullYear(bitis.getUTCFullYear() + 2);
        await db.garanti.create({ data: { aracId: arac.id, cariId, baslangic: satis.tarih, bitis, kapsam: "Motor ve aktarma organları 2 yıl" } });
      }
    } else {
      const c = o.cari!;
      cariId = (await db.cari.findFirst({ where: { telefon: c.telefon } }))?.id ?? (await db.cari.create({ data: { unvan: c.unvan, telefon: c.telefon, tip: c.telefon.startsWith("2") ? "KURUMSAL" : "BIREYSEL" } })).id;
    }
    const s = await db.servisKaydi.create({
      data: {
        firmaId: firma?.id, cariId, aracId: arac?.id ?? null, cihaz: o.cihaz,
        marka: arac?.model?.marka.ad ?? o.marka ?? null, model: arac?.model ? [arac.model.model, arac.model.altModel].filter(Boolean).join(" ") : o.model ?? null,
        seriNo: arac?.sase ?? null, plaka: arac?.plaka ?? o.plaka ?? null, sayac: o.sayac ?? null, sayacBirim: o.birim ?? "km",
        sikayet: o.sikayet, onTespit: o.tespit ?? null, yapilanIslem: o.islem ?? null, garanti: !!o.garanti, tahminiTutar: o.tahmini ? dec(o.tahmini) : null,
        teknisyenId: o.teknisyen ? (o.teknisyen === "kerem" ? kerem : teknisyen).id : null,
        // bakım işlerinde teknisyenin doldurduğu kontrol listesi
        ...(/bakım/i.test(o.sikayet) && o.teknisyen ? { kontrol: [["Motor yağı ve filtresi", "DEGISTI"], ["Hava filtresi", "DEGISTI"], ["Fren balataları ve hidroliği", "IYI"], ["Lastikler ve jantlar", "DIKKAT", "Arka lastik aşınmış"], ["Akü ve şarj", "IYI"]].map(([ad, sonuc, not]) => ({ ad, sonuc, not: not ?? null })) } : {}),
        teslimAlinanlar: o.teslimAlinanlar ?? "1 anahtar", gorselDurum: o.gorsel ?? null,
        onayZamani: o.onay ? new Date(kabul.getTime() + 86_400_000) : null, onayNotu: o.onay ?? null,
        kabulTarihi: kabul, sozTarihi: new Date(kabul.getTime() + 5 * 86_400_000), kabulEden: kabulEden.adSoyad, durum: "KABUL",
        gecmis: { create: { zaman: kabul, durum: "KABUL", aciklama: "Servis kabulü", kullanici: kabulEden.adSoyad } },
      },
    });
    n++;
    const imzala = async (teslim: boolean, zaman: Date) => {
      const { unvan } = await db.cari.findUniqueOrThrow({ where: { id: cariId } });
      await db.servisImza.create({ data: { servisId: s.id, teslim, adSoyad: unvan, imza: IMZA, metin: SORUMLULUK, alan: kabulEden.adSoyad, zaman } });
    };
    if (o.odeme || o.durum === "HAZIR") await imzala(false, kabul);
    // kalemler: stok kartından ya da serbest; parça stoktan düşer
    const eklenen: { aciklama: string; miktar: number; birimFiyat: number; kdvOrani: number; urunId: number | null; garanti: boolean }[] = [];
    for (const k of o.kalemler ?? []) {
      const u = k.kod ? await db.urun.findUnique({ where: { kod: k.kod } }) : null;
      const fiyat = k.fiyat ?? Number(u?.satisFiyati ?? 0);
      const kdv = Number(u?.kdvOrani ?? 0.2);
      const aciklama = u?.ad ?? k.ad!;
      await db.$transaction(async (tx) => {
        const kalem = await tx.servisKalemi.create({ data: { servisId: s.id, urunId: u?.id ?? null, aciklama, miktar: dec(k.miktar), birimFiyat: dec(fiyat), kdvOrani: dec(kdv), garanti: !!k.garanti, tutar: dec(Math.round(k.miktar * fiyat * 100) / 100), ekleyen: teknisyen.adSoyad, olusturma: new Date(kabul.getTime() + 2 * 86_400_000) } });
        if (u && u.tur !== "HIZMET") await stokHareketYaz(tx, { urunId: u.id, tur: "SERVIS", miktar: -k.miktar, servisId: s.id, servisKalemiId: kalem.id, aciklama: `Servis ${s.servisNo}`, kaydeden: teknisyen.adSoyad, tarih: new Date(kabul.getTime() + 2 * 86_400_000) });
      });
      eklenen.push({ aciklama, miktar: k.miktar, birimFiyat: fiyat, kdvOrani: kdv, urunId: u?.id ?? null, garanti: !!k.garanti });
    }
    if (o.istenmeyen) await db.servisIstenmeyen.create({ data: { servisId: s.id, aciklama: o.istenmeyen.ad, miktar: dec(1), birimFiyat: dec(o.istenmeyen.fiyat), kdvOrani: dec(0.2), neden: o.istenmeyen.neden, kaydeden: teknisyen.adSoyad, zaman: new Date(kabul.getTime() + 2 * 86_400_000) } });
    // durum geçmişi
    const akis: ServisDurum[] = ["INCELEME", ...(o.tahmini && !o.garanti ? (["ONAY_BEKLIYOR"] as ServisDurum[]) : []), ...(o.durum === "PARCA_BEKLIYOR" ? (["PARCA_BEKLIYOR"] as ServisDurum[]) : []), "ONARIMDA", "HAZIR"];
    const hedef = o.durum === "TESLIM" ? "HAZIR" : o.durum;
    const yol = o.durum === "KABUL" ? [] : o.durum === "IPTAL" ? (["INCELEME", "ONAY_BEKLIYOR"] as ServisDurum[]) : akis.slice(0, akis.indexOf(hedef) + 1);
    let zaman = kabul.getTime();
    for (const d of yol) {
      zaman += Math.max(1, Math.floor(o.gun / (yol.length + 1))) * 86_400_000 * 0.8;
      await db.servisGecmisi.create({ data: { servisId: s.id, zaman: new Date(Math.min(zaman, Date.now())), durum: d, kullanici: teknisyen.adSoyad, aciklama: d === "PARCA_BEKLIYOR" ? "Parça siparişi verildi" : null } });
    }
    const sonDurum: ServisDurum = o.durum;
    if (sonDurum === "IPTAL") {
      await db.servisKaydi.update({ where: { id: s.id }, data: { durum: "IPTAL", iptalNedeni: "Müşteri fiyatı yüksek buldu, cihazı onarımsız geri aldı." } });
      await db.servisGecmisi.create({ data: { servisId: s.id, zaman: new Date(zaman + 86_400_000), durum: "IPTAL", aciklama: "Müşteri onarım istemedi", kullanici: kabulEden.adSoyad } });
      continue;
    }
    if (sonDurum !== "TESLIM") {
      await db.servisKaydi.update({ where: { id: s.id }, data: { durum: sonDurum, ...(sonDurum === "HAZIR" ? { hazirTarihi: new Date() } : {}) } });
      continue;
    }
    // teslim: ücretli kalemlerden servis satışı
    const teslim = new Date(Math.min(zaman + 86_400_000, Date.now()));
    const ucretli = eklenen.filter((x) => !x.garanti && x.birimFiyat > 0);
    let satisId: number | null = null;
    if (ucretli.length) {
      const h = kalemHesapla(ucretli);
      const sat = await db.satis.create({
        data: {
          tur: "SERVIS", firmaId: firma?.id, cariId, saticiId: teknisyen.id, tarih: teslim, durum: "KAYITLI", araToplam: dec(h.matrah), otvToplam: dec(h.otv), kdvToplam: dec(h.kdv), genelToplam: dec(h.genelToplam), teslimTarihi: teslim, not: `Servis ${s.servisNo}`,
          kalemler: { create: h.satirlar.map((x) => ({ urunId: x.urunId ?? null, aciklama: x.aciklama, miktar: dec(x.miktar), birimFiyat: dec(x.birimMatrah), kdvOrani: dec(x.kdvOrani), tutar: dec(x.tutar) })) },
        },
      });
      satisId = sat.id;
      await db.cariHareket.create({ data: { cariId, tarih: teslim, borc: dec(h.genelToplam), aciklama: `Servis ${s.servisNo} (satış ${sat.formNo})`, satisId: sat.id } });
      const tanim = yontemler.find((y) => y.tur === o.odeme);
      if (tanim) {
        const t = await db.tahsilat.create({ data: { cariId, satisId: sat.id, tarih: teslim, yontem: tanim.tur, tanimId: tanim.id, tutar: dec(h.genelToplam), kaydeden: teknisyen.adSoyad, kaydedenId: teknisyen.id, onay: "BEKLIYOR" } });
        await db.odemeNotu.create({ data: { servisId: s.id, metin: "Ödeme teslimde alındı, makbuz müşteriye verildi.", yazan: teknisyen.adSoyad, zaman: teslim } });
        await db.cariHareket.create({ data: { cariId, tarih: teslim, alacak: dec(h.genelToplam), aciklama: `Tahsilat (servis ${s.servisNo})`, satisId: sat.id, tahsilatId: t.id } });
        const hesapId = tanim.hesapId;
        if (hesapId) {
          await db.tahsilat.update({ where: { id: t.id }, data: { hesapId } });
          await db.hesapHareketi.create({ data: { hesapId, tarih: teslim, giris: dec(h.genelToplam), cariId, tahsilatId: t.id, kaynak: "TAHSILAT", aciklama: `Servis ${s.servisNo}`, kaydeden: teknisyen.adSoyad } });
        }
      }
    }
    await db.servisKaydi.update({
      where: { id: s.id },
      data: { durum: "TESLIM", hazirTarihi: new Date(zaman), teslimTarihi: teslim, teslimAlan: (await db.cari.findUniqueOrThrow({ where: { id: cariId } })).unvan, satisId, ...(o.bakimGun ? { sonrakiBakimTarihi: new Date(new Date(Date.now() + o.bakimGun * 86_400_000).toISOString().slice(0, 10)), sonrakiBakimSayac: (o.sayac ?? 0) + 1000 } : {}) },
    });
    await db.servisGecmisi.create({ data: { servisId: s.id, zaman: teslim, durum: "TESLIM", aciklama: "Teslim edildi", kullanici: kabulEden.adSoyad } });
    if (o.odeme) await imzala(true, teslim);
  }
  await parcaIadesi();
  // randevular: bugün, yarın ve önceki günler; saatler Türkiye saatiyle
  const randevu = (gun: number, saat: string, r: { ad: string; tel: string; cihaz: string; marka: string; model: string; konu: string; sureDk?: number; teknisyen?: boolean | "kerem"; durum?: "GELMEDI" }) => ({
    tarih: new Date(`${new Date(Date.now() + 3 * 3_600_000 + gun * 86_400_000).toISOString().slice(0, 10)}T${saat}:00+03:00`), musteriAd: r.ad, telefon: r.tel, cihaz: r.cihaz, marka: r.marka, model: r.model, konu: r.konu, sureDk: r.sureDk ?? 60,
    teknisyenId: r.teknisyen ? (r.teknisyen === "kerem" ? kerem : teknisyen).id : null, durum: r.durum ?? ("BEKLIYOR" as const), olusturan: kabulEden.adSoyad,
  });
  await db.servisRandevu.createMany({ data: [
    randevu(-1, "11:00", { ad: "TOLGA ERSOY", tel: "5331112244", cihaz: "ATV", marka: "CFMOTO", model: "CFORCE 450", konu: "Periyodik bakım", durum: "GELMEDI" }),
    randevu(0, "17:30", { ad: "NURAY ÇELİK", tel: "5365557788", cihaz: "ATV", marka: "KYMCO", model: "MXU 300", konu: "Fren kontrolü", teknisyen: true }),
    randevu(0, "09:30", { ad: "CEM AKSOY", tel: "5327778899", cihaz: "ATV", marka: "CFMOTO", model: "CFORCE 850", konu: "Yıllık bakım", sureDk: 120, teknisyen: true }),
    randevu(0, "13:00", { ad: "SELİN KAYA", tel: "5312223344", cihaz: "UTV", marka: "SEGWAY", model: "VILLAIN", konu: "Şanzıman yağı ve diferansiyel kontrolü", sureDk: 180, teknisyen: true }),
    randevu(0, "11:00", { ad: "UFUK DOĞAN", tel: "5448889900", cihaz: "ATV", marka: "KYMCO", model: "MXU 700", konu: "Vinç montajı", sureDk: 90, teknisyen: "kerem" }),
    randevu(1, "10:30", { ad: "MERT ÖZKAN", tel: "5059990011", cihaz: "Motosiklet", marka: "HONDA", model: "CRF 250", konu: "Debriyaj seti değişimi", sureDk: 240, teknisyen: "kerem" }),
    randevu(1, "10:00", { ad: "HAKAN ŞEN", tel: "5419990011", cihaz: "UTV", marka: "POLARIS", model: "RZR 1000", konu: "Varyatör kayışı değişimi", teknisyen: true }),
    randevu(1, "14:00", { ad: "GİZEM ARSLAN", tel: "5073334455", cihaz: "ATV", marka: "CFMOTO", model: "CFORCE 625", konu: "1.000 km bakımı" }),
  ] });
  const parca = await db.urun.findMany({ where: { ad: { contains: "YAĞ FİLTRESİ" } }, orderBy: { id: "asc" }, take: 1 });
  await db.servisPaketi.create({ data: { ad: "ATV YILLIK BAKIM", bakimAy: 12, bakimSayac: 2000, kalemler: { create: [
    ...parca.map((u) => ({ sira: 0, urunId: u.id, aciklama: u.ad, miktar: 1, kdvOrani: u.kdvOrani })),
    { sira: 1, aciklama: "BAKIM İŞÇİLİĞİ", miktar: 1, birimFiyat: 1500, kdvOrani: 0.2 },
  ] } } });
  // garantiden yapılan işin bedeli distribütörden istenmiş, yanıtı gecikmiş
  const garantili = await db.servisKaydi.findFirst({ where: { durum: "TESLIM", kalemler: { some: { garanti: true } } }, orderBy: { id: "asc" }, include: { arac: { select: { tedarikciId: true } }, kalemler: { where: { garanti: true } } } });
  const uretici = garantili?.arac?.tedarikciId ?? (await db.cari.findFirst({ where: { rol: { not: "MUSTERI" } }, orderBy: { id: "asc" } }))?.id;
  if (garantili && uretici) await db.garantiTalebi.create({ data: { servisId: garantili.id, cariId: uretici, talepNo: "GRN-1042", tarih: new Date(gunOnce(20).toISOString().slice(0, 10)), tutar: garantili.kalemler.reduce((t, x) => t.add(x.tutar), dec(0)), not: "Eski parça kargoyla gönderildi.", kaydeden: kabulEden.adSoyad } });
  console.log(`Örnek servis verisi: ${n} kayıt, girişler mehmet ve kerem / servis12345, zeynep / muhasebe12345, deniz / depo12345.`);
}

main().finally(() => db.$disconnect());

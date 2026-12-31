import "server-only";
import { STOK_HAREKET_AD, yuzde } from "../../bicim";
import { belgeNoGoster } from "../../belgeSeriHesap";
import { db } from "../../db";
import { KABUL_SATIR_AD, kabulSatirDurumu } from "../../kabulHesap";
import { para } from "../../normalize";
import { eskiStoklar } from "../../parcaDegisimi";
import { parcaDurumu, miktarYuvarla } from "../../stokHesap";
import { birimFiyatYaz, kurAciklamasi } from "../../tedarikciHesap";
import { tedarikciFiyatlari } from "../../urunTedarikci";
import { gunAraligi } from "../donem";
import type { Kolon, Rapor, Satir } from "../tur";
import { evet, n, s0 } from "./ortak";

const GUN90 = 90;
// tarihler saat dilimsiz UTC saklanır; Date olarak verilirse karşılaştırma sunucunun saat dilimine göre kayar
const utc = (d: Date) => d.toISOString().slice(0, 23);
const DURUM_AD = { eksi: "Eksi", yok: "Yok", kritik: "Kritik", normal: "Yeterli", degisti: "Yenisi geçti" } as const;
const URUN = { include: { grup: { select: { ad: true } }, marka: { select: { ad: true } } } } as const;
const urunAlanlari = (u: { kod: string; ad: string; birim: string; grup: { ad: string } | null; marka: { ad: string } | null }) => ({ kod: u.kod, urun: u.ad, birim: u.birim, grup: u.grup?.ad ?? null, marka: u.marka?.ad ?? null });
const URUN_KOLON: Kolon[] = [
  { a: "kod", ad: "Kod", tur: "metin" },
  { a: "urun", ad: "Ürün", tur: "metin", grup: true },
  { a: "grup", ad: "Ürün grubu", tur: "metin", suz: true, grup: true },
  { a: "marka", ad: "Marka", tur: "metin", suz: true, grup: true },
  { a: "birim", ad: "Birim", tur: "metin", gizli: true },
];

const durum: Rapor = {
  a: "stok-durumu", modul: "stok", ad: "Stok durum raporu", yetki: ["stok.gor"], sirala: "urun", olcu: "deger",
  aciklama: "Bugün itibarıyla parça ve aksesuar stoğu: miktar, kritik seviye, satış fiyatı, maliyet değeri, son satış ve son 90 günde satılan ya da serviste kullanılan miktar. Yeteceği gün, bu tüketim hızıyla hesaplanır.",
  kolonlar: [
    ...URUN_KOLON,
    { a: "barkod", ad: "Barkod", tur: "metin", gizli: true },
    { a: "parcaKodu", ad: "Üretici / OEM kodu", tur: "metin", gizli: true },
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "raf", ad: "Raf", tur: "metin", grup: true },
    { a: "durum", ad: "Stok durumu", tur: "metin", suz: true, grup: true },
    { a: "yeni", ad: "Yerine geçen", tur: "metin", gizli: true },
    { a: "aktif", ad: "Aktif", tur: "metin", suz: true, gizli: true },
    { a: "miktar", ad: "Miktar", tur: "miktar", top: "toplam" },
    { a: "kritik", ad: "Kritik seviye", tur: "miktar" },
    { a: "cikan", ad: "90 günde çıkan", tur: "miktar", top: "toplam" },
    { a: "yeter", ad: "Yeteceği süre", tur: "gun", gizli: true },
    { a: "sonSatis", ad: "Son çıkış", tur: "tarih" },
    { a: "fiyat", ad: "Satış fiyatı", tur: "tl" },
    { a: "satisDegeri", ad: "Satış değeri", tur: "tl", top: "toplam", gizli: true },
    { a: "ort", ad: "Ort. maliyet", tur: "tl", yetki: "maliyet" },
    { a: "deger", ad: "Stok değeri", tur: "tl", top: "toplam", yetki: "maliyet" },
  ],
  hazir: [
    { ad: "Stokta olanlar", sorgu: "s_aktif=Evet&s_durum=Yeterli&s_durum=Kritik" },
    { ad: "Sipariş verilecekler", sorgu: "s_aktif=Evet&s_durum=Kritik&s_durum=Yok&s_durum=Eksi&sirala=-cikan&kol=kod,urun,grup,marka,tedarikci,durum,miktar,kritik,cikan,yeter,sonSatis" },
    { ad: "Gruba göre stok", sorgu: "s_aktif=Evet&g1=grup&gor=ozet" },
    { ad: "Hareketsiz ürünler", sorgu: "s_aktif=Evet&s_durum=Yeterli&s_durum=Kritik&sirala=cikan" },
    { ad: "Bütün kartlar", sorgu: "" },
  ],
  veri: async () => {
    const [urunler, cikis, eskiler] = await Promise.all([
      db.urun.findMany({ where: { tur: { notIn: ["ARAC", "HIZMET"] } }, include: { ...URUN.include, tedarikci: { select: { unvan: true } }, yeniUrun: { select: { kod: true } } } }),
      // çıkış: satış ve servis; iadeyle ya da iptalle dönen düşülür (mal kabul ve alış iptali satışa bağlı değildir)
      db.$queryRaw<{ urunId: number; cikan: number | null; son: Date | null }[]>`
        SELECT "urunId", (-sum(miktar) FILTER (WHERE tarih >= ${utc(new Date(Date.now() - GUN90 * 86_400_000))}::timestamp))::float AS cikan, max(tarih) FILTER (WHERE tur IN ('SATIS', 'SERVIS')) AS son
        FROM "StokHareketi" WHERE "satisId" IS NOT NULL OR "servisId" IS NOT NULL GROUP BY "urunId"`,
      eskiStoklar(db),
    ]);
    const c = new Map(cikis.map((x) => [x.urunId, x]));
    return urunler.map((u): Satir => {
      const m = s0(u.miktar), x = c.get(u.id), cikan = Math.max(0, miktarYuvarla(x?.cikan ?? 0)), ort = n(u.ortMaliyet), fiyat = n(u.satisFiyati);
      return {
        _yol: `/stok/${u.id}`, ...urunAlanlari(u), barkod: u.barkod, parcaKodu: u.ureticiKodu, tedarikci: u.tedarikci?.unvan ?? null, raf: u.raf, durum: DURUM_AD[parcaDurumu(m, n(u.kritikStok), { yeni: !!u.yeniUrunId, eskiStok: eskiler.get(u.id) ?? 0 })], aktif: evet(u.aktif), yeni: u.yeniUrun?.kod ?? null, miktar: m, kritik: n(u.kritikStok), cikan,
        yeter: cikan > 0 && m > 0 ? Math.round(m / (cikan / GUN90)) : null, sonSatis: x?.son ?? null, fiyat, satisDegeri: fiyat !== null && m > 0 ? para(fiyat * m) : null, ort, deger: ort !== null && m > 0 ? para(ort * m) : null,
      };
    });
  },
};

const donemOzeti: Rapor = {
  a: "stok-donem", modul: "stok", ad: "Dönemlik stok giriş çıkış", yetki: ["stok.gor"], donem: { ad: "Dönem", varsayilan: "ay" }, sirala: "urun", olcu: "satilan",
  aciklama: "Her ürünün dönem başı miktarı, dönemde giren (tedarikçiye iade ve fatura iptali düşülmüş), satılan, serviste kullanılan, sayım ve fire farkı ile dönem sonu miktarı. Hareketi ve stoğu olmayan ürün yazılmaz.",
  kolonlar: [
    ...URUN_KOLON,
    { a: "acilis", ad: "Dönem başı", tur: "miktar", top: "toplam" },
    { a: "giren", ad: "Giren (net)", tur: "miktar", top: "toplam" },
    { a: "satilan", ad: "Satılan (net)", tur: "miktar", top: "toplam" },
    { a: "servis", ad: "Serviste kullanılan", tur: "miktar", top: "toplam" },
    { a: "diger", ad: "Sayım, fire, diğer", tur: "miktar", top: "toplam" },
    { a: "kapanis", ad: "Dönem sonu", tur: "miktar", top: "toplam" },
    { a: "satilanMaliyet", ad: "Satılan ve kullanılanın maliyeti", tur: "tl", top: "toplam", yetki: "maliyet" },
  ],
  hazir: [{ ad: "Ürün ürün", sorgu: "" }, { ad: "Gruba göre", sorgu: "g1=grup&gor=ozet" }, { ad: "En çok satılanlar", sorgu: "sirala=-satilan" }],
  veri: async (b) => {
    const [urunler, t] = await Promise.all([
      db.urun.findMany({ where: { tur: { notIn: ["ARAC", "HIZMET"] } }, ...URUN }),
      db.$queryRaw<{ urunId: number; acilis: number; giren: number; satilan: number; servis: number; net: number; maliyet: number }[]>`
        SELECT "urunId",
          coalesce(sum(miktar) FILTER (WHERE tarih < ${utc(b.bas)}::timestamp), 0)::float AS acilis,
          coalesce(sum(miktar) FILTER (WHERE tarih >= ${utc(b.bas)}::timestamp AND ("tur" IN ('ALIS', 'ACILIS', 'ALIS_IADE') OR ("tur" = 'IPTAL' AND "satisId" IS NULL AND "servisId" IS NULL))), 0)::float AS giren,
          coalesce(-sum(miktar) FILTER (WHERE tarih >= ${utc(b.bas)}::timestamp AND "satisId" IS NOT NULL), 0)::float AS satilan,
          coalesce(-sum(miktar) FILTER (WHERE tarih >= ${utc(b.bas)}::timestamp AND "satisId" IS NULL AND "servisId" IS NOT NULL), 0)::float AS servis,
          coalesce(sum(miktar) FILTER (WHERE tarih >= ${utc(b.bas)}::timestamp), 0)::float AS net,
          coalesce(-sum(miktar * "birimMaliyet") FILTER (WHERE tarih >= ${utc(b.bas)}::timestamp AND ("satisId" IS NOT NULL OR "servisId" IS NOT NULL)), 0)::float AS maliyet
        FROM "StokHareketi" WHERE tarih < ${utc(b.bit)}::timestamp GROUP BY "urunId"`,
    ]);
    const m = new Map(t.map((x) => [x.urunId, x]));
    return urunler.flatMap((u): Satir[] => {
      const x = m.get(u.id);
      if (!x || !(x.acilis || x.net || x.giren || x.satilan || x.servis)) return [];
      const y = miktarYuvarla;
      return [{ _yol: `/stok/${u.id}`, ...urunAlanlari(u), acilis: y(x.acilis), giren: y(x.giren), satilan: y(x.satilan), servis: y(x.servis), diger: y(x.net - x.giren + x.satilan + x.servis), kapanis: y(x.acilis + x.net), satilanMaliyet: para(x.maliyet) }];
    });
  },
};

const hareketler: Rapor = {
  a: "stok-hareketleri", modul: "stok", ad: "Stok hareketleri", yetki: ["stok.gor"], donem: { ad: "Hareket tarihi", varsayilan: "30" }, sirala: "-tarih",
  aciklama: "Stoğa giren ve çıkan her hareket, belgesi ve kaydedeniyle. Çıkışlar eksi yazılır.",
  kolonlar: [
    { a: "tarih", ad: "Zaman", tur: "zaman" },
    ...URUN_KOLON,
    { a: "tur", ad: "Hareket türü", tur: "metin", suz: true, grup: true },
    { a: "depo", ad: "Depo", tur: "metin", suz: true, grup: true, cokluDepo: true },
    { a: "belge", ad: "Belge", tur: "metin" },
    { a: "aciklama", ad: "Açıklama", tur: "metin" },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true },
    { a: "miktar", ad: "Miktar", tur: "miktar", top: "toplam" },
    { a: "bakiye", ad: "Kalan stok", tur: "miktar" },
    { a: "maliyet", ad: "Birim maliyet", tur: "tl", yetki: "maliyet", gizli: true },
    { a: "tutar", ad: "Maliyet tutarı", tur: "tl", top: "toplam", yetki: "maliyet" },
  ],
  hazir: [{ ad: "Hareket listesi", sorgu: "" }, { ad: "Hareket türüne göre", sorgu: "g1=tur&gor=ozet" }, { ad: "Fire, kayıp ve sayım farkı", sorgu: "donem=365&s_tur=Çıkış&s_tur=Sayım farkı" }, { ad: "Ürün ürün dökümlü", sorgu: "g1=urun&sirala=tarih" }],
  veri: async (b) =>
    (await db.stokHareketi.findMany({
      where: { tarih: { gte: b.bas, lt: b.bit } }, orderBy: { id: "asc" },
      include: { urun: URUN, satis: { select: { belgeNo: true, formNo: true } }, servis: { select: { belgeNo: true, servisNo: true } }, stokGiris: { select: { girisNo: true, faturaNo: true } }, malKabul: { select: { belgeNo: true } }, alisIade: { select: { belgeNo: true } }, sayim: { select: { sayimNo: true } }, depo: { select: { ad: true } }, transfer: { select: { belgeNo: true } }, irsaliye: { select: { belgeNo: true } } },
    })).map((h): Satir => {
      const mal = n(h.birimMaliyet);
      const belge = h.satis ? `Satış ${belgeNoGoster(h.satis.belgeNo, h.satis.formNo)}` : h.servis ? `Servis ${belgeNoGoster(h.servis.belgeNo, h.servis.servisNo)}` : h.alisIade ? `Alış iadesi ${h.alisIade.belgeNo}` : h.malKabul ? `Mal kabul ${h.malKabul.belgeNo}` : h.stokGiris ? `Fatura ${h.stokGiris.faturaNo ?? h.stokGiris.girisNo}` : h.sayim ? `Sayım ${h.sayim.sayimNo}` : h.transfer ? `Transfer ${h.transfer.belgeNo}` : h.irsaliye ? `İrsaliye ${h.irsaliye.belgeNo}` : null;
      return { _yol: `/stok/${h.urunId}`, tarih: h.tarih, ...urunAlanlari(h.urun), tur: STOK_HAREKET_AD[h.tur] ?? h.tur, depo: h.depo.ad, belge, aciklama: h.aciklama, kaydeden: h.kaydeden, miktar: s0(h.miktar), bakiye: s0(h.bakiye), maliyet: mal, tutar: mal === null ? null : para(s0(h.miktar) * mal) };
    }),
};

const alislar: Rapor = {
  a: "alislar", modul: "stok", ad: "Alış raporu", yetki: ["stok.gor", "maliyet"], donem: { ad: "Fatura tarihi", varsayilan: "ay" }, sirala: "-tarih", olcu: "toplam",
  aciklama: "Tedarikçi faturalarının (stok girişlerinin) satır dökümü: ne, kimden, kaça alındı. Tedarikçiye iadeler kendi tarihinde eksi yazılır, iptal edilen faturalar yazılmaz. Araç alışları Araç alış ve maliyet dökümündedir.",
  kolonlar: [
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "kayit", ad: "Kayıt", tur: "metin", suz: true, grup: true },
    { a: "giris", ad: "Giriş no", tur: "metin", gizli: true },
    { a: "fatura", ad: "Fatura no", tur: "metin", grup: true },
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true },
    ...URUN_KOLON,
    { a: "faturaAdi", ad: "Faturadaki ad", tur: "metin", gizli: true },
    { a: "miktar", ad: "Miktar", tur: "miktar", top: "toplam" },
    { a: "fiyat", ad: "Birim fiyat", tur: "tl" },
    { a: "kdvOrani", ad: "KDV oranı", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "tutar", ad: "Tutar (KDV hariç)", tur: "tl", top: "toplam" },
    { a: "kdv", ad: "KDV", tur: "tl", top: "toplam" },
    { a: "toplam", ad: "Toplam", tur: "tl", top: "toplam" },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true, gizli: true },
  ],
  hazir: [{ ad: "Alış listesi", sorgu: "" }, { ad: "Tedarikçiye göre", sorgu: "donem=365&g1=tedarikci&gor=ozet" }, { ad: "Fatura fatura", sorgu: "g1=tedarikci&g2=fatura&gor=ozet" }, { ad: "Ürünün alış fiyatı geçmişi", sorgu: "donem=365&s_kayit=Alış&g1=urun&sirala=-tarih" }, { ad: "Aylara göre (12 ay)", sorgu: "donem=365&g1=tarih@ay&gor=ozet" }],
  veri: async (b) => {
    const tarih = gunAraligi(b);
    const GIRIS = { include: { tedarikci: { select: { unvan: true } } } } as const;
    const [kalemler, iadeler] = await Promise.all([
      db.stokGirisKalemi.findMany({ where: { giris: { tarih, iptalZamani: null } }, include: { urun: URUN, giris: GIRIS } }),
      db.alisIadeKalemi.findMany({ where: { iade: { tarih, iptalZamani: null } }, include: { iade: true, girisKalemi: { include: { urun: URUN, giris: GIRIS } } } }),
    ]);
    const satir = (x: (typeof kalemler)[number], kayit: Satir, miktar: number, tutar: number): Satir => {
      const kdv = para(tutar * s0(x.kdvOrani));
      return { _yol: `/stok/giris/${x.girisId}`, giris: String(x.giris.girisNo), tedarikci: x.giris.tedarikci?.unvan ?? null, ...urunAlanlari(x.urun), faturaAdi: x.faturaAdi, miktar, fiyat: s0(x.birimFiyat), kdvOrani: yuzde(x.kdvOrani), tutar, kdv, toplam: para(tutar + kdv), ...kayit };
    };
    return [
      ...kalemler.map((x) => satir(x, { kayit: "Alış", tarih: x.giris.tarih, fatura: x.giris.faturaNo, kaydeden: x.giris.kaydeden }, s0(x.miktar), s0(x.tutar))),
      ...iadeler.map((x) => satir(x.girisKalemi, { kayit: "Alış iadesi", tarih: x.iade.tarih, fatura: x.iade.faturaNo, kaydeden: x.iade.kaydeden }, -miktarYuvarla(s0(x.stoktan) + s0(x.alinmayan)), -s0(x.tutar))),
    ];
  },
};

const tedarikciler: Rapor = {
  a: "parca-tedarikcileri", modul: "stok", ad: "Parça tedarikçileri ve fiyatları", yetki: ["stok.gor"], sirala: "urun",
  aciklama: "Her parçanın alındığı firmalar, firmadaki kodu ve geçerli fiyatı: son alış faturası ya da karta elle yazılan fiyat, hangisi yeniyse. Fiyatlar KDV hariçtir; dövizli fiyat bugünkü kayıtlı kurla TL'ye çevrilip karşılaştırılır.",
  kolonlar: [
    ...URUN_KOLON,
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true },
    { a: "tedarikciKodu", ad: "Tedarikçideki kodu", tur: "metin" },
    { a: "ana", ad: "Ana tedarikçi", tur: "metin", suz: true, gizli: true },
    { a: "fiyat", ad: "Birim fiyat (TL)", tur: "tl", yetki: "maliyet" },
    { a: "enUcuz", ad: "En ucuz", tur: "metin", suz: true, yetki: "maliyet" },
    { a: "firmaFiyati", ad: "Firmanın fiyatı", tur: "metin", yetki: "maliyet", gizli: true },
    { a: "kur", ad: "Kur", tur: "metin", yetki: "maliyet" },
    { a: "kaynak", ad: "Nereden", tur: "metin", suz: true, yetki: "maliyet" },
    { a: "gun", ad: "Fiyat günü", tur: "tarih", yetki: "maliyet" },
  ],
  hazir: [{ ad: "Bütün firmalar", sorgu: "" }, { ad: "Tedarikçiye göre", sorgu: "g1=tedarikci&sirala=urun" }],
  veri: async () => {
    const urunler = await db.urun.findMany({ where: { tur: { not: "ARAC" }, tedarikciler: { some: {} } }, ...URUN });
    const m = await tedarikciFiyatlari(db, urunler.map((u) => u.id));
    return urunler.flatMap((u): Satir[] => (m.get(u.id) ?? []).map((x) => ({
      _yol: `/stok/${u.id}`, ...urunAlanlari(u), tedarikci: x.unvan, tedarikciKodu: x.kod, ana: evet(x.ana), fiyat: x.tl, enUcuz: x.enUcuz ? "Evet" : null, firmaFiyati: x.fiyat === null ? null : birimFiyatYaz(x.fiyat, x.birim),
      kur: kurAciklamasi(x) || null, kaynak: x.kaynak === "fatura" ? "Alış faturası" : x.kaynak === "elle" ? "Elle yazılan" : null, gun: x.gun ? new Date(`${x.gun}T00:00:00Z`) : null,
    })));
  },
};

const kabuller: Rapor = {
  a: "mal-kabuller", modul: "stok", ad: "Mal kabul raporu", yetki: ["stok.kabul"], donem: { ad: "Geliş tarihi", varsayilan: "90" }, sirala: "-tarih", olcu: "gelen",
  aciklama: "Tamamlanan mal kabullerin satırları: belgede yazan, gelen, hasarlı ve stoğa giren miktar. Sayımı süren kabuller yazılmaz.",
  kolonlar: [
    { a: "belge", ad: "Kabul no", tur: "metin", grup: true },
    { a: "tarih", ad: "Geliş tarihi", tur: "tarih" },
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true },
    { a: "irsaliye", ad: "İrsaliye no", tur: "metin" },
    { a: "faturali", ad: "Faturası işlendi", tur: "metin", suz: true, grup: true },
    { a: "kod", ad: "Kod", tur: "metin", gizli: true },
    { a: "urun", ad: "Ürün", tur: "metin", grup: true },
    { a: "sonuc", ad: "Sonuç", tur: "metin", suz: true, grup: true },
    { a: "beklenen", ad: "Belgede", tur: "miktar", top: "toplam" },
    { a: "gelen", ad: "Gelen", tur: "miktar", top: "toplam" },
    { a: "hasarli", ad: "Hasarlı", tur: "miktar", top: "toplam" },
    { a: "kabul", ad: "Stoğa giren", tur: "miktar", top: "toplam" },
    { a: "not", ad: "Not", tur: "metin", gizli: true },
    { a: "tamamlayan", ad: "Tamamlayan", tur: "metin", suz: true, grup: true, gizli: true },
  ],
  hazir: [{ ad: "Kabul satırları", sorgu: "" }, { ad: "Eksik ve fazla gelenler", sorgu: "donem=365&s_sonuc=Eksik&s_sonuc=Fazla&s_sonuc=Belgede yok&s_sonuc=Gelmedi / sayılmadı" }, { ad: "Tedarikçiye göre", sorgu: "donem=365&g1=tedarikci&g2=sonuc&gor=ozet" }, { ad: "Faturası beklenenler", sorgu: "donem=tumu&s_faturali=Hayır&g1=belge" }],
  veri: async (b) =>
    (await db.malKabul.findMany({ where: { durum: "TAMAMLANDI", tarih: gunAraligi(b) }, include: { tedarikci: { select: { unvan: true } }, satirlar: { orderBy: { sira: "asc" }, include: { urun: { select: { kod: true, ad: true, tur: true } } } } } })).flatMap((m) => {
      const belgeli = m.satirlar.some((x) => x.beklenen !== null);
      return m.satirlar.map((x): Satir => {
        const d = kabulSatirDurumu({ beklenen: n(x.beklenen), gelen: s0(x.gelen), hasarli: s0(x.hasarli), hizmet: x.urun?.tur === "HIZMET" }, belgeli);
        return { _yol: `/stok/kabul/${m.id}`, belge: m.belgeNo, tarih: m.tarih, tedarikci: m.tedarikci.unvan, irsaliye: m.irsaliyeNo, faturali: m.bedelsiz ? "Bedelsiz" : evet(!!m.stokGirisId), kod: x.urun?.kod ?? null, urun: x.urun?.ad ?? x.belgeAdi, sonuc: KABUL_SATIR_AD[d.durum][1], beklenen: n(x.beklenen), gelen: s0(x.gelen), hasarli: s0(x.hasarli), kabul: d.kabul, not: x.not, tamamlayan: m.tamamlayan };
      });
    }),
};

const sayimlar: Rapor = {
  a: "sayim-farklari", modul: "stok", ad: "Sayım farkları", yetki: ["stok.sayim"], donem: { ad: "Kapanış tarihi", varsayilan: "365" }, sirala: "-tarih", olcu: "deger",
  aciklama: "Kapatılan stok sayımlarında sistemdeki ve sayılan miktar. Fark değeri, bugünkü ortalama maliyetle hesaplanır.",
  kolonlar: [
    { a: "sayim", ad: "Sayım", tur: "metin", grup: true },
    { a: "tarih", ad: "Kapanış", tur: "tarih" },
    ...URUN_KOLON,
    { a: "raf", ad: "Raf", tur: "metin", grup: true },
    { a: "sonuc", ad: "Sonuç", tur: "metin", suz: true, grup: true },
    { a: "sistem", ad: "Sistemde", tur: "miktar", top: "toplam" },
    { a: "sayilan", ad: "Sayılan", tur: "miktar", top: "toplam" },
    { a: "fark", ad: "Fark", tur: "miktar", top: "toplam" },
    { a: "deger", ad: "Fark değeri", tur: "tl", top: "toplam", yetki: "maliyet" },
  ],
  hazir: [{ ad: "Fark çıkanlar", sorgu: "s_sonuc=Eksik&s_sonuc=Fazla" }, { ad: "Sayıma göre özet", sorgu: "g1=sayim&g2=sonuc&gor=ozet" }, { ad: "Sayılan bütün ürünler", sorgu: "" }],
  veri: async (b) =>
    (await db.sayimSatiri.findMany({ where: { sayim: { durum: "KAPALI", kapanis: { gte: b.bas, lt: b.bit } } }, include: { sayim: true, urun: URUN } })).map((x): Satir => {
      const fark = miktarYuvarla(s0(x.sayilan) - s0(x.sistem));
      return { _yol: `/stok/sayim/${x.sayimId}`, sayim: `${x.sayim.sayimNo}: ${x.sayim.aciklama}`, tarih: x.sayim.kapanis, ...urunAlanlari(x.urun), raf: x.urun.raf, sonuc: fark < 0 ? "Eksik" : fark > 0 ? "Fazla" : "Tam", sistem: s0(x.sistem), sayilan: s0(x.sayilan), fark, deger: para(fark * s0(x.urun.ortMaliyet)) };
    }),
};

export const STOK_RAPORLARI = [durum, donemOzeti, hareketler, alislar, tedarikciler, kabuller, sayimlar];

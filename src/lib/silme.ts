import "server-only";
import { Prisma, type FinansHesabi } from "@prisma/client";
import { aracBorcunuGeriAl } from "./aracAlis";
import { db } from "./db";
import { hesapBolumu } from "./hesapBolum";
import { KISISEL_ALANLAR, KISISEL_KAYIT_ALANLARI } from "./kisiselVeriHesap";
import { duzenlemeEngeli, kendiDisi, yetkiVar, type Yetki, type Yetkili } from "./yetki";

/**
 * Kayıt silme (tüm modüller için ortak kural).
 * Bir kayıt yalnızca hiçbir hareket ya da belgede kullanılmıyorsa silinir; kullanılıyorsa nerede kullanıldığı
 * söylenir ve pasif yapılması önerilir. Kullanım, şemadaki ilişkilerden otomatik bulunur: yeni bir modül
 * eklendiğinde ona bağlanan kayıtlar da kendiliğinden sayılır. Kayda ait alt kayıtlar (ürünün vergi seçimi,
 * teklifin kalemleri gibi, şemada onDelete: Cascade olanlar) onunla birlikte silinir.
 * Satış, tahsilat, iade, stok girişi gibi mali belgeler silinmez; iptal edilir (ters kayıt).
 */

type Tanim = {
  model: Prisma.ModelName;
  ad: string;
  yetki: Yetki;
  liste?: string | ((kayit: object) => string); // silindikten sonra dönülecek sayfa
  sahipli?: Prisma.ModelName[]; // geçmiş sayılmayan, kayıtla birlikte silinen bağlı kayıtlar
  engel?: (id: number, k: Yetkili) => Promise<string | null>;
  once?: (tx: Prisma.TransactionClient, id: number) => Promise<void>; // silmeyle aynı işlemde, silmeden önce
};

export const SILINEBILIR = {
  urun: { model: "Urun", ad: "ürün kartı", yetki: "stok.kart", liste: "/stok" },
  cari: { model: "Cari", ad: "müşteri", yetki: "kayit.sil", liste: "/musteriler" },
  arac: { model: "Arac", ad: "araç", yetki: "kayit.sil", liste: "/araclar", sahipli: ["KonumTransferi"], once: aracBorcunuGeriAl },
  teklif: {
    model: "Teklif",
    ad: "teklif",
    yetki: "teklif",
    liste: "/teklifler",
    engel: async (id, k) => {
      const t = await db.teklif.findUnique({ where: { id }, select: { satisId: true, saticiId: true } });
      if (t?.satisId) return "Satışa dönüşmüş teklif silinemez.";
      if (t && kendiDisi(k, t.saticiId)) return "Yalnızca kendi teklifinizi silebilirsiniz.";
      return null;
    },
  },
  surec: {
    model: "Surec",
    ad: "süreç",
    yetki: "akis",
    liste: "/akis",
    engel: async (id, k) => {
      const s = await db.surec.findUnique({ where: { id }, select: { saticiId: true } });
      return s && !yetkiVar(k, "akis.tumu") && s.saticiId !== k.id ? "Yalnızca kendi sürecinizi silebilirsiniz." : null;
    },
  },
  randevu: {
    model: "ServisRandevu",
    ad: "randevu",
    yetki: "kayit.sil",
    liste: "/servis/randevu",
    engel: async (id) => ((await db.servisRandevu.count({ where: { id, servisId: { not: null } } })) ? "Servise alınmış randevu silinemez." : null),
  },
  servisPaketi: { model: "ServisPaketi", ad: "hazır servis işi", yetki: "servis.paket", liste: "/servis/isler" },
  tekrarlayan: { model: "TekrarlayanGider", ad: "tekrarlayan gider", yetki: "finans.islem", liste: "/finans/tekrar" },
  personelBelge: {
    model: "PersonelBelge", ad: "personel belgesi", yetki: "personel.duzenle",
    engel: async (_, k) => (yetkiVar(k, "personel.ozel") ? null : "Belgeleri yalnız personelin kişisel bilgilerini görebilen siler."),
  },
  personel: { model: "Personel", ad: "personel kartı", yetki: "personel.duzenle", liste: "/personel" },
  siparis: { model: "SatinalmaSiparisi", ad: "satın alma siparişi", yetki: "stok.siparis", liste: "/stok/siparis" },
  musteriSiparisi: {
    model: "MusteriSiparisi",
    ad: "müşteri siparişi",
    yetki: "kayit.sil",
    liste: "/musteri-siparis",
    engel: async (id) => ((await db.musteriSiparisTeslimi.count({ where: { satir: { siparisId: id } } })) ? "Malı verilmiş sipariş silinemez; kalanı istenmiyorsa iptal edin." : null),
  },
  akisAsama: { model: "AkisAsama", ad: "aşama", yetki: "ayarlar" },
  akisAdimi: { model: "AkisAdimi", ad: "adım", yetki: "ayarlar" },
  izinMetni: { model: "IzinMetni", ad: "izin metni", yetki: "ayarlar", liste: "/ayarlar/akis" },
  finansHesabi: { model: "FinansHesabi", ad: "hesap", yetki: "finans.islem", liste: (h) => `/${hesapBolumu((h as FinansHesabi).tur)}` },
  finansKategori: { model: "FinansKategori", ad: "kategori", yetki: "ayarlar" },
  odemeTanimi: {
    model: "OdemeTanimi",
    ad: "ödeme yöntemi",
    yetki: "ayarlar",
    engel: async (id) => ((await db.odemeTanimi.count({ where: { aktif: true, NOT: { id } } })) ? null : "Son ödeme yöntemi silinemez."),
  },
  depo: {
    model: "Depo",
    ad: "depo",
    yetki: "ayarlar",
    engel: async (id) => {
      const d = await db.depo.findUnique({ where: { id }, select: { varsayilan: true, stoklar: { where: { miktar: { not: 0 } }, take: 1 } } });
      if (id === 1) return "İlk depo silinemez: depo seçilmeden yapılan eski kayıtlar ona bağlıdır. Adını değiştirebilir, varsayılan değilse pasif yapabilirsiniz.";
      if (d?.varsayilan) return "Varsayılan depo silinemez; önce başka bir depoyu varsayılan yapın.";
      return d?.stoklar.length ? "Bu depoda stok var; önce başka depoya transfer edin." : null;
    },
  },
  konum: { model: "Konum", ad: "konum", yetki: "ayarlar" },
  kdvOrani: { model: "KdvOrani", ad: "KDV oranı", yetki: "ayarlar" },
  otvOrani: { model: "OtvOrani", ad: "ÖTV oranı", yetki: "ayarlar" },
  vergiTanimi: { model: "VergiTanimi", ad: "vergi tanımı", yetki: "ayarlar" },
  kontrolMaddesi: { model: "KontrolMaddesi", ad: "kontrol maddesi", yetki: "ayarlar" },
  urunGrubu: { model: "UrunGrubu", ad: "ürün grubu", yetki: "ayarlar" },
  urunMarkasi: { model: "UrunMarkasi", ad: "ürün markası", yetki: "ayarlar" },
  etiketSablonu: { model: "EtiketSablonu", ad: "etiket şablonu", yetki: "ayarlar", liste: "/ayarlar/stok" },
  aracTipi: { model: "AracTipi", ad: "araç tipi", yetki: "ayarlar" },
  marka: { model: "Marka", ad: "marka", yetki: "ayarlar" },
  aracModeli: { model: "AracModeli", ad: "model", yetki: "ayarlar" },
  firma: {
    model: "Firma",
    ad: "firma",
    yetki: "ayarlar",
    engel: async (id) => {
      const f = await db.firma.findUnique({ where: { id }, select: { varsayilan: true } });
      if (f?.varsayilan && (await db.firma.count({ where: { NOT: { id } } }))) return "Varsayılan firma silinemez; önce başka bir firmayı varsayılan yapın.";
      return null;
    },
  },
  kullanici: {
    model: "Kullanici",
    ad: "kullanıcı",
    yetki: "kullanici.yonet",
    liste: "/ayarlar/kullanicilar",
    sahipli: ["SatisHedefi"],
    engel: async (id, k) => {
      if (id === k.id) return "Kendi kullanıcınızı silemezsiniz.";
      const u = await db.kullanici.findUnique({ where: { id }, select: { id: true, rol: true, ozelYetki: true, yetkiler: true } });
      const engel = u && duzenlemeEngeli(k, u);
      if (engel) return engel;
      if (u?.rol === "YONETICI" && (await db.kullanici.count({ where: { rol: "YONETICI", aktif: true, NOT: { id } } })) === 0) return "Son yönetici silinemez.";
      return null;
    },
  },
} satisfies Record<string, Tanim>;

export type SilinebilirTur = keyof typeof SILINEBILIR;

export const MODEL_AD: Partial<Record<Prisma.ModelName, string>> = {
  StokHareketi: "stok hareketi",
  Cari: "birleştirilmiş eski kart",
  CariYetkili: "yetkili kişi",
  BekleyenSatis: "beklemedeki satış",
  CariBirlestirme: "kart birleştirme kaydı",
  Gorev: "görev",
  ServisKaydi: "servis kaydı",
  ServisKalemi: "servis satırı",
  ServisPaketKalemi: "hazır servis işi",
  KasaSayimi: "kasa sayımı",
  GarantiTalebi: "garanti talebi",
  TekrarlayanGider: "tekrarlayan gider",
  DepoTransfer: "depo transferi",
  DepoTransferKalemi: "depo transferi satırı",
  Sayim: "sayım",
  StokGiris: "stok girişi",
  StokGirisKalemi: "stok giriş satırı",
  SayimSatiri: "sayım satırı",
  MalKabul: "mal kabul",
  AlisIade: "alış iadesi",
  SatinalmaSiparisi: "satın alma siparişi",
  SiparisSatiri: "sipariş satırı",
  MusteriSiparisi: "müşteri siparişi",
  MusteriSiparisSatiri: "müşteri siparişi satırı",
  MalKabulSatiri: "mal kabul satırı",
  Satis: "satış",
  Irsaliye: "sevk irsaliyesi",
  IrsaliyeKalemi: "irsaliye satırı",
  SatisKalemi: "satış kalemi",
  Teklif: "teklif",
  TeklifKalemi: "teklif kalemi",
  CariHareket: "cari hareket",
  Tahsilat: "tahsilat",
  Arac: "araç",
  AracModeli: "model",
  KonumTransferi: "konum transferi",
  Garanti: "garanti kaydı",
  Surec: "satış süreci",
  SurecAdimi: "işaretlenmiş adım",
  AkisAdimi: "akış adımı",
  IzinKaydi: "izin kaydı",
  ServisRandevu: "servis randevusu",
  Urun: "ürün",
  UrunTedarikci: "tedarikçisi olduğu ürün",
  UrunVergi: "ürün kartı",
  UrunUyum: "uyumlu ürün",
  ServisPaketModeli: "hazır servis işi",
  FaturaEsleme: "fatura eşlemesi",
  SatisHedefi: "satış hedefi",
  AracAlisFaturasi: "araç alış faturası",
  AracAlisIade: "tedarikçiye araç iadesi",
  AracAlisIadeKalemi: "tedarikçiye iade",
  HesapHareketi: "hesap hareketi",
  KurFarki: "kur farkı",
  CariFisi: "cari fişi",
  Personel: "personel kartı",
  PersonelHareket: "maaş ve ödeme hareketi",
  PersonelIzin: "personel izni",
  GeriOdeme: "iade ödemesi",
  VerilenEvrak: "verilen çek / senet",
  OdemeTanimi: "ödeme yönteminin varsayılan hesabı",
};

/** Denetim kaydına yazılmayan kişisel alanlar */
const KISISEL: Partial<Record<Prisma.ModelName, readonly string[]>> = {
  Cari: Object.keys(KISISEL_ALANLAR),
  Personel: ["adSoyad", "tckn", "dogumTarihi", "telefon", "eposta", "adres", "iban", "acilKisi", "acilTelefon", "cikisNedeni", "not"],
  Teklif: KISISEL_KAYIT_ALANLARI,
  Surec: KISISEL_KAYIT_ALANLARI,
  MusteriSiparisi: ["not", "aramaNotu", "iptalNedeni"],
  ServisRandevu: [...KISISEL_KAYIT_ALANLARI, "plaka", "seriNo", "konu", "iptalNedeni"],
};

type Delege = { count(a: object): Promise<number>; findMany(a: object): Promise<object[]>; deleteMany(a: object): Promise<unknown>; findUnique(a: object): Promise<object | null>; delete(a: object): Promise<unknown> };
const delege = (tx: Prisma.TransactionClient | typeof db, model: Prisma.ModelName) => (tx as unknown as Record<string, Delege>)[model[0].toLowerCase() + model.slice(1)];

/** Bu modele yabancı anahtarla bağlanan ilişkiler (birlikte silinen ya da silinince bağı boşalan kayıtlar hariç) */
function baglantilar(model: Prisma.ModelName, sahipli: Prisma.ModelName[] = []) {
  const sonuc: { model: Prisma.ModelName; alan: string; sahipli: boolean }[] = [];
  for (const m of Prisma.dmmf.datamodel.models) {
    for (const f of m.fields) {
      if (f.kind !== "object" || f.type !== model || !f.relationFromFields?.length || f.relationOnDelete === "Cascade" || f.relationOnDelete === "SetNull") continue;
      sonuc.push({ model: m.name as Prisma.ModelName, alan: f.relationFromFields[0], sahipli: sahipli.includes(m.name as Prisma.ModelName) });
    }
  }
  return sonuc;
}

/** Kaydın kullanıldığı yerler: "3 satış kalemi, 12 stok hareketi" */
export async function kullanimlar(model: Prisma.ModelName, id: number, sahipli: Prisma.ModelName[] = []) {
  const say = await Promise.all(
    baglantilar(model, sahipli)
      .filter((b) => !b.sahipli)
      .map(async (b) => ({ ad: MODEL_AD[b.model] ?? b.model, adet: await delege(db, b.model).count({ where: { [b.alan]: id } }) })),
  );
  const toplam = new Map<string, number>();
  for (const s of say) if (s.adet) toplam.set(s.ad, (toplam.get(s.ad) ?? 0) + s.adet);
  return [...toplam.entries()].map(([ad, adet]) => `${adet.toLocaleString("tr-TR")} ${ad}`);
}

/**
 * Birden çok kaydın kullanıldığı yerler: kayıt no → "2 satış kalemi, 1 teklif kalemi". `haric`, o modelde kullanım
 * sayılmayacak kayıtların dışında kalanları seçen koşuldur (ör. toplu yüklemenin kendi açılış hareketi).
 * `sahipli` kayıtlar tek kayıt silmedeki gibi kullanım sayılmaz, silmeden önce çağıran siler.
 */
export async function topluKullanimlar(tx: Prisma.TransactionClient, model: Prisma.ModelName, idler: number[], haric: Partial<Record<Prisma.ModelName, object>> = {}, sahipli: Prisma.ModelName[] = []) {
  const say = new Map<number, Map<string, number>>();
  for (const b of baglantilar(model, sahipli).filter((x) => !x.sahipli)) {
    const l = (await delege(tx, b.model).findMany({ where: { [b.alan]: { in: idler }, ...haric[b.model] }, select: { [b.alan]: true } })) as Record<string, number>[];
    for (const x of l) {
      const m = say.get(x[b.alan]) ?? new Map<string, number>();
      const ad = MODEL_AD[b.model] ?? b.model;
      m.set(ad, (m.get(ad) ?? 0) + 1);
      say.set(x[b.alan], m);
    }
  }
  return new Map([...say].map(([id, m]) => [id, [...m].map(([ad, n]) => `${n.toLocaleString("tr-TR")} ${ad}`).join(", ")]));
}

async function sil(tx: Prisma.TransactionClient, t: Tanim, id: number, kayit: object, kullanici: string) {
  for (const b of baglantilar(t.model, t.sahipli).filter((x) => x.sahipli)) await delege(tx, b.model).deleteMany({ where: { [b.alan]: id } });
  await delege(tx, t.model).delete({ where: { id } });
  // silinen kaydın son hali denetim kaydında saklanır; müşterinin kişisel bilgileri silindikten sonra orada da kalmaz
  const saklanan = Object.fromEntries(Object.entries(kayit).filter(([a]) => !KISISEL[t.model]?.includes(a)));
  await tx.denetimKaydi.create({ data: { kullanici, islem: "SIL", tablo: t.model, kayitId: String(id), detay: JSON.parse(JSON.stringify(saklanan)) } });
}

/** Alış faturası iptalinde araçlar stoktan çıkar; birinin satışı, servisi ya da başka kaydı varsa hiçbiri silinmez. */
export async function araclariStoktanSil(tx: Prisma.TransactionClient, araclar: { id: number; sase: string }[], kullanici: string): Promise<string | null> {
  for (const a of araclar) {
    const kullanim = await kullanimlar("Arac", a.id, SILINEBILIR.arac.sahipli);
    if (kullanim.length) return `${a.sase} kullanılıyor (${kullanim.join(", ")}), stoktan çıkarılamaz. Araçlar kalacaksa "Yalnız borcu geri al" seçin.`;
  }
  for (const a of araclar) await sil(tx, SILINEBILIR.arac, a.id, await tx.arac.findUniqueOrThrow({ where: { id: a.id } }), kullanici);
  return null;
}

export type SilmeSonucu = { hata: string } | { tamam: true; liste?: string };

export async function kaydiSil(tur: SilinebilirTur, id: number, k: Yetkili & { kullaniciAdi: string }): Promise<SilmeSonucu> {
  const t: Tanim = SILINEBILIR[tur];
  if (!yetkiVar(k, t.yetki)) return { hata: "Bu kaydı silme yetkiniz yok." };
  const kayit = await delege(db, t.model).findUnique({ where: { id } });
  if (!kayit) return { hata: "Kayıt bulunamadı, sayfayı yenileyin." };
  const engel = await t.engel?.(id, k);
  if (engel) return { hata: engel };
  const kullanim = await kullanimlar(t.model, id, t.sahipli);
  if (kullanim.length) {
    const pasifOlur = Prisma.dmmf.datamodel.models.find((m) => m.name === t.model)?.fields.some((f) => f.name === "aktif");
    return { hata: `Bu ${t.ad} kullanılıyor (${kullanim.join(", ")}); geçmiş kayıtlar bozulmasın diye silinemez.${pasifOlur ? " Pasif yaparak listelerden kaldırabilirsiniz." : ""}` };
  }
  try {
    await db.$transaction(async (tx) => {
      await t.once?.(tx, id);
      await sil(tx, t, id, kayit, k.kullaniciAdi);
    });
  } catch (e) {
    // kontrolle silme arasında başka bir işlem kayda bağlandıysa
    if (e instanceof Prisma.PrismaClientKnownRequestError && (e.code === "P2003" || e.code === "P2014")) return { hata: `Bu ${t.ad} başka kayıtlarda kullanılıyor, silinemez.` };
    throw e;
  }
  return { tamam: true, liste: typeof t.liste === "function" ? t.liste(kayit) : t.liste };
}

import type { Rol } from "@prisma/client";

/**
 * Yetkiler: her ekran ve işlem buradaki bir anahtara bağlıdır. Rol yalnızca varsayılan yetki kümesini belirler;
 * kullanıcıya özel yetki verilirse rolünün varsayılanı yerine o küme geçerli olur. Yönetici her şeye yetkilidir.
 * finansal: para, bakiye, maliyet ya da kâr gösteren yetki. gerek: bu yetki verilmeden anlamı olmayan yetki.
 * Yeni modül kendi grubunu buraya ekler; özel yetkili kullanıcılarda yeni yetki kapalı başlar.
 * Saf modüldür (istemcide de kullanılır). Sayfa, işlem ve rota kontrolü: lib/oturum.ts yetkiIste.
 */
type Tanim = { ad: string; aciklama?: string; finansal?: true; gerek?: readonly string[] };

export const YETKI_GRUPLARI = [
  {
    ad: "İş akışı ve müşteri izinleri",
    yetkiler: {
      akis: { ad: "Satış iş akışı panelini kullanma", aciklama: "Kendi müşterileri: görüşme, aşama, adım ve hatırlatma" },
      "akis.tumu": { ad: "Bütün satıcıların süreçlerini görme ve yönetme", aciklama: "Devretme, zorunlu adım eksikken ilerletme ve kapatma", gerek: ["akis"] },
      "izin.al": { ad: "Müşteriden izin alma (KVKK, ticari ileti, beyan)", aciklama: "İmzalatma, kaydı görme ve yazdırma, geri çekme isteğini işleme" },
      "izin.yonet": { ad: "Bütün izin kayıtları ve İYS takibi", aciklama: "Toplu liste, dışa aktarma, İYS'ye işlendi işareti", gerek: ["izin.al"] },
      "kvkk.dokum": { ad: "Müşterinin kişisel veri dökümünü alma", aciklama: "Kişi kendi verisini isteyince: kimlik, satış, ödeme, servis, izin ve görüşme kayıtlarının tamamı", finansal: true, gerek: ["cari.gor", "cari.bakiye", "satis.gor", "satis.tumu", "izin.al"] },
      "kvkk.sil": { ad: "Müşterinin kişisel verilerini silme", aciklama: "Geri alınamaz. Süresi dolmamış mali belgeler korunur", finansal: true, gerek: ["cari.gor", "cari.bakiye", "satis.gor", "satis.tumu", "izin.al", "kvkk.dokum"] },
    },
  },
  {
    ad: "Satış ve teklif",
    yetkiler: {
      "satis.gor": { ad: "Satışları görme", aciklama: "Yalnız kendi yaptığı satışlar, tutarlarıyla", finansal: true },
      "satis.tumu": { ad: "Bütün satıcıların kayıtlarını görme", aciklama: "Herkesin satış, teklif ve tahsilatları, toplam ciro", finansal: true, gerek: ["satis.gor"] },
      "satis.arac": { ad: "Satış yapma: araç", aciklama: "Satış ekranında satışa araç ekler", gerek: ["satis.gor"] },
      "satis.hizli": { ad: "Satış yapma: parça, aksesuar, hizmet", aciklama: "Aynı satış ekranında araç dışı satır ekler", gerek: ["satis.gor"] },
      "satis.gecmis": { ad: "Geçmiş tarihli satış girme", aciklama: "Satış, ödemesi ve stok çıkışı yazılan güne işlenir; ileri tarih girilemez", gerek: ["satis.gor"] },
      "satis.iptal": { ad: "Satış iptal etme", gerek: ["satis.gor"] },
      "satis.iade": { ad: "İade alma", gerek: ["satis.gor"] },
      "satis.iadeIptal": { ad: "İade iptal etme", aciklama: "Yanlış girilen iadeyi geri alır: stok, müşteri hesabı, kasa ve araç iadeden önceki haline döner", finansal: true, gerek: ["satis.gor", "satis.iade"] },
      "satis.fatura": { ad: "Fatura kesme", aciklama: "Bu yetki yoksa satış kaydedilir, faturasını yetkili kişi keser", finansal: true, gerek: ["satis.gor", "satis.tumu"] },
      "satis.teslim": { ad: "Araç teslim kontrolünü doldurma", aciklama: "Tutarlar satışları görme yetkisi yoksa gizlenir" },
      teklif: { ad: "Teklif hazırlama" },
      musteriSiparisi: { ad: "Müşteri siparişi alma ve takip etme", aciklama: "Elde olmayan parça ya da ürün isteğini yazar, gelince müşteriyi arar; müşterinin adını ve telefonunu görür" },
    },
  },
  {
    ad: "Teknik servis",
    yetkiler: {
      "servis.islem": { ad: "Servis kabul ve iş emri", aciklama: "Kayıt açma, durum, tespit, parça ve işçilik ekleme; tutarlar görünmez" },
      "servis.ucret": { ad: "Servis ücretlerini görme ve yazma", aciklama: "Tahmini tutar, parça ve işçilik fiyatı, toplam", finansal: true, gerek: ["servis.islem"] },
      "servis.teslim": { ad: "Teslim etme ve ödeme alma", finansal: true, gerek: ["servis.islem", "servis.ucret"] },
      "servis.randevu": { ad: "Servis randevusu verme ve değiştirme", aciklama: "Randevuları servis kaydı açabilen herkes görür", gerek: ["servis.islem"] },
      "servis.duzelt": { ad: "Servis kabul bilgisini düzeltme", aciklama: "Cihaz, şase, müşteri, bildirilen arıza; eski ve yeni değer geçmişe yazılır", gerek: ["servis.islem"] },
      "servis.paket": { ad: "Hazır servis işi tanımlama", aciklama: "Birlikte eklenen parça ve işçilikler (ör. periyodik bakım); servis kaydına eklemek için gerekmez", finansal: true, gerek: ["servis.islem", "servis.ucret"] },
      "servis.garanti": { ad: "Garanti bedelini üreticiden isteme", aciklama: "Talep açar, yanıtını işler; kabul edilen bedeli firmanın hesabına yazar", finansal: true, gerek: ["servis.islem", "servis.ucret"] },
      "servis.iptal": { ad: "Servis kaydını iptal etme", gerek: ["servis.islem"] },
    },
  },
  {
    ad: "Müşteri, tahsilat ve kasa",
    yetkiler: {
      "cari.gor": { ad: "Müşteri kartlarını görme", aciklama: "Ad, telefon, adres; bakiye görünmez" },
      "cari.duzenle": { ad: "Müşteri ekleme ve düzenleme", gerek: ["cari.gor"] },
      "cari.birlestir": { ad: "Aynı müşterinin iki kartını birleştirme", aciklama: "Önizleyip onaylar: bir kartın bütün kayıtları öbürüne geçer, kart kapanır; birleştirmeyi geri alır", finansal: true, gerek: ["cari.gor", "cari.duzenle", "cari.bakiye", "satis.gor", "satis.tumu"] },
      "cari.bakiye": { ad: "Borç, alacak, bakiye ve ekstre görme", finansal: true, gerek: ["cari.gor"] },
      "cari.limit": { ad: "Risk limiti koyma ve aşımını onaylama", aciklama: "Müşterinin açık hesap limitini belirler; limiti aşan satış ve servis teslimini onaylayarak kaydeder", finansal: true, gerek: ["cari.gor", "cari.bakiye"] },
      "tahsilat.al": { ad: "Tahsilat alma", aciklama: "Kendi satışlarının kalan tutarını görür", finansal: true },
      "tahsilat.yonet": { ad: "Tahsilat iptali, senet ve çek portföyü", finansal: true, gerek: ["tahsilat.al", "satis.gor", "satis.tumu"] },
      "tahsilat.duzelt": { ad: "Girilmiş tahsilatı düzeltme", aciklama: "Tutar, tarih, ödeme yöntemi, hesap; müşteri hesabı ve kasa birlikte değişir, eski ve yeni değer geçmişe yazılır", finansal: true, gerek: ["tahsilat.al", "satis.gor", "satis.tumu"] },
      "tahsilat.onay": { ad: "Alınan ödemeyi onaylama (muhasebe)", aciklama: "Personelin aldığı ödemeyi ve yazdığı ödeme notunu inceler, onaylar ya da soru sorar; onay kasayı değiştirmez", finansal: true, gerek: ["tahsilat.al", "satis.gor", "satis.tumu"] },
      "finans.gor": { ad: "Banka ve kasa hesaplarını görme", finansal: true },
      "finans.islem": { ad: "Masraf, ödeme ve virman girme", finansal: true, gerek: ["finans.gor"] },
      "finans.duzelt": { ad: "Kasa ve banka kaydını düzeltme", aciklama: "Hesap bilgileri, açılış bakiyesi, girilmiş masraf, ödeme, virman, verilen çek ve senet; eski ve yeni değer geçmişe yazılır", finansal: true, gerek: ["finans.gor", "finans.islem"] },
      "doviz.islem": { ad: "Dövizli cari açma ve kur yazma", aciklama: "Ayarlar → Finans'ta dövizli cari açıksa: carinin dövizini seçer, kurları girer, işlemde kuru değiştirir. Yetkisi olmayanın işlemi kayıtlı kurla yazılır", finansal: true, gerek: ["cari.gor", "cari.bakiye"] },
      "doviz.kurFarki": { ad: "Kur farkı kaydetme ve iptal etme", finansal: true, gerek: ["cari.gor", "cari.bakiye", "doviz.islem"] },
    },
  },
  {
    ad: "Araç ve stok",
    yetkiler: {
      "arac.gor": { ad: "Araçları görme" },
      "arac.yonet": { ad: "Araç girişi ve düzenleme", gerek: ["arac.gor"] },
      "arac.iade": { ad: "Aracı tedarikçiye iade etme", aciklama: "Aracı stoktan çıkarır, tedarikçiye borcu azaltır; yapılan iadeyi iptal eder", finansal: true, gerek: ["arac.gor", "arac.yonet", "maliyet"] },
      "arac.konum": { ad: "Araç konumunu değiştirme", gerek: ["arac.gor"] },
      "stok.gor": { ad: "Stok ve satış fiyat listesini görme" },
      "stok.kart": { ad: "Ürün kartı ekleme, düzenleme, stok düzeltme", gerek: ["stok.gor"] },
      "stok.fiyat": { ad: "Toplu fiyat değiştirme", aciklama: "Seçilen ürünlerin satış fiyatını birlikte değiştirir ve geri alır", finansal: true, gerek: ["stok.gor"] },
      "stok.siparis": { ad: "Tedarikçiye sipariş verme", aciklama: "Satın alma siparişi hazırlama, düzenleme, yazdırma, kapatma; fiyatları yalnız alış fiyatını görebilen görür", gerek: ["stok.gor"] },
      "stok.kabul": { ad: "Mal kabul açma ve sayma", aciklama: "Gelen malı sayar; stok değişmez, tutar görünmez", gerek: ["stok.gor"] },
      "stok.kabulTamamla": { ad: "Mal kabulü stoğa işleme", gerek: ["stok.gor", "stok.kabul"] },
      "stok.kabulIptal": { ad: "Stoğa işlenmiş mal kabulü iptal etme", gerek: ["stok.gor", "stok.kabul"] },
      "stok.giris": { ad: "Stok girişi yapma", aciklama: "Girerken kendi faturasındaki fiyatı yazar; sonradan alış tutarını görmez", gerek: ["stok.gor"] },
      "alis.iade": { ad: "Tedarikçiye iade yapma", aciklama: "Stoktan düşer, tedarikçiye borcu azaltır", finansal: true, gerek: ["stok.gor", "stok.giris", "maliyet"] },
      "alis.duzelt": { ad: "Alış faturası düzeltme", aciklama: "Kaydedilmiş alışın tedarikçisi, numarası, miktarı ve fiyatı; stok, maliyet ve tedarikçi borcu birlikte değişir", finansal: true, gerek: ["stok.gor", "stok.giris", "maliyet"] },
      "alis.iptal": { ad: "Alış faturası iptal etme", finansal: true, gerek: ["stok.gor", "stok.giris", "maliyet"] },
      "stok.sayim": { ad: "Stok sayımı yapma", gerek: ["stok.gor"] },
      "stok.transfer": { ad: "Depolar arası transfer yapma ve iptal etme", aciklama: "Birden fazla depo kullanılıyorsa; tutar görünmez", gerek: ["stok.gor"] },
      "stok.birlestir": { ad: "Aynı parçanın iki kartını birleştirme", aciklama: "Bir kartın stoğu ve açık işleri ötekine geçer, kart kapanır; geri alınmaz", finansal: true, gerek: ["stok.gor", "stok.kart", "maliyet"] },
      "stok.eksi": { ad: "Stoğu eksiye düşüren işlemi onaylama", gerek: ["stok.gor"] },
      "efatura.gelen": { ad: "Gelen e-faturaları görme", finansal: true },
    },
  },
  {
    ad: "Sevk irsaliyesi",
    yetkiler: {
      irsaliye: { ad: "Sevk irsaliyesi hazırlama ve yazdırma", aciklama: "Satıştan ya da tek başına; tutar görünmez. Bütün irsaliyeleri görür" },
      "irsaliye.iptal": { ad: "İrsaliye iptali ve mal geri geldi", aciklama: "İrsaliyeyle düşen mal stoğa döner", gerek: ["irsaliye"] },
      "irsaliye.gonder": { ad: "E-irsaliye gönderme", aciklama: "Gönderilen e-irsaliye iptal edilemez; gönderimi yönetici ayarlardan açar", gerek: ["irsaliye"] },
    },
  },
  {
    ad: "Personel (bölüm Ayarlar → Personel'den açılır)",
    yetkiler: {
      "personel.gor": { ad: "Personel listesini ve izinli günleri görme", aciklama: "Ad, görev, işe giriş; kişisel bilgi, izin nedeni ve maaş görünmez" },
      "personel.ozel": { ad: "Personelin kişisel bilgilerini görme", aciklama: "Kimlik no, doğum tarihi, telefon, adres, IBAN, izin türü (rapor dahil)", gerek: ["personel.gor"] },
      "personel.duzenle": { ad: "Personel kartı açma ve düzenleme", aciklama: "Kişisel alanları yalnız kişisel bilgileri görebilen yazar", gerek: ["personel.gor"] },
      "personel.izin": { ad: "Personel izni girme ve iptal etme", aciklama: "İzin türünü (yıllık, rapor, ücretsiz) görür", gerek: ["personel.gor"] },
      "personel.maas": { ad: "Maaş, avans ve personel bakiyesini görme", finansal: true, gerek: ["personel.gor"] },
      "personel.maasIslem": { ad: "Maaş tahakkuku, avans ve ödeme girme", aciklama: "Maaşı belirler, ödemeyi kasa ya da bankaya işler, iptal eder", finansal: true, gerek: ["personel.gor", "personel.maas"] },
    },
  },
  {
    ad: "Maliyet, rapor ve analiz",
    yetkiler: {
      maliyet: { ad: "Alış fiyatı, maliyet ve kâr görme", finansal: true },
      "rapor.aktar": { ad: "Raporları Excel'e aktarma ve yazdırma", aciklama: "Raporlar ekranında herkes yalnız görebildiği bilgiyi görür; bu yetki toplu olarak dışarı almayı açar (stok listesi ve analiz tabloları dahil)" },
      "rapor.ortak": { ad: "Rapor görünümünü herkesle paylaşma", aciklama: "Düzenlediği raporu bütün kullanıcılara açar; açan kişi yine yalnız kendi görebildiği sütunları görür" },
      analiz: { ad: "Analiz merkezi", finansal: true, gerek: ["satis.gor", "satis.tumu", "maliyet"] },
    },
  },
  {
    ad: "Görevler",
    yetkiler: {
      "gorev.ver": { ad: "Başkasına görev verme", aciklama: "Kendine görev yazmak ve verilen görevi bitirmek için yetki gerekmez" },
      "gorev.tumu": { ad: "Bütün görevleri görme ve düzeltme", aciklama: "Yoksa kişi yalnız kendine verilenleri ve kendi verdiklerini görür", gerek: ["gorev.ver"] },
    },
  },
  {
    ad: "Yönetim",
    yetkiler: {
      "kayit.gecmis": { ad: "Kayıt ekranında kim, ne zaman değiştirdi bölümünü görme", aciklama: "Müşteri, satış, teklif, araç, ürün, alış ve hesap kartlarında; tutar yazılmaz" },
      "kayit.sil": { ad: "Müşteri ve araç kartı silme", aciklama: "Yalnız hiçbir işlemde kullanılmamış kayıt silinebilir" },
      ayarlar: { ad: "Ayarları değiştirme", aciklama: "Firma, oranlar, tanımlar, belge metinleri" },
      "kullanici.yonet": { ad: "Kullanıcıları ve yetkilerini düzenleme", aciklama: "Yalnızca yönetici verebilir; kişi kendinde olmayan yetkiyi veremez" },
    },
  },
] as const satisfies readonly { ad: string; yetkiler: Record<string, Tanim> }[];

type Anahtarlar<T> = T extends { yetkiler: infer Y } ? keyof Y : never;
export type Yetki = Anahtarlar<(typeof YETKI_GRUPLARI)[number]>;

export const YETKILER = Object.assign({}, ...YETKI_GRUPLARI.map((g) => g.yetkiler)) as Record<Yetki, Tanim>;
export const TUM_YETKILER = Object.keys(YETKILER) as Yetki[];

/** Kontrol için gereken en az kullanıcı bilgisi */
export type Yetkili = { id: number; rol: Rol; yetkiler: readonly Yetki[]; kapali?: readonly Yetki[] /* kapatılmış bölümün yetkileri; yöneticide de geçersizdir (lib/modulAyar.ts) */ };

/** Bilinmeyen anahtarları ve gerekleri eksik kalan yetkileri düşürür (yetki kendiliğinden eklenmez, yalnız eksilir) */
export function yetkiTemizle(liste: readonly string[]): Yetki[] {
  let s = TUM_YETKILER.filter((y) => liste.includes(y));
  for (;;) {
    const k = s.filter((y) => (YETKILER[y].gerek ?? []).every((g) => s.includes(g as Yetki)));
    if (k.length === s.length) return s;
    s = k;
  }
}

/** Yetki ile birlikte açılması gerekenler (kendisi dahil) */
export function gerekliler(y: Yetki): Yetki[] {
  const s = new Set<Yetki>([y]);
  for (const x of s) for (const g of YETKILER[x].gerek ?? []) s.add(g as Yetki);
  return [...s];
}

/**
 * Rollerin varsayılanı. Finansal bilgi, işi için gereken dışında kapalıdır: satış personeli kendi satışını ve
 * tahsilatını görür; depo ve servis hiçbir tutar görmez.
 */
export const ROL_YETKILERI: Record<Rol, Yetki[]> = {
  YONETICI: TUM_YETKILER,
  SATIS: yetkiTemizle(["akis", "izin.al", "satis.gor", "satis.arac", "satis.hizli", "satis.iptal", "satis.iade", "satis.teslim", "teklif", "musteriSiparisi", "servis.islem", "servis.ucret", "servis.teslim", "servis.randevu", "servis.duzelt", "servis.iptal", "cari.gor", "cari.duzenle", "tahsilat.al", "arac.gor", "arac.konum", "stok.gor", "irsaliye"]),
  MUHASEBE: TUM_YETKILER.filter((y) => !["satis.arac", "satis.iptal", "satis.teslim", "stok.eksi", "stok.birlestir", "ayarlar", "kullanici.yonet", "kvkk.sil", "cari.birlestir", "gorev.tumu"].includes(y) && !y.startsWith("personel.")), // maaş ve personel bilgisi yalnız yöneticide
  DEPO: yetkiTemizle(["arac.gor", "arac.yonet", "arac.konum", "stok.gor", "stok.kart", "stok.kabul", "stok.kabulTamamla", "stok.giris", "stok.sayim", "stok.transfer", "irsaliye", "irsaliye.iptal"]),
  SERVIS: yetkiTemizle(["izin.al", "satis.teslim", "musteriSiparisi", "servis.islem", "servis.randevu", "servis.duzelt", "servis.iptal", "cari.gor", "cari.duzenle", "arac.gor", "arac.konum", "stok.gor"]),
};

/** Veritabanındaki kullanıcının geçerli yetkileri */
export function gecerliYetkiler(k: { rol: Rol; ozelYetki: boolean; yetkiler: readonly string[] }): Yetki[] {
  if (k.rol === "YONETICI") return TUM_YETKILER;
  return k.ozelYetki ? yetkiTemizle(k.yetkiler) : ROL_YETKILERI[k.rol];
}

export const yetkiVar = (k: Pick<Yetkili, "rol" | "yetkiler" | "kapali">, ...herhangi: Yetki[]) => herhangi.some((y) => !k.kapali?.includes(y) && (k.rol === "YONETICI" || k.yetkiler.includes(y)));

/** Satış ve teklif sorgularına eklenir: tümünü görme yetkisi yoksa yalnız kendi kayıtları */
export const yalnizKendi = (k: Yetkili): { saticiId?: number } => (yetkiVar(k, "satis.tumu") ? {} : { saticiId: k.id });
/** Bekleyen satışlar: herkes kendininkini, bütün satışları gören hepsini */
export const bekleyenSuzgeci = (k: Yetkili): { kullaniciId?: number } => (yetkiVar(k, "satis.tumu") ? {} : { kullaniciId: k.id });
export const kendiDisi = (k: Yetkili, saticiId: number | null) => !yetkiVar(k, "satis.tumu") && saticiId !== k.id;

/**
 * Satış listesi ve kartı: satışları görme yetkisi yoksa ama teslim kontrolü yapıyorsa araç satışları tutarsız görünür.
 * Tutar gösterimi ayrıca yetkiVar(k, "satis.gor") ile denetlenir.
 */
export const satisSuzgeci = (k: Yetkili): { saticiId?: number; tur?: "ARAC" } => (yetkiVar(k, "satis.gor") ? yalnizKendi(k) : { tur: "ARAC" });

/* ---------- yetki düzenleme kuralları ---------- */

const ayni = (a: readonly Yetki[], b: readonly Yetki[]) => a.length === b.length && a.every((y) => b.includes(y));
export const rolVarsayilani = (rol: Rol, y: readonly Yetki[]) => ayni(yetkiTemizle(y), ROL_YETKILERI[rol]);

/**
 * Düzenleyen, bu kullanıcının kaydına (şifresi dahil) dokunabilir mi? Yönetici olmayan; yöneticinin, kendisinin,
 * yetki düzenleyebilen birinin ya da kendisinden fazla yetkisi olan birinin kaydını değiştiremez
 * (şifresini değiştirip o hesapla girerek kendinde olmayan bilgiyi görmesin).
 */
export function duzenlemeEngeli(k: Yetkili, hedef: { id: number; rol: Rol; ozelYetki: boolean; yetkiler: readonly string[] }): string | null {
  if (k.rol === "YONETICI") return null;
  if (!yetkiVar(k, "kullanici.yonet")) return "Kullanıcıları düzenleme yetkiniz yok.";
  if (hedef.id === k.id) return "Kendi yetkinizi değiştiremezsiniz.";
  if (hedef.rol === "YONETICI") return "Yöneticinin kaydını yalnızca yönetici değiştirebilir.";
  const y = gecerliYetkiler(hedef);
  if (y.includes("kullanici.yonet")) return "Yetki düzenleyebilen kullanıcıyı yalnızca yönetici değiştirebilir.";
  if (y.some((x) => !k.yetkiler.includes(x))) return "Bu kullanıcının sizde olmayan yetkileri var; kaydını yönetici değiştirebilir.";
  return null;
}

/** Düzenleyenin başkasına verebileceği yetkiler */
export const verilebilir = (k: Yetkili): Yetki[] => (k.rol === "YONETICI" ? TUM_YETKILER : k.yetkiler.filter((y) => y !== "kullanici.yonet"));

/** Düzenleyen bu rolü ve yetkileri verebilir mi? */
export function vermeEngeli(k: Yetkili, rol: Rol, yetkiler: readonly Yetki[]): string | null {
  if (k.rol === "YONETICI") return null;
  if (rol === "YONETICI") return "Yönetici rolünü yalnızca yönetici verebilir.";
  if (yetkiler.includes("kullanici.yonet")) return "Yetki düzenleme yetkisini yalnızca yönetici verebilir.";
  const fazla = yetkiler.filter((y) => !k.yetkiler.includes(y));
  return fazla.length ? `Sizde olmayan yetkiyi veremezsiniz: ${fazla.map((y) => YETKILER[y].ad).join(", ")}.` : null;
}

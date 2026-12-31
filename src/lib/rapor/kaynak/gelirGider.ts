import "server-only";
import { aracTabani } from "../../aracKar";
import { STOK_HAREKET_AD, paraYaz } from "../../bicim";
import { belgeNoGoster } from "../../belgeSeriHesap";
import { FIS_AD } from "../../cariFisHesap";
import { db } from "../../db";
import { hesapYolu } from "../../hesapBolum";
import { ayAdi } from "../../personelHesap";
import { maasGiderAdi } from "../../personel";
import { yetkiVar } from "../../yetki";
import { para } from "../../normalize";
import { KALEM_SIRASI, servisKalemEsleri } from "../../servisHesap";
import { gunAraligi } from "../donem";
import type { Baglam, Rapor, Satir } from "../tur";
import { GECERLI, kalemMaliyetleri, modelYaz, s0 } from "./ortak";
import { garantiBedelleri } from "../../garanti";
import { kurFarkiKayitlari } from "./doviz";
import { satisKalemleri } from "./satis";

/** Numaralar bölümlerin tabloda gelir tablosu sırasıyla dizilmesi içindir (adaGore) */
const BOLUM = { brut: "1. Satıştan brüt kâr", gelir: "2. Diğer gelirler", gider: "3. Giderler", doviz: "4. Dövizli, toplama girmeyen" } as const;

type Kayit = { yol?: string; tarih: Date; bolum: string; kalem: string; belge?: string | null; cari?: string | null; aciklama?: string | null; gelir?: number | null; gider?: number | null; kdv?: number; toplam?: number };
const satir = (x: Kayit): Satir => {
  const gelir = x.gelir === undefined ? 0 : x.gelir, gider = x.gider === undefined ? 0 : x.gider;
  return { ...(x.yol ? { _yol: x.yol } : {}), tarih: x.tarih, bolum: x.bolum, kalem: x.kalem, belge: x.belge ?? null, cari: x.cari ?? null, aciklama: x.aciklama ?? null, kdv: x.kdv ?? null, toplam: x.toplam ?? null, gelir, gider, net: gelir === null || gider === null ? null : para(gelir - gider) };
};

/** Satışlar panodaki tutar ve araç kârıyla (aracKari), maliyetler aynı günle yazılır; iade satışın gününden düşer */
async function satislar(b: Baglam): Promise<Satir[]> {
  return (await satisKalemleri(b)).flatMap(({ s, kalemler }) =>
    kalemler.flatMap(({ k, tutar, net, v, matrahNet, maliyet }): Satir[] => {
      const [ad, maliyetAdi] = k.arac ? ["Araç satışı", "Araç maliyeti"] : s.tur === "SERVIS" ? ["Teknik servis", "Serviste kullanılan parça maliyeti"] : k.urun?.tur === "HIZMET" ? ["Hizmet satışı", "Parça ve aksesuar maliyeti"] : k.urun ? ["Parça ve aksesuar satışı", "Parça ve aksesuar maliyeti"] : ["Diğer satış", "Parça ve aksesuar maliyeti"];
      const ortak = { yol: `/satislar/${s.id}`, tarih: s.tarih, bolum: BOLUM.brut, belge: belgeNoGoster(s.belgeNo, s.formNo), cari: s.cari.unvan, aciklama: k.arac ? `${modelYaz(k.arac.model)} ${k.arac.sase}` : k.aciklama };
      const l: Satir[] = [];
      if (Math.abs(net) >= 0.01) {
        const bilinmiyor = maliyet === null && (!!k.arac || (!!k.urun && k.urun.tur !== "HIZMET"));
        l.push(satir({ ...ortak, kalem: bilinmiyor ? `${ad} (maliyeti kayıtlı değil)` : ad, gelir: k.arac ? aracTabani(net, k.kdvOrani) : matrahNet, kdv: tutar ? para(v.kdv * (net / tutar)) : 0, toplam: net }));
      }
      if (maliyet) l.push(satir({ ...ortak, kalem: maliyetAdi, gider: maliyet }));
      return l;
    }),
  );
}

/** Teslim edilen serviste müşteriye satılmayan (garantili, ücretsiz) parçanın maliyeti; ücretlininki satışın maliyetindedir */
async function garantiParcalari(b: Baglam): Promise<Satir[]> {
  const l = await db.servisKaydi.findMany({
    where: { durum: "TESLIM", teslimTarihi: { gte: b.bas, lt: b.bit } },
    select: { id: true, servisNo: true, belgeNo: true, teslimTarihi: true, cari: { select: { unvan: true } }, kalemler: { orderBy: KALEM_SIRASI, select: { id: true, aciklama: true, garanti: true, birimFiyat: true } }, satis: { select: { durum: true, kalemler: { orderBy: { id: "asc" }, select: { id: true } } } } },
  });
  const mal = await kalemMaliyetleri({ servisIdler: l.map((s) => s.id) });
  return l.flatMap((s) => {
    const satilan = new Set(s.satis && (GECERLI as readonly string[]).includes(s.satis.durum) ? servisKalemEsleri(s.satis.kalemler, s.kalemler).values() : []);
    return s.kalemler.flatMap((k) => {
      const gider = para(mal.get(`servis:${k.id}`) ?? 0);
      return satilan.has(k.id) || !gider ? [] : [satir({ yol: `/servis/${s.id}`, tarih: s.teslimTarihi!, bolum: BOLUM.gider, kalem: "Garantili ve ücretsiz serviste kullanılan parça", belge: belgeNoGoster(s.belgeNo, s.servisNo), cari: s.cari.unvan, aciklama: k.aciklama, gider })];
    });
  });
}

/** Fire, kayıp, iç kullanım ve sayım farkı; sayım fazlası gideri azaltır */
async function stokKayiplari(b: Baglam): Promise<Satir[]> {
  const l = await db.stokHareketi.findMany({ where: { tur: { in: ["CIKIS", "SAYIM"] }, tarih: { gte: b.bas, lt: b.bit }, birimMaliyet: { not: null } }, include: { urun: { select: { ad: true } } } });
  return l.flatMap((h) => {
    const gider = para(-s0(h.miktar) * s0(h.birimMaliyet));
    return gider ? [satir({ yol: `/stok/${h.urunId}`, tarih: h.tarih, bolum: BOLUM.gider, kalem: h.tur === "SAYIM" ? "Stok sayım farkı" : "Stok fire, kayıp ve iç kullanım", belge: STOK_HAREKET_AD[h.tur], aciklama: [h.urun.ad, h.aciklama].filter(Boolean).join(" · "), gider })] : [];
  });
}

/** Alış faturasındaki hizmet satırları stoğa girmez, doğrudan giderdir */
async function hizmetAlislari(b: Baglam): Promise<Satir[]> {
  const tarih = gunAraligi(b), hizmet = { urun: { tur: "HIZMET" as const } };
  const GIRIS = { select: { id: true, girisNo: true, faturaNo: true, tarih: true, tedarikci: { select: { unvan: true } } } } as const;
  const [alis, iade] = await Promise.all([
    db.stokGirisKalemi.findMany({ where: { ...hizmet, giris: { tarih, iptalZamani: null } }, include: { urun: { select: { ad: true } }, giris: GIRIS } }),
    db.alisIadeKalemi.findMany({ where: { girisKalemi: hizmet, iade: { tarih, iptalZamani: null } }, include: { iade: { select: { tarih: true, belgeNo: true } }, girisKalemi: { include: { urun: { select: { ad: true } }, giris: GIRIS } } } }),
  ]);
  const yaz = (x: (typeof alis)[number], t: Date, belge: string, tutar: number) => {
    const kdv = para(tutar * s0(x.kdvOrani));
    return satir({ yol: `/stok/giris/${x.girisId}`, tarih: t, bolum: BOLUM.gider, kalem: "Faturayla alınan hizmet", belge, cari: x.giris.tedarikci?.unvan, aciklama: x.urun.ad, gider: tutar, kdv, toplam: para(tutar + kdv) });
  };
  return [...alis.map((x) => yaz(x, x.giris.tarih, x.giris.faturaNo ?? `Giriş ${x.giris.girisNo}`, s0(x.tutar))), ...iade.map((x) => yaz(x.girisKalemi, x.iade.tarih, x.iade.belgeNo, -s0(x.tutar)))];
}

/** Kasa ve bankadan kategori seçilerek girilen masraf ve gelirler. Kategorisiz cari ödemesi borç kapatır, gider değildir. */
async function kasaBanka(b: Baglam): Promise<Satir[]> {
  const l = await db.hesapHareketi.findMany({ where: { iptalZamani: null, kategoriId: { not: null }, tarih: { gte: b.bas, lt: b.bit } }, include: { kategori: true, cari: { select: { unvan: true } }, hesap: { select: { id: true, ad: true, tur: true, paraBirimi: true } } } });
  return l.map((h) => {
    const tutar = para(s0(h.giris) + s0(h.cikis)), kdv = s0(h.kdvTutar), gelirMi = h.kategori!.tur === "GELIR", doviz = h.hesap.paraBirimi !== "TRY";
    const net = doviz ? null : para(tutar - kdv);
    return satir({
      yol: hesapYolu(h.hesap), tarih: h.tarih, bolum: doviz ? BOLUM.doviz : gelirMi ? BOLUM.gelir : BOLUM.gider, kalem: h.kategori!.ad, belge: h.belgeSeriNo ?? h.belgeNo, cari: h.cari?.unvan, aciklama: [doviz && paraYaz(tutar, h.hesap.paraBirimi), h.aciklama].filter(Boolean).join(" · ") || h.hesap.ad,
      ...(gelirMi ? { gelir: net } : { gider: net }), ...(doviz ? {} : { kdv, toplam: tutar }),
    });
  });
}

/** Kategori seçilmiş cari fişleri: sonra ödenecek masraf faturası, vade farkı, iskonto; fişin tarihinde yazılır, ödemesi ayrıca sayılmaz */
const cariFisleri = async (b: Baglam): Promise<Satir[]> =>
  (await db.cariFisi.findMany({ where: { iptalZamani: null, kategoriId: { not: null }, tarih: { gte: b.bas, lt: b.bit } }, include: { kategori: true, cari: { select: { unvan: true } } } })).map((x) => {
    const tutar = s0(x.tutar), kdv = s0(x.kdvTutar), gelirMi = x.kategori!.tur === "GELIR", net = para(tutar - kdv);
    return satir({ yol: `/cari-fis?q=${encodeURIComponent(x.belgeNo)}`, tarih: x.tarih, bolum: gelirMi ? BOLUM.gelir : BOLUM.gider, kalem: x.kategori!.ad, belge: x.faturaNo ?? x.belgeNo, cari: x.cari.unvan, aciklama: x.aciklama ?? FIS_AD[x.tur], ...(gelirMi ? { gelir: net } : { gider: net }), kdv, toplam: tutar });
  });

/** Cariye yazılan kur farkı, KDV hariç */
const kurFarklari = async (b: Baglam): Promise<Satir[]> =>
  (await kurFarkiKayitlari(b)).map(({ x, lehimize, tutar, kdv, matrah, ad }) =>
    satir({ yol: `/musteriler/${x.cariId}`, tarih: x.tarih, bolum: lehimize ? BOLUM.gelir : BOLUM.gider, kalem: lehimize ? "Kur farkı geliri" : "Kur farkı gideri", belge: x.belgeNo, cari: x.cari.unvan, aciklama: [ad, x.aciklama].filter(Boolean).join(" · "), ...(lehimize ? { gelir: matrah } : { gider: matrah }), kdv, toplam: tutar }));

/** Üreticinin kabul edip carisine yazdığımız garanti bedeli, KDV hariç; garantide kullanılan parça gider bölümündedir */
const garantiGelirleri = async (b: Baglam): Promise<Satir[]> =>
  (await garantiBedelleri(b)).map(({ t, tutar, kdv, matrah }) => satir({ yol: `/servis/${t.servisId}`, tarih: t.sonucTarihi!, bolum: BOLUM.gelir, kalem: "Üreticiden alınan garanti bedeli", belge: t.belgeNo ?? belgeNoGoster(t.servis.belgeNo, t.servis.servisNo), cari: t.cari?.unvan, aciklama: t.talepNo && `Talep ${t.talepNo}`, gelir: matrah, kdv, toplam: tutar }));

/**
 * Personel gideri hak edişle yazılır (maaş, ek ödeme, eksi kesinti); avans ve ödeme kasada görünür ama burada sayılmaz.
 * Kişi adı ve kişi başı tutar yazılmaz: raporu maaş görme yetkisi olmayan da açabilir.
 */
async function personelGideri(b: Baglam): Promise<Satir[]> {
  const l = await db.personelHareket.findMany({ where: { iptalZamani: null, tur: { in: ["MAAS", "EK_ODEME", "KESINTI"] }, tarih: gunAraligi(b) }, orderBy: { tarih: "asc" }, select: { tarih: true, alacak: true, borc: true } });
  if (!l.length) return [];
  const kalem = await maasGiderAdi();
  const aylar = new Map<string, { tarih: Date; tutar: number }>();
  for (const x of l) {
    const ay = x.tarih.toISOString().slice(0, 7);
    aylar.set(ay, { tarih: x.tarih, tutar: (aylar.get(ay)?.tutar ?? 0) + s0(x.alacak) - s0(x.borc) });
  }
  const yol = yetkiVar(b.k, "personel.maas") ? "/raporlar/personel-hareketleri" : undefined;
  return [...aylar].map(([ay, x]) => satir({ yol, tarih: x.tarih, bolum: BOLUM.gider, kalem, aciklama: `${ayAdi(ay)} maaş ve ek ödemeleri`, gider: para(x.tutar), toplam: para(x.tutar) }));
}

const gelirGider: Rapor = {
  a: "gelir-gider", modul: "finans", ad: "Gelir gider özeti", yetki: ["finans.gor", "satis.tumu", "maliyet"], donem: { ad: "Dönem", varsayilan: "ay" }, sirala: "-tarih", olcu: "gelir",
  aciklama:
    "Dönemde ne kazanıldı, ne harcandı: satıştan kalan brüt kâr, diğer gelirler ve giderler. Tutarlar KDV hariçtir (araçta ÖTV satışın ve maliyetin içindedir; parça ve serviste bütün vergiler düşülür). Satış ve araç kârı panodakiyle aynıdır, iade satışın gününden düşer (KDV raporu iadeyi kendi gününde gösterir). Gider, kategori seçilerek girilen masraflar ve sonra ödenecek masraf faturalarıdır; KDV'si yazılmamış masrafın tamamı gider sayılır. Tedarikçiye borç ödemek, mal ve araç almak gider değildir, maliyet satılınca yazılır. Personel bölümünden yazılan maaş, ödendiği gün değil ait olduğu ayda giderdir; avans ve maaş ödemesi ayrıca sayılmaz. Hem aracın maliyetine hem kasaya masraf olarak yazılan tutar iki kez düşer. Maliyeti kayıtlı olmayan satış ayrı satırdadır, onda kâr yüksek görünür. Mali tablo ya da beyanname yerine geçmez.",
  kolonlar: [
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "bolum", ad: "Bölüm", tur: "metin", suz: true, grup: true, adaGore: true },
    { a: "kalem", ad: "Gelir / gider türü", tur: "metin", suz: true, grup: true },
    { a: "belge", ad: "Belge no", tur: "metin" },
    { a: "cari", ad: "Cari", tur: "metin", grup: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin" },
    { a: "toplam", ad: "Vergiler dahil", tur: "tl", top: "toplam", gizli: true },
    { a: "kdv", ad: "KDV", tur: "tl", top: "toplam", gizli: true },
    { a: "gelir", ad: "Gelir", tur: "tl", top: "toplam" },
    { a: "gider", ad: "Gider", tur: "tl", top: "toplam" },
    { a: "net", ad: "Kâr / zarar", tur: "tl", top: "toplam" },
    { a: "karlilik", ad: "Kârlılık", tur: "yuzde", oran: ["net", "gelir"], gizli: true },
  ],
  hazir: [
    { ad: "Gelir gider tablosu", sorgu: "g1=bolum&g2=kalem&gor=ozet" },
    { ad: "Bu yıl", sorgu: "donem=yil&g1=bolum&g2=kalem&gor=ozet" },
    { ad: "Aylara göre (12 ay)", sorgu: "donem=365&g1=tarih@ay&gor=ozet&kol=gelir,gider,net,karlilik" },
    { ad: "Ay ay, bölüm bölüm", sorgu: "donem=365&g1=tarih@ay&g2=bolum&gor=ozet" },
    { ad: "Giderler, türüne göre", sorgu: `s_bolum=${BOLUM.gider}&g1=kalem&gor=ozet&sirala=-gider&kol=toplam,kdv,gider` },
    { ad: "Kayıt kayıt döküm", sorgu: "" },
  ],
  veri: async (b) => (await Promise.all([satislar(b), garantiParcalari(b), stokKayiplari(b), hizmetAlislari(b), kasaBanka(b), cariFisleri(b), kurFarklari(b), garantiGelirleri(b), personelGideri(b)])).flat(),
};

export const GELIR_GIDER_RAPORLARI = [gelirGider];

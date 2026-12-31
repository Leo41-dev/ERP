import "server-only";
import { ONAY_AD } from "../../odemeOnayHesap";
import { YAS_KOVALARI } from "../../analizHesap";
import { telefonGoster } from "../../bicim";
import { belgeNoGoster } from "../../belgeSeriHesap";
import { BIRLESMEMIS, KULLANILABILIR, acikSatislar, cariBakiyeleri } from "../../cari";
import { ALINAN_DURUM, alinanDurumu, type AlinanDurum } from "../../cekSenetHesap";
import { FIS_AD } from "../../cariFisHesap";
import { db } from "../../db";
import { PORTFOYDE } from "../../finans";
import { para } from "../../normalize";
import { ortakKart, saklamaYillari, sonTarihler } from "../../kisiselVeri";
import { SILINDI, gunBitis, saklamaDurumu } from "../../kisiselVeriHesap";
import { gunFarki, trKunye } from "../../panoHesap";
import { limitDurumu } from "../../satis/riskHesap";
import { vadeDurumu } from "../../satis/vade";
import { yalnizKendi, yetkiVar } from "../../yetki";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { SATIS_TUR_AD, evet, s0 } from "./ortak";

const evrakDurumAd = (d: AlinanDurum) => (d === "PORTFOY" ? "Portföyde" : ALINAN_DURUM[d].ad);
const tel = (t: string | null) => (t ? telefonGoster(t) : null);
const kova = (gun: number) => YAS_KOVALARI.find(([a, b]) => gun >= a && gun <= b)?.[2] ?? null;

const tahsilatlar: Rapor = {
  a: "tahsilatlar", modul: "tahsilat", ad: "Tahsilat raporu", yetki: ["tahsilat.al"], donem: { ad: "Tahsilat tarihi", varsayilan: "ay" }, sirala: "-tarih", olcu: "tutar",
  aciklama: "Müşterilerden alınan ödemeler. İptal edilen tahsilatlar girmez; müşteriye yapılan iade ödemeleri düşülmez (İade raporunda).",
  kolonlar: [
    { a: "belge", ad: "Makbuz no", tur: "metin" },
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "yontem", ad: "Ödeme yöntemi", tur: "metin", suz: true, grup: true },
    { a: "taksit", ad: "Taksit", tur: "adet", gizli: true },
    { a: "hesap", ad: "Kasa / banka hesabı", tur: "metin", suz: true, grup: true },
    { a: "vade", ad: "Vade", tur: "tarih", gizli: true },
    { a: "satis", ad: "Satış", tur: "metin" },
    { a: "satisTuru", ad: "Satış türü", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true },
    { a: "onay", ad: "Muhasebe onayı", tur: "metin", suz: true, grup: true },
    { a: "onayEden", ad: "Onaylayan", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin", gizli: true },
    { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
  ],
  hazir: [
    { ad: "Tahsilat listesi", sorgu: "" },
    { ad: "Onay bekleyenler", sorgu: "donem=tumu&s_onay=Onay bekliyor&s_onay=Muhasebe sordu&sirala=tarih" },
    { ad: "Ödeme yöntemine göre", sorgu: "g1=yontem&gor=ozet" },
    { ad: "Gün gün, yönteme göre", sorgu: "g1=tarih@gun&g2=yontem&gor=ozet" },
    { ad: "Aylara göre (12 ay)", sorgu: "donem=365&g1=tarih@ay&gor=ozet" },
    { ad: "Tahsil edene göre", sorgu: "g1=kaydeden&gor=ozet" },
  ],
  veri: async (b) =>
    (await db.tahsilat.findMany({
      // tahsilat ekranındaki kural: herkesinkini görme yetkisi yoksa yalnız kendi aldıkları
      where: { iptalZamani: null, tarih: { gte: b.bas, lt: b.bit }, ...(yetkiVar(b.k, "satis.tumu") ? {} : { kaydeden: b.k.adSoyad }) },
      include: { tanim: { select: { ad: true } }, cari: { select: { unvan: true } }, hesap: { select: { ad: true } }, satis: { select: { id: true, belgeNo: true, formNo: true, tur: true } } },
    })).map((t): Satir => ({
      _yol: t.satis ? `/satislar/${t.satis.id}` : `/musteriler/${t.cariId}`, belge: t.belgeNo ?? String(t.id), tarih: t.tarih, musteri: t.cari.unvan, yontem: t.tanim.ad, taksit: t.taksit, hesap: t.hesap?.ad ?? null, vade: t.vade,
      satis: t.satis ? belgeNoGoster(t.satis.belgeNo, t.satis.formNo) : null, satisTuru: t.satis ? SATIS_TUR_AD[t.satis.tur] : null, kaydeden: t.kaydeden, onay: t.onay ? ONAY_AD[t.onay].ad : null, onayEden: t.onayEden, aciklama: t.aciklama, tutar: s0(t.tutar),
    })),
};

const senetCek: Rapor = {
  a: "senet-cek", modul: "tahsilat", ad: "Senet ve çek vade raporu", yetki: ["tahsilat.al"], donem: { ad: "Vade", varsayilan: "tumu" }, sirala: "vade", olcu: "tutar",
  aciklama: "Alınan senet ve çekler vadesine göre: portföyde bekleyen, bankaya verilen, vadesi geçen, tahsil edilen, tedarikçiye ciro edilen ve karşılıksız çıkan. Vadesi yazılmamış olanlar yalnız “Tüm zamanlar”da görünür.",
  kolonlar: [
    { a: "vade", ad: "Vade", tur: "tarih" },
    { a: "yontem", ad: "Tür", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "evrakNo", ad: "Çek / senet no", tur: "metin" },
    { a: "evrakBanka", ad: "Banka", tur: "metin", grup: true },
    { a: "kesideci", ad: "Asıl borçlu", tur: "metin", gizli: true },
    { a: "alindi", ad: "Alındığı tarih", tur: "tarih" },
    { a: "tahsil", ad: "Tahsil tarihi", tur: "tarih" },
    { a: "gecikme", ad: "Gecikme", tur: "gun", top: "ort" },
    { a: "satis", ad: "Satış", tur: "metin" },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin", gizli: true },
    { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
  ],
  hazir: [
    { ad: "Vadesi geçenler", sorgu: "s_durum=Vadesi geçti" },
    { ad: "Aylık vade takvimi", sorgu: "s_durum=Portföyde&s_durum=Vadesi geçti&s_durum=Bankada tahsilde&s_durum=Teminatta&g1=vade@ay&g2=yontem&gor=ozet" },
    { ad: "Karşılıksız çıkanlar", sorgu: "s_durum=Karşılıksız" },
    { ad: "Bütün senet ve çekler", sorgu: "" },
  ],
  veri: async (b) => {
    const bugun = trKunye(new Date());
    const tumu = b.bas.getUTCFullYear() === 1900;
    return (await db.tahsilat.findMany({
      where: { OR: [{ iptalZamani: null }, { evrakSonuc: { not: null } }], yontem: { in: ["SENET", "CEK"] }, ...(tumu ? {} : { vade: gunAraligi(b) }), ...(yetkiVar(b.k, "tahsilat.yonet") ? {} : { kaydeden: b.k.adSoyad }) },
      include: { tanim: { select: { ad: true } }, cari: { select: { unvan: true, telefon: true } }, satis: { select: { id: true, belgeNo: true, formNo: true } } },
    })).map((t): Satir => {
      const gecti = !t.iptalZamani && !t.tahsilTarihi && !t.ciroTarihi && !!t.vade && t.vade < bugun;
      return {
        _yol: t.satis ? `/satislar/${t.satis.id}` : `/musteriler/${t.cariId}`, vade: t.vade, yontem: t.tanim.ad, durum: evrakDurumAd(alinanDurumu(t, bugun)), evrakNo: t.evrakNo, evrakBanka: t.evrakBanka, kesideci: t.kesideci, musteri: t.cari.unvan, telefon: tel(t.cari.telefon),
        alindi: t.tarih, tahsil: t.tahsilTarihi, gecikme: gecti ? gunFarki(t.vade!, new Date()) : null, satis: t.satis ? belgeNoGoster(t.satis.belgeNo, t.satis.formNo) : null, kaydeden: t.kaydeden, aciklama: t.aciklama, tutar: s0(t.tutar),
      };
    });
  },
};

const acikAlacaklar: Rapor = {
  a: "acik-alacaklar", modul: "tahsilat", ad: "Açık alacak ve yaşlandırma", yetki: ["tahsilat.al"], sirala: "-gun", olcu: "kalan",
  aciklama: "Bugün itibarıyla ödemesi tamamlanmamış satışlar. Süre, vade yazılmışsa vadeden, yazılmamışsa satış gününden sayılır. Vadesini bekleyen senet ve çek tahsil edilmiş sayılır.",
  kolonlar: [
    { a: "belge", ad: "Satış", tur: "metin" },
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "musteri", ad: "Müşteri", tur: "metin", grup: true },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "tur", ad: "Satış türü", tur: "metin", suz: true, grup: true },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "vade", ad: "Vade", tur: "tarih" },
    { a: "vadeDurumu", ad: "Vade durumu", tur: "metin", suz: true, grup: true },
    { a: "gun", ad: "Geçen süre", tur: "gun", top: "ort" },
    { a: "yas", ad: "Yaş aralığı", tur: "metin", suz: true, grup: true },
    { a: "tutar", ad: "Satış tutarı", tur: "tl", top: "toplam" },
    { a: "tahsil", ad: "Tahsil edilen", tur: "tl", top: "toplam" },
    { a: "kalan", ad: "Kalan", tur: "tl", top: "toplam" },
  ],
  hazir: [{ ad: "Yaşlandırma özeti", sorgu: "g1=yas&gor=ozet" }, { ad: "Vadesi geçenler", sorgu: "s_vadeDurumu=Vadesi geçti" }, { ad: "Aylık vade takvimi", sorgu: "s_vadeDurumu=Vadesi gelmedi&s_vadeDurumu=Vadesi bugün&s_vadeDurumu=Vadesi geçti&g1=vade@ay&gor=ozet" }, { ad: "Müşteriye göre", sorgu: "g1=musteri&gor=ozet" }, { ad: "Satıcıya göre", sorgu: "g1=satici&gor=ozet" }, { ad: "Açık satış listesi", sorgu: "" }],
  veri: async (b) => {
    const l = await acikSatislar(yalnizKendi(b.k));
    const ek = new Map((await db.satis.findMany({ where: { id: { in: l.map((s) => s.id) } }, select: { id: true, tur: true, satici: { select: { adSoyad: true } }, cari: { select: { telefon: true } } } })).map((s) => [s.id, s]));
    return l.map((s): Satir => {
      const { gun, durum } = vadeDurumu(s), x = ek.get(s.id);
      return { _yol: `/satislar/${s.id}`, belge: belgeNoGoster(s.belgeNo, s.formNo), tarih: s.tarih, musteri: s.unvan, telefon: tel(x?.cari.telefon ?? null), tur: x ? SATIS_TUR_AD[x.tur] : null, satici: x?.satici?.adSoyad ?? null, vade: s.vade, vadeDurumu: durum, gun, yas: gun === null ? durum : kova(gun), tutar: s.genelToplam, tahsil: s.tahsil, kalan: s.kalan };
    });
  },
};

const cariler: Rapor = {
  a: "cariler", modul: "cari", ad: "Müşteri ve cari listesi", yetki: ["cari.gor"], sirala: "unvan", olcu: "net",
  aciklama: "Kayıtlı bütün müşteri ve tedarikçiler: iletişim bilgisi, satış sayısı, toplam alışverişi, son satış tarihi ve bakiyesi. Artı bakiye alacağımız, eksi bakiye borcumuzdur.",
  kolonlar: [
    { a: "unvan", ad: "Ad soyad / ünvan", tur: "metin" },
    { a: "rol", ad: "Cari türü", tur: "metin", suz: true, grup: true },
    { a: "tip", ad: "Kişi / kurum", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "kimlik", ad: "TCKN / VKN", tur: "metin", gizli: true },
    { a: "vergiDairesi", ad: "Vergi dairesi", tur: "metin", gizli: true },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "eposta", ad: "E-posta", tur: "metin", gizli: true },
    { a: "il", ad: "İl", tur: "metin", suz: true, grup: true },
    { a: "ilce", ad: "İlçe", tur: "metin", grup: true },
    { a: "adres", ad: "Adres", tur: "metin", gizli: true },
    { a: "kvkk", ad: "KVKK onayı", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "kayit", ad: "Kayıt tarihi", tur: "tarih", gizli: true },
    { a: "adet", ad: "Satış sayısı", tur: "adet", top: "toplam", yetki: "satis.tumu" },
    { a: "net", ad: "Toplam alışveriş", tur: "tl", top: "toplam", yetki: "satis.tumu" },
    { a: "sonSatis", ad: "Son satış", tur: "tarih", yetki: "satis.tumu" },
    { a: "alacak", ad: "Alacak", tur: "tl", top: "toplam", yetki: "cari.bakiye", gizli: true },
    { a: "borc", ad: "Borç", tur: "tl", top: "toplam", yetki: "cari.bakiye", gizli: true },
    { a: "bakiye", ad: "Bakiye", tur: "tl", top: "toplam", yetki: "cari.bakiye" },
    { a: "bakiyeDurumu", ad: "Bakiye durumu", tur: "metin", suz: true, grup: true, yetki: "cari.bakiye" },
    { a: "limit", ad: "Risk limiti", tur: "tl", yetki: "cari.bakiye", gizli: true },
    { a: "risk", ad: "Risk (bakiye + bekleyen senet, çek)", tur: "tl", yetki: "cari.bakiye", gizli: true },
    { a: "limitDurumu", ad: "Limit durumu", tur: "metin", suz: true, grup: true, yetki: "cari.bakiye", gizli: true },
  ],
  hazir: [
    { ad: "Bütün cariler", sorgu: "" },
    { ad: "Alacaklar", sorgu: "s_bakiyeDurumu=Alacağımız&sirala=-bakiye" },
    { ad: "Borçlar", sorgu: "s_bakiyeDurumu=Borcumuz&sirala=bakiye" },
    { ad: "Risk limitini aşanlar", sorgu: "s_limitDurumu=Aşıldı&kol=unvan,telefon,limit,bakiye,risk,limitDurumu&sirala=-risk" },
    { ad: "En çok alışveriş yapanlar", sorgu: "sirala=-net" },
    { ad: "İl ve ilçeye göre", sorgu: "g1=il&g2=ilce&gor=ozet" },
  ],
  veri: async (b) => {
    const [l, bakiye, bekleyen, satis] = await Promise.all([
      db.cari.findMany({ where: BIRLESMEMIS }),
      yetkiVar(b.k, "cari.bakiye") ? cariBakiyeleri() : null,
      yetkiVar(b.k, "cari.bakiye") ? db.tahsilat.groupBy({ by: ["cariId"], where: PORTFOYDE, _sum: { tutar: true } }) : [],
      yetkiVar(b.k, "satis.tumu")
        ? db.$queryRaw<{ cariId: number; adet: number; net: number; son: Date }[]>`
            SELECT s."cariId", count(*)::int AS adet, max(s.tarih) AS son,
                   sum(s."genelToplam" - coalesce((SELECT sum(i.tutar) FROM "Iade" i WHERE i."satisId" = s.id AND i."iptalZamani" IS NULL), 0))::float AS net
            FROM "Satis" s WHERE s.durum IN ('KAYITLI', 'FATURALANDI', 'IADE') GROUP BY s."cariId"`
        : [],
    ]);
    const satislar = new Map(satis.map((s) => [s.cariId, s])), portfoy = new Map(bekleyen.map((p) => [p.cariId, Number(p._sum.tutar ?? 0)]));
    return l.map((c): Satir => {
      const x = bakiye?.get(c.id), s = satislar.get(c.id), t = x?.bakiye ?? 0;
      const limit = bakiye && c.riskLimiti !== null ? Number(c.riskLimiti) : null, risk = para(t + (portfoy.get(c.id) ?? 0));
      return {
        _yol: `/musteriler/${c.id}`, unvan: c.unvan, rol: { MUSTERI: "Müşteri", TEDARIKCI: "Tedarikçi", MUSTERI_TEDARIKCI: "Müşteri ve tedarikçi" }[c.rol], tip: c.tip === "KURUMSAL" ? "Kurum" : "Kişi", kimlik: c.tckn ?? c.vkn, vergiDairesi: c.vergiDairesi, telefon: tel(c.telefon), eposta: c.eposta,
        il: c.il, ilce: c.ilce, adres: c.acikAdres, kvkk: evet(c.kvkkOnay), kayit: c.olusturma, adet: s?.adet ?? 0, net: s?.net ?? 0, sonSatis: s?.son ?? null, borc: x?.borc ?? 0, alacak: x?.alacak ?? 0, bakiye: t,
        bakiyeDurumu: t > 0.004 ? "Alacağımız" : t < -0.004 ? "Borcumuz" : "Kapalı", limit, risk, limitDurumu: limitDurumu(limit, risk) ?? "Limit yok",
      };
    });
  },
};

const cariHareketleri: Rapor = {
  a: "cari-hareketleri", modul: "cari", ad: "Cari hareket raporu", yetki: ["cari.bakiye"], donem: { ad: "Tarih", varsayilan: "ay" }, sirala: "-tarih",
  aciklama: "Bütün carilerin borç ve alacak kayıtları. Tek carinin yürüyen bakiyeli ekstresi müşteri kartından yazdırılır.",
  kolonlar: [
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "cari", ad: "Cari", tur: "metin", grup: true },
    { a: "rol", ad: "Cari türü", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "islem", ad: "İşlem", tur: "metin", suz: true, grup: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin" },
    { a: "alacak", ad: "Alacak", tur: "tl", top: "toplam" },
    { a: "borc", ad: "Borç", tur: "tl", top: "toplam" },
    { a: "fark", ad: "Fark", tur: "tl", top: "toplam" },
  ],
  hazir: [{ ad: "Hareket listesi", sorgu: "" }, { ad: "Cariye göre", sorgu: "g1=cari&gor=ozet" }, { ad: "İşlem türüne göre", sorgu: "g1=islem&gor=ozet" }, { ad: "Cari cari dökümlü", sorgu: "g1=cari&sirala=tarih" }],
  veri: async (b) =>
    (await db.cariHareket.findMany({ where: { tarih: { gte: b.bas, lt: b.bit } }, include: { cari: { select: { unvan: true, rol: true } }, cariFis: { select: { tur: true } } } })).map((h): Satir => {
      const borc = s0(h.borc), alacak = s0(h.alacak);
      const islem = h.acilisCariId ? "Açılış bakiyesi" : /iptal[iı]\b|^İptal/.test(h.aciklama ?? "") ? "İptal kaydı" : h.kurFarkiId ? "Kur farkı" : h.garantiTalebiId ? "Garanti bedeli" : h.cariFis ? FIS_AD[h.cariFis.tur] : h.geriOdemeId ? "İade ödemesi" : h.iadeId ? "İade" : h.tahsilatId ? "Tahsilat" : h.alisIadeId || h.aracAlisIadeId ? "Alış iadesi" : h.stokGirisId || h.aracAlisId ? "Alış faturası" : h.verilenEvrakId ? "Çek / senet verme" : h.hesapHareketiId ? "Banka / kasa" : h.satisId && borc > 0 ? "Satış" : "Diğer";
      return { _yol: `/musteriler/${h.cariId}`, tarih: h.tarih, cari: h.cari.unvan, rol: h.cari.rol === "MUSTERI" ? "Müşteri" : h.cari.rol === "TEDARIKCI" ? "Tedarikçi" : "Müşteri ve tedarikçi", islem, aciklama: h.aciklama, borc, alacak, fark: borc - alacak };
    }),
};

const saklama: Rapor = {
  a: "saklama-suresi", modul: "cari", ad: "Saklama süresi dolan müşteriler", yetki: ["kvkk.dokum"], sirala: "bitis",
  aciklama: "Kişisel verisi artık saklanmaması gereken kayıtlar. Yasal süresi dolmuş, uzun süredir işlem yapılmamış müşteriler ve müşteri kartı açılmadan kalmış eski teklif, görüşme ve servis randevuları. Müşteride “Kişisel veriler” ekranından, diğerlerinde kaydın kendi ekranından silinir. Süreler Ayarlar → İş akışı ve izinler bölümündedir.",
  kolonlar: [
    { a: "unvan", ad: "Ad soyad / ünvan", tur: "metin" },
    { a: "tur", ad: "Kayıt", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "bitis", ad: "Silinebileceği gün", tur: "tarih" },
    { a: "mali", ad: "Son satış / ödeme", tur: "tarih" },
    { a: "servis", ad: "Son servis", tur: "tarih" },
    { a: "hareket", ad: "Son görüşme / kayıt", tur: "tarih" },
    { a: "once", ad: "Daha önce kısmen silindi", tur: "tarih", gizli: true },
  ],
  hazir: [{ ad: "Süresi dolanlar", sorgu: "s_durum=Süresi doldu" }, { ad: "Bütün kayıtlar", sorgu: "" }],
  veri: async () => {
    const y = await saklamaYillari(), bugun = trKunye(new Date());
    const [l, son, teklifler, surecler, randevular] = await Promise.all([
      // çalışan personelin kartı, alışverişi olmasa da eskimiş sayılmaz
      db.cari.findMany({ where: { ...KULLANILABILIR, NOT: { personel: { is: { OR: [{ istenCikis: null }, { istenCikis: { gte: bugun } }] } } } }, select: { id: true, unvan: true, tckn: true, vkn: true, kisiselSilme: true } }),
      sonTarihler(db),
      db.teklif.findMany({ where: { cariId: null, satisId: null, musteriAd: { not: SILINDI } }, select: { id: true, musteriAd: true, tarih: true } }),
      db.surec.findMany({ where: { cariId: null, musteriAd: { not: SILINDI } }, select: { id: true, musteriAd: true, guncelleme: true } }),
      db.servisRandevu.findMany({ where: { cariId: null, musteriAd: { not: SILINDI } }, select: { id: true, musteriAd: true, tarih: true } }),
    ]);
    const satir = (unvan: string, tur: string, yol: string, bitis: Date, x: Partial<Satir>): Satir => ({ _yol: yol, unvan, tur, durum: bitis <= bugun ? "Süresi doldu" : "Saklanıyor", bitis, mali: null, servis: null, hareket: null, once: null, ...x });
    return [
      ...l.filter((c) => !ortakKart(c)).map((c) => {
        const s = son.get(c.id)!, d = saklamaDurumu(s, y);
        // kısmen silinmiş müşteride hareketsizlik beklenmez: silinmesi zaten istenmiştir
        const bitis = [d.mali, d.servis, c.kisiselSilme ? null : gunBitis(s.hareket, y.hareketsiz)].reduce<Date>((a, b) => (b && b > a ? b : a), c.kisiselSilme ? trKunye(c.kisiselSilme) : new Date(0));
        return satir(c.unvan, "Müşteri", `/musteriler/${c.id}/kisisel-veri`, bitis, { mali: s.mali, servis: s.servis, hareket: s.hareket, once: c.kisiselSilme });
      }),
      ...teklifler.map((t) => satir(t.musteriAd, "Kartsız teklif", `/teklifler/${t.id}`, gunBitis(t.tarih, y.hareketsiz), { hareket: t.tarih })),
      ...surecler.map((s) => satir(s.musteriAd, "Kartsız görüşme", `/akis/${s.id}`, gunBitis(s.guncelleme, y.hareketsiz), { hareket: s.guncelleme })),
      ...randevular.map((r) => satir(r.musteriAd, "Kartsız randevu", `/servis/randevu/${r.id}`, gunBitis(r.tarih, y.hareketsiz), { hareket: r.tarih })),
    ];
  },
};

export const CARI_RAPORLARI = [tahsilatlar, senetCek, acikAlacaklar, cariler, cariHareketleri, saklama];

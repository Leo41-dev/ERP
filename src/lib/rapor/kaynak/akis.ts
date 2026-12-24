import "server-only";
import { SUREC_KAYITLARI, gecerliSatis, surecGorunumleri, surecSuzgeci } from "../../akis";
import { IZIN_TUR_AD, SUREC_DURUM_AD, izinYazisi, type Kanal } from "../../akisHesap";
import { telefonGoster } from "../../bicim";
import { db } from "../../db";
import { gunFarki } from "../../panoHesap";
import { kendiDisi, yetkiVar } from "../../yetki";
import type { Rapor, Satir } from "../tur";
import { s0 } from "./ortak";

const tel = (t: string | null) => (t ? telefonGoster(t) : null);

const surecler: Rapor = {
  a: "surecler", modul: "akis", ad: "Satış süreçleri", yetki: ["akis"], donem: { ad: "Açılış tarihi", varsayilan: "90" }, sirala: "-acilis", olcu: "tutar",
  aciklama: "Görüşmelerin sonucu: hangi kaynaktan geldi, hangi aşamada, ne kadar sürdü, satış olmadıysa neden. Kendi süreçleriniz; bütün satıcıları görme yetkiniz varsa hepsi.",
  kolonlar: [
    { a: "acilis", ad: "Açılış", tur: "tarih" },
    { a: "musteri", ad: "Müşteri", tur: "metin" },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "kaynak", ad: "Kaynak", tur: "metin", suz: true, grup: true },
    { a: "ilgi", ad: "İlgilendiği", tur: "metin", grup: true },
    { a: "satici", ad: "Satıcı", tur: "metin", suz: true, grup: true },
    { a: "asama", ad: "Aşama", tur: "metin", suz: true, grup: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "sonuc", ad: "Sonuç", tur: "metin", suz: true, grup: true },
    { a: "neden", ad: "Kapanış nedeni", tur: "metin", grup: true },
    { a: "eksik", ad: "Eksik zorunlu adım", tur: "adet", top: "toplam" },
    { a: "sure", ad: "Geçen süre", tur: "gun", top: "ort" },
    { a: "tutar", ad: "Satış tutarı", tur: "tl", top: "toplam", yetki: "satis.gor" },
  ],
  hazir: [
    { ad: "Süreç listesi", sorgu: "" },
    { ad: "Satıcıya göre sonuç", sorgu: "g1=satici&g2=sonuc&gor=ozet" },
    { ad: "Kaynağa göre", sorgu: "g1=kaynak&g2=sonuc&gor=ozet" },
    { ad: "Satış neden olmadı", sorgu: "s_durum=Kaybedildi&g1=neden&gor=ozet" },
    { ad: "Aşamaya göre açık süreçler", sorgu: "donem=tumu&s_durum=Açık&g1=asama&gor=ozet" },
  ],
  veri: async (b) => {
    const l = await surecGorunumleri(await db.surec.findMany({ where: { olusturma: { gte: b.bas, lt: b.bit }, ...surecSuzgeci(b.k) }, include: SUREC_KAYITLARI }));
    return l.map(({ surec: s, akis }): Satir => {
      const satis = gecerliSatis(s);
      return {
        _yol: `/akis/${s.id}`, acilis: s.olusturma, musteri: s.cari?.unvan ?? s.musteriAd, telefon: tel(s.telefon), kaynak: s.kaynak, ilgi: s.ilgi, satici: s.satici?.adSoyad ?? null, asama: akis.asamalar[akis.sira]?.ad ?? null,
        durum: SUREC_DURUM_AD[s.durum], sonuc: satis ? "Satış oldu" : s.durum === "ACIK" ? "Sürüyor" : "Satış olmadı", neden: s.kapanisNedeni, eksik: s.durum === "ACIK" ? akis.eksikler.length : 0, sure: gunFarki(s.olusturma, s.kapanisZamani ?? new Date()),
        tutar: satis && !kendiDisi(b.k, satis.saticiId) ? s0(satis.genelToplam) : null,
      };
    });
  },
};

const izinler: Rapor = {
  a: "izinler", modul: "akis", ad: "KVKK ve izin kayıtları", yetki: ["izin.yonet"], donem: { ad: "Alındığı tarih", varsayilan: "tumu" }, sirala: "-tarih",
  aciklama: "Alınan aydınlatma, açık rıza, ticari ileti izni ve beyanlar; hangi metin sürümüyle, nasıl alındığı ve İYS durumu.",
  kolonlar: [
    { a: "no", ad: "Kayıt no", tur: "metin" },
    { a: "tarih", ad: "Tarih", tur: "zaman" },
    { a: "kisi", ad: "Ad soyad", tur: "metin" },
    { a: "musteri", ad: "Müşteri", tur: "metin", gizli: true },
    { a: "telefon", ad: "Telefon", tur: "metin" },
    { a: "eposta", ad: "E-posta", tur: "metin" },
    { a: "tur", ad: "Tür", tur: "metin", suz: true, grup: true },
    { a: "metin", ad: "Metin", tur: "metin", suz: true, grup: true },
    { a: "surum", ad: "Sürüm", tur: "metin", gizli: true },
    { a: "cevap", ad: "Cevap", tur: "metin", suz: true, grup: true },
    { a: "gecerli", ad: "Geçerli onay", tur: "metin", suz: true, grup: true },
    { a: "sms", ad: "SMS", tur: "metin", suz: true },
    { a: "arama", ad: "Arama", tur: "metin", suz: true },
    { a: "epostaIzni", ad: "E-posta izni", tur: "metin", suz: true },
    { a: "yontem", ad: "Yöntem", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "alan", ad: "Alan", tur: "metin", suz: true, grup: true },
    { a: "geri", ad: "Geçerlilik bitişi", tur: "tarih" },
    { a: "geriNedeni", ad: "Bitiş nedeni", tur: "metin", gizli: true },
    { a: "iys", ad: "İYS onay işareti", tur: "tarih" },
    { a: "iysRet", ad: "İYS ret işareti", tur: "tarih", gizli: true },
  ],
  hazir: [
    { ad: "Bütün kayıtlar", sorgu: "" },
    { ad: "Geçerli ileti izinleri", sorgu: `s_tur=${IZIN_TUR_AD.TICARI_ILETI}&s_gecerli=Evet` },
    { ad: "Metne göre cevaplar", sorgu: "g1=metin&g2=cevap&gor=ozet" },
  ],
  veri: async (b) => {
    const kanal = (l: string[], x: Kanal) => (l.includes(x) ? "Var" : "Yok");
    return (await db.izinKaydi.findMany({ where: { zaman: { gte: b.bas, lt: b.bit } }, omit: { imza: true, belge: true, icerik: true }, include: { cari: { select: { unvan: true } }, surec: { select: { musteriAd: true } } } })).map((i): Satir => {
      const ileti = i.tur === "TICARI_ILETI";
      return {
        ...(i.cariId && yetkiVar(b.k, "cari.gor") ? { _yol: `/musteriler/${i.cariId}` } : i.surecId && yetkiVar(b.k, "akis.tumu") ? { _yol: `/akis/${i.surecId}` } : {}),
        no: String(i.id), tarih: i.zaman, kisi: i.adSoyad, musteri: i.cari?.unvan ?? i.surec?.musteriAd ?? null, telefon: tel(i.telefon), eposta: i.eposta, tur: IZIN_TUR_AD[i.tur], metin: i.baslik, surum: String(i.surum),
        cevap: izinYazisi({ ...i, geri: false }), gecerli: i.onay && !i.geriZamani ? "Evet" : "Hayır", sms: ileti ? kanal(i.kanallar, "SMS") : null, arama: ileti ? kanal(i.kanallar, "ARAMA") : null, epostaIzni: ileti ? kanal(i.kanallar, "EPOSTA") : null,
        yontem: i.yontem === "EKRAN" ? "Ekranda" : "Kâğıtta", alan: i.alan, geri: i.geriZamani, geriNedeni: i.geriNedeni, iys: i.iysZamani, iysRet: i.iysGeriZamani,
      };
    });
  },
};

export const AKIS_RAPORLARI = [surecler, izinler];

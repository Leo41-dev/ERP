import "server-only";
import { db } from "../../db";
import { para } from "../../normalize";
import { izinDurumlari, personelBakiyeleri } from "../../personel";
import { HAREKET_AD, IZIN_AD, ayAdi, ayYaz, gecerliUcret } from "../../personelHesap";
import { trKunye } from "../../panoHesap";
import { yetkiVar } from "../../yetki";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { s0 } from "./ortak";

const liste: Rapor = {
  a: "personel-listesi", modul: "personel", ad: "Personel listesi", yetki: ["personel.gor"], sirala: "ad",
  aciklama: "Çalışan ve ayrılan personel; görev, işe giriş, yıllık izin durumu. Maaş ve kişisel bilgi sütunları yalnız yetkisi olana görünür. Bakiye artıysa ödenecek, eksiyse personeldeki avanstır.",
  kolonlar: [
    { a: "ad", ad: "Ad soyad", tur: "metin" },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "gorev", ad: "Görev", tur: "metin", suz: true, grup: true },
    { a: "bolum", ad: "Bölüm", tur: "metin", suz: true, grup: true },
    { a: "giris", ad: "İşe giriş", tur: "tarih" },
    { a: "cikis", ad: "Ayrılış", tur: "tarih", gizli: true },
    { a: "kidem", ad: "Tam yıl", tur: "adet" },
    { a: "izinHak", ad: "Hak edilen izin", tur: "miktar" },
    { a: "izinKullanilan", ad: "Kullanılan izin", tur: "miktar" },
    { a: "izinKalan", ad: "Kalan izin", tur: "miktar", top: "toplam" },
    { a: "maas", ad: "Aylık maaş", tur: "tl", top: "toplam", yetki: "personel.maas" },
    { a: "bakiye", ad: "Bakiye", tur: "tl", top: "toplam", yetki: "personel.maas" },
    { a: "telefon", ad: "Telefon", tur: "metin", yetki: "personel.ozel", gizli: true },
    { a: "tckn", ad: "Kimlik no", tur: "metin", yetki: "personel.ozel", gizli: true },
    { a: "dogum", ad: "Doğum tarihi", tur: "tarih", yetki: "personel.ozel", gizli: true },
    { a: "iban", ad: "IBAN", tur: "metin", yetki: "personel.ozel", gizli: true },
  ],
  hazir: [{ ad: "Çalışanlar", sorgu: "s_durum=Çalışıyor" }, { ad: "Hepsi", sorgu: "" }, { ad: "Bölüme göre", sorgu: "s_durum=Çalışıyor&g1=bolum" }],
  veri: async () => {
    const bugun = trKunye(new Date());
    const l = await db.personel.findMany({ include: { ucretler: true } });
    const [bakiye, izin] = await Promise.all([personelBakiyeleri(), izinDurumlari(l)]);
    return l.map((p): Satir => {
      const i = izin.get(p.id)!;
      return { _yol: `/personel/${p.id}`, ad: p.adSoyad, durum: p.istenCikis && p.istenCikis < bugun ? "Ayrıldı" : "Çalışıyor", gorev: p.gorev, bolum: p.bolum, giris: p.iseGiris, cikis: p.istenCikis, kidem: i.kidem, izinHak: i.hak, izinKullanilan: i.kullanilan, izinKalan: i.kalan, maas: Number(gecerliUcret(p.ucretler, ayYaz(bugun))?.tutar ?? 0) || null, bakiye: bakiye.get(p.id) ?? 0, telefon: p.telefon, tckn: p.tckn, dogum: p.dogumTarihi, iban: p.iban };
    });
  },
};

const hareketler: Rapor = {
  a: "personel-hareketleri", modul: "personel", ad: "Maaş, avans ve ödemeler", yetki: ["personel.gor", "personel.maas"], donem: { ad: "Tarih", varsayilan: "ay" }, sirala: "-tarih", olcu: "alacak",
  aciklama: "Personel hesabının hareketleri: yazılan maaş, ek ödeme ve kesinti ile verilen avans ve yapılan ödemeler. Gider yalnız maaş, ek ödeme ve kesintiden doğar; avans ve ödeme ikinci kez gider sayılmaz. İptal edilenler girmez.",
  kolonlar: [
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "personel", ad: "Personel", tur: "metin", suz: true, grup: true },
    { a: "bolum", ad: "Bölüm", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "tur", ad: "İşlem", tur: "metin", suz: true, grup: true },
    { a: "donem", ad: "Ait olduğu ay", tur: "metin", grup: true },
    { a: "hesap", ad: "Kasa / banka", tur: "metin", suz: true, grup: true },
    { a: "belge", ad: "Makbuz no", tur: "metin", gizli: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin" },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "alacak", ad: "Hak ediş / iade", tur: "tl", top: "toplam" },
    { a: "borc", ad: "Ödeme / kesinti", tur: "tl", top: "toplam" },
    { a: "gider", ad: "Gidere yazılan", tur: "tl", top: "toplam" },
  ],
  hazir: [
    { ad: "Hareket listesi", sorgu: "" },
    { ad: "Kişiye göre", sorgu: "g1=personel" },
    { ad: "Aylık gider (12 ay)", sorgu: "donem=365&s_tur=Maaş&s_tur=Ek ödeme&s_tur=Kesinti&g1=tarih@ay&gor=ozet" },
    { ad: "Yalnız ödemeler", sorgu: "s_tur=Maaş ödemesi&s_tur=Avans&s_tur=Avans iadesi" },
  ],
  veri: async (b) =>
    (await db.personelHareket.findMany({ where: { iptalZamani: null, tarih: gunAraligi(b) }, include: { personel: { select: { adSoyad: true, bolum: true } }, hesapHareketi: { select: { hesap: { select: { ad: true } } } } } })).map((x): Satir => ({
      _yol: `/personel/${x.personelId}`, tarih: x.tarih, personel: x.personel.adSoyad, bolum: x.personel.bolum, tur: HAREKET_AD[x.tur], donem: x.donem && ayAdi(ayYaz(x.donem)), hesap: x.hesapHareketi?.hesap.ad ?? null, belge: x.belgeNo, aciklama: x.aciklama, kaydeden: x.kaydeden, alacak: s0(x.alacak), borc: s0(x.borc),
      gider: x.tur === "MAAS" || x.tur === "EK_ODEME" || x.tur === "KESINTI" ? para(s0(x.alacak) - s0(x.borc)) : null,
    })),
};

const izinler: Rapor = {
  a: "personel-izinleri", modul: "personel", ad: "Personel izinleri", yetki: ["personel.gor"], donem: { ad: "Başlangıç", varsayilan: "yil" }, sirala: "-baslangic", olcu: "gun",
  aciklama: "Seçilen dönemde başlayan izinler. İzin türü yalnız izin giren ya da kişisel bilgileri görebilen kişiye yazılır. İptal edilenler girmez.",
  kolonlar: [
    { a: "personel", ad: "Personel", tur: "metin", suz: true, grup: true },
    { a: "bolum", ad: "Bölüm", tur: "metin", suz: true, grup: true },
    { a: "tur", ad: "İzin türü", tur: "metin", suz: true, grup: true },
    { a: "baslangic", ad: "Başlangıç", tur: "tarih" },
    { a: "bitis", ad: "Son gün", tur: "tarih" },
    { a: "gun", ad: "Gün", tur: "miktar", top: "toplam" },
  ],
  hazir: [{ ad: "İzin listesi", sorgu: "" }, { ad: "Kişiye göre", sorgu: "g1=personel&gor=ozet" }],
  veri: async (b) => {
    const turGor = yetkiVar(b.k, "personel.izin", "personel.ozel");
    return (await db.personelIzin.findMany({ where: { iptalZamani: null, baslangic: gunAraligi(b) }, include: { personel: { select: { adSoyad: true, bolum: true } } } })).map((x): Satir => ({ _yol: `/personel/${x.personelId}`, personel: x.personel.adSoyad, bolum: x.personel.bolum, tur: turGor ? IZIN_AD[x.tur] : "İzinli", baslangic: x.baslangic, bitis: x.bitis, gun: Number(x.gun) }));
  },
};

export const PERSONEL_RAPORLARI: Rapor[] = [liste, hareketler, izinler];

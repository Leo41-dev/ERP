import "server-only";
import { db } from "../../db";
import { GOREV_ICERIK, gorevSuzgeci } from "../../gorev";
import { GOREV_DURUM, gorevDurumu } from "../../gorevHesap";
import { gunFarki, trKunye } from "../../panoHesap";
import type { Rapor, Satir } from "../tur";

const gorevler: Rapor = {
  a: "gorevler", modul: "gorev", ad: "Görevler", yetki: ["gorev.ver"], donem: { ad: "Verildiği gün", varsayilan: "30" }, sirala: "-verilis",
  aciklama: "Kişilere verilen işler: kim, ne zaman istedi, zamanında bitti mi. Kişi yalnız görebildiği görevleri bulur.",
  kolonlar: [
    { a: "konu", ad: "Görev", tur: "metin" },
    { a: "kisi", ad: "Kime", tur: "metin", suz: true, grup: true },
    { a: "veren", ad: "Veren", tur: "metin", suz: true, grup: true },
    { a: "musteri", ad: "Müşteri", tur: "metin", gizli: true },
    { a: "verilis", ad: "Verildi", tur: "tarih" },
    { a: "son", ad: "Son gün", tur: "tarih" },
    { a: "bitis", ad: "Yapıldı", tur: "tarih" },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "gecikme", ad: "Gecikme (gün)", tur: "gun", top: "ort" },
    { a: "sonuc", ad: "Sonuç", tur: "metin" },
  ],
  hazir: [{ ad: "Kişiye göre", sorgu: "g1=kisi&g2=durum&gor=ozet" }, { ad: "Görev listesi", sorgu: "" }, { ad: "Günü geçenler", sorgu: "donem=365&s_durum=Günü geçen" }],
  veri: async (b) => {
    const bugun = trKunye(new Date());
    return (await db.gorev.findMany({ where: { AND: [{ olusturma: { gte: b.bas, lt: b.bit } }, gorevSuzgeci(b.k)] }, include: GOREV_ICERIK })).map((g): Satir => ({
      _yol: `/gorevler/${g.id}`, konu: g.konu, kisi: g.kisi.adSoyad, veren: g.veren.adSoyad, musteri: g.cari?.unvan ?? null, verilis: g.olusturma, son: g.sonGun, bitis: g.bitis, durum: GOREV_DURUM[gorevDurumu(g, bugun)],
      gecikme: g.sonGun && !g.iptalZamani ? Math.max(0, gunFarki(g.sonGun, g.bitis ? trKunye(g.bitis) : bugun)) : null, sonuc: g.iptalNedeni ?? g.sonuc,
    }));
  },
};
export const GOREV_RAPORLARI = [gorevler];

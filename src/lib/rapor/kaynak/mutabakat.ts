import "server-only";
import { telefonGoster } from "../../bicim";
import { db } from "../../db";
import { bakiyeler, bekleyenEvraklar } from "../../mutabakat";
import { para } from "../../normalize";
import type { Rapor, Satir } from "../tur";
import { s0 } from "./ortak";

const mutabakat: Rapor = {
  a: "cari-mutabakat", modul: "cari", ad: "Cari mutabakat listesi", yetki: ["cari.bakiye"], donem: { ad: "Dönem", varsayilan: "ay" }, sirala: "unvan",
  aciklama: "Her carinin dönem başı bakiyesi, dönemdeki borç ve alacağı, dönem sonu bakiyesi. Mutabakat mektubundaki tutar buradaki dönem sonu bakiyesidir; mektuplar müşteri kartından tek tek, Cari bakiyeler sayfasından topluca yazdırılır. Bekleyen çek ve senet bakiyeden düşülmüştür, ayrıca gösterilir. Hareketi ve bakiyesi olmayan cari yazılmaz.",
  kolonlar: [
    { a: "unvan", ad: "Cari", tur: "metin" },
    { a: "rol", ad: "Cari türü", tur: "metin", suz: true, grup: true },
    { a: "kimlik", ad: "TCKN / VKN", tur: "metin" },
    { a: "vergiDairesi", ad: "Vergi dairesi", tur: "metin", gizli: true },
    { a: "telefon", ad: "Telefon", tur: "metin", gizli: true },
    { a: "eposta", ad: "E-posta", tur: "metin", gizli: true },
    { a: "devir", ad: "Dönem başı", tur: "tl", top: "toplam" },
    { a: "borc", ad: "Borç", tur: "tl", top: "toplam" },
    { a: "alacak", ad: "Alacak", tur: "tl", top: "toplam" },
    { a: "bakiye", ad: "Dönem sonu", tur: "tl", top: "toplam" },
    { a: "durum", ad: "Bakiye durumu", tur: "metin", suz: true, grup: true },
    { a: "evrak", ad: "Bekleyen çek / senet", tur: "tl", top: "toplam", gizli: true },
  ],
  hazir: [
    { ad: "Bakiyesi olanlar", sorgu: "s_durum=Bize borçlu&s_durum=Biz borçluyuz" },
    { ad: "Geçen ay sonu", sorgu: "donem=gecenay&s_durum=Bize borçlu&s_durum=Biz borçluyuz" },
    { ad: "Geçen yıl sonu", sorgu: "donem=gecenyil&s_durum=Bize borçlu&s_durum=Biz borçluyuz" },
    { ad: "Bütün hareketliler", sorgu: "" },
  ],
  veri: async (b) => {
    const [cariler, devir, donem, evrak] = await Promise.all([
      db.cari.findMany({ where: { hareketler: { some: { tarih: { lt: b.bit } } } } }),
      bakiyeler(b.bas),
      db.cariHareket.groupBy({ by: ["cariId"], where: { tarih: { gte: b.bas, lt: b.bit } }, _sum: { borc: true, alacak: true } }),
      bekleyenEvraklar(b.bit),
    ]);
    const d = new Map(donem.map((x) => [x.cariId, x._sum]));
    return cariler.flatMap((c): Satir[] => {
      const x = d.get(c.id), bas = devir.get(c.id) ?? 0, borc = s0(x?.borc), alacak = s0(x?.alacak), bakiye = para(bas + borc - alacak);
      if (!x && !bas) return [];
      return [{
        _yol: `/musteriler/${c.id}`, unvan: c.unvan, rol: { MUSTERI: "Müşteri", TEDARIKCI: "Tedarikçi", MUSTERI_TEDARIKCI: "Müşteri ve tedarikçi" }[c.rol], kimlik: c.vkn ?? c.tckn, vergiDairesi: c.vergiDairesi, telefon: c.telefon ? telefonGoster(c.telefon) : null, eposta: c.eposta,
        devir: bas, borc, alacak, bakiye, durum: bakiye > 0.004 ? "Bize borçlu" : bakiye < -0.004 ? "Biz borçluyuz" : "Kapalı", evrak: para((evrak.alinan.get(c.id) ?? 0) + (evrak.verilen.get(c.id) ?? 0)),
      }];
    });
  },
};

export const MUTABAKAT_RAPORLARI = [mutabakat];

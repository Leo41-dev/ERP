import "server-only";
import { belgeNoGoster } from "../../belgeSeriHesap";
import { db } from "../../db";
import { EBELGE_DURUM_AD } from "../../efatura/durum";
import { GECERLI_E_IRSALIYE, resmiNo } from "../../irsaliye";
import { faturayaKalan, IRSALIYE_DURUM, IRSALIYE_TUR_AD } from "../../irsaliyeHesap";
import type { Rapor, Satir } from "../tur";
import { evet, s0 } from "./ortak";

const irsaliyeler: Rapor = {
  a: "irsaliyeler", modul: "stok", ad: "Sevk irsaliyeleri", yetki: ["irsaliye"], donem: { ad: "Düzenleme", varsayilan: "30" }, sirala: "-tarih",
  aciklama: "Gönderilen malın satır dökümü: ne, kime, hangi irsaliyeyle gitti, faturası kesildi mi. İptal edilen irsaliyenin miktarı sayılmaz. Tutar yazılmaz.",
  kolonlar: [
    { a: "belge", ad: "İrsaliye", tur: "metin", grup: true },
    { a: "resmi", ad: "Resmî no", tur: "metin" },
    { a: "tarih", ad: "Düzenleme", tur: "zaman" },
    { a: "sevk", ad: "Fiili sevk", tur: "zaman", gizli: true },
    { a: "tur", ad: "Tür", tur: "metin", suz: true, grup: true },
    { a: "kime", ad: "Kime", tur: "metin", suz: true, grup: true },
    { a: "il", ad: "Teslim ili", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "mal", ad: "Mal", tur: "metin", grup: true },
    { a: "miktar", ad: "Giden", tur: "miktar", top: "toplam" },
    { a: "donen", ad: "Geri gelen", tur: "miktar", top: "toplam" },
    { a: "birim", ad: "Birim", tur: "metin" },
    { a: "satis", ad: "Satış", tur: "metin" },
    { a: "fatura", ad: "Fatura no", tur: "metin" },
    { a: "beklenen", ad: "Faturası bekleniyor", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "kalan", ad: "Fatura için kalan gün", tur: "adet", gizli: true },
    { a: "eDurum", ad: "E-irsaliye", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "tasiyan", ad: "Araç / taşıyıcı", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "neden", ad: "Kapanış nedeni", tur: "metin", gizli: true },
    { a: "hazirlayan", ad: "Hazırlayan", tur: "metin", suz: true, grup: true, gizli: true },
  ],
  hazir: [{ ad: "İrsaliye dökümü", sorgu: "" }, { ad: "Faturası beklenenler", sorgu: "donem=365&s_beklenen=Evet&gor=belge&gor=tarih" }, { ad: "Müşteriye göre", sorgu: "g1=kime&gor=ozet" }, { ad: "İptal ve geri gelen", sorgu: "donem=365&s_durum=İptal&s_durum=Mal geri geldi" }],
  veri: async (b) =>
    (await db.irsaliyeKalemi.findMany({
      where: { irsaliye: { duzenleme: { gte: b.bas, lt: b.bit } } }, orderBy: [{ irsaliyeId: "asc" }, { sira: "asc" }],
      include: { irsaliye: { include: { cari: { select: { unvan: true } }, satis: { select: { belgeNo: true, formNo: true, faturaNo: true, durum: true } }, eIrsaliyeler: GECERLI_E_IRSALIYE } } },
    })).map((x): Satir => {
      const i = x.irsaliye, e = i.eIrsaliyeler[0], bekler = i.tur === "SATIS" && i.durum === "GECERLI" && i.satis?.durum !== "FATURALANDI";
      return {
        _yol: `/irsaliye/${i.id}`, belge: i.belgeNo, resmi: resmiNo(i), tarih: i.duzenleme, sevk: i.sevk, tur: IRSALIYE_TUR_AD[i.tur], kime: i.cari?.unvan ?? "Kendi işyerimiz", il: i.teslimIl, mal: x.aciklama, miktar: i.durum === "IPTAL" ? 0 : s0(x.miktar), donen: s0(x.donen), birim: x.birim,
        satis: i.satis && belgeNoGoster(i.satis.belgeNo, i.satis.formNo), fatura: i.satis?.faturaNo ?? null, beklenen: evet(bekler), kalan: bekler ? faturayaKalan(i.sevk) : null,
        eDurum: e ? EBELGE_DURUM_AD[e.durum] : "Yok", tasiyan: i.plaka ?? i.tasiyiciUnvan, durum: IRSALIYE_DURUM[i.durum].ad, neden: i.kapanisNedeni, hazirlayan: i.hazirlayan,
      };
    }),
};

export const IRSALIYE_RAPORLARI = [irsaliyeler];

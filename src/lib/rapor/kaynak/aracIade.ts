import "server-only";
import { aracVergisi } from "../../aracAlisIadeHesap";
import { yuzde } from "../../bicim";
import { db } from "../../db";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { MODEL, evet, modelYaz, s0 } from "./ortak";

const iadeler: Rapor = {
  a: "arac-alis-iadeleri", modul: "arac", ad: "Tedarikçiye araç iadeleri", yetki: ["arac.iade"], donem: { ad: "İade tarihi", varsayilan: "365" }, sirala: "-tarih", olcu: "toplam",
  aciklama: "Tedarikçiye geri gönderilen araçlar, tutarları ve iade faturasının kesilip kesilmediği. İptal edilen iadeler yazılmaz.",
  kolonlar: [
    { a: "belge", ad: "İade no", tur: "metin" },
    { a: "tarih", ad: "İade tarihi", tur: "tarih" },
    { a: "tedarikci", ad: "Tedarikçi", tur: "metin", suz: true, grup: true },
    { a: "sase", ad: "Şase", tur: "metin" },
    { a: "marka", ad: "Marka", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "model", ad: "Model", tur: "metin", suz: true, grup: true },
    { a: "alisFatura", ad: "Alış faturası", tur: "metin" },
    { a: "fatura", ad: "İade faturası", tur: "metin" },
    { a: "faturali", ad: "İade faturası var", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "neden", ad: "Neden", tur: "metin" },
    { a: "matrah", ad: "Vergisiz tutar", tur: "tl", top: "toplam", gizli: true },
    { a: "otv", ad: "ÖTV", tur: "tl", top: "toplam", gizli: true },
    { a: "oran", ad: "KDV oranı", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "kdv", ad: "KDV", tur: "tl", top: "toplam", gizli: true },
    { a: "toplam", ad: "Vergiler dahil", tur: "tl", top: "toplam" },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true, gizli: true },
  ],
  hazir: [{ ad: "İade listesi", sorgu: "" }, { ad: "Tedarikçiye göre", sorgu: "g1=tedarikci&gor=ozet" }, { ad: "İade faturası bekleyenler", sorgu: "s_faturali=Hayır" }],
  veri: async (b) =>
    (await db.aracAlisIadeKalemi.findMany({ where: { iade: { tarih: gunAraligi(b), iptalZamani: null } }, include: { iade: { include: { tedarikci: { select: { unvan: true } } } }, arac: { include: { model: MODEL } } } })).map((x): Satir => ({
      _yol: `/araclar/alis-iade/${x.iadeId}`, belge: x.iade.belgeNo, tarih: x.iade.tarih, tedarikci: x.iade.tedarikci.unvan, sase: x.sase, marka: x.arac.model?.marka.ad ?? null, model: modelYaz(x.arac.model), alisFatura: x.iade.alisFaturaNo,
      fatura: x.iade.faturaNo, faturali: evet(!!x.iade.faturaNo), neden: x.iade.neden, oran: yuzde(s0(x.kdvOrani)), ...aracVergisi(s0(x.tutar), s0(x.kdvOrani), s0(x.otvOrani)), toplam: s0(x.tutar), kaydeden: x.iade.kaydeden,
    })),
};

export const ARAC_IADE_RAPORLARI = [iadeler];

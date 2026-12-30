import ExcelJS from "exceljs";
import { tarihSaat } from "../bicim";
import { trKunye } from "../panoHesap";
import { ozetKolonlari, sagaYasli, tabloSatirlari } from "./hesap";
import type { Deger, Kolon } from "./tur";
import type { CalisanRapor } from "./index";
import type { DokumBolumu } from "../kisiselDokum";

const BICIM: Record<Kolon["tur"], string> = { metin: "@", adet: "#,##0", miktar: "#,##0.###", tl: '#,##0.00 "₺"', tutar: "#,##0.00", yuzde: "0.0%", gun: "#,##0", tarih: "dd.mm.yyyy", zaman: "dd.mm.yyyy hh:mm" };
const SAAT3 = 3 * 3_600_000;
// en yüksek sıkıştırma büyük dosyada saniye kaybettirir, dosyayı az küçültür
const YAZ = { zip: { compression: "DEFLATE", compressionOptions: { level: 1 } } } as unknown as Partial<ExcelJS.XlsxWriteOptions>;

/** Excel'de saat dilimi yoktur: tarih Türkiye takvimiyle, yüzde kesir olarak yazılır */
function hucre(d: Deger | undefined, k: Kolon): string | number | Date | null {
  if (d === null || d === undefined || d === "") return null;
  if (d instanceof Date) return k.tur === "zaman" ? new Date(d.getTime() + SAAT3) : trKunye(d);
  if (typeof d === "number") return k.tur === "yuzde" ? d / 100 : d;
  return d;
}

/**
 * Kayıt satırlarını yazar. Bir sütunun bütün hücreleri aynı biçim nesnesini kullanır; kütüphane biçimi hücre başına yeniden kurmaz,
 * on binlerce satırlık dosya belirgin biçimde çabuk hazırlanır.
 */
function satirlariYaz(ws: ExcelJS.Worksheet, kolonlar: readonly Kolon[], satirlar: readonly Record<string, Deger | undefined>[]) {
  const bicimler = kolonlar.map((k): Partial<ExcelJS.Style> => ({ numFmt: BICIM[k.tur] }));
  for (const x of satirlar) ws.addRow(kolonlar.map((k) => hucre(x[k.a], k))).eachCell({ includeEmpty: true }, (c, i) => { c.style = bicimler[i - 1]; });
}

const harf = (n: number): string => (n > 26 ? harf(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));

/**
 * İki sayfa: gruplama varsa "Özet" (grup toplamları), her zaman "Veri" (gruplamasız düz liste).
 * Veri sayfasında toplam satırı ALTTOPLAM formülüdür, Excel'de süzünce kendini yeniler.
 */
export async function raporExcel(v: CalisanRapor, kim: string, simdi = new Date()): Promise<Buffer> {
  const { sonuc: s } = v;
  const wb = new ExcelJS.Workbook();
  wb.created = simdi;
  const ustBilgi = (ws: ExcelJS.Worksheet) => {
    ws.addRow([v.baslik]).font = { bold: true, size: 14 };
    ws.addRow([[...v.ozet, `${s.satirlar.length.toLocaleString("tr-TR")} kayıt`].join(" · ")]);
    ws.addRow([`${tarihSaat(simdi)} · ${kim}`]).font = { color: { argb: "FF71717A" } };
    ws.addRow([v.istek.altyazi ?? null]);
  };
  const baslikBicimi = (satir: ExcelJS.Row) => {
    satir.font = { bold: true };
    satir.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE4E4E7" } }; c.border = { bottom: { style: "thin" } }; });
  };
  const sayfa = (ad: string) => wb.addWorksheet(ad, { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });

  if (s.gruplar.length) {
    const ws = sayfa("Özet");
    const kolonlar = ozetKolonlari(s);
    ustBilgi(ws);
    const adlar = v.grupAdlari;
    const h = ws.addRow([...adlar, "Kayıt", ...kolonlar.map((k) => k.ad + (k.top === "ort" ? " (ort.)" : "")), "Pay"]);
    baslikBicimi(h);
    let ust = "";
    for (const x of tabloSatirlari(s, true)) {
      if (x.t !== "grup") continue;
      if (x.duzey === 0) ust = x.g.ad;
      const satir = ws.addRow([...(adlar.length === 2 ? [ust, x.duzey === 1 ? x.g.ad : "Toplam"] : [x.g.ad]), x.g.adet, ...kolonlar.map((k) => hucre(x.g.toplam[k.a], k)), x.g.pay === null ? null : x.g.pay / 100]);
      if (adlar.length === 2 && x.duzey === 0) satir.font = { bold: true };
    }
    ws.addRow(["Genel toplam", ...(adlar.length === 2 ? [null] : []), s.satirlar.length, ...kolonlar.map((k) => hucre(s.toplam[k.a], k))]).font = { bold: true };
    const n = adlar.length;
    ws.columns.forEach((c, i) => {
      c.width = i < n ? 30 : 17;
      const k = kolonlar[i - n - 1];
      if (i >= n) c.numFmt = i === n ? BICIM.adet : k ? BICIM[k.tur] : BICIM.yuzde;
    });
    ws.views = [{ state: "frozen", ySplit: 5 }];
  }

  const ws = sayfa("Veri");
  ustBilgi(ws);
  const kolonlar = s.gorunen;
  const son = 6 + s.satirlar.length;
  const toplamli = s.satirlar.length > 0 && !s.karisikPara && kolonlar.some((k) => k.top && !k.oran);
  // toplam başlığın üstünde durur ki süzme ve sıralama ona dokunmasın
  const toplamSatiri = ws.addRow(kolonlar.map((k, i) => {
    if (!toplamli) return null;
    if (k.top && !k.oran) return { formula: `SUBTOTAL(${k.top === "ort" ? 101 : 109},${harf(i + 1)}7:${harf(i + 1)}${son})`, result: s.toplam[k.a] ?? 0 };
    return i === 0 ? "Toplam (süzülen)" : null;
  }));
  toplamSatiri.font = { bold: true };
  baslikBicimi(ws.addRow(kolonlar.map((k) => k.ad)));
  kolonlar.forEach((k, i) => {
    const c = ws.getColumn(i + 1);
    c.numFmt = BICIM[k.tur];
    // genişlik içeriğe göre, ilk 200 satıra bakılarak
    const enUzun = k.tur === "metin" ? Math.max(k.ad.length, ...s.satirlar.slice(0, 200).map((x) => String(x[k.a] ?? "").length)) : sagaYasli(k) ? 14 : k.tur === "zaman" ? 16 : 11;
    c.width = Math.min(48, Math.max(enUzun, k.ad.length) + 3);
  });
  satirlariYaz(ws, kolonlar, s.satirlar);
  ws.views = [{ state: "frozen", ySplit: 6, xSplit: 1 }];
  if (kolonlar.length) ws.autoFilter = { from: { row: 6, column: 1 }, to: { row: Math.max(6, son), column: kolonlar.length } };
  return Buffer.from(await wb.xlsx.writeBuffer(YAZ));
}

/** Kişisel veri dökümü: her bölüm ayrı sayfada */
export async function dokumExcel(d: { unvan: string; bolumler: DokumBolumu[] }, firma: string, simdi = new Date()): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = simdi;
  for (const b of d.bolumler) {
    const ws = wb.addWorksheet(b.ad.slice(0, 31), { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.addRow([b.ad]).font = { bold: true, size: 14 };
    ws.addRow([`${d.unvan} · ${firma} · ${simdi.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}`]);
    ws.addRow([b.aciklama ?? null]);
    const h = ws.addRow(b.kolonlar.map((k) => k.ad));
    h.font = { bold: true };
    for (const x of b.satirlar) ws.addRow(b.kolonlar.map((k) => hucre(x[k.a], k)));
    if (!b.satirlar.length) ws.addRow(["Kayıt yok"]);
    b.kolonlar.forEach((k, i) => {
      const c = ws.getColumn(i + 1);
      c.numFmt = BICIM[k.tur];
      c.width = Math.min(60, Math.max(12, k.ad.length + 3, ...b.satirlar.slice(0, 200).map((x) => (k.tur === "metin" ? String(x[k.a] ?? "").length + 3 : 0))));
      c.alignment = { vertical: "top", wrapText: true };
    });
    ws.views = [{ state: "frozen", ySplit: 4 }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer(YAZ));
}

/** Ekrandaki listenin Excel'i: üstte süzgeç özeti, sayı sütunlarında ALTTOPLAM (Excel'de süzünce kendini yeniler) */
export async function listeExcel(l: { baslik: string; ozet?: string; kolonlar: readonly Kolon[]; satirlar: Record<string, Deger>[] }, kim: string, simdi = new Date()): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.created = simdi;
  const ws = wb.addWorksheet("Liste", { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  const { kolonlar, satirlar } = l, son = 5 + satirlar.length;
  ws.addRow([l.baslik]).font = { bold: true, size: 14 };
  ws.addRow([[l.ozet, `${satirlar.length.toLocaleString("tr-TR")} kayıt`].filter(Boolean).join(" · ")]);
  ws.addRow([`${tarihSaat(simdi)} · ${kim}`]).font = { color: { argb: "FF71717A" } };
  ws.addRow(kolonlar.map((k, i) => {
    if (!satirlar.length) return null;
    if (k.top === "toplam") return { formula: `SUBTOTAL(109,${harf(i + 1)}6:${harf(i + 1)}${son})`, result: satirlar.reduce((t, x) => t + Number(x[k.a] ?? 0), 0) };
    return i === 0 && kolonlar.some((x) => x.top === "toplam") ? "Toplam (süzülen)" : null;
  })).font = { bold: true };
  const h = ws.addRow(kolonlar.map((k) => k.ad));
  h.font = { bold: true };
  h.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE4E4E7" } }; });
  kolonlar.forEach((k, i) => {
    const c = ws.getColumn(i + 1);
    c.numFmt = BICIM[k.tur];
    c.width = Math.min(48, Math.max(k.tur === "metin" ? 0 : 14, k.ad.length, ...satirlar.slice(0, 200).map((x) => (k.tur === "metin" ? String(x[k.a] ?? "").length : 0))) + 3);
  });
  satirlariYaz(ws, kolonlar, satirlar);
  ws.views = [{ state: "frozen", ySplit: 5, xSplit: 1 }];
  if (kolonlar.length) ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(5, son), column: kolonlar.length } };
  return Buffer.from(await wb.xlsx.writeBuffer(YAZ));
}

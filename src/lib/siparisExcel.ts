import ExcelJS from "exceljs";
import { tarih } from "./bicim";
import { tedarikciyeKod, type OkunanSiparis } from "./siparis";
import { siparisToplami } from "./siparisHesap";

/** Tedarikçiye gönderilecek sipariş listesi. fiyatli değilse fiyat sütunları hiç yazılmaz. Tutarlar formüldür. */
export async function siparisExcel(s: OkunanSiparis, firma: string, fiyatli: boolean): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Sipariş", { pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.addRow([`${firma} · Satın alma siparişi ${s.belgeNo}`]).font = { bold: true, size: 14 };
  ws.addRow([`Tedarikçi: ${s.tedarikci.unvan}`]);
  ws.addRow([`Tarih: ${tarih(s.tarih)}${s.beklenenTarih ? ` · İstenen teslim: ${tarih(s.beklenenTarih)}` : ""}`]);
  ws.addRow([s.not ?? null]);
  const b = ws.addRow(["#", "Parça no", "Ürün", "Miktar", "Birim", "Not", ...(fiyatli ? ["Birim fiyat (KDV hariç)", "KDV", "Tutar (KDV hariç)"] : [])]);
  b.font = { bold: true };
  b.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE4E4E7" } }; c.border = { bottom: { style: "thin" } }; });
  const ilk = b.number + 1;
  s.satirlar.forEach((x, i) => {
    const n = ilk + i;
    ws.addRow([i + 1, tedarikciyeKod(x), x.ad, x.miktar, x.birim, x.not, ...(fiyatli ? [x.birimFiyat, x.kdvOrani, x.birimFiyat === null ? null : { formula: `ROUND(D${n}*G${n},2)`, result: Math.round(x.miktar * x.birimFiyat * 100) / 100 }] : [])]);
  });
  if (fiyatli) {
    const son = ilk + s.satirlar.length - 1, t = siparisToplami(s.satirlar);
    const satir = (ad: string, formula: string, result: number) => { const r = ws.addRow([null, null, null, null, null, null, ad, null, { formula, result }]); r.font = { bold: true }; return r.number; };
    const ara = satir("KDV hariç", `SUM(I${ilk}:I${son})`, t.ara);
    const kdv = satir("KDV", `SUMPRODUCT(ROUND(I${ilk}:I${son}*H${ilk}:H${son},2))`, t.kdv);
    satir("Genel toplam", `I${ara}+I${kdv}`, t.genel);
  }
  [5, 20, Math.min(60, Math.max(20, ...s.satirlar.map((x) => x.ad.length + 2))), 11, 9, 24, 24, 8, 20].forEach((w, i) => { if (i < 6 || fiyatli) ws.getColumn(i + 1).width = w; });
  ws.getColumn(2).numFmt = "@";
  ws.getColumn(4).numFmt = "#,##0.###";
  if (fiyatli) { ws.getColumn(7).numFmt = '#,##0.00## "₺"'; ws.getColumn(8).numFmt = "0%"; ws.getColumn(9).numFmt = '#,##0.00 "₺"'; }
  ws.views = [{ state: "frozen", ySplit: b.number }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

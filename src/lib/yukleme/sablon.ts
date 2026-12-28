import ExcelJS from "exceljs";
import { BIRIMLER } from "../dogrulama/urun";
import { alanlari, type YuklemeTuru } from "./alanlar";

const SATIR = 5000;

/** Boş liste ve "Nasıl doldurulur" sayfası. Kod ve numara sütunları Metin biçimlidir, baştaki sıfırlar silinmez. */
export async function sablonExcel(tur: YuklemeTuru, maliyet: boolean): Promise<Buffer> {
  const alanlar = alanlari(tur, maliyet);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet({ URUN: "Ürünler", CARI: "Müşteriler", ARAC: "Araçlar" }[tur], { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(alanlar.map((x) => x.ad));
  alanlar.forEach((x, i) => {
    const k = ws.getColumn(i + 1);
    k.width = x.zorunlu ? 40 : Math.max(14, x.ad.length + 4);
    if (x.metin) k.numFmt = "@";
    if (["alis", "satis", "tutar", "otvTutari", "masraf"].includes(x.a)) k.numFmt = "#,##0.00";
    const secenek = x.a === "birim" ? BIRIMLER : x.a === "hizmet" ? ["Evet", "Hayır"] : x.a === "rol" ? ["Müşteri", "Tedarikçi", "Müşteri + tedarikçi"] : x.a === "kondisyon" ? ["Sıfır", "2. el", "Konsinye"] : x.a === "tescil" ? ["Tescilsiz", "Başvuruda", "Tescilli"] : null;
    if (x.a === "gelis" || x.a === "tescilTarihi") k.numFmt = "dd.mm.yyyy";
    if (secenek) (ws as unknown as { dataValidations: { add(a: string, v: object): void } }).dataValidations.add(`${k.letter}2:${k.letter}${SATIR}`, { type: "list", allowBlank: true, formulae: [`"${secenek.join(",")}"`] });
    const c = ws.getCell(1, i + 1);
    c.numFmt = "@";
    c.font = { bold: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: x.zorunlu ? "FFFDE68A" : "FFE4E4E7" } };
  });
  const y = wb.addWorksheet("Nasıl doldurulur");
  y.addRow(["Sütun", "Örnek", "Bilgi"]).font = { bold: true };
  for (const x of alanlar) y.addRow([x.ad, x.ornek, x.aciklama]);
  y.addRow([]);
  y.addRow([`Her satıra bir ${{ URUN: "ürün", CARI: "müşteri", ARAC: "araç" }[tur]} yazın. Yalnız sarı başlıklı sütun zorunludur, kullanmadığınız sütunu silebilirsiniz.`]);
  y.columns.forEach((c, i) => { c.width = [22, 28, 60][i]; c.numFmt = "@"; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

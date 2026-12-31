import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { ARAC_ALANLARI, CARI_ALANLARI, URUN_ALANLARI, alanlari, eslemeOner, eslemeTemizle, hucreKod, listeBul, yaziSayi } from "../src/lib/yukleme/alanlar";
import { alisGruplari, araclariDenetle, tarihOku, type AracMevcut, type AracSecenek } from "../src/lib/yukleme/arac";
import { carileriDenetle, vknGecerli, type CariMevcut } from "../src/lib/yukleme/cari";
import { sablonExcel } from "../src/lib/yukleme/sablon";
import { yuklenecek } from "../src/lib/yukleme/sonuc";
import { csvOku, dosyaOku, metniCoz } from "../src/lib/yukleme/tablo";
import { kdvOku, urunleriDenetle, type UrunMevcut, type UrunSecenek } from "../src/lib/yukleme/urun";

const metin = (s: string) => new TextEncoder().encode(s);
async function excel(satirlar: unknown[][], bicim: Record<string, string> = {}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Liste");
  satirlar.forEach((x) => ws.addRow(x));
  for (const [a, b] of Object.entries(bicim)) ws.getCell(a).numFmt = b;
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

const MEVCUT: UrunMevcut = {
  urunler: [{ kod: "A1", ad: "YAĞ FİLTRESİ", barkod: "0012345678905", ureticiKodu: "0800-011300" }],
  gruplar: ["FİLTRE"], markalar: ["MAXXIS"], kdvOranlari: [0.2, 0.1, 0.01, 0],
};
const SECENEK: UrunSecenek = { satisKdv: "dahil", alisKdv: "haric", kdvOrani: 0.2 };
const HEPSI = { maliyet: true, tanim: true };
async function urun(dosya: Uint8Array, izin = HEPSI, s = SECENEK, m = MEVCUT) {
  const l = listeBul(await dosyaOku(dosya), alanlari("URUN", izin.maliyet))!;
  return urunleriDenetle(l.satirlar, l.oneri, s, m, izin);
}
async function cari(dosya: Uint8Array, m: CariMevcut[] = []) {
  const l = listeBul(await dosyaOku(dosya), CARI_ALANLARI)!;
  return carileriDenetle(l.satirlar, l.oneri, m).satirlar;
}

describe("dosya okuma", () => {
  it("sayılar Türkçe ve İngilizce yazımdan okunur, anlaşılmayan yazı sayıya çevrilmez", () => {
    const ornek: [string, number | null][] = [["1.234,56", 1234.56], ["1.234", 1234], ["1,234.56", 1234.56], ["12,5", 12.5], ["12.5", 12.5], ["0.250", 0.25], ["₺ 1.250,00", 1250], ["1.234.567,8 TL", 1234567.8], ["-3", -3], ["12-15", null], ["1.23.4", null], ["10 kutu", null], ["", null]];
    for (const [y, n] of ornek) expect([y, yaziSayi(y)]).toEqual([y, n]);
  });
  it("baştaki sıfırlar metin, sıfır biçimli hücre ve CSV'de korunur", async () => {
    const [s] = await dosyaOku(await excel([["Ürün adı", "Barkod"], ["A", "0012345678905"], ["B", 12345678905]], { B3: "0000000000000" }));
    expect(s.satirlar.slice(1).map((x) => x.h[1]!.y)).toEqual(["0012345678905", "0012345678905"]);
    expect(csvOku("Ürün adı;Barkod\nA;0012\n")[1].h[1]).toEqual({ y: "0012" });
  });
  it("Excel'in bozduğu kod ve sayı kabul edilmez", async () => {
    expect(hucreKod({ y: "8,69053E+12" }, "Barkod").hata).toMatch(/bozulmuş/);
    expect(hucreKod({ y: "12E5" }, "Stok kodu")).toEqual({ deger: "12E5" });
    const s = (await urun(await excel([["Ürün adı", "Satış fiyatı", "Barkod"], ["A", new Date("2026-05-12"), "1"], ["B", 5, 12345678901234567890]]))).satirlar;
    expect(s.map((x) => x.durum)).toEqual(["hata", "hata"]);
    expect(s[0].hatalar[0]).toMatch(/tarihe çevirmiş/);
  });
  it("CSV: ayraç, tırnak ve Windows-1254 kodlaması", () => {
    expect(csvOku('Ad;Not\n"A; ""B""\nC";x\n\nD;y').map((x) => x.h.map((h) => h?.y))).toEqual([["Ad", "Not"], ['A; "B"\nC', "x"], ["D", "y"]]);
    expect(csvOku("Ad\tFiyat\nA\t1,5")[1].h[1]!.y).toBe("1,5");
    expect(metniCoz(new Uint8Array([0xde, 0x41, 0xdd, 0x4e, 0x20, 0xf0, 0xfd, 0xfe, 0xfc]))).toBe("ŞAİN ğışü");
  });
  it("eski .xls, web sayfası ve bozuk dosya açık mesajla geri çevrilir", async () => {
    await expect(dosyaOku(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).rejects.toThrow(/\.xlsx/);
    await expect(dosyaOku(metin("<html><table>"))).rejects.toThrow(/web sayfası/);
    await expect(dosyaOku(metin("PK bozuk"))).rejects.toThrow(/okunamadı/);
  });
});

describe("sütun eşleme", () => {
  it("başka programın başlıkları tanınır, KDV dahil/hariç ve TL ekleri sayılmaz", () => {
    expect(eslemeOner(["STOK KODU", "Stok Adı", "Barkodu", "Satış Fiyatı 1 (KDV Dahil)", "ALIŞ FİYATI KDV HARİÇ TL", "Kalan", "Borç"], URUN_ALANLARI)).toEqual({ kod: 0, ad: 1, barkod: 2, satis: 3, alis: 4, miktar: 5 });
    expect(eslemeOner(["Cari Ünvanı", "Vergi No", "TC Kimlik No", "GSM", "Bakiye"], CARI_ALANLARI)).toEqual({ unvan: 0, vkn: 1, kimlik: 2, telefon: 3 });
  });
  it("başlığın üstündeki rapor adı ve boş satırlar atlanır, satır numarası Excel'deki gibidir", async () => {
    const l = listeBul(await dosyaOku(await excel([["STOK LİSTESİ"], [], ["Stok Kodu", "Stok Adı", "Miktar"], ["K1", "A", 3]])), URUN_ALANLARI)!;
    expect(l.oneri).toEqual({ kod: 0, ad: 1, miktar: 2 });
    expect(l.satirlar.map((x) => x.no)).toEqual([4]);
  });
  it("şablon kendi başlıklarıyla tam eşleşir; maliyeti görmeyenin şablonunda alış fiyatı yoktur", async () => {
    for (const [tur, alanlar] of [["URUN", URUN_ALANLARI], ["CARI", CARI_ALANLARI]] as const) {
      const l = listeBul(await dosyaOku(new Uint8Array(await sablonExcel(tur, true))), alanlar)!;
      expect(l.sayfa).toBe(0);
      expect(Object.keys(l.oneri)).toHaveLength(alanlar.length);
    }
    const l = listeBul(await dosyaOku(new Uint8Array(await sablonExcel("URUN", false))), URUN_ALANLARI)!;
    expect(l.basliklar).not.toContain("Alış fiyatı");
  });
  it("istemcinin gönderdiği eşlemede yetkisiz alan düşer", () => {
    expect(eslemeTemizle({ ad: 0, alis: 1, x: 2, satis: 9 }, alanlari("URUN", false), 3)).toEqual({ ad: 0 });
  });
});

describe("ürün listesi", () => {
  it("fiyat, KDV, birim, grup ve açılış stoğu karta yazılacak hale gelir", async () => {
    const r = await urun(metin("Stok kodu;Ürün adı;Barkod;Grup;Marka;Birim;KDV;Alış fiyatı;Satış fiyatı;Miktar\n 00 12;ön balata;0001;filtre;MAXXİS;TK;%10;1.234,56;2.000;3,5\n;yağ;;yağ;motul;;;;;\n"));
    expect(r.satirlar[0]).toMatchObject({ durum: "yeni", hatalar: [], uyarilar: [], veri: { kod: "0012", ad: "ÖN BALATA", barkod: "0001", grup: "FİLTRE", birim: "Takım", kdvOrani: 0.1, alisFiyati: 1234.56, satisFiyati: 2000, miktar: 3.5 } });
    expect(r.satirlar[1].veri).toMatchObject({ kod: "", birim: "Adet", kdvOrani: 0.2, alisFiyati: null, satisFiyati: null, miktar: 0 });
    expect([r.yeniGruplar, r.yeniMarkalar]).toEqual([["YAĞ"], ["MOTUL"]]);
  });
  it("KDV yazımları; 1 yüzde birdir", () => {
    expect([{ y: "20", n: 20 }, { y: "0.2", n: 0.2 }, { y: "0.01", n: 0.01, yuzde: true as const }, { y: "1", n: 1, yuzde: true as const }, { y: "1" }, { y: "%10" }, { y: "KDV 20" }, { y: "yok" }].map(kdvOku)).toEqual([0.2, 0.2, 0.01, 1, 0.01, 0.1, 0.2, null]);
  });
  it("KDV dahil ve hariç fiyat çevrilir", async () => {
    const r = await urun(metin("Ürün adı;Alış fiyatı;Satış fiyatı\nA;120;100"), HEPSI, { satisKdv: "haric", alisKdv: "dahil", kdvOrani: 0.2 });
    expect(r.satirlar[0].veri).toMatchObject({ alisFiyati: 100, satisFiyati: 120 });
  });
  it("kayıtlı kod, barkod ya da kodsuz aynı ad atlanır; yalnız adı aynı olan sorulur", async () => {
    const r = await urun(metin("Stok kodu;Barkod;Ürün adı;Birim\na1;;BAŞKA;\n;0012345678905;X;\n;;yag filtresi;\n;;yağ filtresi;hatalı\nB2;;yağ filtresi;\n"));
    expect(r.satirlar.map((x) => x.durum)).toEqual(["kayitli", "kayitli", "yeni", "kayitli", "benzer"]);
    expect(yuklenecek(r.satirlar, false)).toHaveLength(1);
    expect(yuklenecek(r.satirlar, true)).toHaveLength(2);
  });
  it("hatalı satırlar: ad yok, dosyada tekrar, bilinmeyen birim, tanımsız KDV, döviz, okunamayan fiyat", async () => {
    const r = await urun(metin("Stok kodu;Ürün adı;Birim;KDV;Satış fiyatı;Para birimi\nK1;;;;;\nK2;A;;;;\nK2;B;;;;\nK3;C;varil;;;\nK4;D;;18;;\nK5;E;;;10;USD\nK6;F;;;on lira;\nK7;G;;;10;₺\nK8;H;;;;USD\n"));
    expect(r.satirlar.map((x) => x.durum)).toEqual(["hata", "yeni", "hata", "hata", "hata", "hata", "hata", "yeni", "yeni"]);
    expect(r.satirlar[2].hatalar[0]).toContain("3. satırla aynı stok kodu");
  });
  it("Excel'in döviz biçimi yakalanır, ₺ biçimi sayılmaz", async () => {
    const r = await urun(await excel([["Ürün adı", "Satış fiyatı"], ["A", 5], ["B", 5], ["C", 5]], { B2: "[$$-409]#,##0.00", B3: '[$₺-41F]#,##0.00', B4: '#,##0.00 "₺"' }));
    expect(r.satirlar.map((x) => x.durum)).toEqual(["hata", "yeni", "yeni"]);
  });
  it("eksi stok sıfır açılır, alışsız stok uyarır, hizmet stok tutmaz", async () => {
    const r = await urun(metin("Ürün adı;Miktar;Hizmet\nA;-3;\nB;4;\nC;4;Evet\n"));
    expect(r.satirlar.map((x) => [x.durum, x.veri.miktar, x.uyarilar.length])).toEqual([["yeni", 0, 1], ["yeni", 4, 1], ["yeni", 0, 1]]);
  });
  it("yetki: maliyeti görmeyenin alış fiyatı okunmaz; tanım ekleyemeyen yeni grup açamaz", async () => {
    const r = await urun(metin("Ürün adı;Alış fiyatı;Miktar;Grup\nA;10;1;filtre\nB;10;1;yeni"), { maliyet: false, tanim: false });
    expect(JSON.stringify(r.satirlar)).not.toContain('"alisFiyati":10');
    expect(r.satirlar.map((x) => x.durum)).toEqual(["yeni", "hata"]);
  });
  it("yeni grubun iki yazımı tek tanım olur", async () => {
    const r = await urun(metin("Ürün adı;Marka\nA;KIMPEX\nB;kimpex\n"));
    expect(r.yeniMarkalar).toEqual(["KIMPEX"]);
    expect(r.satirlar.map((x) => x.veri.marka)).toEqual(["KIMPEX", "KIMPEX"]);
  });
});

describe("müşteri listesi", () => {
  const M: CariMevcut[] = [
    { id: 1, unvan: "ALİ KAYA", tckn: "10000000146", vkn: null, telefon: "5320000001" },
    { id: 2, unvan: "VELİ TAŞ", tckn: null, vkn: null, telefon: "5320000002" },
  ];
  it("VKN denetimi", () => {
    expect(["1234567890", "0010000004", "1111111111", "123"].map(vknGecerli)).toContain(false);
    // denetim basamağı her gövde için tektir
    expect(Array.from({ length: 10 }, (_, i) => vknGecerli(`123456789${i}`)).filter(Boolean)).toHaveLength(1);
  });
  it("ad ve soyad birleşir, ayrı TCKN ve VKN sütunlarından dolu olan alınır, telefon düzelir", async () => {
    const [a, b] = await cari(metin("Adı;Soyadı;TC Kimlik No;Vergi No;Telefon;Rol\nayşe;ışık;10000000146;;0532 111 22 33 / 0262 321 00 00;Müşteri\nABC LTD;;;1234567890;;Tedarikçi\n"));
    expect(a.veri).toMatchObject({ unvan: "AYŞE IŞIK", tckn: "10000000146", telefon: "5321112233", telefon2: "2623210000", tip: "BIREYSEL", rol: "MUSTERI" });
    expect(b.veri).toMatchObject({ vkn: "1234567890", tip: "KURUMSAL", rol: "TEDARIKCI" });
  });
  it("okunamayan telefon ve e-posta nota yazılır, sahte TCKN boş kalır, geçersiz kimlik hatadır", async () => {
    const [a, b] = await cari(metin("Ünvan;TCKN / VKN;Telefon;E-posta\nA;11111111111;123;yok\nB;12345678901;;\n"));
    expect(a).toMatchObject({ durum: "yeni", veri: { tckn: null, telefon: null, eposta: null, not: "Telefon: 123\nE-posta: yok" } });
    expect(a.uyarilar).toHaveLength(3);
    expect(b.durum).toBe("hata");
  });
  it("kayıtlı, benzer ve dosyada tekrar", async () => {
    const s = await cari(metin("Ünvan;TCKN / VKN;Telefon\nBAŞKA AD;10000000146;\nVeli Taş;;05320000002\nVeli Taş;;05320000009\nYENİ;;05320000001\nALİ KAYA;1234567890;05320000001\nCAN;;\nCAN;;\n"), M);
    expect(s.map((x) => x.durum)).toEqual(["kayitli", "kayitli", "benzer", "benzer", "yeni", "yeni", "hata"]);
  });
});

const ARAC_MEVCUT: AracMevcut = {
  araclar: [{ sase: "LCEVAR00000000001", motorNo: "MTR1", plaka: "41ABC41", durum: "SATILDI" }],
  modeller: [{ id: 1, marka: "CFMOTO", model: "CFORCE", altModel: "450", otv: 0.25 }, { id: 2, marka: "BRP", model: "MAVERICK", altModel: "X3", otv: null }],
  markalar: ["CFMOTO", "BRP"], konumlar: [{ id: 7, ad: "Başiskele" }],
  cariler: [{ id: 5, unvan: "ÖRNEK MOTOR A.Ş.", vkn: "1234567890", tckn: null, rol: "TEDARIKCI" }, { id: 6, unvan: "ALİ VELİ", vkn: null, tckn: null, rol: "MUSTERI" }, { id: 8, unvan: "ALİ VELİ", vkn: null, tckn: null, rol: "MUSTERI" }],
  kdvOranlari: [0.2, 0.1], otvOranlari: [0, 0.08, 0.25],
  faturalar: [{ tedarikciId: 5, faturaNo: "F1", yer: "arac" }], bugun: "2026-12-28",
};
async function arac(dosya: Uint8Array | string, s: Partial<AracSecenek> = {}, izin = { maliyet: true, cari: true }) {
  const l = listeBul(await dosyaOku(typeof dosya === "string" ? metin(dosya) : dosya), alanlari("ARAC", izin.maliyet))!;
  return araclariDenetle(l.satirlar, l.oneri, { kdvOrani: 0.2, alisKdv: "haric", ...s }, ARAC_MEVCUT, izin);
}

describe("araç listesi", () => {
  it("şablon tam eşleşir, maliyeti görmeyenin şablonunda alış fiyatı yoktur", async () => {
    const l = listeBul(await dosyaOku(new Uint8Array(await sablonExcel("ARAC", true))), ARAC_ALANLARI)!;
    expect(Object.keys(l.oneri)).toHaveLength(ARAC_ALANLARI.length);
    expect(alanlari("ARAC", false).map((x) => x.a)).toEqual(expect.not.arrayContaining(["alis", "otvTutari", "masraf"]));
  });
  it("tarih: Excel tarihi, gün.ay.yıl ve olmayan gün", () => {
    expect(["2026-11-15", "5.1.2026", "05/01/2026", "31.02.2026", "11-15-2026", "45000"].map((y) => tarihOku({ y }))).toEqual(["2026-11-15", "2026-01-05", "2026-01-05", null, null, null]);
  });
  it("model, konum ve tedarikçi kayıtlılarla eşleşir; ÖTV boşsa tipin oranı gelir", async () => {
    const r = await arac(await excel([["Şasi No", "Marka Model", "Yıl", "Konum", "Geliş Tarihi", "Tedarikçi", "Alış Fiyatı", "ÖTV tutarı", "ÖTV"], ["lce aaa 001", "cfmoto cforce 450", 2026, "BAŞİSKELE", new Date("2026-11-15"), "örnek motor aş", 1000, 250, null], ["LCEAAA002", "BRP X3", 2025, null, "1.12.2026", null, 5, null, 0.08]]));
    expect(r.satirlar[0]).toMatchObject({ durum: "yeni", hatalar: [], uyarilar: [], veri: { sase: "LCEAAA001", modelId: 1, konumId: 7, tedarikciId: 5, otvOrani: 0.25, kdvOrani: 0.2, alis: 1000, otvTutari: 250, borc: null } });
    expect(r.satirlar[0].veri.gelisTarihi?.toISOString().slice(0, 10)).toBe("2026-11-15");
    expect(r.satirlar[1].veri).toMatchObject({ modelId: 2, otvOrani: 0.08 });
    expect(r.satirlar[1].uyarilar.join()).toContain("ÖTV tutarı yok");
  });
  it("yeni model ve tedarikçi dosyada kaç kez geçerse geçsin bir kez açılır; hatalı satır tanım açmaz", async () => {
    const r = await arac("Şase no;Marka;Model;Alt model;Tedarikçi;Tedarikçi VKN / TCKN\nS00001;Segway;Snarler;at6;Yeni Ltd;\nS00002;SEGWAY;SNARLER;AT6;YENİ LTD;9876543210\nS1;Kymco;MXU;;Hatalı Ltd;\n");
    expect(r.satirlar.map((x) => x.durum)).toEqual(["yeni", "yeni", "hata"]);
    expect(r.yeniModeller).toEqual([{ marka: "SEGWAY", model: "SNARLER", altModel: "AT6" }]);
    expect(r.yeniTedarikciler).toEqual([{ unvan: "YENİ LTD", vkn: "9876543210", tckn: null }]);
    expect(r.satirlar[0].veri.yeniTedarikci).toBe(r.satirlar[1].veri.yeniTedarikci);
  });
  it("borç yalnız yeni alışta yazılır; açılış stoğunda ve konsinyede yazılmaz", async () => {
    const d = "Şase no;Marka;Model;Alt model;Tedarikçi;Alış fatura no;Fatura tutarı;Kondisyon\nS00001;CFMOTO;CFORCE;450;ÖRNEK MOTOR A.Ş.;F1;540.000,00;\nS00002;CFMOTO;CFORCE;450;ÖRNEK MOTOR A.Ş.;F2;;\nS00003;CFMOTO;CFORCE;450;;;100;\nS00004;CFMOTO;CFORCE;450;ÖRNEK MOTOR A.Ş.;;;konsinye\n";
    const y = await arac(d, { girisTuru: "YENI" });
    expect(y.satirlar.map((x) => [x.durum, x.veri.borc])).toEqual([["yeni", 540000], ["hata", null], ["yeni", null], ["yeni", null]]);
    expect(y.satirlar[0].uyarilar.join()).toContain("ona eklenecek");
    expect((await arac(d, { girisTuru: "ACILIS" })).satirlar.map((x) => [x.durum, x.veri.borc])).toEqual([["yeni", null], ["yeni", null], ["yeni", null], ["yeni", null]]);
  });
  it("kayıtlı şase atlanır, aynı plaka ya da motor sorulur, dosyada tekrar hatadır", async () => {
    const r = await arac("Şase no;Marka;Model;Plaka;Motor no\nLCEVAR00000000001;;;;\nS00001;;;41 abc 41;\nS00002;;;;mtr1\nS00003;;;;\nS00003;;;;\n");
    expect(r.satirlar.map((x) => x.durum)).toEqual(["kayitli", "benzer", "benzer", "yeni", "hata"]);
    expect(r.satirlar[0].eslesen).toContain("Satıldı");
    expect(r.satirlar[1].veri).toMatchObject({ plaka: "41ABC41", tescilDurum: "TESCILLI" });
  });
  it("tedarikçiye iade edilmiş şase atlanır, formdan yeniden girileceği söylenir", async () => {
    const l = listeBul(await dosyaOku(metin("Şase no;Marka\nLCEVAR00000000001;\nLCEIADE0000000001;\n")), alanlari("ARAC", true))!;
    const r = araclariDenetle(l.satirlar, l.oneri, { kdvOrani: 0.2, alisKdv: "haric", girisTuru: "YENI" }, { ...ARAC_MEVCUT, araclar: [...ARAC_MEVCUT.araclar, { sase: "LCEIADE0000000001", motorNo: null, plaka: null, durum: "IADE" }] }, { maliyet: true, cari: true });
    expect(r.satirlar.map((x) => x.durum)).toEqual(["kayitli", "kayitli"]);
    expect(r.satirlar[0].uyarilar).toEqual([]);
    expect(r.satirlar[1].uyarilar.join()).toContain("iade edilmiş");
    expect(r.satirlar[1].eslesen).toContain("Tedarikçiye iade");
  });
  it("hatalı satırlar: konum, oran, tarih, kondisyon, model, plaka, belirsiz tedarikçi, bozuk sayı, KDV dahil alış", async () => {
    const r = await arac("Şase no;Marka;Model;Konum;ÖTV oranı;Geliş tarihi;Kondisyon;Tescil durumu;Tedarikçi;Alış fiyatı\nS00001;;;Ay;;;;;;\nS00002;;;;37;;;;;\nS00003;;;;;01.01.2027;;;;\nS00004;;;;;;az;;;\nS00005;Marka;;;;;;;;\nS00006;;;;;;;Tescilli;;\nS00007;;;;;;;;Ali Veli;\nS00008;;;;;;;;;bin\n");
    expect(r.satirlar.map((x) => [x.durum, x.hatalar.length])).toEqual(Array(8).fill(["hata", 1]));
    expect((await arac("Şase no;Alış fiyatı\nS00001;120\n", { alisKdv: "dahil" })).satirlar[0].hatalar[0]).toContain("KDV hariç");
  });
  it("yetki: maliyeti görmeyenin alış fiyatı okunmaz, müşteri ekleyemeyen yeni tedarikçi açamaz", async () => {
    const r = await arac("Şase no;Alış fiyatı;Tedarikçi\nS00001;777;\nS00002;;Yeni Ltd\n", {}, { maliyet: false, cari: false });
    expect(JSON.stringify(r.satirlar)).not.toContain("777");
    expect(r.satirlar.map((x) => x.durum)).toEqual(["yeni", "hata"]);
  });
  it("aynı faturadaki araçlar tek alış olur, numarasızlar ayrı kalır", () => {
    const t = (g: number) => new Date(Date.UTC(2026, 10, g));
    const g = alisGruplari([{ tedarikciId: 9, faturaNo: "A", tarih: t(5) }, { tedarikciId: 9, faturaNo: "A", tarih: t(3) }, { tedarikciId: 9, faturaNo: null, tarih: t(1) }, { tedarikciId: 9, faturaNo: null, tarih: t(1) }, { tedarikciId: 2, faturaNo: "A", tarih: t(1) }]);
    expect(g.map((x) => [x.tedarikciId, x.faturaNo, x.satirlar.length])).toEqual([[2, "A", 1], [9, "A", 2], [9, null, 1], [9, null, 1]]);
    expect(g[1].tarih).toEqual(t(3));
  });
});

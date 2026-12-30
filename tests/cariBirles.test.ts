import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { istegeBagli } from "../src/lib/akisHesap";
import { izinCelisir, kalanKart, kartGeri, kartTamamla, kimlikCelisir, notEki, uyariEki } from "../src/lib/cariBirlesHesap";
import { yetkiliDogrula } from "../src/lib/dogrulama/yetkili";
import { ROL_YETKILERI, gerekliler } from "../src/lib/yetki";

vi.mock("server-only", () => ({}));

type Kart = Parameters<typeof kartTamamla>[0];
const kart = (x: Partial<Kart> = {}): Kart => ({
  tckn: null, vkn: null, vergiDairesi: null, tckkSeriNo: null, dogumTarihi: null, telefon: null, telefon2: null, eposta: null, il: null, ilce: null, acikAdres: null, not: null, uyari: null,
  rol: "MUSTERI", tip: "BIREYSEL", riskLimiti: null, vadeGun: null, kvkkOnay: false, eTebligat: false, ...x,
});

describe("kart birleştirme kuralları", () => {
  it("numarası farklı iki kart ayrı kişidir; numarası olmayan kart engel değildir", () => {
    expect(kimlikCelisir({ tckn: "1", vkn: null }, { tckn: "2", vkn: null })).toBe(true);
    expect(kimlikCelisir({ tckn: "1", vkn: null }, { tckn: null, vkn: "9" })).toBe(true);
    expect(kimlikCelisir({ tckn: "1", vkn: null }, { tckn: "1", vkn: null })).toBe(false);
    expect(kimlikCelisir({ tckn: null, vkn: null }, { tckn: null, vkn: "9" })).toBe(false);
  });

  it("boş bilgi tamamlanır, dolu olanın üzerine yazılmaz, adres karışmaz", () => {
    const s = kartTamamla(kart({ tckn: "1", telefon: "5001", eposta: "a@x", il: "İZMİR", acikAdres: "A sok." }), kart({ telefon: "5002", eposta: "b@x", il: "KOCAELİ" }));
    expect(s.dolan).toEqual([{ alan: "tckn", kaynak: "tckn" }, { alan: "telefon2", kaynak: "telefon" }]);
    expect(s.artan).toEqual(["eposta", "acikAdres"]);
  });

  it("aynı telefon ikinci kez yazılmaz, yeri olmayan telefon bildirilir", () => {
    expect(kartTamamla(kart({ telefon: "5001" }), kart({ telefon2: "5001" })).dolan).toEqual([]);
    expect(kartTamamla(kart({ telefon: "5003" }), kart({ telefon: "5001", telefon2: "5002" })).artan).toEqual(["telefon"]);
  });

  it("geri alınca kart eski haline döner, sonradan elle değişen alan kalır", () => {
    const kaynak = { id: 7, ...kart({ vkn: "9", telefon: "5001", not: "eski", uyari: "Mal verme", rol: "TEDARIKCI", riskLimiti: new Prisma.Decimal(500), vadeGun: 30, kvkkOnay: true }) }, hedef = kart({ not: "yeni", uyari: "Peşin" });
    const iz = kartTamamla(kaynak, hedef);
    const son = { ...hedef, vkn: "9", telefon: "5001", not: hedef.not + notEki(7, "eski"), uyari: `Peşin${uyariEki("Mal verme")}`, rol: "MUSTERI_TEDARIKCI", tip: "KURUMSAL", riskLimiti: new Prisma.Decimal(500), vadeGun: 30, kvkkOnay: true } as Kart;
    expect({ ...son, ...kartGeri(iz, kaynak, son) }).toEqual(hedef);
    expect(kartGeri(iz, kaynak, { ...son, telefon: "5009", riskLimiti: new Prisma.Decimal(900) })).not.toHaveProperty("telefon");
  });

  it("bir kartta verilmiş, öbüründe reddedilmiş isteğe bağlı izin birleştirmeyi durdurur", () => {
    const izin = (tur: string, onay: boolean, geri = false) => ({ tur, onay, geriZamani: geri ? new Date() : null, zaman: new Date() }), ist = (t: string) => istegeBagli(t as never);
    expect(izinCelisir([izin("TICARI_ILETI", true)], [izin("TICARI_ILETI", false)], ist)).toBe(true);
    expect(izinCelisir([izin("TICARI_ILETI", true)], [izin("TICARI_ILETI", true, true)], ist)).toBe(true);
    expect(izinCelisir([izin("TICARI_ILETI", true)], [], ist)).toBe(false);
    expect(izinCelisir([izin("AYDINLATMA", true)], [izin("AYDINLATMA", false)], ist)).toBe(false);
  });

  it("kalması önerilen kart: numarası olan, sonra kaydı çok olan, sonra eski olan", () => {
    const k = (id: number, adet: number, tckn: string | null = null) => ({ id, adet, tckn, vkn: null });
    expect(kalanKart(k(1, 9), k(2, 0, "1"))[0].id).toBe(2);
    expect(kalanKart(k(1, 1), k(2, 5))[0].id).toBe(2);
    expect(kalanKart(k(2, 1), k(1, 1))[0].id).toBe(1);
  });

  it("müşteriye bağlı her tablo taşınır ve önizlemede Türkçe adı vardır", async () => {
    const { TASINAN } = await import("../src/lib/cariBirles"), { MODEL_AD } = await import("../src/lib/silme");
    const bagli = Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.kind === "object" && f.type === "Cari" && f.relationFromFields?.length)).map((m) => m.name);
    expect(new Set(TASINAN.map((x) => x.model))).toEqual(new Set(bagli.filter((m) => !["Cari", "CariBirlestirme", "CariFarkli"].includes(m))));
    expect(TASINAN.filter((x) => !MODEL_AD[x.model])).toEqual([]);
  });

  it("yetki yalnız yöneticide açıktır; bakiyeyi ve bütün satışları görmeyene verilemez", () => {
    for (const [r, l] of Object.entries(ROL_YETKILERI)) expect(l.includes("cari.birlestir"), r).toBe(r === "YONETICI");
    expect(gerekliler("cari.birlestir")).toEqual(expect.arrayContaining(["cari.gor", "cari.duzenle", "cari.bakiye", "satis.tumu"]));
  });
});

describe("yetkili kişi", () => {
  const form = (x: Record<string, string>) => { const f = new FormData(); for (const [a, b] of Object.entries(x)) f.set(a, b); return yetkiliDogrula(f); };
  it("ad zorunlu, telefon ve e-posta biçimi denetlenir", () => {
    expect(form({ ad: " " }).hatalar).toHaveProperty("ad");
    expect(form({ ad: "Ayşe", telefon: "123", eposta: "x" }).hatalar).toEqual({ telefon: expect.any(String), eposta: expect.any(String) });
    expect(form({ ad: "ayşe ışık", gorev: "Satın alma", telefon: "0532 111 22 33" })).toEqual({ veri: { ad: "AYŞE IŞIK", gorev: "Satın alma", telefon: "5321112233", eposta: null }, hatalar: {} });
  });
});

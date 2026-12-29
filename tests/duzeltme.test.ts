import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { denetimAciklamasi, farkOku, yaziliFark } from "../src/lib/denetim";
import { duzeltilenOrtalama } from "../src/lib/alisDuzeltHesap";
import { evrakEngeli, hareketDuzeltYolu, hareketEngeli, tahsilatEngeli } from "../src/lib/duzeltmeKural";
import { ROL_YETKILERI } from "../src/lib/yetki";

vi.mock("server-only", () => ({}));
vi.mock("../src/lib/db", () => ({ db: {} }));
const { kayitIzi } = await import("../src/lib/duzeltme");

describe("kayıt düzeltme", () => {
  it("iz: aynı kayıt aynı, değişen alanda farklı; bağlı kayıtlar ve alan sırası etkilemez", () => {
    const k = { id: 1, tutar: new Prisma.Decimal("1000.50"), tarih: new Date("2026-12-29T00:00:00Z"), not: null };
    expect(kayitIzi({ ...k, tutar: new Prisma.Decimal("1000.5"), firma: { unvan: "x" }, l: [1] })).toBe(kayitIzi({ not: null, tarih: k.tarih, tutar: k.tutar, id: 1 }));
    expect(kayitIzi({ ...k, tutar: new Prisma.Decimal("1000.51") })).not.toBe(kayitIzi(k));
    expect(kayitIzi({ ...k, not: "a" })).not.toBe(kayitIzi(k));
  });

  it("fark: yalnız değişenler, gizli alanın değeri yazılmaz, rapora değer çıkmaz", () => {
    const d = yaziliFark({ Ad: "Ziraat", IBAN: "", Cari: "ALİ" }, { Ad: "Ziraat", IBAN: "TR1", Cari: "VELİ" }, ["Cari"]);
    expect(d).toEqual({ degisen: ["IBAN", "Cari"], fark: [{ alan: "IBAN", once: "boş", sonra: "TR1" }] });
    expect(farkOku(d)).toEqual(d.fark);
    expect(denetimAciklamasi(d)).toBe("Değişen: IBAN, Cari");
    expect(yaziliFark({ Ad: "a" }, { Ad: "a" })).toEqual({});
    expect(farkOku(null)).toEqual([]);
  });

  it("para düzeltme yetkisi satışta, depoda ve serviste kapalı; yönetici ve muhasebede açık", () => {
    for (const y of ["finans.duzelt", "tahsilat.duzelt", "alis.duzelt"] as const) {
      for (const r of ["SATIS", "DEPO", "SERVIS"] as const) expect(ROL_YETKILERI[r]).not.toContain(y);
      for (const r of ["YONETICI", "MUHASEBE"] as const) expect(ROL_YETKILERI[r]).toContain(y);
    }
  });

  it("başka ekrandan doğan hareket orada düzeltilir; iptal edilen, ciro edilen ve ödenen kayıt düzeltilmez", () => {
    const h = { id: 5, kaynak: "MANUEL", iptalZamani: null, tahsilatId: null };
    expect(hareketEngeli(h)).toBeNull();
    expect(hareketEngeli({ ...h, kaynak: "VIRMAN" })).toBeNull();
    expect(hareketEngeli({ ...h, iptalZamani: new Date() })?.neden).toContain("iptal");
    expect(hareketEngeli({ ...h, kaynak: "TAHSILAT", tahsilatId: 9 })?.yol).toBe("/tahsilat/9/duzelt");
    expect(hareketEngeli({ ...h, kaynak: "GERI_ODEME", geriOdeme: { iade: { satisId: 3 } } })?.yol).toBe("/satislar/3");
    for (const kaynak of ["CEK_SENET", "PERSONEL", "BANKA"]) expect(hareketEngeli({ ...h, kaynak })).not.toBeNull();
    expect(hareketDuzeltYolu({ ...h, kaynak: "TAHSILAT", tahsilatId: 9 })).toBe("/tahsilat/9/duzelt");
    expect(hareketDuzeltYolu(h)).toBe("/finans/hareket/5");
    const t = { iptalZamani: null, ciroTarihi: null, satis: { durum: "FATURALANDI" } };
    expect(tahsilatEngeli(t)).toBeNull();
    for (const x of [{ iptalZamani: new Date() }, { ciroTarihi: new Date() }, { satis: { durum: "IPTAL" } }]) expect(tahsilatEngeli({ ...t, ...x })).not.toBeNull();
    const e = { iptalZamani: null, odemeTarihi: null, tahsilatId: null };
    expect(evrakEngeli(e)).toBeNull();
    for (const x of [{ iptalZamani: new Date() }, { odemeTarihi: new Date() }, { tahsilatId: 1 }]) expect(evrakEngeli({ ...e, ...x })).not.toBeNull();
  });

  it("alış düzeltilince ortalama maliyet baştan doğru girilmiş gibi olur; satılmış malın payı değişmez", () => {
    // 10 adet 100, sonra 10 adet 200 yerine 300: ortalama 150 yerine 200
    expect(duzeltilenOrtalama(20, 150, { miktar: 10, fiyat: 200 }, { miktar: 10, fiyat: 300 })).toBe(200);
    // tek alış: 10 yerine 6 adet
    expect(duzeltilenOrtalama(10, 100, { miktar: 10, fiyat: 100 }, { miktar: 6, fiyat: 100 })).toBe(100);
    // 10 alınıp 6 satıldı, kalan 4 yeni fiyata geçer
    expect(duzeltilenOrtalama(4, 100, { miktar: 10, fiyat: 100 }, { miktar: 10, fiyat: 120 })).toBe(120);
    // stok bitti: ortalama değişmez; eksideyken fazlası yeni fiyatla girer
    expect(duzeltilenOrtalama(0, 100, { miktar: 10, fiyat: 100 }, { miktar: 10, fiyat: 120 })).toBe(100);
    expect(duzeltilenOrtalama(0, 100, { miktar: 10, fiyat: 100 }, { miktar: 12, fiyat: 120 })).toBe(120);
  });
});

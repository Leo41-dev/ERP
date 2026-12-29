import { describe, expect, it } from "vitest";
import { depodaki, transferSatirlari } from "../src/lib/depoHesap";
import { modulleri } from "../src/lib/moduller";
import type { Prisma } from "@prisma/client";
import { stokHareketYaz } from "../src/lib/stok";
import { izinliKolonlar } from "../src/lib/rapor/hesap";
import { ROL_YETKILERI, yetkiTemizle } from "../src/lib/yetki";

describe("depodaki miktar", () => {
  it("depo sorulmuyorsa toplam, soruluyorsa o depodaki miktar", () => {
    expect(depodaki({ miktar: 5 }, 2)).toBe(5);
    expect(depodaki({ miktar: 5, depolar: { 1: 3, 2: 2 } }, 2)).toBe(2);
    expect(depodaki({ miktar: 5, depolar: { 1: 5 } }, 2)).toBe(0);
  });
});

describe("transfer satırları", () => {
  it("aynı ürün birleşir, boş satır atlanır, kuruş hatası olmaz", () => {
    expect(transferSatirlari([7, 0, 7, 3], [0.1, null, 0.2, 1])).toEqual({ satirlar: [{ urunId: 7, miktar: 0.3 }, { urunId: 3, miktar: 1 }] });
  });
  it("eksik, sıfır, eksi miktar ve ürünsüz satır geri çevrilir", () => {
    for (const [u, m] of [[[7], [null]], [[7], [0]], [[7], [-1]], [[0], [2]], [[], []]] as [number[], (number | null)[]][]) expect(transferSatirlari(u, m)).toHaveProperty("hata");
  });
});

describe("ayar kapalıyken görünmez", () => {
  const kisi = { rol: "DEPO" as const, yetkiler: ROL_YETKILERI.DEPO };
  const adresler = (cokluDepo?: boolean) => JSON.stringify(modulleri({ ...kisi, cokluDepo }));
  it("menüde transfer yalnız ayar açıkken ve yetkiyle çıkar", () => {
    expect(adresler()).not.toContain("/stok/transfer");
    expect(adresler(false)).not.toContain("/stok/transfer");
    expect(adresler(true)).toContain("/stok/transfer");
    expect(JSON.stringify(modulleri({ rol: "SATIS", yetkiler: ROL_YETKILERI.SATIS, cokluDepo: true }))).not.toContain("/stok/transfer");
  });
  it("raporda depo sütunu yalnız ayar açıkken çıkar", () => {
    const r = { kolonlar: [{ a: "u", ad: "Ürün", tur: "metin" as const }, { a: "depo", ad: "Depo", tur: "metin" as const, cokluDepo: true as const }] };
    expect(izinliKolonlar(r, kisi).map((x) => x.a)).toEqual(["u"]);
    expect(izinliKolonlar(r, { ...kisi, cokluDepo: true }).map((x) => x.a)).toEqual(["u", "depo"]);
  });
  it("transfer yetkisi stok görmeyi gerektirir", () => expect(yetkiTemizle(["stok.transfer"])).toEqual([]));
});

describe("hareketin yazıldığı depo", () => {
  const dene = async (acik: boolean, h: { miktar: number; eksiyeDusme?: boolean }) => {
    const depolar: Record<number, number> = { 1: 5, 2: 3 };
    let hareket: { depoId?: number } = {};
    const tx = {
      $queryRaw: async () => [{ ad: "YAĞ", birim: "Adet", miktar: 8, ortMaliyet: 100 }],
      urun: { update: async () => ({}) },
      ayar: { findUnique: async () => (acik ? { deger: "1" } : null) },
      depo: { findFirst: async () => ({ id: 1 }), findUniqueOrThrow: async () => ({ ad: "Servis" }) },
      depoStok: { findUnique: async (g: { where: { urunId_depoId: { depoId: number } } }) => ({ miktar: depolar[g.where.urunId_depoId.depoId] }), upsert: async (g: { create: { depoId: number; miktar: unknown } }) => { depolar[g.create.depoId] = Number(g.create.miktar); } },
      stokHareketi: { create: async (g: { data: { depoId: number } }) => { hareket = g.data; } },
    } as unknown as Prisma.TransactionClient;
    await stokHareketYaz(tx, { urunId: 1, tur: "SATIS", depoId: 2, ...h });
    return { depolar, depoId: hareket.depoId };
  };
  it("ayar açıkken seçilen depo, kapalıyken her zaman varsayılan depo değişir", async () => {
    expect(await dene(true, { miktar: -2 })).toEqual({ depolar: { 1: 5, 2: 1 }, depoId: 2 });
    expect(await dene(false, { miktar: -2 })).toEqual({ depolar: { 1: 3, 2: 3 }, depoId: 1 });
  });
  it("toplam yetse de seçilen depoda yetmeyen mal çıkmaz", async () => {
    await expect(dene(true, { miktar: -4, eksiyeDusme: true })).rejects.toThrow("Servis deposunda 3 Adet");
  });
});

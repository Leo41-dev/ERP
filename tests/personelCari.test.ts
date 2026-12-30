import type { PrismaClient } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { personelCarisi, type CariAday } from "../src/lib/personelCari";

const aday = (id: number, kesin: boolean): CariAday => ({ id, unvan: `M${id}`, telefon: null, il: null, ilce: null, kesin });
/** Veritabanı yerine: verilen adaylar bulunur, açılan kart 99 numaradır */
function sahte(liste: CariAday[]) {
  const acilan: unknown[] = [];
  const tx = { $queryRaw: async () => liste, cari: { create: async (a: { data: unknown }) => { acilan.push(a.data); return { id: 99 }; } } } as unknown as PrismaClient;
  return { tx, acilan };
}
const kisi = { adSoyad: "Işık  çalı", tckn: "10000000146", telefon: "5321112233" };

describe("personelin cari kartı", () => {
  it("benzeri yoksa yeni kart açılır ve karta kimlik no, telefon gibi kişisel bilgi yazılmaz", async () => {
    const { tx, acilan } = sahte([]);
    expect(await personelCarisi(tx, kisi)).toEqual({ cariId: 99, yeni: true });
    expect(acilan).toEqual([{ unvan: "IŞIK ÇALI" }]);
  });
  it("kesin tek eş varsa sorulmadan ona bağlanır, ikinci kart açılmaz", async () => {
    const { tx, acilan } = sahte([aday(5, true), aday(6, false)]);
    expect(await personelCarisi(tx, kisi)).toEqual({ cariId: 5, yeni: false });
    expect(acilan).toEqual([]);
  });
  it("kesin olmayan ya da birden çok kesin eşte sorulur, yanıta göre bağlanır ya da açılır", async () => {
    for (const l of [[aday(5, false)], [aday(5, true), aday(6, true)]]) {
      const { tx, acilan } = sahte(l), s = await personelCarisi(tx, kisi);
      if (!("sor" in s)) throw new Error("sorulmadı");
      expect(acilan).toEqual([]);
      expect(await personelCarisi(tx, kisi, { onay: s.sor.onay, secim: "5" })).toEqual({ cariId: 5, yeni: false });
      expect(await personelCarisi(tx, kisi, { onay: s.sor.onay, secim: "7" })).toHaveProperty("sor"); // listede olmayan kart
      expect(await personelCarisi(tx, { ...kisi, telefon: null }, { onay: s.sor.onay, secim: "yeni" })).toHaveProperty("sor"); // kişi değişti
      expect(await personelCarisi(tx, kisi, { onay: s.sor.onay, secim: "yeni" })).toEqual({ cariId: 99, yeni: true });
    }
  });
});

import { describe, expect, it } from "vitest";
import { kimlikTelefon, tarihSaat } from "../src/lib/bicim";
import { degerYaz } from "../src/lib/rapor/hesap";
import type { Prisma } from "@prisma/client";
import { stokHareketYaz, StokYetmedi } from "../src/lib/stok";

describe("ekran ve belge biçimleri", () => {
  it("gün ve saat hep iki haneli yazılır", () => {
    expect(tarihSaat(new Date("2026-01-05T06:07:00Z"))).toBe("05.01.2026 09:07");
    expect(tarihSaat(null)).toBe("-");
  });
  it("kimlik ve telefondan olmayanı atlar", () => {
    expect(kimlikTelefon({ tckn: null, vkn: "1234567890", telefon: "5321110000" })).toBe("1234567890 · 0532 111 00 00");
    expect(kimlikTelefon({ tckn: null, vkn: null, telefon: "5321110000" })).toBe("0532 111 00 00");
    expect(kimlikTelefon({ tckn: null, vkn: null, telefon: null })).toBe("-");
  });
  it("rapordaki para ekranların geri kalanıyla aynı yazılır", () => {
    expect(degerYaz(1234.5, "tl")).toBe("₺1.234,50");
    expect(degerYaz(1234.5, "tutar")).toBe("1.234,50");
  });
});

/** Tek ürünlü sahte işlem: yazılan hareketleri toplar */
function sahteTx(miktar: number) {
  const yazilan: unknown[] = [];
  const tx = {
    $queryRaw: async () => [{ ad: "YAĞ", birim: "Adet", miktar, ortMaliyet: 100 }],
    urun: { update: async () => ({}) },
    ayar: { findUnique: async () => null },
    depo: { findFirst: async () => ({ id: 1 }) },
    depoStok: { findUnique: async () => ({ miktar }), upsert: async () => ({}) },
    stokHareketi: { create: async (g: unknown) => (yazilan.push(g), g) },
  } as unknown as Prisma.TransactionClient;
  return { tx, yazilan };
}

describe("stok kilit altında yeniden denetlenir", () => {
  it("istenmişse eksiye düşüren çıkışı yazmaz", async () => {
    const s = sahteTx(5);
    await expect(stokHareketYaz(s.tx, { urunId: 1, tur: "SATIS", miktar: -6, eksiyeDusme: true })).rejects.toBeInstanceOf(StokYetmedi);
    expect(s.yazilan).toEqual([]);
  });
  it("tam yeten çıkış ve onaylı eksi satış yazılır", async () => {
    for (const h of [{ miktar: -5, eksiyeDusme: true }, { miktar: -6 }]) {
      const s = sahteTx(5);
      await stokHareketYaz(s.tx, { urunId: 1, tur: "SATIS", ...h });
      expect(s.yazilan).toHaveLength(1);
    }
  });
});

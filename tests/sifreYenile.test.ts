import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sifreYenile from "../masaustu/sifreYenile.cjs";
import { generateKeyPairSync } from "node:crypto";
import { kodDuzelt, kodUret, talepUret, yanitGecerli, yanitImzala } from "../src/lib/kurtarma";
import { acikKismi } from "../src/lib/lisans/imza";
import { HataSayaci } from "../src/lib/girisSiniri";

const sahte = (olay: string, deger: unknown) => (() => { const s = new EventEmitter(); setImmediate(() => s.emit(olay, deger)); return s; }) as never;

describe("şifremi unuttum", () => {
  it("Windows izni yalnız 0 çıkış koduyla verilmiş sayılır", async () => {
    expect(await sifreYenile.windowsOnayi(sahte("exit", 0))).toBe(true);
    for (const k of [1, 3, 4, null]) expect(await sifreYenile.windowsOnayi(sahte("exit", k))).toBe(false);
    expect(await sifreYenile.windowsOnayi(sahte("error", new Error("yok")))).toBe(false);
  });
  it("dosyaları pakete girer, işlem geçmişinde adı vardır", () => {
    const { files } = JSON.parse(readFileSync("masaustu/electron-builder.json", "utf8"));
    expect(files).toEqual(expect.arrayContaining(["sifreYenile.cjs", "sifre.html"]));
    expect(readFileSync("src/lib/rapor/kaynak/yonetim.ts", "utf8")).toContain(`${sifreYenile.ISLEM}: "`);
    expect(readFileSync("src/lib/oturum.ts", "utf8")).toContain(`islem: "${sifreYenile.ISLEM}"`);
  });
  it("yenilemeden sonra bekleme sayacı silinir", () => {
    const s = new HataSayaci(1, 1000);
    s.hata("a", 0);
    s.sil("a");
    expect(s.engel("a", 1)).toBeNull();
  });
  it("kurtarma kodu küçük harf ve boşlukla da tanınır", () => {
    const kod = kodUret();
    expect(kod).toMatch(/^([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/);
    expect(kodDuzelt(` ${kod.toLowerCase().replaceAll("-", " ")} `)).toBe(kod.replaceAll("-", ""));
  });
  it("satıcının yanıtı yalnız o talepte, o firmada ve satıcının anahtarıyla geçer", () => {
    const { privateKey } = generateKeyPairSync("ed25519"), acik = [acikKismi(privateKey)], t = talepUret();
    const y = yanitImzala(t.toLowerCase(), "1234567890", privateKey);
    expect(yanitGecerli(`${y.slice(0, 30)}\n ${y.slice(30)}`, t, "1234567890", acik)).toBe(true);
    expect(yanitGecerli(y, talepUret(), "1234567890", acik)).toBe(false);
    expect(yanitGecerli(y, t, "1234567891", acik)).toBe(false);
    expect(yanitGecerli(y, t, "1234567890")).toBe(false); // programdaki gerçek anahtar
    for (const x of ["", "ERPK1.", "ERPL1.a.b", y + ".x"]) expect(yanitGecerli(x, t, "1234567890", acik)).toBe(false);
  });
});

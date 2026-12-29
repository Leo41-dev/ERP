import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sifreYenile from "../masaustu/sifreYenile.cjs";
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
});

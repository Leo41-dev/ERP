import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { coz, gizle } from "../src/lib/gizli";

describe("dış servis şifresi", () => {
  let klasor: string;
  beforeEach(() => {
    klasor = mkdtempSync(join(tmpdir(), "erp-"));
    process.env.ERP_ANAHTAR_DOSYASI = join(klasor, "alt", "a.anahtar");
  });
  afterEach(() => {
    delete process.env.ERP_ANAHTAR_DOSYASI;
    rmSync(klasor, { recursive: true });
  });

  it("şifreli saklanır, geri okunur, her seferinde farklı yazılır", () => {
    const a = gizle("Şifre$1 ğ");
    expect(a).not.toContain("Şifre");
    expect(coz(a)).toBe("Şifre$1 ğ");
    expect(gizle("Şifre$1 ğ")).not.toBe(a);
    expect(gizle("")).toBe("");
    if (process.platform !== "win32") expect(statSync(process.env.ERP_ANAHTAR_DOSYASI!).mode & 0o077).toBe(0);
    expect(a).not.toContain(readFileSync(process.env.ERP_ANAHTAR_DOSYASI!, "utf8"));
  });

  it("anahtar farklıysa ya da kayıt bozuksa boş döner", () => {
    const a = gizle("x1");
    process.env.ERP_ANAHTAR_DOSYASI = join(klasor, "baska.anahtar");
    expect(coz(a)).toBe("");
    gizle("y");
    expect(coz(a)).toBe("");
    expect(coz("duz-metin")).toBe("");
  });
});

import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import paketpg from "../masaustu/paketpg.cjs";
import urun from "../masaustu/urun.cjs";
import yerelpg from "../masaustu/yerelpg.cjs";

const yeni = () => mkdtempSync(join(tmpdir(), "paket-"));
const paket = (surum: string) => {
  const k = yeni();
  mkdirSync(join(k, "bin"));
  writeFileSync(join(k, "surum.txt"), surum);
  return k;
};

describe("programla gelen PostgreSQL", () => {
  it("yolda İngilizce dışı harf varsa kişiye özel başka klasör seçer", () => {
    expect(paketpg.kokSec("/ev/Ali Can/Kartepe ERP Veri", "/pd")).toBe("/ev/Ali Can/Kartepe ERP Veri");
    const a = paketpg.kokSec("/ev/Şükrü/Kartepe ERP Veri", "/pd"), b = paketpg.kokSec("/ev/Çağrı/Kartepe ERP Veri", "/pd");
    expect(a).toMatch(/^[\x20-\x7e]*$/);
    expect(a).not.toBe(b);
  });

  it("aynı ana sürümün yenisini koyar, eskisini siler, başka ana sürümü bırakır", async () => {
    const kok = yeni();
    for (const s of ["16.9", "15.4"]) mkdirSync(join(kok, "program", s, "bin"), { recursive: true });
    await paketpg.programKoy(kok, paket("16.16"));
    expect(readdirSync(join(kok, "program")).sort()).toEqual(["15.4", "16.16"]);
    mkdirSync(join(kok, "veri"));
    writeFileSync(join(kok, "veri", "PG_VERSION"), "15\n");
    expect(paketpg.program(kok)?.surum).toBe("15.4"); // veriyi yalnız kendi ana sürümü açar
  });

  it("var olan verinin üzerine kurmaz", async () => {
    const kok = yeni();
    mkdirSync(join(kok, "veri"));
    writeFileSync(join(kok, "veri", "PG_VERSION"), "16\n");
    await expect(paketpg.kur(kok, paket("16.16"))).rejects.toThrow("üzerine kurulum yapılmadı");
    expect(existsSync(join(kok, "veri", "PG_VERSION"))).toBe(true);
    const db = { sunucu: "127.0.0.1", port: 54331, kullanici: "erp", sifre: "s", veritabani: "erp_geri_1" };
    paketpg.bilgiYaz(kok, db);
    expect(await paketpg.kur(kok, paket("16.16"))).toEqual({ ...db, paket: kok });
  });

  it("kendi PostgreSQL'iyle kurulmuş veriyi tanır", () => {
    const ev = yeni(), adaylar = () => yerelpg.veriAdaylari("", ev);
    expect(yerelpg.eskiVeriVar(adaylar())).toBe(false);
    mkdirSync(join(ev, "Kartepe ERP Veri", "data"), { recursive: true });
    writeFileSync(join(ev, "Kartepe ERP Veri", "data", "PG_VERSION"), "16\n");
    expect(yerelpg.eskiVeriVar(adaylar())).toBe(true);
  });
});

describe("ürün adı", () => {
  it("değişse de eski klasör kullanılır", () => {
    const kok = yeni();
    expect(urun.klasor(kok, " Veri", "Yeni Ad")).toBe(join(kok, "Yeni Ad Veri"));
    mkdirSync(join(kok, "Kartepe ERP Veri"));
    expect(urun.klasor(kok, " Veri", "Yeni Ad")).toBe(join(kok, "Kartepe ERP Veri"));
  });

  it("güncellemeyi tanıtan kimlik ve klasör adı değişmedi", () => {
    const y = JSON.parse(readFileSync("masaustu/electron-builder.json", "utf8"));
    expect(y.appId).toBe("tr.kartepe.erp");
    for (const d of readdirSync("masaustu").filter((x) => x.endsWith(".cjs") && !["hazirla.cjs", "pgsql-indir.cjs"].includes(x))) expect(y.files).toContain(d);
  });
});

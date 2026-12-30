import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import deneme from "../masaustu/deneme.cjs";

const kok = join(import.meta.dirname, "..");
const oku = (yol: string) => readFileSync(join(kok, yol), "utf8");

// Yeni bölüm eklenince unutulan yerler
describe("bölümler arası bütünlük", () => {
  it("silme uyarısı bağlı kayıtların hepsini Türkçe adıyla sayar", () => {
    const silme = oku("src/lib/silme.ts");
    const adlar = silme.slice(silme.indexOf("const MODEL_AD"), silme.indexOf("const KISISEL"));
    const silinen = new Set([...silme.matchAll(/model: "(\w+)"/g)].map((x) => x[1]));
    expect(silinen.size).toBeGreaterThan(5);
    const eksik = Prisma.dmmf.datamodel.models.filter((m) => m.fields.some((f) => f.kind === "object" && silinen.has(f.type) && f.relationFromFields?.length && !["Cascade", "SetNull"].includes(f.relationOnDelete ?? "")) && !adlar.includes(` ${m.name}: "`)).map((m) => m.name);
    expect(eksik.filter((x) => x !== "FinansHesabi")).toEqual([]); // hesap yalnız firmaya bağlı, firma silinmez
  });

  it("npm run demo ile deneme programı aynı örnek veriyi yükler", () => {
    const demo: string = JSON.parse(oku("package.json")).scripts.demo;
    expect([...demo.matchAll(/prisma\/(\w+)\.ts/g)].map((x) => x[1])).toEqual(deneme.BETIKLER);
  });

  it("ürün satırı NO KEY UPDATE ile kilitlenir (FOR UPDATE, aynı ürünü satan iki kişiyi karşılıklı kilitliyordu)", () => {
    const dosyalar = readdirSync(join(kok, "src"), { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x));
    const kotu = dosyalar.filter((x) => /FROM "Urun" WHERE "id" = [^`]* FOR UPDATE/.test(oku(join("src", x))));
    expect(kotu).toEqual([]);
  });

  it("not adlı alan where içinde süzülmez (Prisma NOT işleci sanıp çöküyor)", () => {
    const dosyalar = readdirSync(join(kok, "src"), { recursive: true, encoding: "utf8" }).filter((x) => /\.tsx?$/.test(x));
    const kotu = dosyalar.filter((x) => /[{,] ?not: \{ ?(not|contains|equals|startsWith)\b/.test(oku(join("src", x))));
    expect(kotu).toEqual([]);
  });
});

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Tarayıcıya giden bileşen, dolaylı da olsa Prisma'yı değer olarak içe alan bir dosyaya uzanırsa
 * ekran derlenir ama açılırken çöker ("sqltag is unable to run in this browser environment").
 */
const SRC = resolve(__dirname, "../src");
const dosyalar = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? dosyalar(join(d, x.name)) : /\.tsx?$/.test(x.name) ? [join(d, x.name)] : []));

function coz(kimden: string, ad: string): string | null {
  const kok = ad.startsWith("@/") ? join(SRC, ad.slice(2)) : ad.startsWith(".") ? resolve(dirname(kimden), ad) : null;
  return kok && ([".ts", ".tsx", "/index.ts", "/index.tsx"].map((u) => kok + u).find((y) => existsSync(y)) ?? null);
}

/** Tür içe aktarmaları derlemede düşer; yalnız değer içe aktarmaları sayılır */
function iceAktarilanlar(metin: string): string[] {
  return [...metin.matchAll(/^(?:import|export)\s+(?!type\b)([^;]*?)\s*from\s*"([^"]+)"/gm)]
    .filter(([, ne]) => { const m = ne.match(/^\{([\s\S]*)\}$/); return !m || m[1].split(",").some((x) => x.trim() && !x.trim().startsWith("type ")); })
    .map(([, , nereden]) => nereden);
}

describe("tarayıcıya giden dosyalar", () => {
  it("Prisma'ya uzanmaz", () => {
    const metinler = new Map(dosyalar(SRC).map((d) => [d, readFileSync(d, "utf8")]));
    const sunucuda = (m: string) => /^\s*["']use server["']/.test(m);
    const hatali: string[] = [];
    for (const [bas, metin] of metinler) {
      if (!/^\s*["']use client["']/.test(metin)) continue;
      const gorulen = new Set([bas]);
      const sira: string[][] = [[bas]];
      while (sira.length) {
        const yol = sira.shift()!;
        const m = metinler.get(yol[yol.length - 1])!;
        for (const ad of iceAktarilanlar(m)) {
          if (ad === "@prisma/client") hatali.push(yol.map((y) => y.slice(SRC.length + 1)).join(" > "));
          const hedef = coz(yol[yol.length - 1], ad);
          if (!hedef || gorulen.has(hedef) || sunucuda(metinler.get(hedef) ?? "")) continue;
          gorulen.add(hedef);
          sira.push([...yol, hedef]);
        }
      }
    }
    expect(hatali).toEqual([]);
  });
});

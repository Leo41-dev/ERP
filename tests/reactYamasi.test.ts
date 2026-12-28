import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DOSYALAR, DUZELTILMIS, yamala } from "../betikler/reactYamasi.mjs";

const HATALI = `switch (next.tag) {
    case 5:
      resetHooksOnUnwind(next);
    default:
      unwindInterruptedWork(current, next)`;

describe("React #418 düzeltmesi", () => {
  // Next yükseltilince düzeltme tutmazsa bu deneme haber verir.
  it("kurulu Next'e uygulanmış", () => {
    for (const dosya of DOSYALAR) expect(DUZELTILMIS.test(readFileSync(dosya, "utf8")), dosya).toBe(true);
  });

  it("bir kez uygulanır, tanımadığı metne dokunmaz", () => {
    const yeni = yamala(HATALI);
    expect(yeni).toContain("nextHydratableInstance = next.stateNode");
    expect(yamala(yeni!)).toBe(yeni);
    expect(yamala("başka bir sürüm")).toBeNull();
  });
});

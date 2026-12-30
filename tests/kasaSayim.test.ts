import { describe, expect, it } from "vitest";
import { kupurToplami } from "../src/lib/kasaSayimHesap";

describe("kasa sayımı", () => {
  it("kupürleri ve bozuk parayı toplar", () => expect(kupurToplami({ 200: "5", 50: "3", 1: "12,75" })).toBe(1162.75));
  it("boş kasa sıfır yazılarak sayılır, hiç yazılmamışsa sonuç yoktur", () => {
    expect(kupurToplami({ 200: "0" })).toBe(0);
    expect(kupurToplami({})).toBeNull();
  });
  it("kesirli banknot ve eksi adet kabul edilmez", () => {
    expect(kupurToplami({ 100: "1,5" })).toBeNull();
    expect(kupurToplami({ 100: "-1" })).toBeNull();
  });
});

import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ACIK_ANAHTARLAR } from "../src/lib/lisans/acikAnahtar";
import { gunMu, lisansDurumuHesapla, lisansUyarisi, type Lisans } from "../src/lib/lisans/hesap";
import { acikKismi, lisansImzala, lisansOku } from "../src/lib/lisans/imza";

const { privateKey: ozel } = generateKeyPairSync("ed25519");
const acik = acikKismi(ozel);
const l: Lisans = { no: "L1", unvan: "ŞİMŞEK Motor Ğ Ltd.", vkn: "1234567890", verilis: "2027-01-01", bitis: "2027-12-31" };

describe("lisans imzası", () => {
  const a = lisansImzala(l, ozel);
  it("doğru anahtarla okunur; araya giren satır sonu ve boşluk sorun olmaz", () => {
    expect(lisansOku(a, [acik])).toEqual(l);
    expect(lisansOku(`  ${a.match(/.{1,40}/g)!.join("\r\n ")}\n`, [acik])).toEqual(l);
  });
  it("değiştirilmiş, başka anahtarla imzalanmış ya da bozuk metin geçmez", () => {
    const [o, , i] = a.split(".");
    expect(lisansOku([o, Buffer.from(JSON.stringify({ ...l, bitis: null })).toString("base64url"), i].join("."), [acik])).toBeNull();
    expect(lisansOku(lisansImzala(l, generateKeyPairSync("ed25519").privateKey), [acik])).toBeNull();
    for (const x of ["", "abc", "ERPL1.x.y", a.slice(0, -5), a.replace("ERPL1", "ERPL2")]) expect(lisansOku(x, [acik])).toBeNull();
    expect(lisansOku(a, [])).toBeNull();
  });
  it("eksik bilgiyle lisans üretilmez", () => {
    expect(() => lisansImzala({ ...l, vkn: "12" }, ozel)).toThrow();
    expect(() => lisansImzala({ ...l, bitis: "2027-02-30" }, ozel)).toThrow();
    expect(gunMu("2028-02-29")).toBe(true);
  });
});

describe("lisans durumu", () => {
  const hesap = (gun: string, p: Partial<Parameters<typeof lisansDurumuHesapla>[0]> = {}) =>
    lisansDurumuHesapla({ acik: true, muaf: false, kurulus: new Date("2026-01-01T09:00:00Z"), anahtarVar: !!p.lisans, lisans: null, vknler: [l.vkn], simdi: new Date(`${gun}T12:00:00Z`), ...p });

  it("eski kurulum ve kapalı sistem hiçbir koşulda kilitlenmez", () => {
    for (const p of [{}, { anahtarVar: true }, { lisans: l, vknler: [] }, { lisans: l }]) {
      expect(hesap("2099-01-01", { ...p, muaf: true })).toMatchObject({ tur: "MUAF", yazma: true });
      expect(hesap("2099-01-01", { ...p, acik: false })).toMatchObject({ tur: "KAPALI", yazma: true });
    }
  });
  it("deneme 30 gün sürer", () => {
    expect(hesap("2026-01-31")).toMatchObject({ tur: "DENEME", yazma: true, kalan: 0 });
    expect(hesap("2026-02-01")).toMatchObject({ tur: "DENEME", yazma: false });
  });
  it("gün Türkiye saatine göre değişir", () => {
    expect(hesap("2026-01-31", { simdi: new Date("2026-01-31T20:59:00Z") }).yazma).toBe(true);
    expect(hesap("2026-01-31", { simdi: new Date("2026-01-31T21:00:00Z") }).yazma).toBe(false);
  });
  it("süreli lisans son gün dahil geçerli, ardından 15 gün ek süre var", () => {
    expect(hesap("2027-12-31", { lisans: l })).toMatchObject({ tur: "SURELI", yazma: true, kalan: 0 });
    expect(hesap("2028-01-15", { lisans: l })).toMatchObject({ yazma: true, kalan: -15 });
    expect(hesap("2028-01-16", { lisans: l })).toMatchObject({ tur: "SURELI", yazma: false });
  });
  it("süresiz lisans bitmez", () => expect(hesap("2099-01-01", { lisans: { ...l, bitis: null } })).toMatchObject({ tur: "SURESIZ", yazma: true }));
  it("başka firmanın lisansı ve bozuk anahtar geçmez; deneme sürüyorsa çalışmaya devam eder", () => {
    expect(hesap("2027-06-01", { lisans: l, vknler: ["9999999999"] })).toMatchObject({ yazma: false, sorun: "BASKA_FIRMA" });
    expect(hesap("2027-06-01", { anahtarVar: true })).toMatchObject({ yazma: false, sorun: "GECERSIZ" });
    expect(hesap("2026-01-10", { anahtarVar: true })).toMatchObject({ tur: "DENEME", yazma: true, sorun: "GECERSIZ" });
  });
  it("uyarı: kısıt herkese, yaklaşan bitiş yalnız yetkiliye", () => {
    expect(lisansUyarisi(hesap("2028-02-01", { lisans: l }), false)?.metin).toMatch(/31\.12\.2027 tarihinde bitti.*yedek/);
    expect(lisansUyarisi(hesap("2027-12-10", { lisans: l }), false)).toBeNull();
    expect(lisansUyarisi(hesap("2027-12-10", { lisans: l }), true)?.onemli).toBe(false);
    expect(lisansUyarisi(hesap("2028-01-05", { lisans: l }), true)?.metin).toMatch(/15\.01\.2028/);
    expect(lisansUyarisi(hesap("2027-06-01", { lisans: l }), true)).toBeNull();
    expect(lisansUyarisi(hesap("2099-01-01", { muaf: true }), true)).toBeNull();
  });
});

describe("programdaki bağlantılar", () => {
  it("kaynakta yalnız geçerli açık anahtar durur", () => {
    for (const a of ACIK_ANAHTARLAR) expect(Buffer.from(a, "base64").length).toBe(44); // Ed25519 SPKI
    expect(readFileSync("src/lib/lisans/acikAnahtar.ts", "utf8")).not.toMatch(/PRIVATE KEY/);
  });
  it("Next hâlâ işlem aşamasını aynı yerde tutuyor (lib/lisans/index.ts sunucuIslemindeMi)", () => {
    const oku = (y: string) => readFileSync(`node_modules/next/dist/server/${y}`, "utf8");
    expect(oku("app-render/action-handler.js")).toMatch(/requestStore\.phase = 'action';[\s\S]{0,300}finally\s*\{\s*requestStore\.phase = 'render'/);
    expect(oku("async-storage/request-store.js")).toMatch(/type: 'request',\s*phase,/);
    expect(existsSync("node_modules/next/dist/server/app-render/work-unit-async-storage.external.js")).toBe(true);
  });
  it("anahtar üretme betiği özel anahtarı ekrana basmaz, üstüne yazmaz, depoya koymaz", { timeout: 60_000 }, () => {
    const k = mkdtempSync(join(tmpdir(), "lisans-"));
    try {
      const yol = join(k, "a", "x.anahtar"), kaynak = join(k, "acik.ts");
      writeFileSync(kaynak, readFileSync("src/lib/lisans/acikAnahtar.ts"));
      const calistir = (ozelYol: string) => execFileSync(process.execPath, ["--import", "tsx", "betikler/lisansAnahtari.ts"], { encoding: "utf8", stdio: "pipe", env: { ...process.env, ERP_LISANS_OZEL: ozelYol, ERP_LISANS_ACIK_KAYNAK: kaynak } });
      const cikti = calistir(yol), pem = readFileSync(yol, "utf8");
      expect(cikti).not.toContain(pem.split("\n")[1]);
      if (process.platform !== "win32") expect(statSync(yol).mode & 0o077).toBe(0);
      const ilk = readFileSync(kaynak, "utf8");
      calistir(yol);
      expect(readFileSync(yol, "utf8")).toBe(pem);
      expect(readFileSync(kaynak, "utf8")).toBe(ilk);
      mkdirSync(join(k, "depo", ".git"), { recursive: true });
      expect(() => calistir(join(k, "depo", "y.anahtar"))).toThrow();
      expect(existsSync(join(k, "depo", "y.anahtar"))).toBe(false);
    } finally {
      rmSync(k, { recursive: true });
    }
  });
});

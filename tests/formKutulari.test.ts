import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { aramadanMusteri } from "../src/lib/randevuHesap";

const SRC = resolve(__dirname, "../src");
const dosyalar = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? dosyalar(join(d, x.name)) : x.name.endsWith(".tsx") ? [join(d, x.name)] : []));

/** defaultValue yalnız kutu ilk çizilirken okunur: yazdıkça değişen değer verilirse kutuda yazının yalnız ilk harfi kalır */
function donukKutular(metin: string) {
  const degisen = [...metin.matchAll(/const \[(\w+), (set\w+)\] = useState/g)]
    // yazdıkça değişen: ayarlayıcısı doğrudan bir yazı kutusuna verilmiş ya da onun olayında çağrılmış
    .filter(([, , ayarla]) => new RegExp(`(onYazi|onChange)=\\{(${ayarla}\\}|[^}]*\\b${ayarla}\\()`).test(metin)).map(([, ad]) => ad);
  return degisen.filter((ad) => new RegExp(`default(Value|Checked)=\\{${ad}\\}`).test(metin));
}

describe("form kutuları", () => {
  it("yazdıkça değişen değer defaultValue ile verilmez", () => {
    expect(donukKutular('const [yazi, setYazi] = useState(""); <CariSecici onYazi={setYazi} /><Girdi name="musteriAd" defaultValue={yazi} key={yazi ? "y" : "b"} />')).toEqual(["yazi"]);
    expect(dosyalar(SRC).flatMap((d) => donukKutular(readFileSync(d, "utf8")).map((ad) => `${d.slice(SRC.length + 1)}: ${ad}`))).toEqual([]);
  });

  it("randevuda arama kutusuna yazılan adın tamamı, rakamsa telefon olarak geçer", () => {
    let x = { musteriAd: "", telefon: "" };
    for (const s of ["H", "Ha", "Hasan", "Hasan Demir"]) x = aramadanMusteri(s, x);
    expect(x).toEqual({ musteriAd: "Hasan Demir", telefon: "" });
    x = { musteriAd: "", telefon: "" };
    for (const s of ["0", "0532 1", "0532 123 45 67"]) x = aramadanMusteri(s, x);
    expect(x).toEqual({ musteriAd: "", telefon: "0532 123 45 67" });
  });
});

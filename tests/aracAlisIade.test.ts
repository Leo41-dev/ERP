import { describe, expect, it } from "vitest";
import { aracIadeEngeli, aracVergisi, aracVergiToplami } from "../src/lib/aracAlisIadeHesap";
import { ROL_YETKILERI, yetkiTemizle } from "../src/lib/yetki";

const arac = { durum: "STOKTA", kondisyon: "SIFIR", tescilDurum: "TESCILSIZ", satis: 0, servis: 0 };

describe("tedarikçiye araç iadesi", () => {
  it("stoktaki kullanılmamış araç iade edilir, satılan ve kullanılan edilmez", () => {
    expect(aracIadeEngeli(arac)).toBeNull();
    for (const durum of ["REZERVE", "SATILDI", "IADE"]) expect(aracIadeEngeli({ ...arac, durum })).not.toBeNull();
    expect(aracIadeEngeli({ ...arac, satis: 1 })).toContain("satılmış"); // müşteriden geri alınmış araç da
    expect(aracIadeEngeli({ ...arac, servis: 1 })).toContain("servis");
    expect(aracIadeEngeli({ ...arac, tescilDurum: "BASVURUDA" })).toContain("tescil");
  });
  it("ikinci el araç zaten plakalı alınır, tescil engel değildir", () => {
    expect(aracIadeEngeli({ ...arac, kondisyon: "IKINCI_EL", tescilDurum: "TESCILLI" })).toBeNull();
  });
  it("KDV, ÖTV'nin üzerinden de hesaplanır; parçalar tutarı tam verir", () => {
    expect(aracVergisi(150_000, 0.2, 0.25)).toEqual({ matrah: 100_000, otv: 25_000, kdv: 25_000 });
    const v = aracVergisi(99_999.99, 0.2, 0.37);
    expect(v.matrah + v.otv + v.kdv).toBeCloseTo(99_999.99, 2);
  });
  it("toplam, satırların toplamıdır", () => {
    expect(aracVergiToplami([{ tutar: 150_000, kdvOrani: 0.2, otvOrani: 0.25 }, { tutar: 120, kdvOrani: 0.2, otvOrani: 0 }])).toEqual({ matrah: 100_100, otv: 25_000, kdv: 25_020, toplam: 150_120 });
  });
  it("yetki varsayılan olarak yönetici ve muhasebede, maliyet görmeden verilemez", () => {
    expect(Object.entries(ROL_YETKILERI).filter(([, y]) => y.includes("arac.iade")).map(([r]) => r).sort()).toEqual(["MUHASEBE", "YONETICI"]);
    expect(yetkiTemizle(["arac.gor", "arac.yonet", "arac.iade"])).not.toContain("arac.iade");
  });
});

import "server-only";
import { SUREC_KAYITLARI, surecGorunumleri, surecSuzgeci } from "./akis";
import { db } from "./db";
import { yakinlar } from "./ozetHesap";
import { ayBasi, ayKaydir, buAy, gunFarki, trKunye } from "./panoHesap";
import { servisAyarlari } from "./servis";
import { bekleyenSiparisler } from "./siparis";
import { ACIK_DURUMLAR, isGunuEkle } from "./servisHesap";
import { yetkiVar, type Yetkili } from "./yetki";

/** Ana ekran satış özeti: görüşmeler ve iş akışının aşamaları. Kişi yalnız kendi süreçlerini görür (akis.tumu yoksa). */
export async function satisOzeti(k: Yetkili) {
  if (!yetkiVar(k, "akis")) return null;
  const simdi = new Date();
  const [surecler, yeni, asamalar] = await Promise.all([
    db.surec.findMany({ where: { durum: "ACIK", ...surecSuzgeci(k) }, include: SUREC_KAYITLARI }),
    db.surec.count({ where: { olusturma: { gte: ayBasi(buAy(simdi)) }, ...surecSuzgeci(k) } }),
    db.akisAsama.findMany({ where: { aktif: true }, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true } }),
  ]);
  const l = await surecGorunumleri(surecler);
  const tumu = yetkiVar(k, "akis.tumu");
  return {
    acik: surecler.length,
    yeni,
    asamalar: asamalar.map((a) => ({ ...a, adet: l.filter((g) => g.akis.asamalar[g.akis.sira]?.id === a.id).length })),
    gorusmeler: yakinlar(surecler.flatMap((s) => (s.sonrakiTarih ? [{ id: s.id, ad: s.cari?.unvan ?? s.musteriAd, gun: s.sonrakiTarih, not: [s.sonrakiNot ?? "aranacak", s.ilgi, tumu && s.satici?.adSoyad].filter(Boolean).join(" · ") }] : [])), trKunye(simdi)),
  };
}

/** Ana ekran servis özeti: atölyedeki işler, teslim günleri ve teknisyenler. Tutar içermez. */
export async function servisOzetiBul(k: Yetkili) {
  if (!yetkiVar(k, "servis.islem")) return null;
  const simdi = new Date();
  const ay = ayBasi(buAy(simdi)), gecenAy = ayBasi(ayKaydir(buAy(simdi), -1));
  const [acik, kabul, teslim, gecenTeslim, ayar] = await Promise.all([
    db.servisKaydi.findMany({ where: { durum: { in: ACIK_DURUMLAR } }, select: { id: true, durum: true, kabulTarihi: true, sozTarihi: true, cihaz: true, marka: true, model: true, cari: { select: { unvan: true } }, teknisyen: { select: { id: true, adSoyad: true } } } }),
    db.servisKaydi.count({ where: { durum: { not: "IPTAL" }, kabulTarihi: { gte: ay } } }),
    db.servisKaydi.findMany({ where: { durum: "TESLIM", teslimTarihi: { gte: ay } }, select: { kabulTarihi: true, teslimTarihi: true } }),
    db.servisKaydi.count({ where: { durum: "TESLIM", teslimTarihi: { gte: gecenAy, lt: ay } } }),
    servisAyarlari(),
  ]);
  const teknisyenler = new Map<number | null, { id: number | null; ad: string; adet: number }>();
  for (const s of acik) {
    const id = s.teknisyen?.id ?? null;
    const t = teknisyenler.get(id) ?? { id, ad: s.teknisyen?.adSoyad ?? "Atanmadı", adet: 0 };
    t.adet++;
    teknisyenler.set(id, t);
  }
  return {
    acik: acik.length,
    durumlar: ACIK_DURUMLAR.map((durum) => ({ durum, adet: acik.filter((s) => s.durum === durum).length })),
    teknisyenler: [...teknisyenler.values()].sort((a, b) => b.adet - a.adet),
    kabul,
    teslim: teslim.length,
    gecenTeslim,
    ortGun: teslim.length ? Math.round(teslim.reduce((t, s) => t + gunFarki(s.kabulTarihi, s.teslimTarihi!), 0) / teslim.length) : null,
    // müşteriye söz verilen gün; söz yoksa yasal azami sürenin son günü
    teslimler: yakinlar(acik.map((s) => ({ id: s.id, ad: s.cari.unvan, durum: s.durum, yasal: !s.sozTarihi, gun: s.sozTarihi ?? isGunuEkle(trKunye(s.kabulTarihi), ayar.azamiGun, ayar.tatiller), not: [s.cihaz, s.marka, s.model].filter(Boolean).join(" ") })), trKunye(simdi)),
  };
}

/** Ana ekran depo özeti: satış ve servis özeti görmeyen, malı sayan kişi için. Tutar ve sipariş miktarı içermez (sayan kişi görmeyebilir). */
export async function depoOzeti(k: Yetkili) {
  if (yetkiVar(k, "satis.gor", "akis", "servis.islem") || !yetkiVar(k, "stok.kabul", "stok.sayim")) return null;
  if (!yetkiVar(k, "stok.kabul")) return { beklenen: null, tarihsiz: [] };
  const acik = await bekleyenSiparisler(db);
  const l = await db.satinalmaSiparisi.findMany({
    // sayımı süren siparişin malı gelmiştir, o iş yapılacaklarda durur
    where: { id: { in: acik.map((x) => x.id) }, kabuller: { none: { durum: "SAYILIYOR" } } },
    orderBy: { id: "asc" }, select: { id: true, belgeNo: true, beklenenTarih: true, tedarikci: { select: { unvan: true } }, _count: { select: { satirlar: true } } },
  });
  const satir = (s: (typeof l)[number]) => ({ id: s.id, ad: s.tedarikci.unvan, not: `Sipariş ${s.belgeNo} · ${s._count.satirlar} kalem` });
  return {
    beklenen: yakinlar(l.flatMap((s) => (s.beklenenTarih ? [{ ...satir(s), gun: s.beklenenTarih }] : [])), trKunye(new Date())),
    tarihsiz: l.filter((s) => !s.beklenenTarih).map(satir),
  };
}

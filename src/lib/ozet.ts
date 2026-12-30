import "server-only";
import { hesapBakiyeleri } from "./finans";
import { SUREC_KAYITLARI, surecGorunumleri, surecSuzgeci } from "./akis";
import { db } from "./db";
import { para } from "./normalize";
import { kalanGun, yakinlar } from "./ozetHesap";
import { ayBasi, ayKaydir, buAy, gunFarki, trKunye } from "./panoHesap";
import { servisAyarlari } from "./servis";
import { bekleyenSiparisler } from "./siparis";
import { ACIK_DURUMLAR, isGunuEkle } from "./servisHesap";
import { gunBasi } from "./randevuHesap";
import { beklenenTutar, tekrarlayanlar } from "./tekrar";
import { odenmeyenler } from "./tekrarHesap";
import { ODENECEK_LISTESI, ODENECEK_YETKI } from "./nakitHesap";
import { odenecekFaturalar } from "./faturaKapama";
import { satisSuzgeci, yetkiVar, type Yetkili } from "./yetki";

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
  const bugun = trKunye(simdi);
  // müşteriye söz verilen gün; söz yoksa yasal azami sürenin son günü
  const satirlar = acik.map((s) => ({ id: s.id, teknisyenId: s.teknisyen?.id ?? null, ad: s.cari.unvan, durum: s.durum, yasal: !s.sozTarihi, gun: s.sozTarihi ?? isGunuEkle(trKunye(s.kabulTarihi), ayar.azamiGun, ayar.tatiller), not: [s.cihaz, s.marka, s.model].filter(Boolean).join(" ") }));
  return {
    acik: acik.length,
    durumlar: ACIK_DURUMLAR.map((durum) => ({ durum, adet: acik.filter((s) => s.durum === durum).length })),
    teknisyenler: [...teknisyenler.values()].sort((a, b) => b.adet - a.adet),
    kabul,
    teslim: teslim.length,
    gecenTeslim,
    // teknisyenin kendi işleri: süresi en yakın olan üstte
    benim: satirlar.filter((s) => s.teknisyenId === k.id && s.durum !== "HAZIR").map((s) => ({ ...s, kalan: kalanGun(s.gun, bugun) })).sort((a, b) => a.kalan - b.kalan),
    ortGun: teslim.length ? Math.round(teslim.reduce((t, s) => t + gunFarki(s.kabulTarihi, s.teslimTarihi!), 0) / teslim.length) : null,
    teslimler: yakinlar(satirlar, bugun),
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

export type BugunKutusu = { ad: string; deger: number; para?: true; alt?: string; href: string; uyar?: boolean };

/** Ana ekranın "Bugün" satırı: her kutu kendi yetkisine bağlıdır; kasa ve banka toplamı yalnız hesapları görene hesaplanır. */
export async function bugunOzeti(k: Yetkili): Promise<BugunKutusu[]> {
  const simdi = new Date(), bugun = trKunye(simdi), bas = gunBasi(simdi), gun = bugun.toISOString().slice(0, 10), gunSuz = `bas=${gun}&bit=${gun}`;
  const satisGor = yetkiVar(k, "satis.gor"), alir = yetkiVar(k, "tahsilat.al"), finans = yetkiVar(k, "finans.gor"), servis = yetkiVar(k, "servis.islem");
  const butunOdemeler = yetkiVar(k, "tahsilat.yonet", "tahsilat.onay");
  const hafta = new Date(bugun.getTime() + 7 * 86_400_000);
  const [satis, iade, odeme, geri, kasa, banka, evrak, tekrar, masraf, kabul, teslim, randevu] = await Promise.all([
    satisGor ? db.satis.aggregate({ where: { AND: [{ tarih: { gte: bas }, durum: { in: ["KAYITLI", "FATURALANDI", "IADE"] } }, satisSuzgeci(k)] }, _sum: { genelToplam: true }, _count: true }) : null,
    satisGor ? db.iade.aggregate({ where: { iptalZamani: null, tarih: { gte: bas }, satis: satisSuzgeci(k) }, _sum: { tutar: true } }) : null,
    alir ? db.tahsilat.aggregate({ where: { iptalZamani: null, tarih: { gte: bas }, ...(butunOdemeler ? {} : { kaydedenId: k.id }) }, _sum: { tutar: true }, _count: true }) : null,
    alir && butunOdemeler ? db.geriOdeme.aggregate({ where: { iade: { iptalZamani: null, tarih: { gte: bas } } }, _sum: { tutar: true } }) : null,
    finans ? hesapBakiyeleri("kasa") : null,
    finans ? hesapBakiyeleri("banka") : null,
    finans ? db.verilenEvrak.findMany({ where: { tahsilatId: null, odemeTarihi: null, iptalZamani: null, vade: { lte: hafta } }, select: { tutar: true, vade: true } }) : null,
    finans ? tekrarlayanlar({ aktif: true }) : null,
    finans ? odenecekFaturalar(hafta) : null,
    servis ? db.servisKaydi.count({ where: { durum: { not: "IPTAL" }, kabulTarihi: { gte: bas } } }) : null,
    servis ? db.servisKaydi.count({ where: { durum: "TESLIM", teslimTarihi: { gte: bas } } }) : null,
    servis ? db.servisRandevu.count({ where: { durum: "BEKLIYOR", tarih: { gte: bas, lt: new Date(bas.getTime() + 86_400_000) } } }) : null,
  ]);
  const l: BugunKutusu[] = [], hepsi = yetkiVar(k, "satis.tumu");
  if (satis) {
    const iadeler = Number(iade?._sum.tutar ?? 0);
    l.push({ ad: hepsi ? "Bugünkü satış" : "Bugünkü satışım", deger: para(Number(satis._sum.genelToplam ?? 0) - iadeler), para: true, alt: `${satis._count} satış${iadeler ? ", iadeler düşülmüş" : ""}`, href: `/satislar?${gunSuz}` });
  }
  if (odeme) l.push({ ad: butunOdemeler ? "Bugün tahsil edilen" : "Bugün aldığım ödeme", deger: para(Number(odeme._sum.tutar ?? 0) - Number(geri?._sum.tutar ?? 0)), para: true, alt: `${odeme._count} ödeme`, href: butunOdemeler ? "/raporlar/tahsilatlar?donem=bugun" : "/tahsilat" });
  if (kasa && banka) {
    // yabancı para ve kredi kartı hesabı toplanmaz; kendi ekranında ayrı görünür
    const topla = (h: typeof kasa, tur: string) => { const y = h.filter((x) => x.tur === tur && x.paraBirimi === "TRY" && (x.aktif || x.bakiye)); return { tutar: para(y.reduce((t, x) => t + x.bakiye, 0)), adet: y.length }; };
    const x = topla(kasa, "KASA"), y = topla(banka, "BANKA");
    l.push({ ad: "Kasadaki para", deger: x.tutar, para: true, alt: x.adet > 1 ? `${x.adet} kasa` : "Şu an", href: "/kasa", uyar: x.tutar < 0 }, { ad: "Bankadaki para", deger: y.tutar, para: true, alt: y.adet > 1 ? `${y.adet} hesap` : "Şu an", href: "/banka", uyar: y.tutar < 0 });
  }
  if (evrak && tekrar && masraf) {
    const giderler = tekrar.flatMap((t) => odenmeyenler(t, t.odenen, hafta).map((d) => ({ vade: d.vade as Date | null, tutar: beklenenTutar(t) ?? 0 })));
    const odenecek = [...evrak.map((e) => ({ vade: e.vade, tutar: Number(e.tutar) })), ...giderler, ...masraf.map((m) => ({ vade: m.vade, tutar: m.kalan }))], geciken = odenecek.filter((o) => o.vade && o.vade < bugun).length;
    l.push({ ad: "7 günde ödenecek", deger: para(odenecek.reduce((t, o) => t + o.tutar, 0)), para: true, alt: geciken ? `${geciken} tanesi gecikti` : "Çek, senet, fatura ve düzenli gider", href: ODENECEK_YETKI.every((y) => yetkiVar(k, y)) ? ODENECEK_LISTESI : masraf.length && !evrak.length && !giderler.length ? "/cari-fis" : yetkiVar(k, "finans.islem") && (giderler.length || !evrak.length) ? "/finans/tekrar" : "/cek-senet?taraf=verilen", uyar: geciken > 0 });
  }
  if (kabul !== null && l.length) l.push({ ad: "Bugün servise gelen", deger: kabul, alt: `${teslim} teslim · ${randevu} randevu`, href: `/servis?${gunSuz}` });
  // yalnız serviste çalışanda aynı bilgi üç kutuya ayrılır
  else if (kabul !== null) l.push({ ad: "Bugün servise gelen", deger: kabul, href: `/servis?${gunSuz}` }, { ad: "Bugün teslim edilen", deger: teslim!, href: `/servis?durum=TESLIM&tarih=teslim&${gunSuz}` }, { ad: "Bugün gelecek randevu", deger: randevu!, href: "/servis/randevu" });
  return l;
}

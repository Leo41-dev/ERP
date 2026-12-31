import "server-only";
import { Prisma } from "@prisma/client";
import { dovizAlani, kaynakDoviz, tersDoviz } from "./doviz";
import { alisFiyatiGeriAl } from "./alisFaturasi";
import { iadeSinirlari } from "./alisIadeHesap";
import { belgeNoAl } from "./belgeSeri";
import { depoYetmezse } from "./depo";
import { girisToplam } from "./dogrulama/stokGiris";
import { ortalamadanCikar } from "./kabulHesap";
import { KabulHatasi } from "./malKabul";
import { birlesenStoguGetir, stokHareketYaz } from "./stok";
import { miktarYuvarla } from "./stokHesap";

type Tx = Prisma.TransactionClient;
type K = { kullaniciAdi: string; adSoyad: string };
const dec = (n: number) => new Prisma.Decimal(n);
const sayiYaz = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 3 });

/** Faturayı kilitler: iade ve iptal aynı anda çalışmaz */
async function girisKilitle(tx: Tx, id: number) {
  const [x] = await tx.$queryRaw<{ iptalZamani: Date | null }[]>`SELECT "iptalZamani" FROM "StokGiris" WHERE "id" = ${id} FOR UPDATE`;
  if (!x) throw new KabulHatasi("Alış faturası bulunamadı.");
  if (x.iptalZamani) throw new KabulHatasi("Bu alış faturası iptal edilmiş.");
}

/** Malı verilen maliyetle stoktan çıkarır; ortalama maliyet, o mal hiç girmemiş gibi düzelir. Stok yetmiyorsa hata verir. */
export async function stoktanCikar(tx: Tx, h: { urunId: number; miktar: number; maliyet: number | null; tur: "ALIS_IADE" | "IPTAL"; stokGirisId?: number; alisIadeId?: number; satisId?: number; satisKalemiId?: number; iadeId?: number; depoId?: number; aciklama: string; kaydeden: string }) {
  const birlesikEldeki = await birlesenStoguGetir(tx, h);
  const [u] = await tx.$queryRaw<{ ad: string; miktar: Prisma.Decimal; ortMaliyet: Prisma.Decimal | null }[]>`SELECT "ad", "miktar", "ortMaliyet" FROM "Urun" WHERE "id" = ${h.urunId} FOR NO KEY UPDATE`;
  const stok = Number(u.miktar);
  if (stok < h.miktar) throw new KabulHatasi(`${u.ad}: stoktan ${sayiYaz(h.miktar)} çıkması gerekiyor, ${birlesikEldeki === null ? "stokta" : "birleştirildiği kartta, aynı depoda"} ${sayiYaz(birlesikEldeki ?? stok)} var.`);
  const depo = await depoYetmezse(tx, { ...h, ad: u.ad });
  if (depo) throw new KabulHatasi(depo);
  const ort = ortalamadanCikar(stok, u.ortMaliyet === null ? null : Number(u.ortMaliyet), h.miktar, h.maliyet);
  await stokHareketYaz(tx, { urunId: h.urunId, tur: h.tur, miktar: -h.miktar, birimMaliyet: h.maliyet, depoId: h.depoId, stokGirisId: h.stokGirisId, alisIadeId: h.alisIadeId, satisId: h.satisId, satisKalemiId: h.satisKalemiId, iadeId: h.iadeId, aciklama: h.aciklama, kaydeden: h.kaydeden });
  if (ort !== null) await tx.urun.update({ where: { id: h.urunId }, data: { ortMaliyet: dec(Math.round(ort * 10000) / 10000) } });
}

/** Fatura, satırları ve satır başına iade edilebilecek miktarlar */
export async function iadeEdilebilir(tx: Tx, girisId: number) {
  const g = await tx.stokGiris.findUnique({
    where: { id: girisId },
    include: {
      tedarikci: { select: { id: true, unvan: true } },
      kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { id: true, kod: true, ad: true, birim: true, tur: true, miktar: true } }, iadeler: { where: { iade: { iptalZamani: null } } } } },
      hareketler: { where: { tur: "ALIS" }, select: { urunId: true, miktar: true } },
      malKabuller: { select: { id: true, belgeNo: true, sonrakiler: { where: { durum: "SAYILIYOR" }, select: { belgeNo: true } } } },
    },
  });
  if (!g) return null;
  const giren = new Map<number, number>();
  for (const h of g.hareketler) giren.set(h.urunId, miktarYuvarla((giren.get(h.urunId) ?? 0) + Number(h.miktar)));
  const topla = (l: { stoktan: Prisma.Decimal; alinmayan: Prisma.Decimal }[], a: "stoktan" | "alinmayan") => miktarYuvarla(l.reduce((t, x) => t + Number(x[a]), 0));
  const sinir = iadeSinirlari(g.kalemler.map((x) => ({ id: x.id, urunId: x.urunId, miktar: Number(x.miktar), hizmet: x.urun.tur === "HIZMET", iadeStoktan: topla(x.iadeler, "stoktan"), iadeAlinmayan: topla(x.iadeler, "alinmayan") })), giren);
  return { giris: g, sinir, acikEkKabul: g.malKabuller.flatMap((x) => x.sonrakiler.map((y) => y.belgeNo)) };
}

export async function alisIadeYaz(tx: Tx, girisId: number, v: { depoId?: number; tarih: Date; faturaNo: string | null; neden: string; satirlar: { kalemId: number; stoktan: number; alinmayan: number }[] }, k: K) {
  await girisKilitle(tx, girisId);
  const { giris: g, sinir, acikEkKabul } = (await iadeEdilebilir(tx, girisId))!;
  if (v.tarih < g.tarih) throw new KabulHatasi("İade tarihi fatura tarihinden önce olamaz.");
  const secilen = v.satirlar.filter((x) => x.stoktan > 0 || x.alinmayan > 0).map((x) => {
    const kalem = g.kalemler.find((y) => y.id === x.kalemId), s = sinir.find((y) => y.id === x.kalemId);
    if (!kalem || !s) throw new KabulHatasi("Fatura satırı bulunamadı, sayfayı yenileyin.");
    if (x.stoktan > s.stoktan) throw new KabulHatasi(`${kalem.urun.ad}: bu faturadan stoktan en çok ${sayiYaz(s.stoktan)} iade edilebilir.`);
    if (x.alinmayan > s.alinmayan) throw new KabulHatasi(`${kalem.urun.ad}: teslim alınmayan miktar en çok ${sayiYaz(s.alinmayan)}.`);
    if (x.alinmayan > 0 && kalem.urun.tur !== "HIZMET" && acikEkKabul.length) throw new KabulHatasi(`Eksikler için ${acikEkKabul.join(", ")} açık. Mal gelmeyecekse önce onu iptal edin.`);
    return { ...x, kalem };
  });
  if (!secilen.length) throw new KabulHatasi("İade edilecek miktar yazın.");
  const t = girisToplam(secilen.map((x) => ({ miktar: miktarYuvarla(x.stoktan + x.alinmayan), birimFiyat: Number(x.kalem.birimFiyat), kdvOrani: Number(x.kalem.kdvOrani) })));
  const iade = await tx.alisIade.create({
    data: {
      belgeNo: await belgeNoAl(tx, "ALIS_IADE"), stokGirisId: girisId, tarih: v.tarih, faturaNo: v.faturaNo, neden: v.neden, araToplam: dec(t.araToplam), kdvToplam: dec(t.kdvToplam), genelToplam: dec(t.genelToplam), kaydeden: k.adSoyad,
      kalemler: { create: secilen.map((x, i) => ({ girisKalemiId: x.kalemId, stoktan: dec(x.stoktan), alinmayan: dec(x.alinmayan), tutar: dec(t.satirlar[i].tutar) })) },
    },
  });
  for (const x of secilen) {
    if (x.stoktan > 0) await stoktanCikar(tx, { urunId: x.kalem.urunId, miktar: x.stoktan, maliyet: Number(x.kalem.birimFiyat), tur: "ALIS_IADE", depoId: v.depoId, alisIadeId: iade.id, aciklama: `Tedarikçiye iade ${iade.belgeNo}`, kaydeden: k.adSoyad });
  }
  if (g.tedarikciId && t.genelToplam > 0) {
    await tx.cariHareket.create({ data: { cariId: g.tedarikciId, tarih: v.tarih, borc: dec(t.genelToplam), aciklama: `Alış iadesi ${iade.belgeNo}${v.faturaNo ? ` · fatura ${v.faturaNo}` : ""}`, alisIadeId: iade.id, ...dovizAlani(await kaynakDoviz(tx, { stokGirisId: girisId }), { borc: t.genelToplam, ters: true }) } });
  }
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "ALIS_IADE", tablo: "AlisIade", kayitId: String(iade.id), detay: { belgeNo: iade.belgeNo, girisNo: g.girisNo, tutar: t.genelToplam } } });
  return { id: iade.id, belgeNo: iade.belgeNo };
}

/** İadeyi geri alır: stoktan çıkan mal aynı maliyetle döner, cariye ters kayıt yazılır */
export async function alisIadeIptalEt(tx: Tx, id: number, neden: string, k: K) {
  const on = await tx.alisIade.findUnique({ where: { id }, select: { stokGirisId: true } });
  if (!on) throw new KabulHatasi("İade bulunamadı.");
  await girisKilitle(tx, on.stokGirisId);
  await tx.$queryRaw`SELECT 1 FROM "AlisIade" WHERE "id" = ${id} FOR UPDATE`; // iade faturası aynı anda kesilmesin
  if (await tx.eBelge.count({ where: { alisIadeId: id, kilit: { not: null } } })) throw new KabulHatasi("Bu iadenin e-faturası kesilmiş. Önce faturayı iptal edin.");
  const x = await tx.alisIade.findUniqueOrThrow({ where: { id }, include: { stokGiris: { select: { tedarikciId: true } }, hareketler: true } });
  if (x.iptalZamani) throw new KabulHatasi("Bu iade zaten iptal edilmiş.");
  const irsaliye = await tx.irsaliye.findFirst({ where: { alisIadeId: id, durum: "GECERLI" }, select: { belgeNo: true } });
  if (irsaliye) throw new KabulHatasi(`Bu iadenin geçerli irsaliyesi var (${irsaliye.belgeNo}). Önce irsaliyeyi iptal edin ya da "Mal geri geldi"ye basın.`);
  await tx.alisIade.update({ where: { id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
  for (const h of x.hareketler) await stokHareketYaz(tx, { urunId: h.urunId, tur: "IPTAL", miktar: -Number(h.miktar), birimMaliyet: h.birimMaliyet === null ? null : Number(h.birimMaliyet), depoId: h.depoId, alisIadeId: id, aciklama: `Tedarikçiye iade ${x.belgeNo} iptali`, kaydeden: k.adSoyad });
  if (x.stokGiris.tedarikciId && Number(x.genelToplam) > 0) await tx.cariHareket.create({ data: { cariId: x.stokGiris.tedarikciId, tarih: new Date(), alacak: x.genelToplam, aciklama: `Alış iadesi ${x.belgeNo} iptali: ${neden}`, alisIadeId: id, ...tersDoviz(await tx.cariHareket.findFirst({ where: { alisIadeId: id, doviz: { not: null } }, orderBy: { id: "asc" } })) } });
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "ALIS_IADE_IPTAL", tablo: "AlisIade", kayitId: String(id), detay: { belgeNo: x.belgeNo, neden } } });
}

/**
 * Alış faturasını iptal eder: cariye ters kayıt. Doğrudan girişte mal stoktan çıkar; mal kabulden gelen malda stok
 * değişmez, kabuller yeniden "fatura bekliyor" olur ve doğru fatura o kabullerden işlenir.
 */
export async function alisFaturasiIptalEt(tx: Tx, id: number, neden: string, k: K) {
  await girisKilitle(tx, id);
  const g = await tx.stokGiris.findUniqueOrThrow({ where: { id }, include: { kalemler: true, hareketler: { where: { tur: "ALIS" } }, malKabuller: { select: { id: true } }, iadeler: { where: { iptalZamani: null }, select: { belgeNo: true } } } });
  if (g.iadeler.length) throw new KabulHatasi(`Bu faturadan iade yapılmış (${g.iadeler.map((x) => x.belgeNo).join(", ")}). Önce iadeyi iptal edin.`);
  await tx.stokGiris.update({ where: { id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
  if (g.malKabuller.length) {
    await tx.stokHareketi.updateMany({ where: { stokGirisId: id, malKabulId: { not: null } }, data: { stokGirisId: null } });
    await tx.malKabul.updateMany({ where: { stokGirisId: id }, data: { stokGirisId: null } });
  } else {
    for (const h of g.hareketler) await stoktanCikar(tx, { urunId: h.urunId, miktar: Number(h.miktar), maliyet: h.birimMaliyet === null ? null : Number(h.birimMaliyet), tur: "IPTAL", depoId: h.depoId, stokGirisId: id, aciklama: `Alış faturası iptali, giriş ${g.girisNo}`, kaydeden: k.adSoyad });
  }
  // sondan başa: aynı ürün iki satırdaysa ilk satırın önceki fiyatına kadar inilir
  for (const x of [...g.kalemler].sort((a, b) => b.sira - a.sira)) await alisFiyatiGeriAl(tx, x.urunId, Number(x.birimFiyat), x.oncekiAlisFiyati === null ? null : Number(x.oncekiAlisFiyati));
  // stoğu biten üründe ortalama, iptal edilen faturanın maliyetinde kalmasın
  if (!g.malKabuller.length) {
    for (const u of await tx.urun.findMany({ where: { id: { in: g.kalemler.map((x) => x.urunId) }, miktar: { lte: 0 }, ortMaliyet: { not: null }, alisFiyati: { not: null } }, select: { id: true, alisFiyati: true } })) await tx.urun.update({ where: { id: u.id }, data: { ortMaliyet: u.alisFiyati } });
  }
  if (g.tedarikciId && Number(g.genelToplam) > 0) await tx.cariHareket.create({ data: { cariId: g.tedarikciId, tarih: new Date(), borc: g.genelToplam, aciklama: `Alış faturası ${g.faturaNo ?? `giriş ${g.girisNo}`} iptali: ${neden}`, stokGirisId: id, ...tersDoviz(await tx.cariHareket.findFirst({ where: { stokGirisId: id, doviz: { not: null } }, orderBy: { id: "asc" } })) } });
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "ALIS_FATURA_IPTAL", tablo: "StokGiris", kayitId: String(id), detay: { girisNo: g.girisNo, faturaNo: g.faturaNo, neden } } });
}

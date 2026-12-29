import "server-only";
import { Prisma } from "@prisma/client";
import { aracIadeEngeli } from "./aracAlisIadeHesap";
import { belgeNoAl } from "./belgeSeri";
import { dovizAlani, kaynakDoviz, otomatikDoviz, tersDoviz } from "./doviz";

/**
 * Aracın tedarikçiye iadesi. Araç kaydı silinmez, durumu IADE olur; tedarikçi borcu aracın alış faturasındaki vergiler
 * dahil payı kadar düşer. Borcu programa yazılmadan girilmiş araçta (açılış stoğu, eski kayıt) tutar elle yazılır,
 * konsinye araçta borç olmadığı için cariye bir şey yazılmaz. E-fatura göndermez.
 */
type Tx = Prisma.TransactionClient;
type K = { kullaniciAdi: string; adSoyad: string };
export class AracIadeHatasi extends Error {}

const dec = (n: number) => new Prisma.Decimal(n);
const ARAC = {
  model: { include: { marka: true } },
  tedarikci: { select: { id: true, unvan: true } },
  alisKalemi: { include: { fatura: { include: { tedarikci: { select: { id: true, unvan: true } } } } } },
  _count: { select: { kalemler: { where: { satis: { durum: { not: "IPTAL" } } } }, servisler: { where: { durum: { not: "IPTAL" } } } } },
} as const satisfies Prisma.AracInclude;
type Arac = Prisma.AracGetPayload<{ include: typeof ARAC }>;

/** Tedarikçi borcuna yazılmış ve hâlâ geçerli alış satırı */
const gecerliKalem = (a: Arac) => (a.alisKalemi && !a.alisKalemi.silinme && !a.alisKalemi.fatura.iptalZamani ? a.alisKalemi : null);
const engel = (a: Arac) => aracIadeEngeli({ durum: a.durum, kondisyon: a.kondisyon, tescilDurum: a.tescilDurum, satis: a._count.kalemler, servis: a._count.servisler });

/** İade ekranının verisi: araç bir alış faturasındaysa faturanın bütün araçları, değilse yalnız kendisi */
export async function iadeEdilebilirAraclar(tx: Tx, s: { aracId?: number; faturaId?: number }) {
  let araclar: Arac[] = [], faturaId = s.faturaId ?? null;
  if (s.aracId) {
    const a = await tx.arac.findUnique({ where: { id: s.aracId }, include: ARAC });
    if (!a) return null;
    faturaId = gecerliKalem(a)?.faturaId ?? null;
    araclar = [a];
  }
  const fatura = faturaId ? await tx.aracAlisFaturasi.findUnique({ where: { id: faturaId }, include: { tedarikci: { select: { id: true, unvan: true } } } }) : null;
  if (fatura) araclar = await tx.arac.findMany({ where: { alisKalemi: { faturaId: fatura.id, silinme: null } }, orderBy: { id: "asc" }, include: ARAC });
  else if (!s.aracId) return null;
  return {
    fatura,
    tedarikci: fatura ? fatura.tedarikci : araclar[0].tedarikci,
    alisFaturaNo: fatura ? fatura.faturaNo : araclar[0].alisFaturaNo,
    enErken: fatura ? fatura.tarih : araclar[0].gelisTarihi,
    araclar: araclar.map((a) => {
      const x = gecerliKalem(a);
      return {
        id: a.id, sase: a.sase, model: a.model ? [a.model.marka.ad, a.model.model, a.model.altModel].filter(Boolean).join(" ") : null, konsinye: !x && a.kondisyon === "KONSINYE",
        tutar: x ? Number(x.tutar) : null, kdvOrani: Number(x ? x.kdvOrani : a.kdvOrani ?? 0), otvOrani: Number(x ? x.otvOrani : a.otvOrani ?? 0), engel: engel(a),
      };
    }),
  };
}

export async function aracIadeYaz(tx: Tx, v: { aracIdler: number[]; tarih: Date; faturaNo: string | null; neden: string; tutar: number | null }, k: K) {
  const idler = [...new Set(v.aracIdler)];
  if (!idler.length) throw new AracIadeHatasi("İade edilecek aracı seçin.");
  const on = await tx.aracAlisKalemi.findFirst({ where: { aracId: { in: idler }, silinme: null, fatura: { iptalZamani: null } }, select: { faturaId: true } });
  // önce fatura kilitlenir: iade ile fatura iptali ve araç silme aynı anda çalışmaz
  if (on) await tx.$queryRaw`SELECT 1 FROM "AracAlisFaturasi" WHERE "id" = ${on.faturaId} FOR UPDATE`;
  // satış da aracı bu satırdan rezerve eder; kilitten sonra okunan durum değişemez
  await tx.$queryRaw`SELECT 1 FROM "Arac" WHERE "id" IN (${Prisma.join(idler)}) ORDER BY "id" FOR NO KEY UPDATE`;
  const araclar = await tx.arac.findMany({ where: { id: { in: idler } }, orderBy: { id: "asc" }, include: ARAC });
  if (araclar.length !== idler.length) throw new AracIadeHatasi("Araç bulunamadı, sayfayı yenileyin.");
  for (const a of araclar) {
    const e = engel(a);
    if (e) throw new AracIadeHatasi(`${a.sase} iade edilemez: ${e}.`);
  }
  const kalemler = araclar.map(gecerliKalem);
  const fatura = kalemler[0]?.fatura ?? null;
  if (kalemler.some((x) => (x?.faturaId ?? null) !== (fatura?.id ?? null)) || (!fatura && araclar.length > 1)) throw new AracIadeHatasi("Bir iadede yalnız aynı alış faturasının araçları olabilir.");
  const ilk = araclar[0], tedarikci = fatura ? fatura.tedarikci : ilk.tedarikci;
  if (!tedarikci) throw new AracIadeHatasi("Aracın tedarikçisi yazılmamış. Önce araç kartından tedarikçiyi seçin.");
  const enErken = fatura ? fatura.tarih : ilk.gelisTarihi;
  if (enErken && v.tarih < enErken) throw new AracIadeHatasi(`İade tarihi ${fatura ? "alış faturası" : "aracın geliş"} tarihinden önce olamaz.`);
  const elle = ilk.kondisyon === "KONSINYE" ? 0 : v.tutar;
  if (!fatura && (elle === null || (elle <= 0 && ilk.kondisyon !== "KONSINYE"))) throw new AracIadeHatasi("İade tutarını (vergiler dahil) yazın.");

  const satirlar = araclar.map((a, i) => {
    const x = kalemler[i];
    return { aracId: a.id, sase: a.sase, tutar: x ? x.tutar : dec(elle!), kdvOrani: x ? x.kdvOrani : a.kdvOrani ?? dec(0), otvOrani: x ? x.otvOrani : a.otvOrani ?? dec(0) };
  });
  const toplam = satirlar.reduce((t, x) => t.add(x.tutar), dec(0));
  const iade = await tx.aracAlisIade.create({
    data: { belgeNo: await belgeNoAl(tx, "ALIS_IADE"), tedarikciId: tedarikci.id, faturaId: fatura?.id ?? null, alisFaturaNo: fatura ? fatura.faturaNo : ilk.alisFaturaNo, tarih: v.tarih, faturaNo: v.faturaNo, neden: v.neden, genelToplam: toplam, kaydeden: k.adSoyad, kalemler: { create: satirlar } },
  });
  await tx.arac.updateMany({ where: { id: { in: idler } }, data: { durum: "IADE" } });
  if (toplam.gt(0)) await tx.cariHareket.create({ data: { cariId: tedarikci.id, tarih: v.tarih, borc: toplam, aciklama: `Araç iadesi ${iade.belgeNo} · ${satirlar.length === 1 ? satirlar[0].sase : `${satirlar.length} araç`}${v.faturaNo ? ` · fatura ${v.faturaNo}` : ""}`, aracAlisIadeId: iade.id, ...dovizAlani(fatura ? await kaynakDoviz(tx, { aracAlisId: fatura.id }) : await otomatikDoviz(tx, tedarikci.id, v.tarih), { borc: Number(toplam), ters: true }) } });
  await gecmis(tx, k, "ARAC_IADE", iade, idler, v.neden);
  return { id: iade.id, belgeNo: iade.belgeNo, cari: toplam.gt(0) };
}

/**
 * İade edilen araç yeni bir alış faturasıyla yeniden alınır. Şase tek olduğu için aynı araç kartı stoğa döner; eski iade,
 * eski fatura ve cari hareketleri olduğu gibi kalır (eski alış satırı karttan ayrılır, yenisi bağlanabilsin).
 * Yeni borcu çağıran aracAlisYaz ile yazar.
 */
export async function iadeliAraciYenidenAl(tx: Tx, sase: string, veri: Omit<Prisma.AracUncheckedUpdateInput, "durum"> & { tedarikciId: number | null; alisFaturaNo: string | null; gelisTarihi: Date | null }, k: K) {
  await tx.$queryRaw`SELECT 1 FROM "Arac" WHERE "sase" = ${sase} FOR NO KEY UPDATE`;
  const a = await tx.arac.findUnique({ where: { sase }, select: { id: true, durum: true, alisIadeleri: { where: { iade: { iptalZamani: null } }, orderBy: { iadeId: "desc" }, take: 1, select: { iade: true } } } });
  const iade = a?.alisIadeleri[0]?.iade;
  if (a?.durum !== "IADE" || !iade) throw new AracIadeHatasi(`${sase} zaten kayıtlı.`);
  if (iade.alisFaturaNo && iade.alisFaturaNo === veri.alisFaturaNo && iade.tedarikciId === veri.tedarikciId) throw new AracIadeHatasi(`${sase} aynı alış faturasından iade edilmiş (${iade.belgeNo}). Araç geri geldiyse yeniden girmek yerine iadeyi iptal edin.`);
  if (veri.gelisTarihi && veri.gelisTarihi < iade.tarih) throw new AracIadeHatasi(`${sase}: yeni geliş tarihi iade tarihinden (${iade.tarih.toLocaleDateString("tr-TR", { timeZone: "UTC" })}) önce olamaz.`);
  await tx.aracAlisKalemi.updateMany({ where: { aracId: a.id }, data: { aracId: null } });
  await tx.aracMaliyet.deleteMany({ where: { aracId: a.id } }); // önceki alışın maliyeti yeni alışa karışmasın
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "ARAC_YENIDEN_ALIS", tablo: "Arac", kayitId: String(a.id), detay: { iadeNo: iade.belgeNo } } });
  return tx.arac.update({ where: { id: a.id }, data: { ...veri, durum: "STOKTA" } });
}

/** İadeyi geri alır: araçlar stoğa döner, tedarikçi carisine ters kayıt yazılır */
export async function aracIadeIptalEt(tx: Tx, id: number, neden: string, k: K) {
  await tx.$queryRaw`SELECT 1 FROM "AracAlisIade" WHERE "id" = ${id} FOR UPDATE`;
  const x = await tx.aracAlisIade.findUnique({ where: { id }, include: { kalemler: true } });
  if (!x) throw new AracIadeHatasi("İade bulunamadı.");
  if (x.iptalZamani) throw new AracIadeHatasi("Bu iade zaten iptal edilmiş.");
  const idler = x.kalemler.map((y) => y.aracId);
  const sonraki = await tx.aracAlisIadeKalemi.findFirst({ where: { aracId: { in: idler }, iadeId: { gt: id }, iade: { iptalZamani: null } }, select: { sase: true, iade: { select: { belgeNo: true } } } });
  if (sonraki) throw new AracIadeHatasi(`${sonraki.sase} sonradan yeniden alınıp tekrar iade edilmiş (${sonraki.iade.belgeNo}), bu iade iptal edilemez.`);
  const r = await tx.arac.updateMany({ where: { id: { in: idler }, durum: "IADE" }, data: { durum: "STOKTA" } });
  if (r.count !== idler.length) throw new AracIadeHatasi("Araçlardan biri iadeden sonra yeniden alınmış, bu iade iptal edilemez.");
  await tx.aracAlisIade.update({ where: { id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
  if (x.genelToplam.gt(0)) await tx.cariHareket.create({ data: { cariId: x.tedarikciId, tarih: new Date(), alacak: x.genelToplam, aciklama: `Araç iadesi ${x.belgeNo} iptali: ${neden}`, aracAlisIadeId: id, ...tersDoviz(await tx.cariHareket.findFirst({ where: { aracAlisIadeId: id, doviz: { not: null } }, orderBy: { id: "asc" } })) } });
  await gecmis(tx, k, "ARAC_IADE_IPTAL", x, idler, neden);
}

/** Hem iadenin hem araçların kartında görünür */
const gecmis = (tx: Tx, k: K, islem: string, iade: { id: number; belgeNo: string }, aracIdler: number[], neden: string) =>
  tx.denetimKaydi.createMany({ data: [{ tablo: "AracAlisIade", kayitId: String(iade.id) }, ...aracIdler.map((a) => ({ tablo: "Arac", kayitId: String(a) }))].map((x) => ({ ...x, kullanici: k.kullaniciAdi, islem, detay: { belgeNo: iade.belgeNo, neden } })) });

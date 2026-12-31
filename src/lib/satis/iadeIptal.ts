import "server-only";
import { mahsupDengele } from "./mahsup";
import { Prisma } from "@prisma/client";
import { stoktanCikar } from "../alisIade";
import { tersDovizGruplari } from "../doviz";
import { KabulHatasi } from "../malKabul";
import { GONDERIM_SURUYOR, satisKilitle } from "./fatura";
import { para } from "../normalize";

type Tx = Prisma.TransactionClient;
const dec = (n: number) => new Prisma.Decimal(n);

/**
 * Yanlış girilen satış iadesini geri alır. Tek işlemde: stoğa dönen mal çıkar, araç yeniden satılmış olur, müşteriye
 * yazılan alacak ve geri ödeme ters kayıtla kapanır, geri ödemenin kasa / banka hareketi iptal edilir, satış iadeden
 * önceki durumuna döner. Biri yapılamıyorsa KabulHatasi verir ve hiçbiri yapılmaz.
 */
export async function satisIadeIptalEt(tx: Tx, id: number, neden: string, k: { kullaniciAdi: string; adSoyad: string }) {
  const { satisId } = await tx.iade.findUniqueOrThrow({ where: { id }, select: { satisId: true } });
  if ((await satisKilitle(tx, satisId)).gonderimSuruyor) throw new KabulHatasi(GONDERIM_SURUYOR);
  const x = await tx.iade.findUniqueOrThrow({
    where: { id },
    include: {
      satis: { select: { belgeNo: true, formNo: true, cariId: true, durum: true, faturaNo: true, faturaTarihi: true, fisTarihi: true, tur: true } },
      kalemler: { include: { satisKalemi: { select: { arac: { select: { id: true, sase: true } } } } } },
      stokHareketleri: { where: { tur: "IADE" } },
      geriOdemeler: { select: { id: true, tutar: true } },
    },
  });
  const s = x.satis, no = x.belgeNo ?? String(x.iadeNo);
  if (x.iptalZamani) throw new KabulHatasi("Bu iade zaten iptal edilmiş.");
  if (x.faturaNo) throw new KabulHatasi(`Bu iadenin faturası kesilmiş (${x.faturaNo}); iade iptal edilemez.`);

  // tamamı iade edilen satış, belgesi varsa faturalandı, yoksa kayıtlı durumuna döner
  const durum = s.durum !== "IADE" ? s.durum : s.tur === "ARAC" || s.faturaNo || s.faturaTarihi || s.fisTarihi ? "FATURALANDI" : "KAYITLI";
  for (const y of x.kalemler) {
    const a = y.satisKalemi.arac;
    if (!a) continue;
    const r = await tx.arac.updateMany({ where: { id: a.id, durum: "STOKTA" }, data: { durum: durum === "FATURALANDI" ? "SATILDI" : "REZERVE", ...(y.oncekiKondisyon ? { kondisyon: y.oncekiKondisyon } : {}) } });
    // stokta olsa da arada başka müşteriye satılıp geri dönmüş olabilir
    const sonraki = await tx.satisKalemi.count({ where: { aracId: a.id, satisId: { gt: satisId }, satis: { durum: { not: "IPTAL" } } } });
    if (r.count !== 1 || sonraki) throw new KabulHatasi(`${a.sase} şaseli araç iadeden sonra yeniden satılmış ya da stoktan çıkmış; iade iptal edilemez.`);
  }
  for (const h of x.stokHareketleri) {
    await stoktanCikar(tx, { urunId: h.urunId, miktar: Number(h.miktar), maliyet: h.birimMaliyet === null ? null : Number(h.birimMaliyet), tur: "IPTAL", depoId: h.depoId, satisId, satisKalemiId: h.satisKalemiId ?? undefined, iadeId: id, aciklama: `İade ${no} iptali`, kaydeden: k.adSoyad });
  }

  const iptalNedeni = `İade ${no} iptali: ${neden}`;
  const iptal = { iptalZamani: new Date(), iptalEden: k.adSoyad };
  await tx.iade.update({ where: { id }, data: { ...iptal, iptalNedeni: neden } });
  await tx.hesapHareketi.updateMany({ where: { geriOdemeId: { in: x.geriOdemeler.map((g) => g.id) }, iptalZamani: null }, data: { ...iptal, iptalNedeni } });
  const geri = x.geriOdemeler.reduce((t, g) => t + Number(g.tutar), 0);
  const ters = tersDovizGruplari(await tx.cariHareket.findMany({ where: { iadeId: id, doviz: { not: null } } }))[0];
  await tx.cariHareket.create({ data: { cariId: s.cariId, tarih: iptal.iptalZamani, ...ters, borc: dec(para(Number(x.tutar) - Number(x.kesintiToplam))), alacak: dec(geri), aciklama: `İade ${no} iptali (satış ${s.belgeNo ?? s.formNo}): ${neden}`, satisId, iadeId: id } });
  if (durum !== s.durum) await tx.satis.update({ where: { id: satisId }, data: { durum } });
  await mahsupDengele(tx, k, s.cariId, para(Number(x.tutar) - Number(x.kesintiToplam) - geri));
  await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IADE_IPTAL", tablo: "Satis", kayitId: String(satisId), detay: { iadeNo: no, tutar: Number(x.tutar), geriOdeme: geri, neden } } });
}

import "server-only";
import type { Prisma, SatisDurum } from "@prisma/client";
import { belgeAyarlari } from "../belgeAyarlari";
import { faturaKesildiBildir } from "../bildirim";
import { SONUCSUZ } from "../efatura/durum";
import { gunTr } from "../dogrulama/teklif";
import { fisEngeli, fisSiniriOku } from "./belge";

type Tx = Prisma.TransactionClient;

/** Fatura, fiş ve iptal aynı satışta aynı anda çalışmasın diye satışı kilitler; kilitten sonraki güncel durumu verir */
export async function satisKilitle(tx: Tx, id: number): Promise<{ durum: SatisDurum; genelToplam: number; gonderimSuruyor: boolean }> {
  const [s] = await tx.$queryRaw<{ durum: SatisDurum; genelToplam: Prisma.Decimal }[]>`SELECT "durum", "genelToplam" FROM "Satis" WHERE "id" = ${id} FOR UPDATE`;
  if (!s) throw new Error("Satış bulunamadı.");
  const gonderimSuruyor = (await tx.eBelge.count({ where: { satisId: id, kilit: { not: null }, durum: { in: SONUCSUZ } } })) > 0;
  return { durum: s.durum, genelToplam: Number(s.genelToplam), gonderimSuruyor };
}
/** E-faturası gönderilmiş ama sonucu öğrenilememiş satışta başka belge, iptal ya da iade yapılmaz */
export const GONDERIM_SURUYOR = "Bu satışın e-faturası gönderilmiş olabilir. Önce satış kartındaki Fatura bölümünden sonucu sorgulayın.";

/** Satışı faturalandı yapar, araçlarını satıldıya çeker, satıcısına haber verir. Satış fatura beklemiyorsa false döner. */
export async function satisFaturalandi(tx: Tx, id: number, f: { no: string | null; tarih: Date; kesenId: number; uuid?: string }): Promise<boolean> {
  const r = await tx.satis.updateMany({ where: { id, durum: "KAYITLI" }, data: { durum: "FATURALANDI", faturaNo: f.no, faturaTarihi: f.tarih, eFaturaUuid: f.uuid ?? null } });
  if (!r.count) return false;
  await tx.arac.updateMany({ where: { durum: "REZERVE", kalemler: { some: { satisId: id } } }, data: { durum: "SATILDI" } });
  await faturaKesildiBildir(tx, id, f.kesenId);
  return true;
}

export const fisSiniri = async () => fisSiniriOku((await belgeAyarlari())["belge.fisSiniri"]);

/** Satışın KDV'li fişi verilmiş: fatura beklemez, yalnız kaydı durur. İşlenemezse nedenini verir. */
export async function satisFislendi(tx: Tx, id: number, f: { tarih: Date; sinir: number | null; odemeyle?: boolean }): Promise<string | null> {
  const son = await satisKilitle(tx, id);
  if (son.gonderimSuruyor) return GONDERIM_SURUYOR;
  if (son.durum !== "KAYITLI") return "Bu satışın belgesi zaten işlenmiş ya da satış iptal edilmiş.";
  const s = await tx.satis.findUniqueOrThrow({ where: { id }, select: {
    cari: { select: { vkn: true } }, kalemler: { where: { aracId: { not: null } }, select: { id: true } }
  } });
  const engel = fisEngeli({ aracli: s.kalemler.length > 0, vkn: s.cari.vkn, tutar: son.genelToplam, sinir: f.sinir });
  if (engel) return engel;
  await tx.satis.update({ where: { id }, data: { durum: "FATURALANDI", fisTarihi: f.tarih, fisOdemeyle: !!f.odemeyle } });
  return null;
}

/** Sonradan işlenen fişin günü: satışın günü; ödemesi yazar kasadan sonraki bir gün geçtiyse fiş o gün kesilmiştir */
export async function fisGunu(tx: Tx, s: { id: number; tarih: Date }): Promise<Date> {
  const t = await tx.tahsilat.findFirst({ where: { satisId: s.id, iptalZamani: null, servisId: null, tanim: { yazarKasa: true } }, orderBy: { tarih: "desc" }, select: { tarih: true } });
  const gun = [gunTr(s.tarih), ...(t ? [gunTr(t.tarih)] : [])].sort().pop()!;
  return new Date(`${gun}T00:00:00.000Z`);
}

/** Fişi ödemeyle birlikte işlenmiş satışta o ödeme iptal edildi ya da yazar kasa dışına alındı: satış yeniden belge bekler. İade alınmışsa dokunulmaz. */
export async function odemeyleFisiKaldir(tx: Tx, id: number, kullanici: string, neden: string): Promise<boolean> {
  const s = await tx.satis.findUniqueOrThrow({ where: { id }, select: { fisOdemeyle: true, fisTarihi: true } });
  if (!s.fisOdemeyle || (await satisFisiGeriAl(tx, id))) return false;
  await tx.denetimKaydi.create({ data: { kullanici, islem: "FIS_GERI", tablo: "Satis", kayitId: String(id), detay: { fisTarihi: s.fisTarihi, neden } } });
  return true;
}

/** Yanlış işlenen ya da sonradan faturası istenen satış yeniden fatura bekler */
export async function satisFisiGeriAl(tx: Tx, id: number): Promise<string | null> {
  await satisKilitle(tx, id);
  if (await tx.iade.count({ where: { satisId: id, iptalZamani: null } })) return "Bu satıştan iade alınmış; fiş kaydı kaldırılamaz.";
  const r = await tx.satis.updateMany({ where: { id, durum: "FATURALANDI", fisTarihi: { not: null } }, data: { durum: "KAYITLI", fisTarihi: null, fisOdemeyle: false } });
  return r.count ? null : "Bu satışta fiş kaydı yok; sayfayı yenileyin.";
}

/** Numarası elle, yanlış işlenen fatura kaldırılır; satış yeniden fatura bekler. Programdan gönderilmiş e-fatura buradan kalkmaz. */
export async function satisFaturasiniGeriAl(tx: Tx, id: number): Promise<string | null> {
  if ((await satisKilitle(tx, id)).gonderimSuruyor) return GONDERIM_SURUYOR;
  const s = await tx.satis.findUniqueOrThrow({ where: { id }, select: { durum: true, fisTarihi: true, faturaTarihi: true, eFaturaUuid: true } });
  if (s.durum !== "FATURALANDI" || s.fisTarihi || !s.faturaTarihi) return "Bu satışta elle işlenmiş fatura yok; sayfayı yenileyin.";
  if (s.eFaturaUuid) return "Bu fatura programdan gönderilmiş; e-fatura ekranından iptal edilir.";
  if (await tx.iade.count({ where: { satisId: id, iptalZamani: null } })) return "Bu satıştan iade alınmış; fatura kaydı kaldırılamaz.";
  await satisFaturasiDustu(tx, id);
  return null;
}

/** Faturası iptal edilen satış yeniden faturalanabilir ya da iptal edilebilir hale gelir */
export async function satisFaturasiDustu(tx: Tx, id: number) {
  const r = await tx.satis.updateMany({ where: { id, durum: "FATURALANDI", fisTarihi: null }, data: { durum: "KAYITLI", faturaNo: null, faturaTarihi: null, eFaturaUuid: null } });
  if (r.count) await tx.arac.updateMany({ where: { durum: "SATILDI", kalemler: { some: { satisId: id } } }, data: { durum: "REZERVE" } });
}

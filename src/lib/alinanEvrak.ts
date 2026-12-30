import "server-only";
import type { EvrakSonuc, EvrakYeri, Prisma } from "@prisma/client";
import { tarih } from "./bicim";
import { Engel, engelle, evrakIptalYaz, type Kim, type Tx } from "./cekSenet";
import { alinanDurumu } from "./cekSenetHesap";
import { tersDoviz } from "./doviz";
import { bugunTr, gunTr } from "./dogrulama/teklif";
import { ODEME_HESABI, PORTFOY, PORTFOYDE, tahsilatHareketleriniIptalEt, tahsilatHesabaYaz } from "./finans";
import { mahsupDengele } from "./satis/mahsup";
import { satisKilitle } from "./satis/fatura";
import { kaporaAyrili } from "./servisKapora";

/**
 * Müşteriden alınan çek ve senedin yolu (Tahsilat kaydı üzerinde).
 * - Alınınca carinin borcu düşer, para girmez. Bankaya tahsile ya da teminata verilince yalnız yeri değişir.
 * - Tahsil edilince para seçilen hesaba o günün tarihiyle girer; yanlışsa geri alınır.
 * - Karşılıksız çıkınca ya da müşteriye geri verilince tahsilat iptal edilir: borç cariye geri yazılır, satışın kalanı yeniden açılır.
 *   Ciro edilmişse ciro da geri alınır, tedarikçiye borcumuz geri gelir.
 */
const SEC = { cari: { select: { unvan: true } }, tanim: { select: { ad: true } }, satis: { select: { durum: true } }, cariHareket: true, hesapHareketi: true } as const;
export type Etkilenen = { cariId: number; satisId: number | null; servisId: number | null; unvan: string; tutar: number };
const evrakAdi = (t: { evrakNo: string | null; tanim: { ad: string } }) => [t.tanim.ad, t.evrakNo].filter(Boolean).join(" ");
const denetim = (tx: Tx, k: Kim, islem: string, id: number | string, detay: Prisma.InputJsonObject) => tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem, tablo: "Tahsilat", kayitId: String(id), detay } });

/** Satış iptaliyle aynı sırada kilitler: önce satış, sonra tahsilat */
async function evrakKilitle(tx: Tx, id: number) {
  const on = await tx.tahsilat.findUnique({ where: { id }, select: { satisId: true, yontem: true } });
  if (!on || !PORTFOY.includes(on.yontem)) throw new Engel("Çek ya da senet bulunamadı.");
  if (on.satisId) await satisKilitle(tx, on.satisId);
  await tx.$queryRaw`SELECT 1 FROM "Tahsilat" WHERE "id" = ${id} FOR UPDATE`;
  return tx.tahsilat.findUniqueOrThrow({ where: { id }, include: SEC });
}
type Evrak = Awaited<ReturnType<typeof evrakKilitle>>;
const etki = (t: Evrak): Etkilenen => ({ cariId: t.cariId, satisId: t.satisId, servisId: t.servisId, unvan: t.cari.unvan, tutar: Number(t.tutar) });
const hesapVar = (tx: Tx, id: number) => tx.finansHesabi.findFirst({ where: { id, ...ODEME_HESABI }, select: { id: true, ad: true } });

/** gun: paranın geldiği gün (UTC gece yarısı), an: hesap hareketine yazılacak zaman */
export function evrakTahsilEt(k: Kim, id: number, o: { hesapId: number | null; gun: Date; an: Date }) {
  return engelle(async (tx) => {
    const t = await evrakKilitle(tx, id);
    if (t.iptalZamani || t.tahsilTarihi || t.ciroTarihi) throw new Engel("Bu çek ya da senet zaten işlenmiş; sayfayı yenileyin.");
    if (gunTr(o.an) < gunTr(t.tarih)) throw new Engel(`Tahsil tarihi, alındığı tarihten (${tarih(t.tarih)}) önce olamaz.`);
    if (o.hesapId && !(await hesapVar(tx, o.hesapId))) throw new Engel("Seçilen hesap kullanılamıyor.");
    await tx.tahsilat.update({ where: { id }, data: { tahsilTarihi: o.gun } });
    const metin = `${evrakAdi(t)} tahsili · ${t.cari.unvan}`;
    // geri alınıp yeniden tahsil edilen evrakın aynı hareketi yeniden açılır (evrak başına tek hareket)
    if (t.hesapHareketi && o.hesapId) {
      await tx.tahsilat.update({ where: { id }, data: { hesapId: o.hesapId } });
      await tx.hesapHareketi.update({ where: { id: t.hesapHareketi.id }, data: { hesapId: o.hesapId, tarih: o.an, giris: t.tutar, aciklama: metin, kaydeden: k.adSoyad, iptalZamani: null, iptalEden: null, iptalNedeni: null } });
    } else await tahsilatHesabaYaz(tx, { ...t, tarih: o.an }, o.hesapId, k.adSoyad, metin, true);
    await denetim(tx, k, "SENET_TAHSIL", id, { hesapId: o.hesapId, gun: gunTr(o.an) });
    return etki(t);
  });
}

/** Yanlışlıkla tahsil edildi denen evrak yeniden beklenir; hesaba giriş iptal edilir */
export function evrakTahsilGeriAl(k: Kim, id: number, neden: string) {
  return engelle(async (tx) => {
    const t = await evrakKilitle(tx, id);
    if (t.iptalZamani || !t.tahsilTarihi) throw new Engel("Tahsil edilmiş bir çek ya da senet bulunamadı; sayfayı yenileyin.");
    await tx.tahsilat.update({ where: { id }, data: { tahsilTarihi: null, hesapId: null } });
    await tahsilatHareketleriniIptalEt(tx, [id], k.adSoyad, neden);
    await denetim(tx, k, "SENET_TAHSIL_GERI", id, { neden });
    return etki(t);
  });
}

/** Bankaya tahsile / teminata verilir ya da (yer boş) geri alınır. Biri uygun değilse hiçbiri işlenmez. */
export function evrakYeriYaz(k: Kim, idler: number[], o: { yer: EvrakYeri | null; hesapId: number | null; gun: Date }) {
  return engelle(async (tx) => {
    const l = [...new Set(idler)].sort((a, b) => a - b);
    const hesap = o.yer ? o.hesapId && (await tx.finansHesabi.findFirst({ where: { id: o.hesapId, ...ODEME_HESABI, tur: "BANKA" }, select: { id: true, ad: true } })) : null;
    if (o.yer && !hesap) throw new Engel("Evrakın verildiği banka hesabı seçilmeli.");
    const erken = o.yer ? await tx.tahsilat.findFirst({ where: { id: { in: l }, tarih: { gte: new Date(o.gun.getTime() + 21 * 3_600_000) } }, include: SEC }) : null; // günün Türkiye'deki sonu
    if (erken) throw new Engel(`${erken.cari.unvan} evrakı ${tarih(erken.tarih)} tarihinde alınmış; daha önce bankaya verilemez.`);
    const g = await tx.tahsilat.updateMany({ where: { AND: [PORTFOYDE, { id: { in: l } }] }, data: { evrakYeri: o.yer, evrakYerId: hesap ? hesap.id : null, evrakYerTarihi: o.yer ? o.gun : null } });
    if (!l.length || g.count !== l.length) throw new Engel("Seçilen evraklardan biri artık beklemiyor; sayfayı yenileyip yeniden seçin.");
    await denetim(tx, k, "EVRAK_YER", l.join(","), { yer: o.yer, hesapId: o.hesapId });
    return l;
  });
}

/** Tahsilatı iptal eder, cariye ters kayıt atar; satışın kalanı kendiliğinden yeniden açılır */
export async function tahsilatiKapat(tx: Tx, k: Kim, t: Evrak, neden: string, sonuc: EvrakSonuc | null, metin: string) {
  await tx.tahsilat.update({ where: { id: t.id }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden, evrakSonuc: sonuc } });
  await tahsilatHareketleriniIptalEt(tx, [t.id], k.adSoyad, neden);
  await tx.cariHareket.create({ data: { cariId: t.cariId, tarih: new Date(), borc: t.tutar, aciklama: `${metin}: ${neden}`, satisId: t.satisId, ...tersDoviz(t.cariHareket) } });
  if (!t.satisId && !(await kaporaAyrili(tx, t.servisId))) await mahsupDengele(tx, k, t.cariId, Number(t.tutar));
}

/** Karşılıksız çıktı ya da müşteriye geri verildi. ciroIzni: ciro edilmişse onu geri alma yetkisi (finans.islem) */
export function evrakSonuclandir(k: Kim, id: number, sonuc: EvrakSonuc, neden: string, ciroIzni: boolean) {
  return engelle(async (tx) => {
    let t = await evrakKilitle(tx, id);
    const durum = alinanDurumu(t, new Date(bugunTr()));
    if (t.iptalZamani) throw new Engel("Bu evrak zaten kapatılmış; sayfayı yenileyin.");
    if (t.satis?.durum === "IPTAL") throw new Engel("Bu evrakın satışı iptal edildiği için borç zaten kapandı.");
    if (durum === "TAHSIL") throw new Engel("Bu evrak tahsil edilmiş görünüyor. Banka parayı geri aldıysa önce “Tahsili geri al” deyin.");
    const cariler: number[] = [];
    if (t.ciroTarihi) {
      if (sonuc === "IADE") throw new Engel("Bu evrak tedarikçide. Önce Verilen sekmesinden ciroyu iptal edin.");
      if (!ciroIzni) throw new Engel("Bu evrak tedarikçiye ciro edilmiş; ciroyu geri almaya yetkiniz yok.");
      const ciro = await tx.verilenEvrak.findFirst({ where: { tahsilatId: id, iptalZamani: null }, select: { id: true } });
      if (ciro) cariler.push(await evrakIptalYaz(tx, k, ciro.id, `Karşılıksız: ${neden}`));
      t = await tx.tahsilat.findUniqueOrThrow({ where: { id }, include: SEC });
    }
    await tahsilatiKapat(tx, k, t, neden, sonuc, `${evrakAdi(t)} ${sonuc === "KARSILIKSIZ" ? "karşılıksız çıktı" : "müşteriye iade edildi"}`);
    await denetim(tx, k, sonuc === "KARSILIKSIZ" ? "EVRAK_KARSILIKSIZ" : "EVRAK_IADE", id, { neden });
    return { ...etki(t), cariler: [t.cariId, ...cariler] };
  });
}

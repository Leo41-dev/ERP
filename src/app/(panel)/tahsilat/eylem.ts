"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { tl } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { odemeAdi } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { DovizHatasi, cariKilitle, dovizAlani, dovizSecimiOku, islemDovizi, odemeDovizi, satisDovizi, tersDoviz, type IslemDovizi } from "@/lib/doviz";
import { satisOdemesi } from "@/lib/doviz/hesap";
import { bugunTr, gunTr } from "@/lib/dogrulama/teklif";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { odemeSatirlari } from "@/lib/dogrulama/satis";
import { satisOdemeOnayi } from "@/lib/odemeOnay";
import { yetkiIste } from "@/lib/oturum";
import { evrakAlanlari } from "@/lib/satis/hesap";
import { mahsupDengele, mahsupEt, mahsupGeriAl } from "@/lib/satis/mahsup";
import { servisKilitle } from "@/lib/servis";
import { ACIK_DURUMLAR } from "@/lib/servisHesap";
import { kaporaAyrili } from "@/lib/servisKapora";
import { fisSecimi } from "@/lib/satis/belge";
import { odemeDegistiMi } from "@/lib/satis/odemeIzi";
import { fisSiniri, odemeyleFisiKaldir, satisFislendi, satisKilitle } from "@/lib/satis/fatura";
import { yalnizKendi } from "@/lib/yetki";
import { odemeHesaplariniDenetle, odemeYontemleri, tahsilatHareketleriniIptalEt, tahsilatHesabaYaz } from "@/lib/finans";
import { belgeNoAl } from "@/lib/belgeSeri";
import { tamamla, type Bitti } from "@/lib/pencere";

export type TahsilatDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

const CIRO_ENGELI = "Bu evrak ciro edilmiş; önce Çek ve senet ekranının Verilen sekmesinden ciroyu iptal edin.";
const dec = (n: number) => new Prisma.Decimal(n);

export async function tahsilatKaydet(_: TahsilatDurum, f: FormData): Promise<TahsilatDurum> {
  const k = await yetkiIste("tahsilat.al");
  const h: Hatalar = {};
  const cariId = Number(f.get("cariId"));
  const satisId = Number(f.get("satisId")) || null;
  const tarihHam = String(f.get("tarih") ?? "");
  const servisId = Number(f.get("servisId")) || null; // servis kaydından alınan kapora
  const aciklama = String(f.get("aciklama") ?? "").trim() || null;
  const odemeler = odemeSatirlari(f, h, await odemeYontemleri());
  await odemeHesaplariniDenetle(odemeler, h);
  if (!odemeler.length && !h.odemeler) h.odemeler = "Tahsil edilen tutarı girin.";
  if (Object.keys(h).length) return { hatalar: h };

  const cari = Number.isInteger(cariId) ? await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR } }) : null;
  if (!cari) return { genel: "Müşteri bulunamadı." };
  const satis = satisId ? await db.satis.findFirst({ where: { id: satisId, cariId, ...yalnizKendi(k) } }) : null;
  if (satisId && (!satis || satis.durum === "IPTAL")) return { genel: "Seçilen satış bu müşteriye ait değil ya da iptal edilmiş." };
  const servis = servisId ? await db.servisKaydi.findFirst({ where: { id: servisId, cariId }, select: { id: true, belgeNo: true, servisNo: true } }) : null;
  if (servisId && (!servis || satisId)) return { genel: "Servis kaydı bu müşteriye ait değil. Kaporayı servis kaydındaki Kapora al düğmesinden girin." };
  // geçmiş tarihli tahsilat girilebilir, ileri tarihli girilemez
  const tarih = /^\d{4}-\d{2}-\d{2}$/.test(tarihHam) && tarihHam !== bugunTr() ? new Date(`${tarihHam}T12:00:00Z`) : new Date();
  if (tarihHam > bugunTr()) return { genel: "İleri tarihli tahsilat girilemez; senet ve çek için vade kullanın." };

  const satisD = satis && (await satisDovizi(db, satis.id));
  let d: IslemDovizi | null = null;
  try {
    // TL kaydedilmiş satışın ve servisin ödemesi de TL kalır
    if ((!satis && !servis) || satisD) d = await islemDovizi(db, k, dovizSecimiOku(f), cariId, tarih);
  } catch (e) {
    if (e instanceof DovizHatasi) return { genel: e.message };
    throw e;
  }
  const dagit = !satis && !servis && !d && f.get("dagit") === "1";
  let dusulen = 0;
  const fisli = !!satis && fisSecimi(f), sinir = fisli ? await fisSiniri() : null; // form yalnız belgesi bekleyen satışta sorar
  const idler = await db.$transaction(async (tx) => {
    const idler: number[] = [];
    // satış bu sırada iptal edildiyse ödeme iptal edilmiş satışa yazılıp geri alınamaz hale gelmesin
    if (satis && (await satisKilitle(tx, satis.id)).durum === "IPTAL") return "Satış bu sırada iptal edildi; sayfayı yenileyin.";
    const degisti = satis && (await odemeDegistiMi(tx, f, { satisId: satis.id }));
    if (degisti) return degisti;
    if (satis && fisli) {
      const gun = [gunTr(satis.tarih), gunTr(tarih)].sort()[1];
      const engel = await satisFislendi(tx, satis.id, { tarih: new Date(`${gun}T00:00:00.000Z`), sinir, odemeyle: true });
      if (engel) return `Tahsilat kaydedilmedi, satış fişle kapatılamıyor: ${engel} Sayfayı yenileyip yeniden deneyin.`;
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "FIS", tablo: "Satis", kayitId: String(satis.id), detay: { tarih: gun, odemeyle: true } } });
    }
    if (servis) {
      const s = await servisKilitle(tx, servis.id);
      if (!s || !ACIK_DURUMLAR.includes(s.durum) || s.cariId !== cariId) return "Servis teslim ya da iptal edilmiş; kapora alınamaz. Sayfayı yenileyin.";
      const degisti = await odemeDegistiMi(tx, f, { servisId: servis.id });
      if (degisti) return degisti;
    }
    if (d) await cariKilitle(tx, cariId);
    const onay = await satisOdemeOnayi(tx, k, satis?.id ?? null);
    for (const o of odemeler) {
      // dövizli cari: ödeme günün kuruyla dövize çevrilir; satışın kuruna göre fazlası kur farkıdır, satışın kalanından düşmez
      const sd = d && satis ? await satisDovizi(tx, satis.id) : null;
      const od = !d ? null : sd?.birim === d.birim ? satisOdemesi({ tutar: o.tutar, kur: d.kur, satisKuru: sd.kur, acikDoviz: sd.acikDoviz, acikTl: sd.acikTl }) : { dovizTutar: await odemeDovizi(tx, cariId, d, o.tutar, -1), kurFarki: 0 };
      const t = await tx.tahsilat.create({
        data: { belgeNo: await belgeNoAl(tx, "TAHSILAT"), cariId, satisId: satis?.id ?? null, servisId: servis?.id ?? null, tarih, yontem: o.yontem, tanimId: o.tanimId, tutar: dec(o.tutar), taksit: o.taksit, vade: o.vade, ...evrakAlanlari(o), aciklama: [o.aciklama, aciklama].filter(Boolean).join(" · ") || null, kaydeden: k.adSoyad, ...onay, ...(d && od ? { doviz: d.birim, kur: dec(d.kur), dovizTutar: dec(od.dovizTutar), kurFarki: dec(od.kurFarki) } : {}) },
      });
      const metin = servis ? `Servis kaporası (${odemeAdi(o)}), servis ${servis.belgeNo ?? servis.servisNo}` : `Tahsilat (${odemeAdi(o)})${satis ? `, satış ${satis.belgeNo ?? satis.formNo}` : ""}`;
      await tx.cariHareket.create({ data: { cariId, tarih, alacak: dec(o.tutar), aciklama: metin, satisId: satis?.id ?? null, tahsilatId: t.id, ...dovizAlani(d, { alacak: o.tutar, dovizAlacak: od?.dovizTutar }) } });
      await tahsilatHesabaYaz(tx, t, o.hesapId, k.adSoyad, `${metin} · ${cari.unvan}`);
      idler.push(t.id);
    }
    if (dagit) dusulen = await mahsupEt(tx, k, cariId, { enCok: odemeler.reduce((t, o) => t + o.tutar, 0) });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "TAHSILAT", tablo: "Tahsilat", kayitId: idler.join(","), detay: { cariId, satisId, ...(servis ? { servisId: servis.id } : {}), toplam: odemeler.reduce((t, o) => t + o.tutar, 0) } } });
    return idler;
  });
  if (typeof idler === "string") return { genel: idler };
  if (servis) revalidatePath(`/servis/${servis.id}`);
  revalidatePath("/tahsilat");
  revalidatePath(`/musteriler/${cariId}`);
  if (satis) revalidatePath(`/satislar/${satis.id}`);
  if (fisli) for (const y of ["/satislar", "/akis"]) revalidatePath(y, "layout");
  const toplam = odemeler.reduce((t, o) => t + o.tutar, 0);
  return tamamla(f, `/tahsilat?makbuz=${idler.join(",")}`, {
    mesaj: `${cari.unvan}: ${tl(toplam)} ${servis ? "kapora" : "tahsilat"} kaydedildi.${dusulen ? ` ${tl(dusulen)} açık satışlardan düşüldü.` : ""}${fisli ? " KDV'li fişi verildi, fatura beklemiyor." : ""}`,
    baglantilar: [{ ad: "Makbuzu yazdır", href: `/yazdir/makbuz?id=${idler.join(",")}`, yeniSekme: true }],
  });
}

/** Tahsilat silinmez: iptal edilir ve cariye ters kayıt atılır. */
export async function tahsilatIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("tahsilat.yonet");
  neden = neden.trim();
  if (!neden) return { hata: "İptal nedeni yazılmalı." };
  const t = await db.tahsilat.findUnique({ where: { id }, include: { tanim: { select: { ad: true } }, satis: { select: { durum: true } }, cariHareket: true } });
  if (!t) return { hata: "Tahsilat bulunamadı." };
  if (t.iptalZamani) return { hata: "Bu tahsilat zaten iptal edilmiş." };
  // iptal edilen satışın cari kayıtları satış iptalinde zaten ters çevrildi
  if (t.satis?.durum === "IPTAL") return { hata: "Satış iptal edildiği için tahsilatı da kapatıldı." };
  if (t.ciroTarihi) return { hata: CIRO_ENGELI };
  let fisKalkti = false;
  const iptal = await db.$transaction(async (tx) => {
    if (t.satisId) await satisKilitle(tx, t.satisId); // satış iptaliyle aynı sıra: önce satış, sonra tahsilat
    const g = await tx.tahsilat.updateMany({ where: { id, satisId: t.satisId, iptalZamani: null, ciroTarihi: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden } });
    if (g.count !== 1) return false; // henüz bir şey yazılmadı
    await tahsilatHareketleriniIptalEt(tx, [id], k.adSoyad, neden);
    await tx.cariHareket.create({ data: { cariId: t.cariId, tarih: new Date(), borc: t.tutar, aciklama: `Tahsilat iptali (${t.tanim.ad}): ${neden}`, satisId: t.satisId, ...tersDoviz(t.cariHareket) } });
    if (!t.satisId && !(await kaporaAyrili(tx, t.servisId))) await mahsupDengele(tx, k, t.cariId, Number(t.tutar));
    if (t.satisId) fisKalkti = await odemeyleFisiKaldir(tx, t.satisId, k.kullaniciAdi, `Tahsilat iptali: ${neden}`);
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IPTAL", tablo: "Tahsilat", kayitId: String(id), detay: { neden } } });
    return true;
  });
  if (!iptal) return { hata: "Bu tahsilat bu sırada değişti; sayfayı yenileyin." };
  revalidatePath("/tahsilat");
  revalidatePath(`/musteriler/${t.cariId}`);
  if (t.satisId) revalidatePath(`/satislar/${t.satisId}`);
  if (t.servisId) revalidatePath(`/servis/${t.servisId}`);
  if (fisKalkti) for (const y of ["/satislar", "/akis"]) revalidatePath(y, "layout");
  return {};
}

/** Müşterinin bizdeki parasını satışlarının kalanından düşer: satisId verilirse o satıştan, yoksa en eskisinden başlayarak hepsinden */
export async function alacaktanDus(cariId: number, satisId?: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("tahsilat.al");
  const satis = satisId ? await db.satis.findFirst({ where: { id: satisId, cariId, ...yalnizKendi(k) }, select: { id: true } }) : null;
  if (satisId && !satis) return { hata: "Bu satış üzerinde yetkiniz yok." };
  const dusulen = await db.$transaction((tx) => mahsupEt(tx, k, cariId, { satisId }));
  if (!dusulen) return { hata: "Müşterinin düşülebilecek alacağı kalmamış; sayfayı yenileyin." };
  revalidatePath("/", "layout");
  return {};
}

/** Yanlış satıştan düşüldüyse geri alınır; para müşterinin hesabında kalır */
export async function alacakGeriAl(satisId: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("tahsilat.al");
  if (!(await db.satis.findFirst({ where: { id: satisId, ...yalnizKendi(k) }, select: { id: true } }))) return { hata: "Bu satış üzerinde yetkiniz yok." };
  await db.$transaction((tx) => mahsupGeriAl(tx, k, satisId));
  revalidatePath("/", "layout");
  return {};
}

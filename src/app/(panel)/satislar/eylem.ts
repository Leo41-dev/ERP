"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma, type Cari } from "@prisma/client";
import { BIRLESMEMIS, KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { formNesne, type Hatalar } from "@/lib/dogrulama/cari";
import { satisDogrula, type SatisKalemVeri, type SatisVeri } from "@/lib/dogrulama/satis";
import { satisMusterisiDogrula, type SatisMusterisi } from "@/lib/dogrulama/satisMusterisi";
import { onayAlani } from "@/lib/odemeOnay";
import { yetkiIste, type OturumKullanici } from "@/lib/oturum";
import { PERAKENDE, perakendeMi } from "@/lib/satis/perakende";
import { kendiDisi, yalnizKendi, yetkiVar } from "@/lib/yetki";
import { evrakAlanlari, kalemHesapla, odemeFarki, type KalemGirdisi } from "@/lib/satis/hesap";
import { fisSecimi } from "@/lib/satis/belge";
import { bekleyenSuzgeci } from "@/lib/yetki";
import { fisGunu, fisSiniri, GONDERIM_SURUYOR, satisFaturalandi, satisFaturasiniGeriAl, satisFisiGeriAl, satisFislendi, satisKilitle } from "@/lib/satis/fatura";
import { anahtar, para } from "@/lib/normalize";
import { gunTr } from "@/lib/dogrulama/teklif";
import { tamamla, type Bitti } from "@/lib/pencere";
import { islemTarihi, vadeOku } from "@/lib/satis/vade";
import { mahsupEt, satistanDusulebilir } from "@/lib/satis/mahsup";
import { LimitHatasi, limitDenetle } from "@/lib/satis/risk";
import { satisRiski } from "@/lib/satis/riskHesap";
import { tarih as tarihYaz, tl } from "@/lib/bicim";
import { servisTeslimiGeriAl } from "@/lib/servis";
import { kaporayiSatistanAyir } from "@/lib/servisKapora";
import { verileniIsle } from "@/lib/musteriSiparis";
import { satisStoguGeriAl, stokHareketYaz, StokYetmedi } from "@/lib/stok";
import { stokYetersiz } from "@/lib/stokHesap";
import { URUN_VERGILERI, ekVergi } from "@/lib/urunVergi";
import { odemeHesaplariniDenetle, odemeYontemleri, tahsilatHareketleriniIptalEt, tahsilatHesabaYaz } from "@/lib/finans";
import { akisAyarlari, satisiSureceBagla, surecNotu } from "@/lib/akis";
import { depoMiktarlari, formDepo } from "@/lib/depo";
import { belgeNoAl } from "@/lib/belgeSeri";
import { DovizHatasi, dovizAlani, dovizSecimiOku, islemDovizi, tersDovizGruplari, type DovizSecimi } from "@/lib/doviz";
import { dovizeCevir, satisOdemesi } from "@/lib/doviz/hesap";
import { irsaliyeDepolari, IrsaliyeHatasi, irsaliyeSatisaYaz, irsaliyeStoguBirak, SATISA_BAGLANABILIR, satisIptalEngeli, satistanAyir } from "@/lib/irsaliye";
import { urunToplami } from "@/lib/irsaliyeHesap";

export type SatisDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; uyari?: string; onayIste?: boolean; eksiUyari?: string; eksiOnay?: boolean; limitOnay?: string; fisEngel?: string } | undefined;

const gun = (s: string) => new Date(`${s}T00:00:00.000Z`);
const dec = (n: number) => new Prisma.Decimal(n);

/** Satış formunda seçilen ya da kimlik numarasıyla bulunan kayıtlı müşteri. dolu: müşteri kartında kayıtlı, satıştan değiştirilemeyen alanlar. */
export type FormMusterisi = { id: number; degerler: Record<string, string>; dolu: string[]; alacak?: number /* bizde duran, satışa sayılmamış parası */; uyari?: string | null };

const formMusterisi = (k: OturumKullanici, c: Cari): FormMusterisi => {
  const d: Record<string, string> = {
    unvan: c.unvan, kimlikNo: c.tckn ?? c.vkn ?? "", telefon: c.telefon ?? "", eposta: c.eposta ?? "", il: c.il ?? "", ilce: c.ilce ?? "", acikAdres: c.acikAdres ?? "",
    vergiDairesi: c.vergiDairesi ?? "", tckkSeriNo: c.tckkSeriNo ?? "", dogumTarihi: c.dogumTarihi?.toISOString().slice(0, 10) ?? "",
  };
  const dolu = Object.keys(d).filter((a) => d[a]);
  // müşteri kartını göremeyen kişiye kimlik ve adres gönderilmez; satış yine kayıttaki bilgiyle yapılır
  if (!yetkiVar(k, "cari.gor")) for (const a of dolu) if (a !== "unvan" && a !== "telefon") d[a] = "";
  return { id: c.id, degerler: d, dolu, uyari: c.uyari };
};

const alacakli = async (k: OturumKullanici, m: FormMusterisi): Promise<FormMusterisi> => ({ ...m, alacak: yetkiVar(k, "tahsilat.al") && m.degerler.unvan !== PERAKENDE ? await satistanDusulebilir(m.id) : 0 });

/** Müşteri kutusundan seçilen kaydı ya da yazılan TCKN/VKN'nin kaydını getirir */
export async function musteriBul(p: { id?: number; kimlik?: string }): Promise<FormMusterisi | null> {
  const k = await yetkiIste("satis.arac", "satis.hizli");
  if (Number.isInteger(p.id)) {
    const c = await db.cari.findUnique({ where: { id: p.id, ...KULLANILABILIR } });
    return c && alacakli(k, formMusterisi(k, c));
  }
  const n = String(p.kimlik ?? "").replace(/\D/g, "");
  if (n.length !== 10 && n.length !== 11) return null;
  const c = await db.cari.findFirst({ where: { ...BIRLESMEMIS, ...(n.length === 11 ? { tckn: n } : { vkn: n }) } });
  return c && alacakli(k, formMusterisi(k, c));
}

/** Satış satırlarının altındaki yardımcı bilgi: bu müşteriye verilen son fiyat (vergiler dahil) ve yetkisi olana maliyet */
export type SatirBilgisi = { son: Record<number, { fiyat: number; tarih: string }>; maliyet: Record<number, number>; aracMaliyet: Record<number, { tur: string; tutar: number }[]> };
export async function satirBilgisi(p: { cariId: number | null; urunler: number[]; araclar: number[] }): Promise<SatirBilgisi> {
  const k = await yetkiIste("satis.arac", "satis.hizli");
  const idler = (l: unknown) => (Array.isArray(l) ? l.filter((x): x is number => Number.isInteger(x)).slice(0, 200) : []);
  const urunIdler = idler(p.urunler), cariId = Number.isInteger(p.cariId) ? p.cariId : null, maliyet = yetkiVar(k, "maliyet");
  const [son, urunler, araclar] = await Promise.all([
    cariId && urunIdler.length
      ? db.satisKalemi.findMany({ where: { urunId: { in: urunIdler }, miktar: { gt: 0 }, satis: { cariId, cari: { NOT: { ...BIRLESMEMIS, unvan: PERAKENDE, tckn: null, vkn: null } }, durum: { in: ["KAYITLI", "FATURALANDI"] }, ...yalnizKendi(k) } }, orderBy: [{ satis: { tarih: "desc" } }, { id: "desc" }], distinct: ["urunId"], select: { urunId: true, tutar: true, miktar: true, satis: { select: { tarih: true } } } })
      : [],
    maliyet && urunIdler.length ? db.urun.findMany({ where: { id: { in: urunIdler } }, select: { id: true, ortMaliyet: true, alisFiyati: true } }) : [],
    maliyet && idler(p.araclar).length ? db.aracMaliyet.findMany({ where: { aracId: { in: idler(p.araclar) } }, select: { aracId: true, tur: true, tutar: true } }) : [],
  ]);
  const aracMaliyet: SatirBilgisi["aracMaliyet"] = {};
  for (const m of araclar) (aracMaliyet[m.aracId] ??= []).push({ tur: m.tur, tutar: Number(m.tutar) });
  return {
    son: Object.fromEntries(son.map((x) => [x.urunId!, { fiyat: para(Number(x.tutar) / Number(x.miktar)), tarih: tarihYaz(x.satis.tarih) }])),
    maliyet: Object.fromEntries(urunler.flatMap((u) => { const m = Number(u.ortMaliyet ?? u.alisFiyati ?? 0); return m > 0 ? [[u.id, m]] : []; })),
    aracMaliyet,
  };
}

/** Kullanıcıya gösterilecek kural hatası; işlem geri alınır */
class SatisHatasi extends Error {}
/** Ekran fiş gösterdi ama satış fişle kapatılamıyor */
class FisHatasi extends Error {}

/** Tek satış ekranı: araç, stok kartı ve serbest satırlar aynı satışta. Araç varsa satış türü ARAC olur (satış formu, PDI, tescil). */
export async function satisKaydet(_: SatisDurum, form: FormData): Promise<SatisDurum> {
  const k = await yetkiIste("satis.arac", "satis.hizli");
  const { veri: v, hatalar } = satisDogrula(form, await odemeYontemleri());
  await odemeHesaplariniDenetle(v.odemeler, hatalar);
  const secilenId = Number(form.get("cariId")) || null;
  const secilen = secilenId ? await db.cari.findUnique({ where: { id: secilenId, ...KULLANILABILIR } }) : null;
  if (secilenId && !secilen) return { genel: "Seçilen müşteri bulunamadı, yeniden seçin." };
  // ortak perakende kartı seçilirse müşteri seçilmemiş sayılır: üzerine borç ya da kişisel bilgi yazılmaz
  const kayitli = secilen && !perakendeMi(secilen) ? secilen : null;
  const cariId = kayitli?.id ?? null;
  const musteri = satisMusterisiDogrula(formNesne(form), { aracli: v.aracli, kayitli });
  const teklifId = Number(form.get("teklifId")) || null;
  let surecId = Number(form.get("surecId")) || null;
  if (teklifId) surecId = (await db.teklif.findFirst({ where: { id: teklifId, ...yalnizKendi(k) }, select: { surecId: true } }))?.surecId ?? surecId;
  // süreç gerçek bir müşteriye bağlanır; perakende müşteri kaydına bağlanırsa izinler karışır
  if (surecId && !musteri.veri) musteri.hatalar.telefon ??= "İş akışından yapılan satışta telefon ya da kimlik no gerekli.";
  const islem = islemTarihi(String(form.get("tarih") ?? ""));
  if ("hata" in islem) hatalar.tarih = islem.hata;
  const vade = vadeOku(String(form.get("vade") ?? ""), "hata" in islem ? new Date(0) : islem.tarih);
  if ("hata" in vade) hatalar.vade = vade.hata;
  const tum = { ...musteri.hatalar, ...hatalar };
  if (Object.keys(tum).length || "hata" in islem || "hata" in vade) return { hatalar: tum };
  if (islem.gecmis && !yetkiVar(k, "satis.gecmis")) return { genel: "Geçmiş tarihli satış girme yetkiniz yok." };
  if (v.aracli && !yetkiVar(k, "satis.arac")) return { genel: "Araç satma yetkiniz yok." };
  if (v.kalemler.some((x) => !x.aracId) && !yetkiVar(k, "satis.hizli")) return { genel: "Parça, aksesuar ve hizmet satma yetkiniz yok." };

  // önceden irsaliyeyle gitmiş mal: çıkışı satışa geçeceği için eldeki stoğa eklenerek denetlenir
  const irsaliyeIdler = [...new Set(form.getAll("irsaliyeId").map(Number))].filter((x) => Number.isInteger(x) && x > 0);
  if (irsaliyeIdler.length && !yetkiVar(k, "irsaliye")) return { genel: "İrsaliyeyi satışa çevirme yetkiniz yok." };
  const irsaliyeler = irsaliyeIdler.length ? await db.irsaliye.findMany({ where: { id: { in: irsaliyeIdler }, ...SATISA_BAGLANABILIR }, include: { kalemler: true } }) : [];
  if (irsaliyeler.length !== irsaliyeIdler.length) return { genel: "İrsaliye bu sırada satışa bağlanmış ya da kapatılmış; sayfayı yenileyin." };
  if (irsaliyeler.some((i) => i.cariId !== cariId)) return { genel: "Satışın müşterisi irsaliyedekiyle aynı olmalı." };

  const urunIds = [...new Set(v.kalemler.flatMap((x) => x.urunId ?? []))];
  const urunler = await db.urun.findMany({ where: { id: { in: urunIds }, tur: { not: "ARAC" } }, select: { id: true, ad: true, miktar: true, birim: true, tur: true, otvOrani: true, ...URUN_VERGILERI } });
  if (urunler.length !== urunIds.length) return { genel: "Seçilen ürünlerden biri bulunamadı, sayfayı yenileyin." };
  if (v.firmaId && !(await db.firma.findFirst({ where: { id: v.firmaId, aktif: true } }))) return { genel: "Firma geçersiz." };
  // stok kartında ÖTV ve ek vergiler karttan gelir (pasif tanımlar uygulanmaz); araçta ve serbest satırda ÖTV formdan
  const h = kalemHesapla(
    v.kalemler.map((x) => {
      const u = urunler.find((y) => y.id === x.urunId);
      return u ? { ...x, otvOrani: Number(u.otvOrani), ekler: u.vergiler.filter((y) => y.vergi.aktif).map(ekVergi) } : x;
    }),
  );

  // onaylar: ödeme farkı ve eksi stok birer kez sorulur; verilen onay sonraki soruda korunur
  const onay = { onayIste: form.get("farkOnay") === "1", eksiOnay: form.get("eksiOnay") === "1" };
  // kesintiler (stopaj, tevkifat) alıcıda kalır: müşteriden beklenen tahsil edilecek tutardır
  const odenmeyen = odemeFarki(h.tahsilEdilecek, v.odemeler).fark;
  // müşterinin bizdeki parası (kapora, genel tahsilat) bu satışa sayılacaksa kalan o kadar azalır
  const mahsup = form.get("mahsup") === "1" && cariId && yetkiVar(k, "tahsilat.al") ? para(Math.min(await satistanDusulebilir(cariId), Math.max(0, odenmeyen))) : 0;
  const fark = para(odenmeyen - mahsup);
  if (fark > 0.005 && !musteri.veri) return { hatalar: { odemeler: "Perakende satışta ödemenin tamamı girilmeli. Borca yazmak için müşteri seçin ya da telefonunu girin." } };
  if (Math.abs(fark) >= (v.aracli ? 0.5 : 0.01) && !onay.onayIste) {
    const tutar = tl(Math.abs(fark));
    return { uyari: `${!v.odemeler.length ? `Ödeme girilmedi; ${tutar} müşterinin borcuna yazılacak.${vade.vade ? ` Vade ${tarihYaz(vade.vade)}.` : ""}` : fark > 0 ? `Ödemeler toplamdan ${tutar} eksik; kalan müşterinin borcuna yazılacak.${vade.vade ? ` Vade ${tarihYaz(vade.vade)}.` : ""}` : `Ödemeler toplamdan ${tutar} fazla.`} Yine de kaydetmek için tekrar Kaydet'e basın.`, onayIste: true, eksiOnay: onay.eksiOnay };
  }
  const depo = await formDepo(form.get("depoId"), k);
  if ("hata" in depo) return { genel: depo.hata };
  // irsaliyenin malı çıktığı depoya döner: başka depodan satışta eldekine sayılmaz
  const cikisDepo = depo.coklu ? await irsaliyeDepolari(db, irsaliyeIdler) : null;
  const donecek = urunToplami(irsaliyeler.filter((i) => i.stokDusen && (!cikisDepo || cikisDepo.get(i.id) === depo.id)).flatMap((i) => i.kalemler.map((x) => ({ urunId: x.urunId, miktar: Number(x.miktar) - Number(x.donen) }))));
  const depoda = depo.coklu ? await depoMiktarlari(db, depo.id, urunIds) : null;
  // yetmeyen stok yalnızca yetkilinin onayıyla eksiye düşer
  const yetmeyen = stokYetersiz(
    v.kalemler.flatMap((x) => (x.urunId ? [{ urunId: x.urunId, miktar: x.miktar }] : [])),
    urunler.map((u) => ({ id: u.id, ad: u.ad, miktar: (depoda ? (depoda.get(u.id) ?? 0) : Number(u.miktar)) + (donecek.get(u.id) ?? 0), birim: u.birim, hizmet: u.tur === "HIZMET" })),
  );
  const stokYanit = (liste: string): SatisDurum | null => {
    if (!yetkiVar(k, "stok.eksi")) return { genel: `Stok yetersiz:\n${liste}\nÖnce stok girişi yapılmalı ya da yetkili birinin onaylaması gerekir.` };
    if (!onay.eksiOnay) return { eksiUyari: `Stok yetersiz:\n${liste}\nOnaylarsanız bu ürünler eksi stoğa düşer. Onaylamak için tekrar Kaydet'e basın.`, eksiOnay: true, onayIste: onay.onayIste };
    return null;
  };
  if (yetmeyen.length) {
    const yanit = stokYanit(yetmeyen.map((x) => `${x.ad}: istenen ${x.istenen.toLocaleString("tr-TR")}, ${depoda ? `${depo.ad} deposunda` : "stokta"} ${x.mevcut.toLocaleString("tr-TR")} ${x.birim}`).join("\n"));
    if (yanit) return yanit;
  }

  let id: number;
  try {
    id = await satisOlustur(k, { v, h, urunler, musteri, cariId, teklifId, surecId, irsaliyeIdler, mahsup, bekleyenId: Number(form.get("bekleyenId")) || null, fisli: fisSecimi(form), depoId: depo.id, islem, vade: fark > 0.005 ? vade.vade : null, limitOnay: String(form.get("limitOnay") ?? ""), doviz: dovizSecimiOku(form), eksiyeDusme: !(onay.eksiOnay && yetkiVar(k, "stok.eksi")) });
  } catch (e) {
    if (e instanceof StokYetmedi) return stokYanit(e.message) ?? { genel: `Stok yetersiz:\n${e.message}` };
    if (e instanceof FisHatasi) return { genel: `Satış kaydedilmedi: bu satışa fatura şart. ${e.message} Yeniden kaydedin.`, fisEngel: e.message };
    if (e instanceof LimitHatasi) return e.onay ? { uyari: `${e.message} Onaylamak için tekrar Kaydet'e basın.`, limitOnay: e.onay, ...onay } : { genel: e.message };
    if (e instanceof SatisHatasi || e instanceof IrsaliyeHatasi || e instanceof DovizHatasi) return { genel: e.message };
    throw e;
  }
  for (const y of ["/satislar", "/araclar", "/stok", "/teklifler", "/irsaliye"]) revalidatePath(y);
  revalidatePath("/akis", "layout");
  redirect(`/satislar/yeni?kayit=${id}`);
}

type Kayit = {
  v: SatisVeri; h: ReturnType<typeof kalemHesapla<SatisKalemVeri & KalemGirdisi>>; urunler: { id: number; tur: string }[];
  musteri: SatisMusterisi; cariId: number | null; teklifId: number | null; surecId: number | null; irsaliyeIdler: number[]; mahsup: number; bekleyenId: number | null; fisli: boolean; depoId: number;
  islem: { tarih: Date; gecmis: boolean }; vade: Date | null; limitOnay: string; eksiyeDusme: boolean; doviz: DovizSecimi;
};

const hata = (m: string): never => { throw new SatisHatasi(m); };
/** Seçilen müşteri, yoksa kimlik no, o da yoksa telefonu ve adı tutan müşteri; bulunamazsa yeni kart (aynı telefonu aileden biri de kullanabilir). Dolu bilgilerin üzerine yazılmaz, yalnız boşlar tamamlanır. */
async function satisCarisi(tx: Prisma.TransactionClient, { veri: m }: SatisMusterisi, cariId: number | null): Promise<number> {
  if (!m) return ((await tx.cari.findFirst({ where: { ...BIRLESMEMIS, unvan: PERAKENDE, tckn: null, vkn: null } })) ?? (await tx.cari.create({ data: { unvan: PERAKENDE } }))).id;
  const kimlikli = m.tckn ? await tx.cari.findFirst({ where: { ...BIRLESMEMIS, tckn: m.tckn } }) : m.vkn ? await tx.cari.findFirst({ where: { ...BIRLESMEMIS, vkn: m.vkn } }) : null;
  if (cariId && kimlikli && kimlikli.id !== cariId) throw new SatisHatasi(`Yazılan TCKN / VKN başka bir müşteriye kayıtlı: ${kimlikli.unvan}. Müşteriyi yeniden seçin.`);
  const c = cariId
    ? ((await tx.cari.findUnique({ where: { id: cariId, ...BIRLESMEMIS } })) ?? hata("Müşteri kartı bu sırada başka bir kartla birleştirildi. Müşteriyi yeniden seçin."))
    : kimlikli ?? (!m.tckn && !m.vkn && m.telefon ? (await tx.cari.findMany({ where: { ...BIRLESMEMIS, telefon: m.telefon }, orderBy: { id: "asc" } })).find((x) => anahtar(x.unvan) === anahtar(m.unvan)) ?? null : null);
  if (!c) return (await tx.cari.create({ data: m })).id;
  const bos = Object.fromEntries(Object.entries(m).filter(([a, d]) => d !== null && d !== false && ((c as Record<string, unknown>)[a] === null || (c as Record<string, unknown>)[a] === false)));
  if (bos.vkn && !c.tckn) bos.tip = "KURUMSAL";
  if (Object.keys(bos).length) await tx.cari.update({ where: { id: c.id }, data: bos });
  return c.id;
}

async function satisOlustur(k: OturumKullanici, { v, h, urunler, musteri, cariId: secilen, teklifId, surecId, irsaliyeIdler, mahsup, bekleyenId, fisli, depoId, islem, vade, limitOnay, eksiyeDusme, doviz }: Kayit) {
  const gunu = gun(gunTr(islem.tarih));
  const [{ otomatik }, sinir] = await Promise.all([akisAyarlari(), fisSiniri()]);
  return db.$transaction(async (tx) => {
    // bekleyen satış bir kez satışa döner: başka ekranda tamamlandıysa ikincisi kaydedilmez
    if (bekleyenId && !(await tx.bekleyenSatis.deleteMany({ where: { id: bekleyenId, ...bekleyenSuzgeci(k) } })).count) throw new SatisHatasi("Bu bekleyen satış başka bir ekranda tamamlanmış ya da silinmiş. Satışlar listesine bakın.");
    const irsaliyeler = irsaliyeIdler.length ? await irsaliyeStoguBirak(tx, k, irsaliyeIdler, { cariId: secilen, tarih: islem.tarih }) : [];
    // araçları yalnızca hâlâ stoktaysa rezerve et (aynı aracın iki kez satılmasını önler)
    const araclar = new Map<number, { sase: string; ad: string }>();
    for (const x of v.kalemler) {
      if (!x.aracId) continue;
      const rez = await tx.arac.updateMany({ where: { id: x.aracId, durum: "STOKTA" }, data: { durum: "REZERVE", otvOrani: dec(x.otvOrani) } });
      const a = await tx.arac.findUnique({ where: { id: x.aracId }, include: { model: { include: { marka: true } } } });
      if (rez.count !== 1 || !a) throw new SatisHatasi(`${a?.sase ?? "Seçilen"} şaseli araç artık stokta değil; başka bir satışa bağlanmış olabilir.`);
      if (islem.gecmis) {
        // araç o gün elimizde olmalı: stoğa sonradan girmiş ya da başka satıştan sonradan dönmüş olabilir
        const donus = await tx.iade.findFirst({ where: { iptalZamani: null, kalemler: { some: { satisKalemi: { aracId: a.id } } } }, orderBy: { tarih: "desc" }, select: { tarih: true } });
        const enErken = Math.max(a.gelisTarihi?.getTime() ?? 0, donus ? gun(gunTr(donus.tarih)).getTime() : 0);
        if (gunu.getTime() < enErken) throw new SatisHatasi(`${a.sase} şaseli araç ${tarihYaz(new Date(enErken))} tarihinde stoğa girmiş; satış tarihi bundan önce olamaz.`);
      }
      araclar.set(a.id, { sase: a.sase, ad: a.model ? [a.model.marka.ad, a.model.model, a.model.altModel].filter(Boolean).join(" ") : "Araç" });
    }
    const cariId = await satisCarisi(tx, musteri, secilen);
    const d = await islemDovizi(tx, k, doviz, cariId, islem.tarih);
    const asim = musteri.veri ? await limitDenetle(tx, k, { cariId, eklenen: satisRiski(h.tahsilEdilecek, v.odemeler), onay: limitOnay }) : null;
    const firmaId = v.firmaId ?? (await tx.firma.findFirst({ where: { varsayilan: true, aktif: true }, select: { id: true } }))?.id ?? null;
    const s = await tx.satis.create({
      data: {
        belgeNo: await belgeNoAl(tx, "SATIS"),
        tur: v.aracli ? "ARAC" : "HIZLI",
        firmaId,
        cariId,
        saticiId: k.id,
        tarih: islem.tarih,
        vade,
        durum: "KAYITLI",
        araToplam: dec(h.matrah),
        otvToplam: dec(h.otv),
        kdvToplam: dec(h.kdv),
        ekVergiToplam: dec(h.ekVergi),
        kesintiToplam: dec(h.kesinti),
        genelToplam: dec(h.genelToplam),
        teslimTarihi: v.teslimTarihi ?? (v.aracli ? null : gunu),
        aksesuarlar: v.aksesuarlar,
        hizmetler: v.hizmetler,
        // perakende satışta yazılan ad fişte görünsün diye nota eklenir
        not: [musteri.perakendeAd && musteri.perakendeAd !== PERAKENDE ? `Müşteri: ${musteri.perakendeAd}` : null, v.not].filter(Boolean).join("\n") || null,
        kalemler: {
          create: h.satirlar.map((x) => ({
            aracId: x.aracId, urunId: x.urunId, aciklama: x.aracId ? araclar.get(x.aracId)!.ad : x.aciklama, miktar: dec(x.miktar), birimFiyat: dec(x.birimMatrah), iskontoOrani: dec(x.iskontoOrani ?? 0), otvOrani: dec(x.otvOrani), kdvOrani: dec(x.kdvOrani), tutar: dec(x.tutar),
            vergiler: { create: x.vergiler.map((y) => ({ vergiId: y.vergiId ?? null, ad: y.ad, kod: y.kod ?? null, hesap: y.hesap, deger: dec(y.deger), kdvMatrahina: y.kdvMatrahina, kesinti: y.kesinti || y.hesap === "KDV_TEVKIFAT", tutar: dec(y.tutar) })) },
          })),
        },
      },
      include: { kalemler: { orderBy: { id: "asc" }, select: { id: true, urunId: true, miktar: true, aciklama: true } } },
    });
    const no = String(s.belgeNo ?? s.formNo);
    // ürünler hep aynı sırayla kilitlenir; aynı parçaları satan iki kişi birbirini beklerken kilitlenmez
    for (const x of [...s.kalemler].sort((a, b) => (a.urunId ?? 0) - (b.urunId ?? 0))) {
      const u = urunler.find((y) => y.id === x.urunId);
      if (u && u.tur !== "HIZMET") await stokHareketYaz(tx, { urunId: u.id, tur: "SATIS", miktar: -Number(x.miktar), satisId: s.id, satisKalemiId: x.id, depoId, tarih: s.tarih, kaydeden: k.adSoyad, eksiyeDusme });
    }
    // müşterinin beklediği parça bu satışla verildiyse siparişinden düşer
    await verileniIsle(tx, { cariId, satisId: s.id, kaydeden: k.adSoyad, kalemler: s.kalemler.map((x) => ({ urunId: x.urunId, ad: x.aciklama, miktar: Number(x.miktar) })) });
    if (irsaliyeler.length) await irsaliyeSatisaYaz(tx, k, irsaliyeler, s.id);
    await tx.cariHareket.create({ data: { cariId, tarih: s.tarih, borc: dec(h.tahsilEdilecek), aciklama: `Satış ${no}`, satisId: s.id, ...dovizAlani(d, { borc: h.tahsilEdilecek }) } });
    if (teklifId) {
      const t = await tx.teklif.updateMany({ where: { id: teklifId, durum: "ACIK", satisId: null, ...yalnizKendi(k) }, data: { durum: "KABUL", satisId: s.id, cariId } });
      if (t.count !== 1) throw new SatisHatasi("Teklif artık açık değil; başka bir satışa dönüşmüş olabilir.");
    }
    await satisiSureceBagla(tx, k, { satisId: s.id, no, cariId, teklifId, surecId, otomatik: otomatik && v.aracli });
    // dövizli caride aynı andaki ödeme satışın kuruyla düşer, kur farkı doğmaz
    let acikDoviz = d ? dovizeCevir(h.tahsilEdilecek, d.kur) : 0;
    const onay = await onayAlani(tx, k);
    for (const o of v.odemeler) {
      const dovizTutar = d && satisOdemesi({ tutar: o.tutar, kur: d.kur, satisKuru: d.kur, acikDoviz, acikTl: 0 }).dovizTutar;
      acikDoviz = para(acikDoviz - (dovizTutar ?? 0));
      const t = await tx.tahsilat.create({
        data: { belgeNo: await belgeNoAl(tx, "TAHSILAT"), cariId, satisId: s.id, tarih: s.tarih, yontem: o.yontem, tanimId: o.tanimId, tutar: dec(o.tutar), taksit: o.taksit, vade: o.vade, ...evrakAlanlari(o), aciklama: o.aciklama, kaydeden: k.adSoyad, ...onay, ...(d && dovizTutar !== null ? { doviz: d.birim, kur: dec(d.kur), dovizTutar: dec(dovizTutar) } : {}) },
      });
      await tx.cariHareket.create({ data: { cariId, tarih: t.tarih, alacak: dec(o.tutar), aciklama: `Tahsilat (satış ${no})`, satisId: s.id, tahsilatId: t.id, ...dovizAlani(d, { alacak: o.tutar, dovizAlacak: dovizTutar ?? undefined }) } });
      await tahsilatHesabaYaz(tx, t, o.hesapId, k.adSoyad, `Tahsilat, satış ${no}`);
    }
    if (mahsup && Math.abs((await mahsupEt(tx, k, cariId, { satisId: s.id, enCok: mahsup })) - mahsup) > 0.005) throw new SatisHatasi("Müşterinin alacağı bu sırada değişti; müşteriyi yeniden seçip kaydedin.");
    if (fisli) {
      const engel = await satisFislendi(tx, s.id, { tarih: gunu, sinir });
      if (engel) throw new FisHatasi(engel);
    }
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SATIS", tablo: "Satis", kayitId: String(s.id), detay: { formNo: s.formNo, tutar: h.genelToplam, ...(d ? { doviz: d.birim, kur: d.kur } : {}), ...(fisli ? { fis: true } : {}), ...(islem.gecmis ? { tarih: gunTr(islem.tarih) } : {}), ...(asim ? { limitAsimi: asim } : {}), ...(araclar.size ? { sase: [...araclar.values()].map((a) => a.sase).join(", ") } : {}) } } });
    return s.id;
  });
}

async function satisGetir(k: OturumKullanici, id: number) {
  const s = await db.satis.findUnique({ where: { id }, include: { kalemler: true } });
  if (!s) throw new Error("Satış bulunamadı.");
  if (kendiDisi(k, s.saticiId)) throw new Error("Bu satış üzerinde yetkiniz yok.");
  return s;
}

export async function satisIptal(id: number, _: SatisDurum, form: FormData): Promise<SatisDurum> {
  const k = await yetkiIste("satis.iptal");
  const neden = String(form.get("neden") ?? "").trim();
  if (!neden) return { genel: "İptal nedeni yazılmalı." };
  const s = await satisGetir(k, id);
  if (s.durum !== "KAYITLI") return { genel: "Yalnızca kayıtlı (faturası kesilmemiş) satış iptal edilebilir. Faturalı satış için iade yapılır." };
  const engel = await db.$transaction(async (tx): Promise<string | null> => {
    // kilit altında yeniden bakılır: bu sırada fatura kesiliyor olabilir
    const son = await satisKilitle(tx, id);
    if (son.gonderimSuruyor) return GONDERIM_SURUYOR;
    if (son.durum !== "KAYITLI") return "Satışın durumu bu sırada değişti; sayfayı yenileyin.";
    if (await tx.iade.count({ where: { satisId: id, iptalZamani: null } })) return "İade alınmış satış iptal edilemez.";
    const irsaliyeEngeli = await satisIptalEngeli(tx, id);
    if (irsaliyeEngeli) return irsaliyeEngeli;
    // ciro edilmiş çek / senet artık bizde değildir; kilit, bu sırada ciro edilmesini de önler
    const evraklar = await tx.$queryRaw<{ ciro: boolean }[]>`SELECT "ciroTarihi" IS NOT NULL AS ciro FROM "Tahsilat" WHERE "satisId" = ${id} AND "servisId" IS NULL AND "iptalZamani" IS NULL FOR UPDATE`;
    if (evraklar.some((x) => x.ciro)) return "Bu satışta alınan çek ya da senet ciro edilmiş; önce Çek ve senet ekranından ciroyu iptal edin.";
    await kaporayiSatistanAyir(tx, id); // servis kaporası geri verilmez, servis kaydında bekler
    await tx.satis.update({ where: { id }, data: { durum: "IPTAL", iptalNedeni: neden, iptalEden: k.adSoyad, iptalZamani: new Date() } });
    const aracIdler = s.kalemler.map((x) => x.aracId).filter((x): x is number => x !== null);
    await tx.arac.updateMany({ where: { id: { in: aracIdler }, durum: "REZERVE" }, data: { durum: "STOKTA" } });
    await satisStoguGeriAl(tx, id, k.adSoyad);
    await satistanAyir(tx, k, id);
    // alınan ödemeler müşteriye döner: hesap hareketleri iptal edilir
    const tahsilatlar = await tx.tahsilat.findMany({ where: { satisId: id }, select: { id: true } });
    const iptalNedeni = `Satış ${s.belgeNo ?? s.formNo} iptali: ${neden}`;
    await tahsilatHareketleriniIptalEt(tx, tahsilatlar.map((x) => x.id), k.adSoyad, iptalNedeni);
    // tahsilatın kendisi de kapanır: senet ve çek portföyde, vade listesinde kalmaz
    await tx.tahsilat.updateMany({ where: { satisId: id, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni } });
    await tx.satisMahsubu.updateMany({ where: { satisId: id, iptalZamani: null }, data: { iptalZamani: new Date(), iptalEden: k.adSoyad } });
    // cari hareketleri silinmez; ters kayıtla kapatılır
    const hareketler = await tx.cariHareket.findMany({ where: { satisId: id } });
    // TL satışta tek satır; dövizlide her kur kendi satırıyla geri alınır
    for (const g of tersDovizGruplari(hareketler)) {
      await tx.cariHareket.create({ data: { cariId: s.cariId, tarih: new Date(), ...g, aciklama: `Satış ${s.belgeNo ?? s.formNo} iptali: ${neden}`, satisId: id } });
    }
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IPTAL", tablo: "Satis", kayitId: String(id), detay: { neden } } });
    // kapanmış süreç yeniden açılır: müşteriyle iş bitmemiştir
    if (s.surecId) await surecNotu(tx, s.surecId, k.adSoyad, `Satış ${s.belgeNo ?? s.formNo} iptal edildi: ${neden}`, { durum: "ACIK", kapanisNedeni: null, kapanisZamani: null });
    await servisTeslimiGeriAl(tx, id, k.adSoyad, neden);
    return null;
  });
  if (engel) return { genel: engel };
  revalidatePath("/servis", "layout");
  revalidatePath(`/satislar/${id}`);
  revalidatePath("/stok");
  revalidatePath("/irsaliye", "layout");
  revalidatePath("/tahsilat");
  revalidatePath("/kasa", "layout");
  revalidatePath("/banka", "layout");
  revalidatePath("/akis", "layout");
  return undefined;
}

/** Fatura başka yerde kesildiyse numarası elle işlenir. Programdan kesilen e-fatura: lib/efatura/gonder.ts */
export async function faturaIsle(id: number, _: SatisDurum, form: FormData): Promise<SatisDurum> {
  const k = await yetkiIste("satis.fatura");
  const faturaNo = String(form.get("faturaNo") ?? "").trim().toUpperCase();
  if (!faturaNo) return { genel: "Fatura numarası yazılmalı." };
  const kesim = islemTarihi(String(form.get("faturaTarihi") ?? ""));
  if ("hata" in kesim) return { genel: `Fatura tarihi: ${kesim.hata}` };
  const s = await satisGetir(k, id);
  if (s.durum !== "KAYITLI") return { genel: "Bu satış faturalanamaz." };
  const engel = await db.$transaction(async (tx): Promise<string | null> => {
    if ((await satisKilitle(tx, id)).gonderimSuruyor) return GONDERIM_SURUYOR;
    const ayni = await tx.satis.findFirst({ where: { faturaNo, firmaId: s.firmaId, id: { not: id } }, select: { belgeNo: true, formNo: true } });
    if (ayni) return `${faturaNo} numaralı fatura ${ayni.belgeNo ?? ayni.formNo} numaralı satışa işlenmiş. Numarayı kontrol edin.`;
    if (!(await satisFaturalandi(tx, id, { no: faturaNo, tarih: gun(gunTr(kesim.tarih)), kesenId: k.id }))) return "Bu satış faturalanamaz.";
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "FATURA", tablo: "Satis", kayitId: String(id), detay: { faturaNo } } });
    return null;
  });
  if (engel) return { genel: engel };
  revalidatePath("/satislar", "layout");
  revalidatePath("/akis", "layout");
  return undefined;
}

/** Borca kalan tutarın vadesi sonradan yazılır, değiştirilir ya da (boş bırakılırsa) kaldırılır */
export async function vadeKaydet(id: number, _: SatisDurum, form: FormData): Promise<SatisDurum> {
  const k = await yetkiIste("tahsilat.yonet");
  const s = await satisGetir(k, id);
  if (s.durum !== "KAYITLI" && s.durum !== "FATURALANDI") return { genel: "İptal ya da iade edilmiş satışın vadesi değişmez." };
  const v = vadeOku(String(form.get("vade") ?? ""), s.tarih);
  if ("hata" in v) return { hatalar: { vade: v.hata } };
  await db.$transaction([
    db.satis.update({ where: { id }, data: { vade: v.vade } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "VADE", tablo: "Satis", kayitId: String(id), detay: { onceki: s.vade, yeni: v.vade } } }),
  ]);
  revalidatePath("/tahsilat", "layout");
  return tamamla(form, `/satislar/${id}`, { mesaj: v.vade ? `Vade ${tarihYaz(v.vade)} olarak kaydedildi.` : "Vade kaldırıldı." });
}

const fisIsle = (k: OturumKullanici, s: { id: number; tarih: Date }, sinir: number | null, toplu: boolean) =>
  db.$transaction(async (tx) => {
    const tarih = await fisGunu(tx, s);
    const e = await satisFislendi(tx, s.id, { tarih, sinir });
    if (!e) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "FIS", tablo: "Satis", kayitId: String(s.id), detay: { tarih: tarih.toISOString().slice(0, 10), ...(toplu ? { toplu } : {}) } } });
    return e;
  });

/** Satış kartındaki "KDV'li fişi verildi" düğmesi */
export async function fisVerildi(id: number): Promise<{ hata?: string }> {
  const k = await yetkiIste("satis.fatura");
  const engel = await fisIsle(k, await satisGetir(k, id), await fisSiniri(), false);
  if (engel) return { hata: engel };
  belgeYenile();
  return {};
}

/** "Fatura kesilecekler" listesinde seçilen satışlar; fiş tarihi satışın ya da yazar kasadan alınan ödemenin günüdür. Uymayanlar atlanır ve nedeni yazılır. */
export async function topluFisIsle(_: SatisDurum, form: FormData): Promise<SatisDurum> {
  const k = await yetkiIste("satis.fatura");
  const idler = [...new Set(form.getAll("satis").map(Number))].filter(Number.isInteger).slice(0, 200);
  if (!idler.length) return { genel: "Önce listeden satış seçin." };
  const [satislar, sinir] = await Promise.all([db.satis.findMany({ where: { id: { in: idler }, ...yalnizKendi(k) }, select: { id: true, belgeNo: true, formNo: true, tarih: true } }), fisSiniri()]);
  const atlanan: string[] = [];
  for (const s of satislar) {
    const engel = await fisIsle(k, s, sinir, true);
    if (engel) atlanan.push(`${s.belgeNo ?? s.formNo}: ${engel}`);
  }
  belgeYenile();
  return { uyari: [`${satislar.length - atlanan.length} satışın fişi işlendi.`, ...(atlanan.length ? [`${atlanan.length} satış atlandı:`, ...atlanan] : [])].join("\n") };
}

export async function fisGeriAl(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("satis.fatura");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  const s = await satisGetir(k, id);
  const engel = await db.$transaction(async (tx) => {
    const e = await satisFisiGeriAl(tx, id);
    if (!e) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "FIS_GERI", tablo: "Satis", kayitId: String(id), detay: { fisTarihi: s.fisTarihi, neden: neden.trim() } } });
    return e;
  });
  if (engel) return { hata: engel };
  belgeYenile();
  return {};
}

export async function faturaGeriAl(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("satis.fatura");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  const s = await satisGetir(k, id);
  const engel = await db.$transaction(async (tx) => {
    const e = await satisFaturasiniGeriAl(tx, id);
    if (!e) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "FATURA_GERI", tablo: "Satis", kayitId: String(id), detay: { faturaNo: s.faturaNo, faturaTarihi: s.faturaTarihi, neden: neden.trim() } } });
    return e;
  });
  if (engel) return { hata: engel };
  belgeYenile();
  return {};
}

function belgeYenile() {
  revalidatePath("/satislar", "layout");
  revalidatePath("/akis", "layout");
}

export async function teslimKontrolKaydet(id: number, _: SatisDurum, form: FormData): Promise<SatisDurum> {
  const k = await yetkiIste("satis.teslim");
  // satışları göremeyen teslim personeli her araç satışının kontrol listesini doldurabilir
  if (yetkiVar(k, "satis.gor")) await satisGetir(k, id);
  else if (!(await db.satis.count({ where: { id, tur: "ARAC" } }))) return { genel: "Satış bulunamadı." };
  const maddeler = await db.kontrolMaddesi.findMany({ where: { aktif: true }, orderBy: { sira: "asc" } });
  const kontrolEden = String(form.get("kontrolEden") ?? "").trim().toLocaleUpperCase("tr-TR");
  if (!kontrolEden) return { genel: "Kontrol eden kişi yazılmalı." };
  const liste = maddeler.map((m) => ({ ad: m.ad, tamam: form.get(`madde_${m.id}`) === "on" }));
  await db.teslimKontrol.upsert({
    where: { satisId: id },
    create: { satisId: id, maddeler: liste, kontrolEden },
    update: { maddeler: liste, kontrolEden, tarih: new Date() },
  });
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "TESLIM_KONTROL", tablo: "Satis", kayitId: String(id), detay: { tamam: liste.filter((m) => m.tamam).length, madde: liste.length } } });
  revalidatePath(`/satislar/${id}`);
  return undefined;
}

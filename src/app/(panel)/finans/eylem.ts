"use server";
import { randomUUID } from "node:crypto";
import { Prisma, type FinansHesabi, type HesapTur, type ParaBirimi } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { paraYaz, tarih as tarihYaz } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { DovizHatasi, dovizAcik, dovizAlani, dovizSecimiOku, islemDovizi, odemeDovizi, tersDoviz, type IslemDovizi, cariKilitle } from "@/lib/doviz";
import { kapamaHazirla, kapamaSecimi, kapamaYaz } from "@/lib/faturaKapama";
import { yaziliFark } from "@/lib/denetim";
import { DuzeltmeHatasi, degismisUyarisi } from "@/lib/duzeltme";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { para, sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { mahsupDengele } from "@/lib/satis/mahsup";
import { PORTFOY, yontemleriBagla } from "@/lib/finans";
import { HESAP_TUR_AD, hesapUyar, hesapYolu, uymazMesaji } from "@/lib/hesapBolum";
import { masrafKdvOku } from "@/lib/masrafKdv";
import { MAAS_KATEGORI_UYARISI, elleGirilmeyenKategori } from "@/lib/personel";
import { belgeNoAl } from "@/lib/belgeSeri";
import { donemKilitle } from "@/lib/tekrar";
import { donemMi } from "@/lib/tekrarHesap";
import { tamamla, type Bitti } from "@/lib/pencere";

export type FinansDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; tamam?: string } | undefined;

const dec = (n: number) => new Prisma.Decimal(n);
const metin = (f: FormData, a: string) => String(f.get(a) ?? "").trim();
const TURLER: HesapTur[] = ["KASA", "BANKA", "POS", "KREDI_KARTI"];
const PARALAR: ParaBirimi[] = ["TRY", "EUR", "USD"];
const gun = (s: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00Z`) : null);

type HesapBilgisi = Pick<FinansHesabi, "ad" | "tur" | "paraBirimi" | "firmaId" | "banka" | "sube" | "hesapNo" | "iban" | "acilisBakiye" | "acilisTarihi" | "aciklama" | "aktif">;
const hesapYazisi = (h: HesapBilgisi, firmalar: Map<number, string>) => ({
  Ad: h.ad, Tür: HESAP_TUR_AD[h.tur], "Para birimi": h.paraBirimi === "TRY" ? "TL" : h.paraBirimi === "EUR" ? "Euro" : "Dolar", Firma: h.firmaId ? (firmalar.get(h.firmaId) ?? "") : "Ortak",
  Banka: h.banka ?? "", Şube: h.sube ?? "", "Hesap no": h.hesapNo ?? "", IBAN: h.iban ?? "", "Açılış bakiyesi": paraYaz(h.acilisBakiye, h.paraBirimi), "Açılış tarihi": tarihYaz(h.acilisTarihi), Not: h.aciklama ?? "", Durum: h.aktif ? "Aktif" : "Pasif",
});

/** Kasa, banka hesabı, POS ya da kredi kartı tanımı; id verilirse kayıtlı hesap düzeltilir */
export async function hesapKaydet(id: number | null, _: FinansDurum, f: FormData): Promise<FinansDurum> {
  const k = await yetkiIste(id ? "finans.duzelt" : "finans.islem");
  const h: Hatalar = {};
  const ad = metin(f, "ad");
  const tur = TURLER.find((x) => x === metin(f, "tur"));
  const paraBirimi = PARALAR.find((x) => x === metin(f, "paraBirimi")) ?? "TRY";
  const acilis = metin(f, "acilisBakiye") ? sayi(f.get("acilisBakiye")) : 0;
  const acilisTarihi = gun(metin(f, "acilisTarihi")) ?? new Date(bugunTr() + "T00:00:00Z");
  const iban = metin(f, "iban").replace(/\s/g, "").toUpperCase();
  const firmaId = Number(f.get("firmaId")) || null;
  if (!ad) h.ad = "Hesap adı yazılmalı.";
  if (!tur) h.tur = "Hesap türü seçilmeli.";
  if (acilis === null) h.acilisBakiye = "Açılış bakiyesi geçersiz.";
  if (iban && !/^TR\d{24}$/.test(iban) && !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) h.iban = "IBAN geçersiz (TR ile başlayan 26 karakter).";
  if (Object.keys(h).length) return { hatalar: h };
  const data = {
    ad, tur: tur!, paraBirimi, firmaId,
    banka: metin(f, "banka") || null, sube: metin(f, "sube") || null, hesapNo: metin(f, "hesapNo") || null, iban: iban || null,
    acilisBakiye: dec(acilis ?? 0), acilisTarihi, aciklama: metin(f, "aciklama") || null,
    aktif: !id || f.get("aktif") === "on",
  };
  let yeniId = id;
  let baglanan: string[] = [];
  try {
    if (id) {
      await db.$transaction(async (tx) => {
        // tam kilit: bu sırada yazılan hareket bekler, para birimi hareketli hesapta değişemez
        await tx.$queryRaw`SELECT 1 FROM "FinansHesabi" WHERE "id" = ${id} FOR UPDATE`;
        const eski = await tx.finansHesabi.findUnique({ where: { id } });
        if (!eski) throw new DuzeltmeHatasi("Hesap bulunamadı, sayfayı yenileyin.");
        const uyari = await degismisUyarisi(tx, f, eski, "FinansHesabi", id);
        if (uyari) throw new DuzeltmeHatasi(uyari);
        if (eski.paraBirimi !== paraBirimi && (await tx.hesapHareketi.count({ where: { hesapId: id } }))) throw new DuzeltmeHatasi("Hareketi olan hesabın para birimi değiştirilemez; yeni hesap açın, bunu pasif yapın.");
        const yeni = await tx.finansHesabi.update({ where: { id }, data });
        const firmalar = new Map((await tx.firma.findMany({ select: { id: true, unvan: true } })).map((x) => [x.id, x.unvan]));
        const fark = yaziliFark(hesapYazisi(eski, firmalar), hesapYazisi(yeni, firmalar));
        if (fark.degisen) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DUZELT", tablo: "FinansHesabi", kayitId: String(id), detay: fark } });
      });
    } else {
      const y = await db.$transaction(async (tx) => {
        const x = await tx.finansHesabi.create({ data });
        await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "EKLE", tablo: "FinansHesabi", kayitId: String(x.id) } });
        return { id: x.id, baglanan: await yontemleriBagla(tx, x) };
      });
      yeniId = y.id;
      baglanan = y.baglanan;
    }
  } catch (e) {
    if (e instanceof DuzeltmeHatasi) return { genel: e.message };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { hatalar: { ad: "Bu adla bir hesap var." } };
    throw e;
  }
  revalidatePath("/kasa", "layout");
  revalidatePath("/banka", "layout");
  const yol = hesapYolu({ id: yeniId!, tur: tur! });
  if (!id) return tamamla(f, yol, { mesaj: `${ad} açıldı.${baglanan.length ? ` ${baglanan.join(", ")} ödemeleri buraya işlenecek; Ayarlar → Finans'tan değiştirilebilir.` : ""}`, baglantilar: [{ ad: "Göster", href: yol }] });
  return f.get("pencere") === "1" ? { bitti: { mesaj: `${ad} düzeltildi.` } } : { tamam: "Kaydedildi." };
}

/**
 * Elle hareket: giriş (diğer gelir, cariden para), çıkış (masraf, tedarikçiye ödeme) ya da virman.
 * Cari seçilirse cari hesaba da yazılır: giriş cariyi alacaklandırır, çıkış borçlandırır.
 * Müşteriden satış tahsilatı için Tahsilat ekranı kullanılır (makbuz ve satış eşlemesi orada).
 */
export async function hareketKaydet(_: FinansDurum, f: FormData): Promise<FinansDurum> {
  const k = await yetkiIste("finans.islem");
  const h: Hatalar = {};
  const tur = metin(f, "tur");
  const hesapId = Number(f.get("hesapId"));
  const hedefId = Number(f.get("hedefId")) || null;
  const tutar = sayi(f.get("tutar"));
  const tarih = gun(metin(f, "tarih"));
  const kategoriId = Number(f.get("kategoriId")) || null;
  const cariId = Number(f.get("cariId")) || null;
  const tanimId = tur === "VIRMAN" ? null : Number(f.get("tanimId")) || null;
  const aciklama = metin(f, "aciklama") || null;
  const belgeNo = metin(f, "belgeNo") || null;
  const tekrarId = Number(f.get("tekrarId")) || null, tekrarDonem = metin(f, "tekrarDonem");
  if (tekrarId && (tur !== "CIKIS" || !donemMi(tekrarDonem))) return { genel: "Ödenen dönem geçersiz; pencereyi kapatıp yeniden açın." };
  if (!["GIRIS", "CIKIS", "VIRMAN"].includes(tur)) h.tur = "İşlem türü seçilmeli.";
  if (!tutar || tutar <= 0) h.tutar = "Tutar sıfırdan büyük olmalı.";
  if (!tarih) h.tarih = "Tarih geçersiz.";
  else if (tarih.getTime() > Date.parse(bugunTr())) h.tarih = "İleri tarihli hareket girilemez.";
  const hesap = await db.finansHesabi.findFirst({ where: { id: hesapId, aktif: true } });
  if (!hesap) h.hesapId = "Hesap seçilmeli.";
  let hedefTutar: number | null = null; // döviz bozdurma / alma: giren hesabın para birimiyle
  if (tur === "VIRMAN") {
    const hedef = hedefId ? await db.finansHesabi.findFirst({ where: { id: hedefId, aktif: true } }) : null;
    if (!hedef || hedefId === hesapId) h.hedefId = "Paranın gideceği farklı bir hesap seçilmeli.";
    else if (hesap && hedef.paraBirimi !== hesap.paraBirimi) {
      if (!(await dovizAcik())) h.hedefId = "Farklı para birimli hesaplar arasında virman henüz yapılamaz.";
      else {
        hedefTutar = sayi(f.get("hedefTutar"));
        if (!hedefTutar || hedefTutar <= 0) h.hedefTutar = `Giren hesaba geçen tutarı (${hedef.paraBirimi === "TRY" ? "₺" : hedef.paraBirimi === "EUR" ? "€" : "$"}) yazın.`;
      }
    }
  } else if (!kategoriId && !cariId) h.kategoriId = "Kategori ya da cari seçilmeli.";
  if (kategoriId && !(await db.finansKategori.findFirst({ where: { id: kategoriId, tur: tur === "GIRIS" ? "GELIR" : "GIDER" } }))) h.kategoriId = "Kategori bu işleme uymuyor.";
  const tanim = tanimId ? await db.odemeTanimi.findFirst({ where: { id: tanimId, aktif: true, tur: { notIn: PORTFOY } } }) : null;
  if (tanimId && !tanim) h.tanimId = "Bu ödeme yöntemi kullanılamıyor, yeniden seçin.";
  else if (tanim && hesap && !hesapUyar(tanim.tur, hesap.tur, true)) h.hesapId = uymazMesaji({ ad: tanim.ad, yontem: tanim.tur }, hesap.ad);
  if (tur === "CIKIS" && kategoriId && !h.kategoriId && (await elleGirilmeyenKategori()) === kategoriId) h.kategoriId = MAAS_KATEGORI_UYARISI;
  // POS'tan bankaya geçişte kesilen: çıkan tutarın içindedir, çıkan hesaptan ayrı masraf olarak yazılır
  const komisyon = tur === "VIRMAN" && metin(f, "komisyon") ? sayi(f.get("komisyon")) : 0, komisyonKategori = Number(f.get("komisyonKategori")) || null;
  if (komisyon === null || komisyon < 0 || (tutar && komisyon >= tutar)) h.komisyon = "Kesinti, çıkan tutardan küçük olmalı.";
  else if (komisyon && hedefTutar) h.komisyon = "Farklı para birimli hesaplar arasında kesinti ayrı masraf olarak girilir.";
  else if (komisyon && !(await db.finansKategori.findFirst({ where: { id: komisyonKategori ?? 0, tur: "GIDER", aktif: true } }))) h.komisyonKategori = "Kesintinin kategorisi seçilmeli.";
  const cari = cariId ? await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR }, select: { id: true, unvan: true } }) : null;
  if (cariId && !cari) h.cariId = "Cari bulunamadı.";
  let d: IslemDovizi | null = null;
  if (cari && hesap && tarih) {
    try {
      d = await islemDovizi(db, k, dovizSecimiOku(f), cari.id, tarih);
    } catch (e) {
      if (!(e instanceof DovizHatasi)) throw e;
      return { genel: e.message };
    }
    if (hesap.paraBirimi !== "TRY" && hesap.paraBirimi !== d?.birim) h.hesapId = d ? "Bu carinin dövizi hesabın para biriminden farklı." : "Cari hesap TL tutuluyor; cariye ödeme ve cariden giriş için TL hesap seçin.";
  }
  // masrafın KDV'si isteğe bağlı; alanlar yalnız çıkışta ve kategori seçiliyken görünür
  const kdvOku = tur === "CIKIS" && kategoriId && tutar && tutar > 0 ? masrafKdvOku(tutar, metin(f, "kdvOrani"), metin(f, "kdvTutar")) : null;
  const kdv = kdvOku && "hata" in kdvOku ? null : kdvOku;
  if (kdvOku && "hata" in kdvOku) h.kdvTutar = kdvOku.hata;
  else if (kdv && hesap && hesap.paraBirimi !== "TRY") h.kdvTutar = "KDV yalnız TL hesaptan yapılan masrafta yazılır.";
  if (Object.keys(h).length) return { hatalar: h };

  const t = tarih!.toISOString().slice(0, 10) === bugunTr() ? new Date() : new Date(tarih!.getTime() + 12 * 3_600_000);
  const hareketId = await db.$transaction(async (tx) => {
    // aynı dönem iki kez ödenmesin
    const engel = tekrarId ? await donemKilitle(tx, tekrarId, tekrarDonem) : null;
    if (engel) return engel;
    let plan: { anahtar: string; tutar: number }[] = [];
    if (cari && tur === "CIKIS") {
      await cariKilitle(tx, cari.id);
      const r = await kapamaHazirla(tx, { cariId: cari.id, tutar: d ? 0 : tutar!, secim: d ? [] : kapamaSecimi(f), kategorili: !!kategoriId });
      if ("hata" in r) return r.hata;
      plan = r.plan;
    }
    let hareketId: number | null = null;
    if (tur === "VIRMAN") {
      const virmanNo = randomUUID();
      const ortak = { tarih: t, aciklama: aciklama ?? "Virman", belgeNo, virmanNo, kaynak: "VIRMAN" as const, kaydeden: k.adSoyad };
      hareketId = (await tx.hesapHareketi.create({ data: { ...ortak, hesapId, cikis: dec(para(tutar! - (komisyon ?? 0))) } })).id;
      await tx.hesapHareketi.create({ data: { ...ortak, hesapId: hedefId!, giris: dec(hedefTutar ?? para(tutar! - (komisyon ?? 0))) } });
      if (komisyon) await tx.hesapHareketi.create({ data: { hesapId, tarih: t, cikis: dec(komisyon), aciklama: `${hesap!.ad} kesintisi${aciklama ? `: ${aciklama}` : ""}`, belgeNo, kategoriId: komisyonKategori, masrafVirmanNo: virmanNo, kaynak: "MANUEL", kaydeden: k.adSoyad } });
    } else {
      const x = await tx.hesapHareketi.create({ data: { belgeSeriNo: cari && tur === "CIKIS" ? await belgeNoAl(tx, "TEDIYE") : null, hesapId, tarih: t, [tur === "GIRIS" ? "giris" : "cikis"]: dec(tutar!), aciklama, belgeNo, kategoriId, kdvOrani: kdv && dec(kdv.kdvOrani), kdvTutar: kdv && dec(kdv.kdvTutar), tanimId, cariId, kaynak: "MANUEL", kaydeden: k.adSoyad, ...(tekrarId ? { tekrarlayanId: tekrarId, tekrarDonem } : {}) } });
      hareketId = x.id;
      if (cari) {
        // dövizli hesaptan ödemede döviz aynen, TL karşılığı kurla; TL hesaptan ödemede tersi
        const dovizli = d && hesap!.paraBirimi !== "TRY";
        const tl = dovizli ? para(tutar! * d!.kur) : tutar!;
        const doviz = d ? (dovizli ? tutar! : await odemeDovizi(tx, cari.id, d, tutar!, tur === "GIRIS" ? -1 : 1)) : 0;
        await tx.cariHareket.create({
          data: { cariId: cari.id, tarih: t, [tur === "GIRIS" ? "alacak" : "borc"]: dec(tl), ...dovizAlani(d, tur === "GIRIS" ? { dovizAlacak: doviz } : { dovizBorc: doviz }), aciklama: `${tur === "GIRIS" ? "Hesaba giriş" : "Hesaptan ödeme"} (${hesap!.ad})${aciklama ? `: ${aciklama}` : ""}`, hesapHareketiId: x.id },
        });
        await kapamaYaz(tx, { hesapHareketiId: x.id }, plan);
        if (tur === "CIKIS") await mahsupDengele(tx, k, cari.id, tl);
      }
    }
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: `HESAP_${tur}`, tablo: "HesapHareketi", kayitId: String(hareketId), detay: { hesapId, tutar, hedefId, cariId, kategoriId, ...(d ? { doviz: d.birim, kur: d.kur } : {}), ...(hedefTutar ? { hedefTutar } : {}), ...(komisyon ? { komisyon } : {}), ...(kdv ? { kdv: kdv.kdvTutar } : {}) } } });
    return hareketId;
  });
  if (typeof hareketId === "string") return { genel: hareketId };
  if (tekrarId) revalidatePath("/finans/tekrar", "layout");
  revalidatePath("/kasa", "layout");
  revalidatePath("/banka", "layout");
  if (cari) revalidatePath(`/musteriler/${cari.id}`);
  return tamamla(f, `${hesapYolu(hesap!)}?kayit=1`, {
    mesaj: komisyon ? `${paraYaz(para(tutar! - komisyon), hesap!.paraBirimi)} karşı hesaba geçti, ${paraYaz(komisyon, hesap!.paraBirimi)} kesinti masraf yazıldı.` : `${tur === "VIRMAN" ? "Virman" : cari ? cari.unvan : tur === "GIRIS" ? "Giriş" : "Çıkış"}: ${paraYaz(tutar, hesap!.paraBirimi)} kaydedildi.`,
    baglantilar: tur === "VIRMAN" ? [{ ad: "Fişi yazdır", href: `/yazdir/virman?id=${hareketId}`, yeniSekme: true }] : cari && tur === "CIKIS" ? [{ ad: "Makbuzu yazdır", href: `/yazdir/tediye?id=${hareketId}`, yeniSekme: true }] : [{ ad: "Hesap dökümü", href: hesapYolu(hesap!) }],
  });
}

/**
 * Elle girilen hareket ve virman iptal edilir (silinmez); virmanın iki bacağı ve kesintisi birlikte, cariye bağlıysa ters kayıt atılır.
 * Tahsilat ve iade ödemesinden gelen hareketler kendi ekranlarından iptal edilir.
 */
export async function hareketIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("finans.islem");
  neden = neden.trim();
  if (!neden) return { hata: "İptal nedeni yazılmalı." };
  const x = await db.hesapHareketi.findUnique({ where: { id }, include: { cariHareket: true, hesap: { select: { ad: true } } } });
  if (!x || x.iptalZamani) return { hata: "Hareket bulunamadı ya da zaten iptal edilmiş." };
  if (x.kaynak === "CEK_SENET") return { hata: "Bu hareket verilen çek ya da senedin ödemesi; Çek ve senet ekranından geri alın." };
  if (x.kaynak === "PERSONEL") return { hata: "Bu hareket maaş ya da avans ödemesi; Personel bölümünden, kişinin kartından iptal edin." };
  if (x.kaynak === "TAHSILAT" || x.kaynak === "GERI_ODEME") return { hata: "Bu hareket tahsilattan ya da iade ödemesinden geliyor; o kayıttan iptal edin." };
  const veri = { iptalZamani: new Date(), iptalEden: k.adSoyad, iptalNedeni: neden };
  const iptal = await db.$transaction(async (tx) => {
    const g = await tx.hesapHareketi.updateMany({ where: x.virmanNo ? { OR: [{ virmanNo: x.virmanNo }, { masrafVirmanNo: x.virmanNo }], iptalZamani: null } : { id, iptalZamani: null }, data: veri });
    if (!g.count) return false; // aynı anda iptal edilmiş; cariye ikinci ters kayıt atılmaz
    if (x.cariHareket) {
      const c = x.cariHareket;
      await tx.cariHareket.create({ data: { cariId: c.cariId, tarih: new Date(), borc: c.alacak, alacak: c.borc, ...tersDoviz(c), aciklama: `İptal (${x.hesap.ad}): ${neden}` } });
      await mahsupDengele(tx, k, c.cariId, Number(c.alacak));
    }
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "IPTAL", tablo: "HesapHareketi", kayitId: String(id), detay: { neden } } });
    return true;
  });
  if (!iptal) return { hata: "Hareket bulunamadı ya da zaten iptal edilmiş." };
  revalidatePath("/kasa", "layout");
  revalidatePath("/banka", "layout");
  if (x.cariHareket) revalidatePath(`/musteriler/${x.cariHareket.cariId}`);
  if (x.tekrarlayanId) revalidatePath("/finans/tekrar", "layout");
  return {};
}

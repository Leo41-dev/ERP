"use server";
import { Prisma, type ServisDurum } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { odemeSatirlari } from "@/lib/dogrulama/satis";
import { servisIslemDogrula, servisKabulDogrula, servisKalemDogrula } from "@/lib/dogrulama/servis";
import { odemeYontemleri, tahsilatHesabaYaz } from "@/lib/finans";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { tarih as tarihYaz } from "@/lib/bicim";
import { vadeOku } from "@/lib/satis/vade";
import { fisEngeli, fisSecimi } from "@/lib/satis/belge";
import { fisSiniri, satisFislendi } from "@/lib/satis/fatura";
import { kalemHesapla, odemeFarki } from "@/lib/satis/hesap";
import { servisKalemStokGeriAl, servisKilitle } from "@/lib/servis";
import { ACIK_DURUMLAR, SERVIS_DURUM_AD, gecilebilir, servisToplam } from "@/lib/servisHesap";
import { stokHareketYaz } from "@/lib/stok";
import { URUN_VERGILERI, ekVergi } from "@/lib/urunVergi";
import { belgeNoAl } from "@/lib/belgeSeri";
import { tamamla, type Bitti } from "@/lib/pencere";
import { smsAyarlari } from "@/lib/sms/ayar";
import { smsElleSirala, smsSirala } from "@/lib/sms/kuyruk";
import { SMS_OLAYLARI } from "@/lib/sms/metin";
import { smsUyandir } from "@/lib/sms/zamanla";

export type ServisDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; tamam?: string; uyari?: string; onayIste?: boolean } | undefined;

const dec = (n: number) => new Prisma.Decimal(n);

const yenile = (id: number) => {
  revalidatePath("/servis");
  revalidatePath(`/servis/${id}`);
};

/** İşlem içinde kaydı kilitleyip açık olduğunu denetler; teslim edilmiş ya da iptal edilmiş kayıt değişmez. */
async function acikKayit(tx: Prisma.TransactionClient, id: number) {
  const s = await servisKilitle(tx, id);
  if (!s) return { hata: "Servis kaydı bulunamadı." } as const;
  if (!ACIK_DURUMLAR.includes(s.durum)) return { hata: `Kayıt ${SERVIS_DURUM_AD[s.durum].toLocaleLowerCase("tr-TR")}, değiştirilemez.` } as const;
  return { s } as const;
}

/** Servis kabulü: müşteri (gerekirse yeni cari), cihaz, şikâyet. Seri no kendi sattığımız bir araca aitse ona bağlanır. */
export async function servisKabulKaydet(_: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  if (!yetkiVar(k, "servis.ucret")) f.delete("tahminiTutar");
  const { veri: v, hatalar } = servisKabulDogrula(f);
  if (Object.keys(hatalar).length) return { hatalar };
  if (v.cariId && !(await db.cari.findUnique({ where: { id: v.cariId }, select: { id: true } }))) return { genel: "Seçilen müşteri bulunamadı." };

  const smsAyar = await smsAyarlari();
  const { id, sms } = await db.$transaction(async (tx) => {
    let cariId = v.cariId;
    if (!cariId && v.yeniMusteri) {
      const m = v.yeniMusteri;
      // aynı kimlik ya da telefonla kayıtlı müşteri varsa yenisi açılmaz
      const var_ = m.kimlikNo
        ? await tx.cari.findFirst({ where: m.kimlikNo.length === 11 ? { tckn: m.kimlikNo } : { vkn: m.kimlikNo } })
        : m.telefon ? await tx.cari.findFirst({ where: { telefon: m.telefon }, orderBy: { id: "asc" } }) : null;
      cariId = var_?.id ?? (await tx.cari.create({
        data: { unvan: m.unvan, telefon: m.telefon, tip: m.kimlikNo.length === 10 ? "KURUMSAL" : "BIREYSEL", ...(m.kimlikNo.length === 11 ? { tckn: m.kimlikNo } : m.kimlikNo ? { vkn: m.kimlikNo } : {}) },
      })).id;
    }
    let aracId = v.aracId;
    if (!aracId && v.seriNo) aracId = (await tx.arac.findUnique({ where: { sase: v.seriNo }, select: { id: true } }))?.id ?? null;
    const firmaId = v.firmaId ?? (await tx.firma.findFirst({ where: { varsayilan: true, aktif: true }, select: { id: true } }))?.id ?? null;
    const s = await tx.servisKaydi.create({
      data: { belgeNo: await belgeNoAl(tx, "SERVIS"),
        firmaId, cariId: cariId!, aracId, cihaz: v.cihaz, marka: v.marka, model: v.model, seriNo: v.seriNo, plaka: v.plaka, sayac: v.sayac, sayacBirim: v.sayacBirim,
        sikayet: v.sikayet, teslimAlinanlar: v.teslimAlinanlar, gorselDurum: v.gorselDurum, garanti: v.garanti,
        tahminiTutar: v.tahminiTutar === null ? null : dec(v.tahminiTutar), sozTarihi: v.sozTarihi, teknisyenId: v.teknisyenId, kabulEden: k.adSoyad,
        gecmis: { create: { durum: "KABUL", aciklama: "Servis kabulü", kullanici: k.adSoyad } },
      },
    });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_KABUL", tablo: "ServisKaydi", kayitId: String(s.id), detay: { servisNo: s.servisNo } } });
    return { id: s.id, sms: await smsSirala(tx, s.id, "KABUL", k.adSoyad, smsAyar) };
  });
  revalidatePath("/servis");
  return tamamla(f, `/servis/${id}?kabul=1`, {
    mesaj: `Servis kaydı açıldı. Kabul fişini müşteriye imzalatın.${sms ? ` ${sms}` : ""}`,
    baglantilar: [{ ad: "Kabul fişini yazdır", href: `/yazdir/servis/${id}`, yeniSekme: true }, { ad: "Kaydı aç", href: `/servis/${id}` }],
  });
}

export async function servisDurumDegistir(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const yeni = String(f.get("durum") ?? "") as ServisDurum;
  const aciklama = String(f.get("aciklama") ?? "").trim() || null;
  const smsAyar = await smsAyarlari();
  let sms: string | null = null;
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    if (!gecilebilir(r.s.durum).includes(yeni)) return "Bu duruma geçilemez.";
    await tx.servisKaydi.update({ where: { id }, data: { durum: yeni, ...(yeni === "HAZIR" ? { hazirTarihi: new Date() } : {}) } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: yeni, aciklama, kullanici: k.adSoyad } });
    sms = await smsSirala(tx, id, yeni, k.adSoyad, smsAyar);
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: `Durum: ${SERVIS_DURUM_AD[yeni]}${sms ? `. ${sms}` : ""}` };
}

/** Müşteriye bildirimi elle (yeniden) gönderir */
export async function servisSmsGonder(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const olay = SMS_OLAYLARI.find((o) => o === f.get("olay"));
  const serbest = String(f.get("metin") ?? "").trim();
  if (!olay && !serbest) return { genel: "Mesaj boş." };
  const ayar = await smsAyarlari();
  const hata = await db.$transaction(async (tx) => {
    const s = await servisKilitle(tx, id);
    if (!s) return "Servis kaydı bulunamadı.";
    const h = await smsElleSirala(tx, id, s.durum, olay ? { olay } : { serbest, taslak: String(f.get("taslak") ?? "").trim() || null }, k.adSoyad, ayar);
    if (!h) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_SMS", tablo: "ServisKaydi", kayitId: String(id), detay: { mesaj: olay ?? "DIGER" } } });
    return h;
  });
  if (hata) return { genel: hata };
  await smsUyandir();
  yenile(id);
  return { tamam: "Gönderime alındı." };
}

/** Henüz gitmemiş mesajdan vazgeçer */
export async function servisSmsVazgec(id: number, mesajId: number) {
  const k = await yetkiIste("servis.islem");
  await db.smsMesaji.updateMany({ where: { id: mesajId, servisId: id, durum: "BEKLIYOR" }, data: { durum: "IPTAL", aciklama: `${k.adSoyad} vazgeçti.` } });
  yenile(id);
}

export async function servisIslemKaydet(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const { veri: v, hatalar } = servisIslemDogrula(f);
  if (Object.keys(hatalar).length) return { hatalar };
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    await tx.servisKaydi.update({
      where: { id },
      // ücreti göremeyen kullanıcının kaydı tahmini tutarı silmez
      data: { ...v, tahminiTutar: !yetkiVar(k, "servis.ucret") ? undefined : v.tahminiTutar === null ? null : dec(v.tahminiTutar) },
    });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: "Kaydedildi." };
}

/** Müşteri onayı (telefon, yazılı, WhatsApp). Onay bekleyen kayıt onarıma geçer. */
export async function servisOnayKaydet(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const not = String(f.get("onayNotu") ?? "").trim();
  if (!not) return { hatalar: { onayNotu: "Onayın nasıl alındığını yazın (ör. telefonla, 2.400 TL'ye onay verdi)." } };
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const durum: ServisDurum = r.s.durum === "ONAY_BEKLIYOR" ? "ONARIMDA" : r.s.durum;
    await tx.servisKaydi.update({ where: { id }, data: { onayZamani: new Date(), onayNotu: not, durum } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum, aciklama: `Müşteri onayı: ${not}`, kullanici: k.adSoyad } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: "Onay kaydedildi." };
}

/**
 * Parça ya da işçilik ekler. Stok kartlı ve hizmet olmayan ürün o anda stoktan düşer.
 * Stok yetmiyorsa yalnızca yönetici onaylayarak eksiye düşürebilir (satış ekranındaki kural).
 */
export async function servisKalemEkle(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.islem");
  const ucret = yetkiVar(k, "servis.ucret");
  if (!ucret) for (const x of ["birimFiyat", "kdvOrani"]) f.delete(x);
  const { veri: v, hatalar } = servisKalemDogrula(f);
  if (Object.keys(hatalar).length) return { hatalar };
  const urun = v.urunId ? await db.urun.findUnique({ where: { id: v.urunId }, select: { id: true, ad: true, tur: true, miktar: true, birim: true, aktif: true, satisFiyati: true, kdvOrani: true } }) : null;
  if (v.urunId && !urun) return { genel: "Seçilen ürün bulunamadı." };
  // fiyatı göremeyen teknisyende fiyat stok kartından gelir; kartsız satır fiyatsız kalır, ücret yetkilisi tamamlar
  if (!ucret && urun) { v.birimFiyat = Number(urun.satisFiyati ?? 0); v.kdvOrani = Number(urun.kdvOrani); }
  const stoklu = urun && urun.tur !== "HIZMET" && urun.tur !== "ARAC";
  if (stoklu && Number(urun.miktar) < v.miktar) {
    const mesaj = `${urun.ad}: stokta ${Number(urun.miktar).toLocaleString("tr-TR")} ${urun.birim}, istenen ${v.miktar.toLocaleString("tr-TR")}.`;
    if (!yetkiVar(k, "stok.eksi")) return { genel: `Stok yetersiz. ${mesaj} Önce stok girişi yapılmalı ya da eksi stok onayı olan biri eklemeli.` };
    if (f.get("eksiOnay") !== "1") return { uyari: `Stok yetersiz. ${mesaj} Onaylarsanız eksi stoğa düşer; tekrar Ekle'ye basın.`, onayIste: true };
  }
  const tutar = Math.round(v.miktar * v.birimFiyat * 100) / 100;
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const kalem = await tx.servisKalemi.create({
      data: { servisId: id, urunId: urun?.id ?? null, aciklama: v.aciklama, miktar: dec(v.miktar), birimFiyat: dec(v.birimFiyat), kdvOrani: dec(v.kdvOrani), garanti: v.garanti, tutar: dec(tutar), ekleyen: k.adSoyad },
    });
    if (stoklu) await stokHareketYaz(tx, { urunId: urun.id, tur: "SERVIS", miktar: -v.miktar, servisId: id, servisKalemiId: kalem.id, aciklama: `Servis ${r.s.belgeNo ?? r.s.servisNo}`, kaydeden: k.adSoyad });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: `${v.aciklama} eklendi.` };
}

export async function servisKalemSil(id: number, kalemId: number) {
  const k = await yetkiIste("servis.islem");
  await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return;
    const kalem = await tx.servisKalemi.findFirst({ where: { id: kalemId, servisId: id } });
    if (!kalem) return;
    await servisKalemStokGeriAl(tx, id, kalemId, k.adSoyad, `Servis ${r.s.belgeNo ?? r.s.servisNo} parça çıkarıldı`);
    await tx.servisKalemi.delete({ where: { id: kalemId } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_KALEM_SIL", tablo: "ServisKalemi", kayitId: String(kalemId), detay: { servisId: id, aciklama: kalem.aciklama, miktar: Number(kalem.miktar), tutar: Number(kalem.tutar) } } });
  });
  yenile(id);
}

/**
 * Teslim: ücretli kalemlerden SERVIS türünde satış oluşur (cariye borç), girilen ödemeler tahsil edilir
 * ve hesaba işlenir. Parçalar zaten kalem eklenirken stoktan düşmüştür; satış ayrıca stok hareketi yazmaz.
 * Tamamı garantili ya da ücretsiz işlemde satış oluşmaz.
 */
export async function servisTeslimEt(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.teslim");
  const teslimAlan = String(f.get("teslimAlan") ?? "").replace(/\s+/g, " ").trim().toLocaleUpperCase("tr-TR");
  const h: Hatalar = {};
  if (!teslimAlan) h.teslimAlan = "Teslim alan kişinin adı yazılmalı.";
  const odemeler = odemeSatirlari(f, h, await odemeYontemleri());
  const vade = vadeOku(String(f.get("vade") ?? ""), new Date());
  if ("hata" in vade) h.vade = vade.hata;
  if (Object.keys(h).length || "hata" in vade) return { hatalar: h };

  const kayit = await db.servisKaydi.findUniqueOrThrow({
    where: { id },
    include: { kalemler: { orderBy: { id: "asc" }, include: { urun: { select: { otvOrani: true, ...URUN_VERGILERI } } } } },
  });
  if (!ACIK_DURUMLAR.includes(kayit.durum)) return { genel: `Kayıt ${SERVIS_DURUM_AD[kayit.durum].toLocaleLowerCase("tr-TR")}, değiştirilemez.` };
  const ucretli = kayit.kalemler.filter((x) => !x.garanti && Number(x.birimFiyat) > 0);
  const hesap = ucretli.length
    ? kalemHesapla(ucretli.map((x) => ({
        aciklama: x.aciklama, miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), kdvOrani: Number(x.kdvOrani), urunId: x.urunId,
        otvOrani: Number(x.urun?.otvOrani ?? 0), ekler: (x.urun?.vergiler ?? []).filter((y) => y.vergi.aktif).map(ekVergi),
      })))
    : null;
  const tahsilEdilecek = hesap?.tahsilEdilecek ?? 0;
  if (!hesap && odemeler.length) return { genel: "Ücretli kalem yok; ödeme alınamaz." };
  const { fark } = odemeFarki(tahsilEdilecek, odemeler);
  if (hesap && fark < -0.009) return { genel: `Ödemeler tutardan ${Math.abs(fark).toLocaleString("tr-TR")} ₺ fazla.` };
  if (hesap && fark > 0.009 && f.get("acikOnay") !== "1") {
    return { uyari: `${fark.toLocaleString("tr-TR", { minimumFractionDigits: 2 })} ₺ tahsil edilmeden müşterinin hesabına (açık) yazılacak${vade.vade ? `, vade ${tarihYaz(vade.vade)}` : ""}. Onaylıyorsanız "Onaylıyorum, teslim et" düğmesine basın.`, onayIste: true };
  }

  const fisli = !!hesap && fisSecimi(f);
  const sinir = await fisSiniri();
  if (fisli) {
    const engel = fisEngeli({ aracli: false, vkn: (await db.cari.findUniqueOrThrow({ where: { id: kayit.cariId }, select: { vkn: true } })).vkn, tutar: hesap!.genelToplam, sinir });
    if (engel) return { genel: `Teslim kaydedilmedi: fatura şart. ${engel} Sayfayı yenileyip yeniden deneyin.` };
  }

  const smsAyar = await smsAyarlari();
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    // tutar bu listeden hesaplandı; pencere açıkken parça eklenmiş ya da silinmişse eksik satış kesilmesin
    const guncel = await tx.servisKalemi.findMany({ where: { servisId: id }, orderBy: { id: "asc" }, select: { id: true } });
    if (guncel.map((x) => x.id).join() !== kayit.kalemler.map((x) => x.id).join()) return "Parça listesi bu sırada değişti. Sayfayı yenileyip yeniden deneyin.";
    let satisId: number | null = null;
    if (hesap) {
      const s = await tx.satis.create({
        data: { belgeNo: await belgeNoAl(tx, "SATIS"),
          tur: "SERVIS", firmaId: kayit.firmaId, cariId: kayit.cariId, saticiId: k.id, tarih: new Date(), vade: fark > 0.009 ? vade.vade : null, durum: "KAYITLI",
          araToplam: dec(hesap.matrah), otvToplam: dec(hesap.otv), kdvToplam: dec(hesap.kdv), ekVergiToplam: dec(hesap.ekVergi), kesintiToplam: dec(hesap.kesinti), genelToplam: dec(hesap.genelToplam),
          teslimTarihi: new Date(), not: `Servis ${kayit.belgeNo ?? kayit.servisNo}`,
          kalemler: {
            create: hesap.satirlar.map((x) => ({
              urunId: x.urunId ?? null, aciklama: x.aciklama, miktar: dec(x.miktar), birimFiyat: dec(x.birimMatrah), otvOrani: dec(x.otvOrani), kdvOrani: dec(x.kdvOrani), tutar: dec(x.tutar),
              vergiler: { create: x.vergiler.map((y) => ({ vergiId: y.vergiId ?? null, ad: y.ad, kod: y.kod ?? null, hesap: y.hesap, deger: dec(y.deger), kdvMatrahina: y.kdvMatrahina, kesinti: y.kesinti || y.hesap === "KDV_TEVKIFAT", tutar: dec(y.tutar) })) },
            })),
          },
        },
      });
      satisId = s.id;
      await tx.cariHareket.create({ data: { cariId: kayit.cariId, tarih: s.tarih, borc: dec(hesap.tahsilEdilecek), aciklama: `Servis ${kayit.belgeNo ?? kayit.servisNo} (satış ${s.belgeNo ?? s.formNo})`, satisId: s.id } });
      for (const o of odemeler) {
        const t = await tx.tahsilat.create({ data: { belgeNo: await belgeNoAl(tx, "TAHSILAT"), cariId: kayit.cariId, satisId: s.id, yontem: o.yontem, tanimId: o.tanimId, tutar: dec(o.tutar), taksit: o.taksit, vade: o.vade, aciklama: o.aciklama, kaydeden: k.adSoyad } });
        await tx.cariHareket.create({ data: { cariId: kayit.cariId, tarih: t.tarih, alacak: dec(o.tutar), aciklama: `Tahsilat (servis ${kayit.belgeNo ?? kayit.servisNo})`, satisId: s.id, tahsilatId: t.id } });
        await tahsilatHesabaYaz(tx, t, o.hesapId, k.adSoyad, `Servis ${kayit.belgeNo ?? kayit.servisNo}`);
      }
      if (fisli) {
        const engel = await satisFislendi(tx, s.id, { tarih: new Date(`${bugunTr()}T00:00:00.000Z`), sinir });
        if (engel) throw new Error(engel);
      }
    }
    await tx.servisKaydi.update({ where: { id }, data: { durum: "TESLIM", teslimTarihi: new Date(), teslimAlan, satisId, hazirTarihi: kayit.hazirTarihi ?? new Date() } });
    const t = servisToplam(kayit.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti })));
    await tx.servisGecmisi.create({ data: { servisId: id, durum: "TESLIM", aciklama: `Teslim alan: ${teslimAlan}${t.garanti ? " · garanti kapsamında işlem var" : ""}`, kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_TESLIM", tablo: "ServisKaydi", kayitId: String(id), detay: { servisNo: kayit.servisNo, satisId, tutar: hesap?.genelToplam ?? 0 } } });
    await smsSirala(tx, id, "TESLIM", k.adSoyad, smsAyar);
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  revalidatePath("/satislar");
  redirect(`/servis/${id}?teslim=1`);
}

/** İptal: kayıt silinmez; kullanılan parçalar stoğa geri girer. */
export async function servisIptal(id: number, _: ServisDurumu, f: FormData): Promise<ServisDurumu> {
  const k = await yetkiIste("servis.iptal");
  const neden = String(f.get("neden") ?? "").trim();
  if (!neden) return { hatalar: { neden: "İptal nedeni yazılmalı." } };
  const hata = await db.$transaction(async (tx) => {
    const r = await acikKayit(tx, id);
    if ("hata" in r) return r.hata;
    const kalemler = await tx.servisKalemi.findMany({ where: { servisId: id }, select: { id: true } });
    for (const x of kalemler) await servisKalemStokGeriAl(tx, id, x.id, k.adSoyad, `Servis ${r.s.belgeNo ?? r.s.servisNo} iptali`);
    await tx.servisKaydi.update({ where: { id }, data: { durum: "IPTAL", iptalNedeni: neden } });
    await tx.servisGecmisi.create({ data: { servisId: id, durum: "IPTAL", aciklama: neden, kullanici: k.adSoyad } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "SERVIS_IPTAL", tablo: "ServisKaydi", kayitId: String(id), detay: { servisNo: r.s.servisNo, neden } } });
    return null;
  });
  if (hata) return { genel: hata };
  yenile(id);
  return { tamam: "Kayıt iptal edildi." };
}

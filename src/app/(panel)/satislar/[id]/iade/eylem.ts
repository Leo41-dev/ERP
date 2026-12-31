"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { odemeSatirlari } from "@/lib/dogrulama/satis";
import { para, sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { kendiDisi } from "@/lib/yetki";
import { KabulHatasi } from "@/lib/malKabul";
import { giderPusulasiOlur } from "@/lib/satis/giderPusulasi";
import { satisIadeIptalEt } from "@/lib/satis/iadeIptal";
import { ETKIN_MAHSUP, mahsupToplami } from "@/lib/satis/mahsup";
import { alinanOdemeler, iadeKalemleri, iadeKesintisi, kalemKesintisi, satisKalani } from "@/lib/satis/iade";
import { KALEM_VERGI, kalemVergisi } from "@/lib/rapor/kaynak/ortak";
import { GONDERIM_SURUYOR, satisKilitle } from "@/lib/satis/fatura";
import { KALEM_SIRASI, servisKalemEsleri } from "@/lib/servisHesap";
import { stokHareketYaz } from "@/lib/stok";
import { geriOdemeHesabaYaz, odemeHesaplariniDenetle, odemeYontemleri } from "@/lib/finans";
import { formDepo } from "@/lib/depo";
import { belgeNoAl } from "@/lib/belgeSeri";
import { dovizAlani, satisDovizi } from "@/lib/doviz";
import { acigaYuvarla, dovizeCevir } from "@/lib/doviz/hesap";
import { tamamla, type Bitti } from "@/lib/pencere";

export type IadeDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

const dec = (n: number) => new Prisma.Decimal(n);

export async function iadeKaydet(satisId: number, _: IadeDurumu, form: FormData): Promise<IadeDurumu> {
  const k = await yetkiIste("satis.iade");
  const s = await db.satis.findUnique({
    where: { id: satisId },
    include: { cari: { select: { vkn: true } }, kalemler: { orderBy: { id: "asc" }, include: { iadeler: { where: { iade: { iptalZamani: null } } }, vergiler: { select: { ...KALEM_VERGI.select, tutar: true } }, urun: { select: { tur: true } } } }, iadeler: { where: { iptalZamani: null }, include: { geriOdemeler: true } }, tahsilatlar: true, mahsuplar: ETKIN_MAHSUP, servis: { select: { id: true, kalemler: { orderBy: KALEM_SIRASI, select: { id: true, garanti: true, birimFiyat: true } } } } },
  });
  if (!s) return { genel: "Satış bulunamadı." };
  if (kendiDisi(k, s.saticiId)) return { genel: "Bu satış üzerinde yetkiniz yok." };
  if (s.durum !== "KAYITLI" && s.durum !== "FATURALANDI") return { genel: "Bu satıştan iade alınamaz." };
  if (s.tur === "ARAC" && s.durum === "KAYITLI") return { genel: "Faturası kesilmemiş araç satışı iade yerine iptal edilir." };

  const h: Hatalar = {};
  const durumlar = s.kalemler.map((x) => ({ id: x.id, miktar: Number(x.miktar), tutar: Number(x.tutar), iadeEdilen: x.iadeler.reduce((t, i) => t + Number(i.miktar), 0) }));
  const secim = Object.fromEntries(s.kalemler.map((x) => [x.id, sayi(form.get(`iade_${x.id}`)) ?? 0]));
  const kalem = iadeKalemleri(durumlar, secim);
  if ("hata" in kalem) h.kalemler = kalem.hata;
  const neden = String(form.get("neden") ?? "").trim();
  if (!neden) h.neden = "İade nedeni yazılmalı.";
  // araç iadesinde kesinti olabilir; tutar elle düşürülebilir ama hesaplanan tutarı aşamaz
  const elle = String(form.get("tutar") ?? "").trim();
  let tutar = "hata" in kalem ? 0 : kalem.toplam;
  if (elle) {
    const t = sayi(elle);
    if (!t || t <= 0) h.tutar = "İade tutarı geçersiz.";
    else if (t - tutar > 0.005) h.tutar = `İade tutarı seçilen kalemlerin tutarını (${tl(tutar)}) aşamaz.`;
    else tutar = para(t);
  }
  const geriOdemeler = odemeSatirlari(form, h, await odemeYontemleri());
  await odemeHesaplariniDenetle(geriOdemeler, h);
  const { eldeki, bekleyen, toplam: tahsil } = alinanOdemeler(s.tahsilatlar, mahsupToplami(s.mahsuplar));
  const oncekiGeri = s.iadeler.reduce((a, i) => a + i.geriOdemeler.reduce((b, g) => b + Number(g.tutar), 0), 0);
  const geriToplam = para(geriOdemeler.reduce((a, g) => a + g.tutar, 0));
  if (geriToplam - (eldeki - oncekiGeri) > 0.005) h.odemeler = `Geri ödeme, müşteriden alınan tutarı (${tl(para(eldeki - oncekiGeri))}) aşamaz.${bekleyen ? " Tahsil edilmemiş senet ve çek alınan paraya girmez." : ""}`;
  // iade başka depoya alınabilir; seçilmezse mal satıldığı depoya döner
  const depo = form.get("depoId") ? await formDepo(form.get("depoId"), k) : null;
  if (depo && "hata" in depo) h.depo = depo.hata;
  if (Object.keys(h).length || "hata" in kalem || (depo && "hata" in depo)) return { hatalar: h };

  // vergiler iade edilen kalemlerden hesaplanır; elle düşürülen tutar kalemlere oranla dağılır
  const oran = kalem.toplam ? tutar / kalem.toplam : 0;
  const vergiler = kalem.satirlar.map((x) => kalemVergisi(s.kalemler.find((y) => y.id === x.satisKalemiId)!, x.tutar * oran, x.miktar));
  const oncekiIade = s.iadeler.reduce((a, i) => a + Number(i.tutar), 0);
  const oncekiKesinti = s.iadeler.reduce((a, i) => a + Number(i.kesintiToplam), 0);
  const kapanir = kalem.tamami && Math.abs(Number(s.genelToplam) - oncekiIade - tutar) < 0.05;
  const kesinti = iadeKesintisi(s.kalemler.map((x) => ({ kesinti: kalemKesintisi(x.vergiler), miktar: Number(x.miktar), iade: secim[x.id] ?? 0 })), oran, kapanir ? para(Number(s.kesintiToplam) - oncekiKesinti) : undefined);
  const faturaNo = String(form.get("faturaNo") ?? "").trim().toUpperCase() || null;
  const ikinciEl = form.get("ikinciEl") === "on";
  const aracIdler = s.kalemler.filter((x) => x.aracId && (secim[x.id] ?? 0) > 0).map((x) => x.aracId!);

  const iadeId = await db.$transaction(async (tx) => {
    const son = await satisKilitle(tx, satisId);
    if (son.gonderimSuruyor) return { hata: GONDERIM_SURUYOR };
    if (son.durum !== s.durum) return { hata: "Satışın durumu bu sırada değişti; sayfayı yenileyin." };
    // kalan miktar ve geri ödeme sınırı kilitten önce okunan iadelere göre hesaplandı
    if ((await tx.iade.count({ where: { satisId, iptalZamani: null } })) !== s.iadeler.length) return { hata: "Bu satıştan bu sırada başka bir iade alındı; sayfayı yenileyip kontrol edin." };
    const eskiler = ikinciEl && aracIdler.length ? new Map((await tx.arac.findMany({ where: { id: { in: aracIdler } }, select: { id: true, kondisyon: true } })).map((a) => [a.id, a.kondisyon])) : null;
    const iade = await tx.iade.create({
      data: { belgeNo: await belgeNoAl(tx, "IADE"),
        satisId,
        tutar: dec(tutar),
        otvToplam: dec(para(vergiler.reduce((a, x) => a + x.otv, 0))),
        kdvToplam: dec(para(vergiler.reduce((a, x) => a + x.kdv, 0))),
        kesintiToplam: dec(kesinti),
        neden,
        faturaNo,
        kaydeden: k.adSoyad,
        kalemler: { create: kalem.satirlar.map((x) => ({ satisKalemiId: x.satisKalemiId, miktar: dec(x.miktar), tutar: dec(x.tutar), oncekiKondisyon: eskiler?.get(s.kalemler.find((y) => y.id === x.satisKalemiId)?.aracId ?? 0) })) },
      },
    });
    // dövizli satışın iadesi ve geri ödemesi satışın kuruyla yazılır
    const d = await satisDovizi(tx, satisId);
    const cariIade = para(tutar - kesinti);
    const iadeDovizi = d ? acigaYuvarla(dovizeCevir(cariIade, d.kur), d.acikDoviz) : 0;
    await tx.cariHareket.create({ data: { cariId: s.cariId, tarih: iade.tarih, alacak: dec(cariIade), ...dovizAlani(d, { alacak: cariIade, dovizAlacak: iadeDovizi, ters: true }), aciklama: `İade ${iade.belgeNo ?? iade.iadeNo} (satış ${s.belgeNo ?? s.formNo})`, satisId, iadeId: iade.id } });
    for (const g of geriOdemeler) {
      const go = await tx.geriOdeme.create({ data: { iadeId: iade.id, yontem: g.yontem, tanimId: g.tanimId, tutar: dec(g.tutar), aciklama: g.aciklama } });
      await tx.cariHareket.create({ data: { cariId: s.cariId, tarih: iade.tarih, borc: dec(g.tutar), ...dovizAlani(d, { borc: g.tutar, dovizBorc: d ? acigaYuvarla(dovizeCevir(g.tutar, d.kur), -(await satisDovizi(tx, satisId))!.acikDoviz) : 0, ters: true }), aciklama: `İade ödemesi ${iade.belgeNo ?? iade.iadeNo} (satış ${s.belgeNo ?? s.formNo})`, satisId, iadeId: iade.id, geriOdemeId: go.id } });
      await geriOdemeHesabaYaz(tx, { ...go, tutar: g.tutar, cariId: s.cariId, tarih: iade.tarih }, g.hesapId, k.adSoyad, `İade ödemesi ${iade.belgeNo ?? iade.iadeNo}, satış ${s.belgeNo ?? s.formNo}`);
    }
    // iade edilen araç stoğa döner; tescilli/kullanılmış araç 2. el olarak alınabilir
    if (aracIdler.length) {
      await tx.arac.updateMany({ where: { id: { in: aracIdler }, durum: { in: ["SATILDI", "REZERVE"] } }, data: { durum: "STOKTA", ...(ikinciEl ? { kondisyon: "IKINCI_EL" } : {}) } });
    }
    // stok kartlı kalemler satıştaki maliyetle stoğa döner; kusurlu ürün için bu adım kapatılabilir
    if (form.get("stogaAl") === "on") {
      const cikislar = await tx.stokHareketi.findMany({ where: { satisId, tur: "SATIS" }, select: { satisKalemiId: true, birimMaliyet: true, depoId: true } });
      // servis satışında çıkış, parça servis kaydına eklenirken yazılmıştır
      const servisCikislari = s.servis ? await tx.stokHareketi.findMany({ where: { servisId: s.servis.id, tur: "SERVIS" }, select: { servisKalemiId: true, birimMaliyet: true, depoId: true } }) : [];
      const esler = servisKalemEsleri(s.kalemler, s.servis?.kalemler ?? []);
      for (const x of kalem.satirlar) {
        const sk = s.kalemler.find((y) => y.id === x.satisKalemiId);
        if (!sk?.urunId || sk.urun?.tur === "HIZMET") continue;
        const c = cikislar.find((y) => y.satisKalemiId === sk.id) ?? servisCikislari.find((y) => y.servisKalemiId !== null && y.servisKalemiId === esler.get(sk.id));
        await stokHareketYaz(tx, { urunId: sk.urunId, tur: "IADE", miktar: x.miktar, birimMaliyet: c?.birimMaliyet ? Number(c.birimMaliyet) : null, depoId: depo?.coklu ? depo.id : c?.depoId, satisId, satisKalemiId: sk.id, iadeId: iade.id, kaydeden: k.adSoyad });
      }
    }
    if (kalem.tamami) await tx.satis.update({ where: { id: satisId }, data: { durum: "IADE" } });
    await tx.denetimKaydi.create({
      data: { kullanici: k.kullaniciAdi, islem: "IADE", tablo: "Satis", kayitId: String(satisId), detay: { iadeNo: iade.iadeNo, tutar, neden, geriOdeme: geriToplam, kalan: satisKalani({ genelToplam: Number(s.genelToplam), iade: oncekiIade + tutar, iadeKesinti: oncekiKesinti + kesinti, tahsil, geriOdeme: oncekiGeri + geriToplam, kesinti: Number(s.kesintiToplam) }) } },
    });
    return iade.id;
  });
  if (typeof iadeId !== "number") return { genel: iadeId.hata };
  revalidatePath(`/satislar/${satisId}`);
  revalidatePath("/satislar");
  revalidatePath("/araclar");
  revalidatePath("/stok");
  return tamamla(form, `/satislar/${satisId}?iade=${iadeId}`, { mesaj: "İade kaydedildi.", baglantilar: [{ ad: "İade belgesini yazdır", href: `/yazdir/iade/${iadeId}`, yeniSekme: true }, ...(giderPusulasiOlur(s.cari, { faturaNo }) ? [{ ad: "Gider pusulası", href: `/yazdir/gider-pusulasi/${iadeId}`, yeniSekme: true }] : [])] });
}

export async function iadeIptal(id: number, neden: string): Promise<{ hata?: string }> {
  const k = await yetkiIste("satis.iadeIptal");
  if (!neden.trim()) return { hata: "Neden yazılmalı." };
  const x = await db.iade.findUnique({ where: { id }, select: { satis: { select: { saticiId: true } } } });
  if (!x || kendiDisi(k, x.satis.saticiId)) return { hata: "Bu iade üzerinde yetkiniz yok." };
  try {
    await db.$transaction((tx) => satisIadeIptalEt(tx, id, neden.trim(), k));
  } catch (e) {
    if (e instanceof KabulHatasi) return { hata: e.message };
    throw e;
  }
  revalidatePath("/", "layout");
  return {};
}

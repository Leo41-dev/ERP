"use server";
import { Prisma, type UrunTur } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { degisenler } from "@/lib/denetim";
import { DuzeltmeHatasi } from "@/lib/duzeltme";
import { formDenetle } from "@/lib/formIzi";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { urunDetayDogrula, urunDogrula } from "@/lib/dogrulama/urun";
import { metin, sayi } from "@/lib/normalize";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { urunleriKilitle } from "@/lib/musteriSiparis";
import { yerineGecir } from "@/lib/parcaDegisimi";
import { urunTedarikcileri, urunTedarikcileriYaz, type FormTedarikcisi } from "@/lib/urunTedarikci";
import { depoMiktarlari, formDepo } from "@/lib/depo";
import { barkodVer, formBarkodu } from "@/lib/etiket";
import { stokHareketYaz, StokYetmedi, yeniUrunKodu } from "@/lib/stok";
import { marjliFiyat } from "@/lib/stokHesap";
import { URUN_VERGILERI, ekVergi, formVergileri } from "@/lib/urunVergi";
import { RESIM_BOYUT, RESIM_SINIR, kodAnahtari, resimTuru } from "@/lib/urunDetay";
import { tamamla, type Bitti } from "@/lib/pencere";

export type UrunDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string; tamam?: string; benzer?: { id: number; kod: string; ad: string } } | undefined;

/** İşlem geçmişinde adı geçen alanlar */
const URUN_ALANLARI = {
  kod: "Kod", ad: "Ad", grupId: "Grup", markaId: "Marka", tur: "Hizmet", birim: "Birim", barkod: "Barkod", kdvOrani: "KDV oranı", otvOrani: "ÖTV oranı", alisFiyati: "Alış fiyatı", satisFiyati: "Satış fiyatı", fiyatTipi: "Fiyat şekli", karOrani: "Kâr oranı",
  paraBirimi: "Para birimi", raf: "Raf", kritikStok: "Kritik stok", aktif: "Aktiflik", not: "Not", aciklama: "Açıklama", ureticiKodu: "Üretici kodu", esdegerKodlar: "Eşdeğer kodlar", tedarikciId: "Ana tedarikçi", tedarikciKodu: "Tedarikçi kodu", tedarikciler: "Tedarikçiler", yeniUrunId: "Yerine geçen parça", garantiAy: "Garanti", mensei: "Menşei",
};

const tedarikciIzi = (l: FormTedarikcisi[]) => l.map((x) => [x.tedarikciId, x.kod, x.fiyat ?? null, x.birim]).sort((a, b) => Number(a[0]) - Number(b[0]));
const dec = (n: number | null) => (n === null ? null : new Prisma.Decimal(n));

type Resim = { id: number } | { tur: string; veri: Uint8Array<ArrayBuffer> };

/** Formdaki fotoğraf sırası: resim_sira "e:<kayıtlı id>" ya da "y:<yüklenen dosya sırası>" */
async function resimleriOku(form: FormData): Promise<{ resimler: Resim[] } | { hata: string }> {
  const sira = form.getAll("resim_sira").map(String);
  const dosyalar = form.getAll("resim").filter((x): x is File => x instanceof File && x.size > 0);
  if (sira.length > RESIM_SINIR) return { hata: `En fazla ${RESIM_SINIR} fotoğraf eklenebilir.` };
  const resimler: Resim[] = [];
  for (const x of sira) {
    const no = Number(x.slice(2));
    if (!Number.isInteger(no)) return { hata: "Fotoğraf listesi okunamadı, sayfayı yenileyin." };
    if (x.startsWith("e:")) { resimler.push({ id: no }); continue; }
    const d = dosyalar[no];
    if (!d) return { hata: "Fotoğraf yüklenemedi, yeniden seçin." };
    if (d.size > RESIM_BOYUT) return { hata: "Fotoğraf çok büyük, daha küçük bir dosya seçin." };
    const veri = new Uint8Array(await d.arrayBuffer());
    const tur = resimTuru(veri);
    if (!tur) return { hata: "Yalnızca JPEG, PNG ya da WebP fotoğraf eklenebilir." };
    resimler.push({ tur, veri });
  }
  return { resimler };
}

/** Listede olmayan grup ve marka formdan yazılarak açılabilir (yalnızca yönetici; Ayarlar'daki tanımlarla aynı kural) */
const yeniTanim = (form: FormData, secim: string, alan: string) => (form.get(secim) === "yeni" ? metin(form.get(alan)) : null);

export async function urunKaydet(id: number | null, _: UrunDurum, form: FormData): Promise<UrunDurum> {
  const k = await yetkiIste("stok.kart");
  // maliyeti göremeyen kullanıcı alış fiyatına ve kâr oranına dokunamaz (formda olmayan alan gönderilse de)
  if (!maliyetGorur(k)) for (const x of ["alisFiyati", "fiyatTipi", "karOrani", "t_fiyat", "t_para"]) form.delete(x);
  const { veri, hatalar: h1 } = urunDogrula(form);
  const { detay, hatalar: h2 } = urunDetayDogrula(form);
  const hatalar = { ...h1, ...h2 };
  const yeniGrup = yeniTanim(form, "grupId", "yeniGrup"), yeniMarka = yeniTanim(form, "markaId", "yeniMarka");
  if (yeniGrup === "") hatalar.grupId = "Yeni grubun adını yazın.";
  if (yeniMarka === "") hatalar.markaId = "Yeni markanın adını yazın.";
  if ((yeniGrup || yeniMarka) && !yetkiVar(k, "ayarlar")) return { genel: "Yeni grup ve marka eklemek için ayarları değiştirme yetkisi gerekir." };
  const resim = await resimleriOku(form);
  if ("hata" in resim) hatalar.resimler = resim.hata;
  if ("hata" in resim || Object.keys(hatalar).length) return { hatalar };
  const kod = veri.kod || (await yeniUrunKodu(db, veri.hizmet));
  if (await db.urun.findFirst({ where: { kod, ...(id ? { NOT: { OR: [{ id }, { birlestigiUrunId: id }] } } : {}) }, select: { id: true } })) return { hatalar: { kod: "Bu kodla kayıtlı ürün var." } };
  if (veri.barkod) {
    const b = await db.urun.findFirst({ where: { barkod: veri.barkod, ...(id ? { NOT: { id } } : {}) }, select: { kod: true } });
    if (b) return { hatalar: { barkod: `Bu barkod ${b.kod} kodlu üründe kayıtlı.` } };
  }
  if (veri.grupId && !(await db.urunGrubu.findUnique({ where: { id: veri.grupId }, select: { id: true } }))) return { hatalar: { grupId: "Grup bulunamadı." } };
  if (veri.markaId && !(await db.urunMarkasi.findUnique({ where: { id: veri.markaId }, select: { id: true } }))) return { hatalar: { markaId: "Marka bulunamadı." } };
  if (veri.tedarikciler.length) {
    const idler = veri.tedarikciler.map((x) => x.tedarikciId);
    // karta önceden bağlı kapalı firma düzenlemeyi engellemez
    const uygun = await db.cari.count({ where: { id: { in: idler }, OR: [...KULLANILABILIR.OR, ...(id ? [{ urunFiyatlari: { some: { urunId: id } } }] : [])] } });
    if (uygun !== idler.length) return { hatalar: { tedarikciId: "Tedarikçi bulunamadı." } };
  }
  // yerine geçen parça: düzenlemede seçilir, yeni kart ise ?yerine= ile eski karttan açılır
  const yeniUrunId = Number(form.get("yeniUrunId")) || null, yerine = id ? null : Number(form.get("yerine")) || null;
  if (!yeniUrunId && String(form.get("yeniUrunYazi") ?? "").trim()) return { hatalar: { yeniUrunId: "Yeni parçayı listeden seçin ya da kutuyu boşaltın. Kartı yoksa önce eski kartta Yerine yeni parça aç'a basın." } };
  if (detay.modelIdler.length && (await db.aracModeli.count({ where: { id: { in: detay.modelIdler } } })) !== detay.modelIdler.length) return { hatalar: { uyum: "Seçilen modellerden biri silinmiş, sayfayı yenileyin." } };
  // aynı ürüne ikinci kart açılmasın: ad ya da üretici kodu aynıysa bir kez sorulur
  if (!id) {
    const kodu = kodAnahtari(veri.ureticiKodu);
    const adaylar = await db.urun.findMany({
      where: { tur: { not: "ARAC" }, OR: [{ ad: veri.ad }, ...(kodu ? [{ kodArama: { contains: kodu } }] : [])] },
      orderBy: { id: "asc" },
      select: { id: true, kod: true, ad: true, ureticiKodu: true },
    });
    const benzer = adaylar.filter((x) => x.id !== yerine).find((x) => x.ad === veri.ad || (kodu && kodAnahtari(x.ureticiKodu) === kodu));
    if (benzer && form.get("benzerOnay") !== String(benzer.id)) return { benzer: { id: benzer.id, kod: benzer.kod, ad: benzer.ad } };
  }
  const eski = id ? await db.urun.findUnique({ where: { id }, include: URUN_VERGILERI }) : null;
  if (id) {
    if (!eski) return { genel: "Ürün bulunamadı." };
    if (eski.birlestigiUrunId) return { genel: "Bu kart başka bir kartla birleştirilmiş, artık değiştirilemez." };
    if (veri.hizmet && eski.tur !== "HIZMET" && Number(eski.miktar) !== 0) return { hatalar: { hizmet: "Stokta miktarı olan ürün hizmete çevrilemez." } };
  }
  const secilen = await formVergileri(db, form);
  if (secilen && "hata" in secilen) return { hatalar: { vergiler: secilen.hata } };
  const ekler = (secilen ? secilen.vergiler : (eski?.vergiler ?? [])).map(ekVergi);
  // kâr oranıyla fiyat: baz son alış fiyatı (formdaki ya da kayıtlı), yoksa ortalama maliyet
  // fiyat alanlarını görmeyen kullanıcı vergi oranını değiştirirse kayıtlı kâr oranıyla yeniden hesaplanır
  let satisFiyati = veri.satisFiyati;
  const tip = veri.fiyatTipi ?? eski?.fiyatTipi ?? "SABIT";
  const kar = veri.karOrani ?? (eski?.karOrani ? Number(eski.karOrani) : 0);
  if (tip === "MARJ") {
    const baz = veri.alisFiyati ?? (eski?.alisFiyati ? Number(eski.alisFiyati) : eski?.ortMaliyet ? Number(eski.ortMaliyet) : null);
    if (!baz) return { hatalar: { karOrani: "Kâr oranıyla fiyat için alış fiyatı yazılmalı." } };
    satisFiyati = marjliFiyat(baz, kar, veri.kdvOrani, veri.otvOrani, ekler);
  }
  const { fiyatTipi, hizmet, tedarikciler, ...kalan } = veri;
  // Tür artık sorulmaz, ürünler grupla ayrılır; sütun yalnız hizmeti ayırır. Eski kartın türü korunur.
  const tur: UrunTur = hizmet ? "HIZMET" : eski && eski.tur !== "HIZMET" ? eski.tur : "DIGER";
  const data = {
    ...kalan,
    kod,
    tur,
    kdvOrani: new Prisma.Decimal(veri.kdvOrani),
    otvOrani: new Prisma.Decimal(veri.otvOrani),
    alisFiyati: dec(veri.alisFiyati),
    satisFiyati: dec(satisFiyati),
    ...(fiyatTipi ? { fiyatTipi, karOrani: dec(veri.karOrani) } : {}),
    kdvDahil: true,
    kritikStok: dec(veri.kritikStok),
  };
  // alış fiyatını göremeyen kullanıcı kaydettiğinde mevcut değer korunur; kâr oranıyla hesaplanan fiyata dokunamaz
  if (form.get("alisFiyati") === null) delete (data as Partial<typeof data>).alisFiyati;
  if (tip === "SABIT" && !fiyatTipi && form.get("satisFiyati") === null) delete (data as Partial<typeof data>).satisFiyati;
  const depo = detay.acilis ? await formDepo(form.get("depoId"), k) : null;
  if (depo && "hata" in depo) return { genel: depo.hata };
  const u = await db.$transaction(async (tx) => {
    if (id) {
      await urunleriKilitle(tx, [id, yeniUrunId]); // ters yönde bağlanan iki kart birbirini beklemesin diye sırayla
      await formDenetle(tx, form, "Urun", id, maliyetGorur(k));
    }
    const eskiTedarikciler = id ? await urunTedarikcileri(tx, id, true) : [];
    for (const [ad, tablo] of [[yeniGrup, "grup"], [yeniMarka, "marka"]] as const) {
      if (!ad) continue;
      const kayit = { where: { ad }, update: { aktif: true }, create: { ad } };
      if (tablo === "grup") data.grupId = (await tx.urunGrubu.upsert(kayit)).id;
      else data.markaId = (await tx.urunMarkasi.upsert(kayit)).id;
    }
    const u = id ? await tx.urun.update({ where: { id }, data }) : await tx.urun.create({ data });
    if (secilen) {
      await tx.urunVergi.deleteMany({ where: { urunId: u.id } });
      if (secilen.vergiler.length) await tx.urunVergi.createMany({ data: secilen.vergiler.map((x) => ({ urunId: u.id, vergiId: x.vergi.id, deger: new Prisma.Decimal(x.deger) })) });
    }
    await tx.urunOzellik.deleteMany({ where: { urunId: u.id } });
    if (detay.ozellikler.length) await tx.urunOzellik.createMany({ data: detay.ozellikler.map((x, i) => ({ ...x, urunId: u.id, sira: i })) });
    await tx.urunUyum.deleteMany({ where: { urunId: u.id } });
    if (detay.modelIdler.length) await tx.urunUyum.createMany({ data: detay.modelIdler.map((modelId) => ({ urunId: u.id, modelId })) });
    await tx.urunResim.deleteMany({ where: { urunId: u.id, id: { notIn: resim.resimler.flatMap((x) => ("id" in x ? [x.id] : [])) } } });
    for (const [sira, x] of resim.resimler.entries()) {
      if ("id" in x) await tx.urunResim.updateMany({ where: { id: x.id, urunId: u.id }, data: { sira } });
      else await tx.urunResim.create({ data: { ...x, urunId: u.id, sira } });
    }
    await urunTedarikcileriYaz(tx, u.id, tedarikciler);
    // hizmete çevrilen kartın bağı kalkar; formda alan yoksa (hizmet) boş gelir
    const bag = id ? await yerineGecir(tx, id, yeniUrunId) : yerine ? await yerineGecir(tx, yerine, u.id) : null;
    if (bag && "hata" in bag) throw new DuzeltmeHatasi(bag.hata);
    if (yerine) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "GUNCELLE", tablo: "Urun", kayitId: String(yerine), detay: { degisen: ["Yerine geçen parça"] } } });
    if (detay.acilis) await stokHareketYaz(tx, { urunId: u.id, tur: "ACILIS", miktar: detay.acilis.miktar, birimMaliyet: detay.acilis.maliyet, depoId: depo?.id, aciklama: "Açılış stoğu", kaydeden: k.adSoyad });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "GUNCELLE" : "EKLE", tablo: "Urun", kayitId: String(u.id), detay: degisenler(eski && { ...eski, tedarikciler: tedarikciIzi(eskiTedarikciler) }, { ...data, tedarikciler: tedarikciIzi(await urunTedarikcileri(tx, u.id, true)), yeniUrunId: id && bag ? bag.yeniId : undefined }, URUN_ALANLARI) } });
    return u;
  }).catch((e) => {
    if (e instanceof DuzeltmeHatasi) return e.message;
    throw e;
  });
  if (typeof u === "string") return { genel: u };
  revalidatePath("/stok");
  return tamamla(form, `/stok/${u.id}?kayit=1`, { mesaj: `${u.kod} · ${u.ad} kaydedildi.`, baglantilar: id ? undefined : [{ ad: "Ürün kartını aç", href: `/stok/${u.id}` }, { ad: "Benzerini ekle", href: `/stok/yeni?kopya=${u.id}` }] });
}

/** Formdaki "Barkod oluştur": numarayı döndürür, kart kaydedilince yazılır */
export async function barkodOlustur(id: number | null): Promise<string> {
  await yetkiIste("stok.kart");
  return formBarkodu(Number.isInteger(id) ? id : null);
}

/** Stok kartındaki "Barkod oluştur": barkodu olmayan karta hemen yazar, olana dokunmaz */
export async function kartaBarkodVer(id: number): Promise<void> {
  const k = await yetkiIste("stok.kart");
  if (Number.isInteger(id)) await barkodVer([id], k.kullaniciAdi);
  revalidatePath("/stok", "layout");
}

/** Elle stok hareketi: çıkış (fire, kayıp, iç kullanım) ya da açılış girişi */
export async function stokDuzelt(urunId: number, _: UrunDurum, form: FormData): Promise<UrunDurum> {
  const k = await yetkiIste("stok.kart");
  const tur = String(form.get("tur"));
  const miktar = sayi(form.get("miktar"));
  const aciklama = String(form.get("aciklama") ?? "").trim();
  if (tur !== "CIKIS" && tur !== "ACILIS") return { genel: "İşlem türü geçersiz." };
  if (!miktar || miktar <= 0) return { hatalar: { miktar: "Miktar sıfırdan büyük olmalı." } };
  if (tur === "CIKIS" && !aciklama) return { hatalar: { aciklama: "Çıkış nedeni yazılmalı (fire, kayıp, servis kullanımı...)." } };
  let maliyet: number | null = null;
  if (tur === "ACILIS") {
    maliyet = sayi(form.get("maliyet"));
    if (maliyet === null || maliyet < 0) return { hatalar: { maliyet: "Birim maliyet (KDV hariç) yazılmalı." } };
  }
  const u = await db.urun.findUnique({ where: { id: urunId }, select: { tur: true, miktar: true, birim: true, birlestigiUrunId: true } });
  if (!u) return { genel: "Ürün bulunamadı." };
  if (u.birlestigiUrunId) return { genel: "Bu kart başka bir kartla birleştirilmiş; stok işlemini kalan kartta yapın." };
  if (u.tur === "HIZMET") return { genel: "Hizmet kartları stok tutmaz." };
  const depo = await formDepo(form.get("depoId"), k);
  if ("hata" in depo) return { genel: depo.hata };
  const eldeki = depo.coklu ? ((await depoMiktarlari(db, depo.id, [urunId])).get(urunId) ?? 0) : Number(u.miktar);
  if (tur === "CIKIS" && eldeki - miktar < 0 && !yetkiVar(k, "stok.eksi")) return { genel: `${depo.coklu ? `${depo.ad} deposunda` : "Stokta"} ${eldeki.toLocaleString("tr-TR")} ${u.birim} var, daha fazlası çıkılamaz.` };
  try {
    await db.$transaction(async (tx) => {
      await stokHareketYaz(tx, { eksiyeDusme: tur === "CIKIS" && !yetkiVar(k, "stok.eksi"), urunId, tur, miktar: tur === "CIKIS" ? -miktar : miktar, birimMaliyet: maliyet, depoId: depo.id, aciklama: aciklama || null, kaydeden: k.adSoyad });
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: `STOK_${tur}`, tablo: "Urun", kayitId: String(urunId), detay: { miktar, aciklama, ...(depo.coklu ? { depo: depo.ad } : {}) } } });
    });
  } catch (e) {
    if (e instanceof StokYetmedi) return { genel: `Stok yetersiz. ${e.message}. Daha fazlası çıkılamaz.` };
    throw e;
  }
  revalidatePath(`/stok/${urunId}`);
  return { tamam: tur === "CIKIS" ? "Çıkış kaydedildi." : "Giriş kaydedildi." };
}

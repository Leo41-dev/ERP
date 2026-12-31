"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { BIRLESMEMIS, KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { DuzeltmeHatasi } from "@/lib/duzeltme";
import { formDenetle } from "@/lib/formIzi";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { teklifDogrula } from "@/lib/dogrulama/teklif";
import { yetkiIste, type OturumKullanici } from "@/lib/oturum";
import { kendiDisi, yetkiVar } from "@/lib/yetki";
import { teklifHesapla } from "@/lib/satis/hesap";
import { URUN_VERGILERI, ekVergi } from "@/lib/urunVergi";
import { surecNotu, surecSuzgeci } from "@/lib/akis";
import { belgeNoAl } from "@/lib/belgeSeri";
import { tamamla, type Bitti } from "@/lib/pencere";

export type TeklifDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

const dec = (n: number) => new Prisma.Decimal(n);

async function teklifGetir(k: OturumKullanici, id: number) {
  const t = await db.teklif.findUnique({ where: { id } });
  if (!t) throw new Error("Teklif bulunamadı.");
  if (kendiDisi(k, t.saticiId)) throw new Error("Bu teklif üzerinde yetkiniz yok.");
  return t;
}

/** Teklif formunda seçilen kayıtlı müşterinin bilgileri; kimlik no yalnız müşteri kartını görebilene gider */
export async function teklifMusterisi(id: number) {
  const k = await yetkiIste("teklif");
  const c = Number.isInteger(id) ? await db.cari.findUnique({ where: { id, ...KULLANILABILIR } }) : null;
  return c && { musteriAd: c.unvan, telefon: c.telefon ?? "", eposta: c.eposta ?? "", kimlikNo: yetkiVar(k, "cari.gor") ? c.tckn ?? c.vkn ?? "" : "" };
}

/** teklifId verilirse açık teklif güncellenir, yoksa yeni teklif açılır. */
export async function teklifKaydet(teklifId: number | null, _: TeklifDurumu, form: FormData): Promise<TeklifDurumu> {
  const k = await yetkiIste("teklif");
  if (teklifId) {
    const t = await teklifGetir(k, teklifId);
    if (t.durum !== "ACIK") return { genel: "Yalnızca açık teklif düzenlenebilir." };
  }
  const { veri: v, hatalar } = teklifDogrula(form);
  if (Object.keys(hatalar).length) return { hatalar };
  const modelIdler = [...new Set(v.kalemler.map((x) => x.modelId).filter((x): x is number => x !== null))];
  if (modelIdler.length && (await db.aracModeli.count({ where: { id: { in: modelIdler } } })) !== modelIdler.length) return { genel: "Seçilen araç modeli bulunamadı." };
  const urunIdler = [...new Set(v.kalemler.flatMap((x) => x.urunId ?? []))];
  const urunler = await db.urun.findMany({ where: { id: { in: urunIdler }, tur: { not: "ARAC" } }, select: { id: true, otvOrani: true, ...URUN_VERGILERI } });
  if (urunler.length !== urunIdler.length) return { genel: "Seçilen ürünlerden biri bulunamadı, sayfayı yenileyin." };
  if (v.firmaId && !(await db.firma.findFirst({ where: { id: v.firmaId, aktif: true } }))) return { genel: "Firma geçersiz." };

  // kayıtlı müşteri varsa bağlanır; teklif için yeni cari açılmaz
  const secilenId = Number(form.get("cariId")) || null;
  const secilen = secilenId ? await db.cari.findUnique({ where: { id: secilenId, ...KULLANILABILIR }, select: { id: true } }) : null;
  if (secilenId && !secilen) return { genel: "Seçilen müşteri bulunamadı, yeniden seçin." };
  const cari = secilen ?? (v.kimlikNo
    ? await db.cari.findFirst({ where: { ...BIRLESMEMIS, ...(v.kimlikNo.length === 11 ? { tckn: v.kimlikNo } : { vkn: v.kimlikNo }) } })
    : v.telefon
      ? await db.cari.findFirst({ where: { ...BIRLESMEMIS, telefon: v.telefon }, orderBy: { id: "asc" } })
      : null);
  const istenen = teklifId ? null : Number(form.get("surecId")) || null;
  const surec = istenen ? await db.surec.findFirst({ where: { id: istenen, durum: "ACIK", ...surecSuzgeci(k) }, select: { id: true } }) : null;
  if (istenen && !surec) return { genel: "Bu teklifin bağlanacağı süreç kapalı ya da üzerinde yetkiniz yok." };
  // satıştaki gibi: stok kartında ÖTV ve ek vergiler karttan gelir
  const hs = teklifHesapla(
    v.kalemler.map((x) => {
      const u = urunler.find((y) => y.id === x.urunId);
      return u ? { ...x, otvOrani: Number(u.otvOrani), ekler: u.vergiler.filter((y) => y.vergi.aktif).map(ekVergi) } : x;
    }),
  );
  const firmaId = v.firmaId ?? (await db.firma.findFirst({ where: { varsayilan: true, aktif: true }, select: { id: true } }))?.id ?? null;
  const veri = {
    firmaId,
    cariId: cari?.id ?? null,
    musteriAd: v.musteriAd,
    telefon: v.telefon,
    eposta: v.eposta,
    kimlikNo: v.kimlikNo,
    gecerlilik: v.gecerlilik,
    araToplam: dec(hs.matrah),
    otvToplam: dec(hs.otv),
    kdvToplam: dec(hs.kdv),
    genelToplam: dec(hs.genelToplam),
    odemeKosullari: v.odemeKosullari,
    not: v.not,
  };
  const kalemler = hs.satirlar.map((x, i) => ({
    sira: i + 1,
    modelId: x.modelId,
    urunId: x.urunId ?? null,
    aciklama: x.aciklama,
    miktar: dec(x.miktar),
    birimFiyat: dec(x.birimFiyat),
    otvOrani: dec(x.otvOrani),
    kdvOrani: dec(x.kdvOrani),
    tutar: dec(x.tutar),
  }));

  const id = await db.$transaction(async (tx) => {
    let id: number;
    if (teklifId) {
      await formDenetle(tx, form, "Teklif", teklifId);
      await tx.teklifKalemi.deleteMany({ where: { teklifId } });
      id = (await tx.teklif.update({ where: { id: teklifId }, data: { ...veri, kalemler: { create: kalemler } } })).id;
    } else {
      const y = await tx.teklif.create({ data: { belgeNo: await belgeNoAl(tx, "TEKLIF"), ...veri, surecId: surec?.id, saticiId: k.id, kalemler: { create: kalemler } } });
      id = y.id;
      if (surec) await surecNotu(tx, surec.id, k.adSoyad, `Teklif ${y.belgeNo ?? y.teklifNo} verildi`);
    }
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: teklifId ? "GUNCELLE" : "TEKLIF", tablo: "Teklif", kayitId: String(id), detay: { tutar: hs.genelToplam } } });
    return id;
  }).catch((e) => {
    if (e instanceof DuzeltmeHatasi) return e.message;
    throw e;
  });
  if (typeof id === "string") return { genel: id };
  revalidatePath("/teklifler");
  revalidatePath("/akis", "layout");
  return tamamla(form, `/teklifler/${id}`, {
    mesaj: "Teklif kaydedildi.",
    baglantilar: [{ ad: "Yazdır / PDF", href: `/yazdir/teklif/${id}`, yeniSekme: true }, ...(teklifId ? [] : [{ ad: "Teklifi aç", href: `/teklifler/${id}` }])],
  });
}

export async function teklifReddet(id: number, _: TeklifDurumu, form: FormData): Promise<TeklifDurumu> {
  const k = await yetkiIste("teklif");
  const neden = String(form.get("neden") ?? "").trim();
  if (!neden) return { genel: "Ret nedeni yazılmalı (fiyat, başka bayi, vazgeçti...)." };
  const t = await teklifGetir(k, id);
  if (t.durum !== "ACIK") return { genel: "Yalnızca açık teklif reddedilebilir." };
  await db.teklif.update({ where: { id }, data: { durum: "RET", retNedeni: neden } });
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "RET", tablo: "Teklif", kayitId: String(id), detay: { neden } } });
  revalidatePath(`/teklifler/${id}`);
  return undefined;
}

export async function teklifYenidenAc(id: number) {
  const k = await yetkiIste("teklif");
  const t = await teklifGetir(k, id);
  if (t.durum !== "RET") return;
  await db.$transaction([
    db.teklif.update({ where: { id }, data: { durum: "ACIK", retNedeni: null } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "YENIDEN_AC", tablo: "Teklif", kayitId: String(id) } }),
  ]);
  revalidatePath(`/teklifler/${id}`);
}

"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { tarih as tarihYaz, tl, yuzde } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { yaziliFark } from "@/lib/denetim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { degismisUyarisi } from "@/lib/duzeltme";
import { metin, sayi } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { MAAS_KATEGORI_UYARISI, elleGirilmeyenKategori } from "@/lib/personel";
import { gunMu } from "@/lib/rapor/donem";
import { ARALIKLAR, donemMi } from "@/lib/tekrarHesap";

export type TekrarDurumu = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;
const BAGLI = { kategori: { select: { ad: true } }, cari: { select: { unvan: true } }, hesap: { select: { ad: true } } } as const;
type Kayit = Prisma.TekrarlayanGiderGetPayload<{ include: typeof BAGLI }>;
const yazi = (x: Kayit) => ({
  Ad: x.ad, Kategori: x.kategori?.ad ?? "", Cari: x.cari?.unvan ?? "", Hesap: x.hesap?.ad ?? "", Tutar: x.tutar ? tl(x.tutar) : "Değişken", KDV: x.kdvOrani ? yuzde(x.kdvOrani) : "", "İlk ödeme günü": tarihYaz(x.ilkTarih),
  Sıklık: ARALIKLAR[x.ayAraligi] ?? `${x.ayAraligi} ayda bir`, "Son gün": x.bitis ? tarihYaz(x.bitis) : "", Hatırlatma: `${x.hatirlatGun} gün önce`, Not: x.not ?? "", Durum: x.aktif ? "Aktif" : "Pasif",
});

export async function tekrarKaydet(id: number | null, _: TekrarDurumu, f: FormData): Promise<TekrarDurumu> {
  const k = await yetkiIste("finans.islem");
  const h: Hatalar = {};
  const ad = metin(f.get("ad")), tutarHam = metin(f.get("tutar")), tutar = tutarHam ? sayi(tutarHam) : null, ilk = metin(f.get("ilkTarih")), bitis = metin(f.get("bitis"));
  const kategoriId = Number(f.get("kategoriId")) || null, cariId = Number(f.get("cariId")) || null, hesapId = Number(f.get("hesapId")) || null;
  const ayAraligi = Number(f.get("ayAraligi")), hatirlatGun = Number(f.get("hatirlatGun")), kdv = Number(f.get("kdvOrani") || 0);
  const gunGecerli = (g: string) => gunMu(g) && g >= "2000" && g < "2100";
  if (!ad) h.ad = "Giderin adı yazılmalı.";
  if (tutarHam && (!tutar || tutar <= 0)) h.tutar = "Tutar geçersiz.";
  if (!gunGecerli(ilk)) h.ilkTarih = "Tarih geçersiz.";
  if (bitis && (!gunGecerli(bitis) || bitis < ilk)) h.bitis = "Son gün, ilk ödeme gününden önce olamaz.";
  if (!(ayAraligi in ARALIKLAR)) h.ayAraligi = "Sıklık seçilmeli.";
  if (!Number.isInteger(hatirlatGun) || hatirlatGun < 0 || hatirlatGun > 60) h.hatirlatGun = "0 ile 60 arasında bir gün sayısı yazın.";
  if (!(kdv >= 0 && kdv <= 1)) h.kdvOrani = "KDV oranı geçersiz.";
  if (!kategoriId && !cariId) h.kategoriId = "Gider türü ya da cari seçilmeli.";
  if (kategoriId && !(await db.finansKategori.findFirst({ where: { id: kategoriId, tur: "GIDER" } }))) h.kategoriId = "Gider türü bulunamadı.";
  else if (kategoriId && (await elleGirilmeyenKategori()) === kategoriId) h.kategoriId = MAAS_KATEGORI_UYARISI;
  if (cariId && !(await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR }, select: { id: true } }))) h.cariId = "Cari bulunamadı.";
  if (hesapId && !(await db.finansHesabi.findFirst({ where: { id: hesapId, paraBirimi: "TRY" } }))) h.hesapId = "Hesap bulunamadı.";
  if (Object.keys(h).length) return { hatalar: h };
  const veri = {
    ad, kategoriId, cariId, hesapId, tutar: tutar ? new Prisma.Decimal(tutar) : null, kdvOrani: kategoriId && kdv ? new Prisma.Decimal(kdv) : null, ilkTarih: new Date(`${ilk}T00:00:00Z`), ayAraligi,
    bitis: bitis ? new Date(`${bitis}T00:00:00Z`) : null, hatirlatGun, not: String(f.get("not") ?? "").trim().slice(0, 500) || null, aktif: f.get("aktif") !== "0",
  };
  const hata = await db.$transaction(async (tx) => {
    if (id) await tx.$queryRaw`SELECT 1 FROM "TekrarlayanGider" WHERE "id" = ${id} FOR UPDATE`;
    const eski = id ? await tx.tekrarlayanGider.findUnique({ where: { id }, include: BAGLI }) : null;
    if (id && !eski) return "Kayıt bulunamadı, sayfayı yenileyin.";
    if (eski) {
      const { kategori: _k, cari: _c, hesap: _h, ...duz } = eski;
      const uyari = await degismisUyarisi(tx, f, duz, "TekrarlayanGider", eski.id);
      if (uyari) return uyari;
    }
    const y = id ? await tx.tekrarlayanGider.update({ where: { id }, data: veri, include: BAGLI }) : await tx.tekrarlayanGider.create({ data: { ...veri, kaydeden: k.adSoyad }, include: BAGLI });
    const fark = eski ? yaziliFark(yazi(eski), yazi(y)) : null;
    if (!fark || fark.degisen) await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: id ? "DUZELT" : "EKLE", tablo: "TekrarlayanGider", kayitId: String(y.id), detay: fark ?? { ad } } });
    return null;
  });
  if (hata) return { genel: hata };
  revalidatePath("/finans/tekrar");
  return tamamla(f, "/finans/tekrar", { mesaj: `${ad} ${id ? "düzeltildi" : "eklendi"}.` });
}

/** Ödenmeyecek dönem (o ay kira alınmadı, başka yerden ödendi) listeden düşer; geri alınabilir */
export async function donemAtla(id: number, donem: string, atla: boolean): Promise<{ hata?: string }> {
  const k = await yetkiIste("finans.islem");
  if (!donemMi(donem)) return { hata: "Dönem geçersiz." };
  const oldu = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "TekrarlayanGider" WHERE "id" = ${id} FOR UPDATE`;
    const t = await tx.tekrarlayanGider.findUnique({ where: { id }, select: { atlanan: true } });
    if (!t || t.atlanan.includes(donem) === atla) return false;
    await tx.tekrarlayanGider.update({ where: { id }, data: { atlanan: atla ? [...t.atlanan, donem].sort() : t.atlanan.filter((x) => x !== donem) } });
    await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: atla ? "DONEM_ATLA" : "DONEM_ATLA_GERI", tablo: "TekrarlayanGider", kayitId: String(id), detay: { donem } } });
    return true;
  });
  revalidatePath("/finans/tekrar");
  return oldu ? {} : { hata: "Liste bu sırada değişti, sayfayı yenileyin." };
}

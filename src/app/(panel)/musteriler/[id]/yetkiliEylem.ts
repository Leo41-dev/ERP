"use server";
import { revalidatePath } from "next/cache";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { degisenler } from "@/lib/denetim";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { YETKILI_ALANLARI, yetkiliDogrula } from "@/lib/dogrulama/yetkili";
import { yetkiIste } from "@/lib/oturum";
import type { Bitti } from "@/lib/pencere";

export type YetkiliDurum = { bitti?: Bitti; hatalar?: Hatalar; genel?: string } | undefined;

// işlem geçmişine kişinin adı ve telefonu yazılmaz
const gecmis = (kullanici: string, cariId: number, detay: { neden?: string; degisen?: string[] }) => ({ data: { kullanici, islem: "CARI_YETKILI", tablo: "Cari", kayitId: String(cariId), detay } });

export async function yetkiliKaydet(cariId: number, id: number | null, _: YetkiliDurum, f: FormData): Promise<YetkiliDurum> {
  const k = await yetkiIste("cari.duzenle");
  const { veri, hatalar } = yetkiliDogrula(f);
  if (Object.keys(hatalar).length) return { hatalar };
  const sonuc = await db.$transaction(async (tx) => {
    if (!(await tx.cari.count({ where: { id: cariId, ...KULLANILABILIR } }))) return "Müşteri kartı bulunamadı ya da kapatılmış.";
    const eski = id ? await tx.cariYetkili.findFirst({ where: { id, cariId } }) : null;
    if (id && !eski) return "Bu kişi listeden silinmiş. Pencereyi kapatıp sayfayı yenileyin.";
    if (eski) await tx.cariYetkili.update({ where: { id: eski.id }, data: veri });
    else await tx.cariYetkili.create({ data: { ...veri, cariId } });
    await tx.denetimKaydi.create(gecmis(k.kullaniciAdi, cariId, eski ? degisenler(eski, veri, YETKILI_ALANLARI) : { neden: "Yetkili kişi eklendi" }));
    return null;
  });
  if (sonuc) return { genel: sonuc };
  revalidatePath(`/musteriler/${cariId}`);
  return { bitti: { mesaj: `${veri.ad} kaydedildi.` } };
}

export async function yetkiliSil(cariId: number, id: number) {
  const k = await yetkiIste("cari.duzenle");
  await db.$transaction(async (tx) => {
    if ((await tx.cariYetkili.deleteMany({ where: { id, cariId } })).count) await tx.denetimKaydi.create(gecmis(k.kullaniciAdi, cariId, { neden: "Yetkili kişi silindi" }));
  });
  revalidatePath(`/musteriler/${cariId}`);
}

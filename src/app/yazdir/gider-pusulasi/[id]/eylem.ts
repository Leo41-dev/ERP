"use server";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { belgeNoAl } from "@/lib/belgeSeri";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { giderPusulasiOlur, pusulaNoOku } from "@/lib/satis/giderPusulasi";
import { kendiDisi } from "@/lib/yetki";

export type PusulaDurumu = { hata: string } | undefined;

/** Pusulaya numara verir (boşsa seriden sıradaki) ya da yazılan numarayı düzeltir. Tarih ilk numara verildiğinde yazılır, düzeltmede değişmez. */
export async function pusulaNoVer(iadeId: number, _: PusulaDurumu, f: FormData): Promise<PusulaDurumu> {
  const k = await yetkiIste("satis.iade", "satis.fatura");
  const x = await db.iade.findUnique({ where: { id: iadeId }, include: { satis: { select: { saticiId: true, cari: { select: { vkn: true } } } } } });
  if (!x || kendiDisi(k, x.satis.saticiId) || x.iptalZamani || !giderPusulasiOlur(x.satis.cari, x)) return { hata: "Bu iadeye gider pusulası düzenlenemez." };
  const y = pusulaNoOku(f.get("no"));
  if ("hata" in y) return y;
  if (x.giderPusulasiNo && !y.no) return { hata: "Düzeltilecek numarayı yazın." };
  let denenen = y.no;
  try {
    const oldu = await db.$transaction(async (tx) => {
      const simdi = new Date();
      const no = y.no ?? (await belgeNoAl(tx, "GIDER_PUSULASI", simdi));
      denenen = no;
      // iki sekmede aynı anda verilirse ikincisi ilkinin üstüne yazmaz, seri numarası da geri döner
      const { count } = await tx.iade.updateMany({ where: { id: iadeId, giderPusulasiNo: x.giderPusulasiNo }, data: { giderPusulasiNo: no, giderPusulasiTarihi: x.giderPusulasiTarihi ?? simdi } });
      if (!count) throw new Degisti();
      await tx.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: x.giderPusulasiNo ? "GUNCELLE" : "EKLE", tablo: "GiderPusulasi", kayitId: String(iadeId), detay: { no, onceki: x.giderPusulasiNo } } });
      return true;
    });
    if (!oldu) return { hata: "Numara verilemedi." };
  } catch (e) {
    if (e instanceof Degisti) return { hata: "Bu pusulaya az önce numara verildi; sayfayı yenileyin." };
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return { hata: y.no ? `${denenen} numarası başka bir pusulada kullanılmış.` : `Sıradaki numara (${denenen}) daha önce elle yazılmış. Ayarlar → Belge serileri'nde Gider pusulası son numarasını ilerletin.` };
    throw e;
  }
  revalidatePath(`/yazdir/gider-pusulasi/${iadeId}`);
  revalidatePath(`/satislar/${x.satisId}`);
}

class Degisti extends Error {}

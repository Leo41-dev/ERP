import { csv } from "@/lib/analizHesap";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { urunFiltresi } from "@/lib/stokTanim";

export async function GET(istek: Request) {
  const k = await yetkiIste("rapor.aktar");
  await yetkiIste("stok.gor");
  await yetkiIste("maliyet");
  const p = new URL(istek.url).searchParams;
  const where = { ...urunFiltresi({ q: p.get("q"), grup: p.get("grup"), marka: p.get("marka"), model: p.get("model") }), aktif: true };
  const urunler = await db.urun.findMany({ where, include: { grup: true, marka: true, tedarikci: { select: { unvan: true } } }, orderBy: [{ grup: { ad: "asc" } }, { ad: "asc" }] });
  const metin = csv({
    anahtar: "stok", baslik: "Stok", aciklama: "",
    kolonlar: [
      { ad: "Kod", tur: "metin" }, { ad: "Ürün", tur: "metin" }, { ad: "Grup", tur: "metin" }, { ad: "Marka", tur: "metin" }, { ad: "Barkod", tur: "metin" }, { ad: "Raf", tur: "metin" },
      { ad: "Miktar", tur: "adet" }, { ad: "Birim", tur: "metin" }, { ad: "Kritik seviye", tur: "adet" }, { ad: "Satış fiyatı (KDV dahil)", tur: "tl" }, { ad: "Ort. maliyet (KDV hariç)", tur: "tl" }, { ad: "Stok değeri", tur: "tl" },
      { ad: "Üretici / OEM kodu", tur: "metin" }, { ad: "Eşdeğer kodlar", tur: "metin" }, { ad: "Tedarikçi", tur: "metin" }, { ad: "Tedarikçi kodu", tur: "metin" }, { ad: "Açıklama", tur: "metin" },
    ],
    satirlar: urunler.map((u) => {
      const m = Number(u.miktar), o = u.ortMaliyet === null ? null : Number(u.ortMaliyet);
      return [u.kod, u.ad, u.grup?.ad ?? "", u.marka?.ad ?? "", u.barkod ?? "", u.raf ?? "", u.tur === "HIZMET" ? null : m, u.birim, u.kritikStok === null ? null : Number(u.kritikStok), u.satisFiyati === null ? null : Number(u.satisFiyati), o, m > 0 && o !== null ? m * o : null, u.ureticiKodu ?? "", u.esdegerKodlar ?? "", u.tedarikci?.unvan ?? "", u.tedarikciKodu ?? "", (u.aciklama ?? "").replace(/\s*\n\s*/g, " · ")];
    }),
  });
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "RAPOR_AKTAR", tablo: "Urun", kayitId: "stok", detay: { kayit: urunler.length } } });
  const gun = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  return new Response(metin, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="stok-${gun}.csv"`, "Cache-Control": "no-store" } });
}

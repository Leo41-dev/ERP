import { notFound } from "next/navigation";
import { BaglantiButon, Kart, SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { depoSecimi, depoluUrunler } from "@/lib/depo";
import { yetkiIste } from "@/lib/oturum";
import { URUN_VERGILERI, urunBulunan } from "@/lib/urunVergi";
import { yetkiVar } from "@/lib/yetki";
import { TransferFormu } from "../TransferFormu";

export const metadata = { title: "Depo transferi" };

export default async function YeniTransfer({ searchParams }: { searchParams: Promise<{ urun?: string }> }) {
  const k = await yetkiIste("stok.transfer");
  if (!k.cokluDepo) notFound();
  const secim = await depoSecimi(k);
  const urunId = Number((await searchParams).urun);
  const u = Number.isInteger(urunId) && urunId > 0 ? await db.urun.findFirst({ where: { id: urunId, tur: { notIn: ["ARAC", "HIZMET"] } }, include: URUN_VERGILERI }) : null;
  const ilk = u ? (await depoluUrunler([urunBulunan(u)]))[0] : null;
  // karttan gelindiyse malın olduğu depo seçilir
  const kaynak = (ilk && secim?.depolar.find((d) => (ilk.depolar?.[d.id] ?? 0) > 0 && (d.id === secim.secili || !((ilk.depolar?.[secim.secili] ?? 0) > 0)))?.id) ?? secim?.secili;
  return (
    <>
      <SayfaBaslik baslik="Depolar arası transfer" aciklama="Kaydedince mal çıkan depodan düşer, giren depoya eklenir. Ürünün toplam miktarı ve maliyeti değişmez." />
      {secim && kaynak ? (
        <TransferFormu depolar={secim.depolar} kaynak={kaynak} hedef={secim.depolar.find((d) => d.id !== kaynak)!.id} ilk={ilk} teslimEden={k.adSoyad} />
      ) : (
        <Kart><p className="mb-3 text-sm">Transfer için en az iki aktif depo gerekir.</p>{yetkiVar(k, "ayarlar") && <BaglantiButon href="/ayarlar/stok">Depo ekle</BaglantiButon>}</Kart>
      )}
    </>
  );
}

import { SayfaBaslik } from "@/components/ui";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { depoSecimi } from "@/lib/depo";
import { korSayimMi } from "@/lib/malKabul";
import { yetkiIste } from "@/lib/oturum";
import { kabulBekleyenSiparisler } from "@/lib/siparis";
import { KabulAcFormu } from "../KabulAcFormu";

export const metadata = { title: "Yeni mal kabul" };

export default async function YeniKabul({ searchParams }: { searchParams: Promise<{ efatura?: string; siparis?: string }> }) {
  const k = await yetkiIste("stok.kabul");
  const p = await searchParams;
  const [tedarikciler, siparisler, kor] = await Promise.all([
    db.cari.findMany({ where: { rol: { in: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] }, ...KULLANILABILIR }, orderBy: { unvan: "asc" }, select: { id: true, unvan: true } }),
    kabulBekleyenSiparisler(db),
    korSayimMi(k),
  ]);
  const siparis = siparisler.find((x) => x.id === Number(p.siparis));
  return (
    <>
      <SayfaBaslik baslik="Yeni mal kabul" aciklama="Mal kapıya geldi: kimden ve hangi belgeyle geldiğini yazın, sonraki ekranda sayın. Sayım bitene kadar stok değişmez." />
      {p.siparis && !siparis && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Bu siparişten yeni kabul açılamıyor: kalanı yok, kapatılmış ya da sayımı süren bir kabulü var.</p>}
      <KabulAcFormu depolar={await depoSecimi(k)} tedarikciler={tedarikciler} bugun={bugunTr()} efatura={p.efatura} kor={kor} siparisId={siparis?.id}
        siparisler={kor ? siparisler.map((x) => ({ ...x, satirlar: [] })) : siparisler} />
    </>
  );
}

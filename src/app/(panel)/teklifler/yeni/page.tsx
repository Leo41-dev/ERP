import { SayfaBaslik } from "@/components/ui";
import { surecSuzgeci } from "@/lib/akis";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yalnizKendi } from "@/lib/yetki";
import { teklifKaydet } from "../eylem";
import { TeklifFormu } from "../TeklifFormu";
import { TEKLIF_KALEMLERI, baslangicYap, formVerisi } from "../veri";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export default async function YeniTeklif({ searchParams }: { searchParams: Promise<{ kopya?: string; surec?: string }> }) {
  const k = await yetkiIste("teklif");
  const p = await searchParams;
  const kopyaId = Number(p.kopya) || null;
  const [v, kopya] = await Promise.all([
    formVerisi(),
    kopyaId ? db.teklif.findFirst({ where: { id: kopyaId, ...yalnizKendi(k) }, include: TEKLIF_KALEMLERI }) : null,
  ]);
  const surecId = Number(p.surec) || kopya?.surecId || null;
  const surec = surecId ? await db.surec.findFirst({ where: { id: surecId, durum: "ACIK", ...surecSuzgeci(k) }, include: { cari: true } }) : null;
  const baslangic = baslangicYap(kopya, v.gecerlilik);
  if (surec && !kopya) {
    Object.assign(baslangic, { musteriAd: surec.cari?.unvan ?? surec.musteriAd, telefon: surec.cari?.telefon ?? surec.telefon ?? "", eposta: surec.cari?.eposta ?? surec.eposta ?? "", kimlikNo: surec.cari?.tckn ?? surec.cari?.vkn ?? "" });
    // ilgilendiği araç bir modele denk geliyorsa ilk satır hazır gelir
    const m = v.modeller.find((x) => x.etiket.toLocaleUpperCase("tr-TR") === surec.ilgi?.toLocaleUpperCase("tr-TR"));
    if (m) baslangic.kalemler = [{ aciklama: m.etiket, modelId: m.id, urun: null, miktar: "1", fiyat: "", kdv: "0.2", otv: String(m.otv ?? 0) }];
  }
  return (
    <>
      <SayfaBaslik baslik={kopya ? `Yeni teklif (${belgeNoGoster(kopya.belgeNo, kopya.teklifNo)} numaralı tekliften kopya)` : "Yeni teklif"} aciklama="Fiyatlar vergiler dahil yazılır; ÖTV ve KDV kırılımı tutardan hesaplanır." />
      <TeklifFormu eylem={teklifKaydet.bind(null, null)} {...v} baslangic={baslangic} surecId={surec?.id} dugme="Teklifi kaydet" />
    </>
  );
}

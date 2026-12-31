import { SayfaBaslik } from "@/components/ui";
import { surecSuzgeci } from "@/lib/akis";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yalnizKendi } from "@/lib/yetki";
import { teklifKaydet, teklifMusterisi } from "../eylem";
import { TeklifFormu } from "../TeklifFormu";
import { TEKLIF_KALEMLERI, baslangicYap, formVerisi } from "../veri";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export default async function YeniTeklif({ searchParams }: { searchParams: Promise<{ kopya?: string; surec?: string; cari?: string }> }) {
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
  const secilen = Number(p.cari) && !kopya && !surec ? await teklifMusterisi(Number(p.cari)) : null;
  if (secilen) Object.assign(baslangic, secilen, { cari: { id: Number(p.cari), unvan: secilen.musteriAd, telefon: secilen.telefon || null } });
  if (surec && !kopya) {
    Object.assign(baslangic, { cari: surec.cari && { id: surec.cari.id, unvan: surec.cari.unvan, telefon: surec.cari.telefon }, musteriAd: surec.cari?.unvan ?? surec.musteriAd, telefon: surec.cari?.telefon ?? surec.telefon ?? "", eposta: surec.cari?.eposta ?? surec.eposta ?? "", kimlikNo: surec.cari?.tckn ?? surec.cari?.vkn ?? "" });
    // ilgilendiği araç bir modele denk geliyorsa ilk satır hazır gelir
    const m = v.modeller.find((x) => x.etiket.toLocaleUpperCase("tr-TR") === surec.ilgi?.toLocaleUpperCase("tr-TR"));
    if (m) baslangic.kalemler = [{ aciklama: m.etiket, modelId: m.id, urun: null, miktar: "1", fiyat: m.fiyat?.toLocaleString("tr-TR", { useGrouping: false }) ?? "", kdv: "0.2", otv: String(m.otv ?? 0) }];
  }
  return (
    <>
      <SayfaBaslik baslik={kopya ? `Yeni teklif (${belgeNoGoster(kopya.belgeNo, kopya.teklifNo)} numaralı tekliften kopya)` : "Yeni teklif"} aciklama="Fiyatlar vergiler dahil yazılır; ÖTV ve KDV kırılımı tutardan hesaplanır." />
      <TeklifFormu eylem={teklifKaydet.bind(null, null)} {...v} baslangic={baslangic} surecId={surec?.id} dugme="Teklifi kaydet" />
    </>
  );
}

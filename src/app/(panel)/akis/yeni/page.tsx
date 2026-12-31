import { SayfaBaslik } from "@/components/ui";
import { akisAyarlari } from "@/lib/akis";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { surecKaydet } from "../eylem";
import { SurecFormu } from "../SurecFormu";
import { modelAdlari } from "../veri";

export default async function YeniGorusme({ searchParams }: { searchParams: Promise<{ cari?: string }> }) {
  const k = await yetkiIste("akis");
  const cariId = Number((await searchParams).cari) || null;
  const [ayar, oneriler, cari] = await Promise.all([akisAyarlari(), modelAdlari(), cariId && yetkiVar(k, "cari.gor") ? db.cari.findUnique({ where: { id: cariId } }) : null]);
  return (
    <>
      <SayfaBaslik baslik="Yeni görüşme" aciklama={cari ? `Kayıtlı müşteri: ${cari.unvan}` : "Müşteri kaydı satış yapılınca açılır; şimdilik ad ve telefon yeterli."} />
      <SurecFormu eylem={surecKaydet.bind(null, null, cari?.id ?? null)} ilk={cari ? { musteriAd: cari.unvan, telefon: cari.telefon ?? "", eposta: cari.eposta ?? "", kaynak: ayar.kaynaklar.find((x) => /eski/i.test(x)) ?? "" } : undefined} kaynaklar={ayar.kaynaklar} oneriler={oneriler} dugme="Görüşmeyi kaydet" />
    </>
  );
}

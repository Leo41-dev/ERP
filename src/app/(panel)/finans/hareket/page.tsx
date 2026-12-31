import { CariOzet } from "@/components/CariOzet";
import { Kart, SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { cariDovizi, dovizAcik } from "@/lib/doviz";
import { ODEME_HESABI, PORTFOY, odemeYontemleri } from "@/lib/finans";
import { HESAP_BOLUMLERI, bolumOku, hesapBolumu } from "@/lib/hesapBolum";
import { KAPAMA_ANAHTARI } from "@/lib/kapamaHesap";
import { yetkiIste } from "@/lib/oturum";
import { ayAdi } from "@/lib/personelHesap";
import { beklenenTutar, tekrarlayanlar } from "@/lib/tekrar";
import { donemMi } from "@/lib/tekrarHesap";
import { HareketFormu } from "../Formlar";
import { OdemeSekmeleri } from "../OdemeSekmeleri";

export const metadata = { title: "Hesap hareketi" };

export default async function YeniHareket({ searchParams }: { searchParams: Promise<{ bolum?: string; hesap?: string; tur?: string; cari?: string; tutar?: string; tekrar?: string; donem?: string; fatura?: string }> }) {
  await yetkiIste("finans.islem");
  const p = await searchParams;
  const bolum = bolumOku(p.bolum);
  const cariId = Number(p.cari) || 0;
  const [doviz, birim] = await Promise.all([dovizAcik(), cariDovizi(db, cariId)]);
  const [hesaplar, yontemler, kategoriler, oranlar, cari] = await Promise.all([
    // masraf, gelir ve virman dövizli hesapta da olur; cariye bağlı hareket yalnız TL hesaptan, dövizli caride kendi dövizinin hesabından da
    db.finansHesabi.findMany({ where: birim ? { aktif: true, paraBirimi: { in: ["TRY", birim] } } : cariId ? ODEME_HESABI : { aktif: true }, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true, tur: true, paraBirimi: true } }),
    odemeYontemleri(),
    db.finansKategori.findMany({ where: { aktif: true }, orderBy: { ad: "asc" }, select: { id: true, ad: true, tur: true } }),
    db.kdvOrani.findMany({ where: { aktif: true, oran: { gt: 0 } }, orderBy: { oran: "desc" }, select: { oran: true } }),
    cariId ? db.cari.findUnique({ where: { id: cariId }, select: { id: true, unvan: true, telefon: true } }) : null,
  ]);
  // tekrarlayan giderin bir dönemi ödeniyor: form dolu gelir, kayıt o döneme bağlanır
  const t = Number(p.tekrar) > 0 && donemMi(p.donem ?? "") ? (await tekrarlayanlar({ id: Number(p.tekrar) || 0 }))[0] : undefined;
  const tekrar = t && { id: t.id, donem: p.donem!, ad: `${t.ad}, ${ayAdi(p.donem!)}`, kategoriId: String(t.kategoriId ?? ""), kdvOrani: t.kdvOrani ? String(Number(t.kdvOrani)) : "" };
  const ongorulen = t && beklenenTutar(t);
  const tutar = ongorulen ? ongorulen.toFixed(2).replace(".", ",") : /^\d+([.,]\d{1,2})?$/.test(p.tutar ?? "") ? p.tutar : undefined;
  const fatura = KAPAMA_ANAHTARI.test(p.fatura ?? "") ? p.fatura : undefined;
  return (
    <>
      <SayfaBaslik baslik={cari && p.tur === "CIKIS" ? "Ödeme yap" : bolum ? `${HESAP_BOLUMLERI[bolum].ad} hareketi` : "Hesap hareketi"} aciklama={tekrar ? [tekrar.ad, cari?.unvan].filter(Boolean).join(" · ") : cari ? cari.unvan : "Masraf, diğer gelir, tedarikçi ödemesi ya da hesaplar arası virman."} />
      <div className={cari ? "esit grid gap-4 lg:grid-cols-[22rem_1fr]" : ""}>
      {cari && <CariOzet cariId={cari.id} />}
      <div className="min-w-0">
      {cari && !tekrar && p.tur === "CIKIS" && <OdemeSekmeleri secili="para" cariId={cari.id} tutar={tutar} />}
      <Kart>
        {hesaplar.some((x) => !bolum || hesapBolumu(x.tur) === bolum) ? (
          <HareketFormu doviz={doviz} bolum={bolum} hesaplar={hesaplar} yontemler={yontemler.filter((y) => !PORTFOY.includes(y.tur))} kategoriler={kategoriler} kdvOranlari={oranlar.map((x) => Number(x.oran))} hesapId={Number(p.hesap) || t?.hesapId || undefined} tekrar={tekrar} tur={p.tur} cari={cari} tutar={tutar} fatura={fatura} bugun={bugunTr()} />
        ) : (
          <p className="text-sm text-zinc-600">Önce {bolum ? HESAP_BOLUMLERI[bolum].ad : "Kasa ya da Banka"} sayfasından bir hesap açın.</p>
        )}
      </Kart>
      </div>
      </div>
    </>
  );
}

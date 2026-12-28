import { CariOzet } from "@/components/CariOzet";
import { Kart, SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { ODEME_HESABI, PORTFOY, odemeYontemleri } from "@/lib/finans";
import { yetkiIste } from "@/lib/oturum";
import { HareketFormu } from "../Formlar";

export const metadata = { title: "Hesap hareketi" };

export default async function YeniHareket({ searchParams }: { searchParams: Promise<{ hesap?: string; tur?: string; cari?: string; tutar?: string }> }) {
  await yetkiIste("finans.islem");
  const p = await searchParams;
  const cariId = Number(p.cari) || 0;
  const [hesaplar, yontemler, kategoriler, cari] = await Promise.all([
    // masraf, gelir ve virman dövizli hesapta da olur; cariye bağlı hareket yalnız TL hesaptan
    db.finansHesabi.findMany({ where: cariId ? ODEME_HESABI : { aktif: true }, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true } }),
    odemeYontemleri(),
    db.finansKategori.findMany({ where: { aktif: true }, orderBy: { ad: "asc" }, select: { id: true, ad: true, tur: true } }),
    cariId ? db.cari.findUnique({ where: { id: cariId }, select: { id: true, unvan: true, telefon: true } }) : null,
  ]);
  const tutar = /^\d+([.,]\d{1,2})?$/.test(p.tutar ?? "") ? p.tutar : undefined;
  return (
    <>
      <SayfaBaslik baslik={cari && p.tur === "CIKIS" ? "Ödeme yap" : "Hesap hareketi"} aciklama={cari ? cari.unvan : "Masraf, diğer gelir, tedarikçi ödemesi ya da hesaplar arası virman."} />
      <div className={cari ? "grid items-start gap-4 lg:grid-cols-[22rem_1fr]" : ""}>
      {cari && <CariOzet cariId={cari.id} />}
      <Kart>
        {hesaplar.length ? (
          <HareketFormu hesaplar={hesaplar} yontemler={yontemler.filter((y) => !PORTFOY.includes(y.tur))} kategoriler={kategoriler} hesapId={Number(p.hesap) || undefined} tur={p.tur} cari={cari} tutar={tutar} bugun={bugunTr()} />
        ) : (
          <p className="text-sm text-zinc-600">Önce Banka ve kasa sayfasından bir hesap açın.</p>
        )}
      </Kart>
      </div>
    </>
  );
}

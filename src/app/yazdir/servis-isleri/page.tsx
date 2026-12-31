import { BelgeKimligi } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, tarihSaat, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { gunBasi, gunKaydir, gunKodu, randevuZamani, saatKodu, sureYazisi } from "@/lib/randevuHesap";
import { servisAyarlari } from "@/lib/servis";
import { ACIK_DURUMLAR, SERVIS_DURUM_AD, sureDurumu } from "@/lib/servisHesap";

export const metadata = { title: "Günün servis işleri" };

const kenar = "border border-zinc-800 px-1.5 py-1 align-top";
const arac = (x: { marka: string | null; model: string | null; cihaz: string; plaka: string | null }) => [[x.marka, x.model].filter(Boolean).join(" ") || x.cihaz, x.plaka].filter(Boolean).join(" · ");

/** Sabah panoya asılan kâğıt: o günün randevuları ve atölyedeki açık işler, teknisyene göre. Ücret yazmaz. */
export default async function ServisIsleri({ searchParams }: { searchParams: Promise<{ gun?: string; teknisyen?: string }> }) {
  await yetkiIste("servis.islem");
  const p = await searchParams, simdi = new Date(), bugun = gunKodu(simdi);
  const gun = p.gun && randevuZamani(p.gun, "12:00") ? p.gun : bugun, teknisyenId = Number(p.teknisyen) || null;
  const suz = teknisyenId ? { teknisyenId } : {}, teknisyen = { select: { adSoyad: true } };
  const [randevular, isler, ayar] = await Promise.all([
    db.servisRandevu.findMany({ where: { ...suz, durum: { in: ["BEKLIYOR", "GELDI"] }, tarih: { gte: randevuZamani(gun, "00:00")!, lt: randevuZamani(gunKaydir(gun, 1), "00:00")! } }, orderBy: { tarih: "asc" }, include: { teknisyen } }),
    db.servisKaydi.findMany({ where: { ...suz, durum: { in: ACIK_DURUMLAR } }, orderBy: [{ sozTarihi: { sort: "asc", nulls: "last" } }, { kabulTarihi: "asc" }], include: { cari: { select: { unvan: true, telefon: true } }, teknisyen } }),
    servisAyarlari(),
  ]);
  const adlar = [...new Set([...randevular, ...isler].map((x) => x.teknisyen?.adSoyad ?? ""))].sort((a, b) => (a ? (b ? a.localeCompare(b, "tr") : -1) : 1));
  const baslik = (l: string[]) => <tr className="bg-zinc-200 text-left">{l.map((b) => <th key={b} className={`${kenar} ${b === "Not" ? "w-[15%]" : b === "✓" ? "w-7 text-center" : ""}`}>{b}</th>)}</tr>;
  return (
    <main className="mx-auto max-w-[277mm] bg-white p-6 text-[11px] text-zinc-900 print:max-w-none print:p-0">
      <style>{`@page { size: A4 landscape; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; }`}</style>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      <table className="w-full border-collapse">
        <tbody>
          <tr><td className={kenar}><BelgeKimligi firmaId={null} /></td><td className={`${kenar} w-[28%]`}><p><b>Randevu:</b> {randevular.length}</p><p><b>Atölyedeki iş:</b> {isler.length}</p><p><b>Basım:</b> {tarihSaat(simdi)}</p></td></tr>
          <tr><th colSpan={2} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>GÜNÜN SERVİS İŞLERİ · {new Date(`${gun}T12:00:00Z`).toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).toLocaleUpperCase("tr-TR")}</th></tr>
        </tbody>
      </table>
      {adlar.length === 0 && <p className="mt-4 text-center">Bu gün için randevu ve açık iş yok.</p>}
      {adlar.map((ad) => {
        const r = randevular.filter((x) => (x.teknisyen?.adSoyad ?? "") === ad), l = isler.filter((x) => (x.teknisyen?.adSoyad ?? "") === ad);
        return (
          <section key={ad} className="mt-3">
            <h2 className="mb-1 text-[13px] font-bold">{ad || "Teknisyen atanmadı"}</h2>
            {r.length > 0 && (
              <table className="mb-1.5 w-full border-collapse">
                <thead>{baslik(["✓", "Randevu", "Müşteri", "Araç", "Yapılacak iş", "Not"])}</thead>
                <tbody>{r.map((x) => <tr key={x.id}><td className={`${kenar} text-center`}>☐</td><td className={`${kenar} w-28 whitespace-nowrap`}><b>{saatKodu(x.tarih)}</b> · {sureYazisi(x.sureDk)}{x.durum === "GELDI" && <span className="block">geldi</span>}</td><td className={`${kenar} w-36`}>{x.musteriAd}{x.telefon && <span className="block">{telefonGoster(x.telefon)}</span>}</td><td className={`${kenar} w-36`}>{arac(x)}</td><td className={kenar}>{x.konu}</td><td className={kenar} /></tr>)}</tbody>
              </table>
            )}
            {l.length > 0 && (
              <table className="w-full border-collapse">
                <thead>{baslik(["✓", "Servis no", "Müşteri", "Araç", "Arıza ve tespit", "Durum", "Teslim günü", "Not"])}</thead>
                <tbody>{l.map((x) => {
                  const sure = sureDurumu(x, simdi, ayar.azamiGun, ayar.uyariGun, ayar.tatiller), gecti = x.durum !== "HAZIR" && !!x.sozTarihi && x.sozTarihi < gunBasi(simdi);
                  return <tr key={x.id}><td className={`${kenar} text-center`}>☐</td><td className={`${kenar} w-20 whitespace-nowrap`}>{belgeNoGoster(x.belgeNo, x.servisNo)}</td><td className={`${kenar} w-36`}>{x.cari.unvan}{x.cari.telefon && <span className="block">{telefonGoster(x.cari.telefon)}</span>}</td><td className={`${kenar} w-36`}>{arac(x)}{x.garanti && <b className="block">Garanti</b>}</td><td className={kenar}>{x.sikayet}{x.onTespit && <span className="block text-zinc-700">{x.onTespit}</span>}</td><td className={`${kenar} w-24`}>{SERVIS_DURUM_AD[x.durum]}</td><td className={`${kenar} w-20`}>{x.sozTarihi ? tarih(x.sozTarihi) : "-"}{gecti && <b className="block">günü geçti</b>}{sure?.seviye === "gecikti" && <b className="block">yasal süre aşıldı</b>}</td><td className={kenar} /></tr>;
                })}</tbody>
              </table>
            )}
          </section>
        );
      })}
    </main>
  );
}

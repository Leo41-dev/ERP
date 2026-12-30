import { notFound } from "next/navigation";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { miktar, tarih, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { musteriSiparisOku } from "@/lib/musteriSiparis";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Müşteri siparişi" };

const kenar = "border border-zinc-800 px-2 py-1";

/** Müşteriye verilen sipariş fişi. Ödeme burada yazmaz: kaporanın makbuzu ayrı basılır. */
export default async function MusteriSiparisiYazdir({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("musteriSiparisi");
  const s = await musteriSiparisOku(db, Number((await params).id));
  if (!s) notFound();
  const fiyatli = s.satirlar.some((x) => x.fiyat !== null), notlu = s.satirlar.some((x) => x.not), eksik = s.satirlar.some((x) => x.fiyat === null);
  const toplam = s.satirlar.reduce((t, x) => t + x.miktar * (x.fiyat ?? 0), 0);
  return (
    <main className="mx-auto max-w-[200mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; }`}</style>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={2}><BelgeKimligi firmaId={null} /></td>
            <td className={`${kenar} w-[34%]`} colSpan={2}><p><b>Sipariş no:</b> {s.belgeNo}</p><p><b>Tarih:</b> {tarih(s.tarih)}</p>{s.sozTarihi && <p><b>Tahmini geliş:</b> {tarih(s.sozTarihi)}</p>}</td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>MÜŞTERİ SİPARİŞİ{s.iptalZamani ? " (İPTAL)" : ""}</th></tr>
          <tr><td className={`${kenar} w-[16%] bg-zinc-50 font-semibold`}>MÜŞTERİ</td><td className={kenar}>{s.cari.unvan}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>TELEFON</td><td className={kenar}>{telefonGoster(s.cari.telefon)}</td></tr>
          {s.servis && <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>SERVİS</td><td className={kenar} colSpan={3}>{belgeNoGoster(s.servis.belgeNo, s.servis.servisNo)} · {[s.servis.cihaz, s.servis.marka, s.servis.model, s.servis.plaka].filter(Boolean).join(" ")}</td></tr>}
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["#", "İstenen ürün", "Miktar", ...(notlu ? ["Not"] : []), ...(fiyatli ? ["Birim fiyat", "Tutar"] : [])].map((b) => <th key={b} className={`${kenar} text-left`}>{b}</th>)}</tr></thead>
        <tbody>
          {s.satirlar.map((x) => (
            <tr key={x.id}>
              <td className={`${kenar} w-6`}>{x.sira}</td>
              <td className={kenar}>{x.ad}</td>
              <td className={`${kenar} whitespace-nowrap text-right font-semibold`}>{miktar(x.miktar)} {x.birim}</td>
              {notlu && <td className={kenar}>{x.not ?? ""}</td>}
              {fiyatli && <td className={`${kenar} whitespace-nowrap text-right`}>{x.fiyat === null ? "-" : tl(x.fiyat)}</td>}
              {fiyatli && <td className={`${kenar} whitespace-nowrap text-right`}>{x.fiyat === null ? "-" : tl(x.miktar * x.fiyat)}</td>}
            </tr>
          ))}
          {fiyatli && <tr><td colSpan={notlu ? 5 : 4} className={`${kenar} bg-zinc-50 text-right font-semibold`}>TOPLAM (vergiler dahil)</td><td className={`${kenar} whitespace-nowrap text-right font-bold`}>{tl(toplam)}</td></tr>}
        </tbody>
      </table>
      {fiyatli && eksik && <p className="mt-1 text-right text-[10px] text-zinc-600">Fiyatı yazılmayan ürünler toplama dahil değildir.</p>}
      {s.not && <p className="mt-3 whitespace-pre-line"><b>Not:</b> {s.not}</p>}
      <p className="mt-3">Ürün geldiğinde yukarıdaki telefondan aranırsınız.</p>
      <table className="mt-6 w-full table-fixed border-collapse">
        <tbody>
          <tr><th className={`${kenar} bg-zinc-200`}>SİPARİŞİ ALAN</th><th className={`${kenar} bg-zinc-200`}>MÜŞTERİ</th></tr>
          <tr><td className={`${kenar} h-20 text-center align-bottom`}>{s.olusturan}</td><td className={`${kenar} h-20 text-center align-bottom`}>{s.cari.unvan}</td></tr>
        </tbody>
      </table>
    </main>
  );
}

import { notFound } from "next/navigation";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { miktar, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { sayimFarki } from "@/lib/stokHesap";

export const metadata = { title: "Sayım tutanağı" };

const kenar = "border border-zinc-800 px-2 py-1";
const DURUM = { ACIK: " (AÇIK, KESİNLEŞMEDİ)", KAPALI: "", IPTAL: " (İPTAL)" };

/** Sayım tutanağı: sistemdeki ve sayılan miktar, fark ve imzalar. Tutar yazmaz; sayan personel de basabilir. */
export default async function SayimTutanagi({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("stok.sayim");
  const id = Number((await params).id);
  const s = Number.isInteger(id) ? await db.sayim.findUnique({ where: { id }, include: { satirlar: { include: { urun: true } } } }) : null;
  if (!s?.satirlar.length) notFound();
  const [ayar, firma] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true } })]);
  const satirlar = s.satirlar
    .map((x) => { const sistem = Number(x.sistem ?? x.urun.miktar); return { id: x.id, urun: x.urun, sistem, sayilan: Number(x.sayilan), fark: sayimFarki(Number(x.sayilan), sistem) }; })
    // rafa göre dolaşılarak kontrol edilir
    .sort((a, b) => (a.urun.raf ?? "\uffff").localeCompare(b.urun.raf ?? "\uffff", "tr") || a.urun.ad.localeCompare(b.urun.ad, "tr"));
  const eksik = satirlar.filter((x) => x.fark < 0).length, fazla = satirlar.filter((x) => x.fark > 0).length;
  const bitis = s.kapanis ?? s.iptalZamani;
  return (
    <main className="mx-auto max-w-[200mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; }`}</style>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={2}>
              <p className="text-[13px] font-bold">{ayar["belge.baslik"]}</p>
              {firma && <p className="text-[10px] text-zinc-600">{[firma.unvan, firma.adres, [firma.vergiDairesi, firma.vkn].filter(Boolean).join(" / ")].filter(Boolean).join(" · ")}</p>}
            </td>
            <td className={`${kenar} w-[34%]`} colSpan={2}><p><b>Sayım no:</b> {s.sayimNo}</p><p><b>{bitis ? "Bitiş" : "Basım"}:</b> {tarihSaat(bitis ?? new Date())}</p></td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>STOK SAYIM TUTANAĞI{DURUM[s.durum]}</th></tr>
          <tr><td className={`${kenar} w-[16%] bg-zinc-50 font-semibold`}>SAYIM</td><td className={kenar}>{s.aciklama}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>BAŞLANGIÇ</td><td className={kenar}>{tarihSaat(s.baslangic)}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>SONUÇ</td><td className={kenar} colSpan={3}>{satirlar.length} ürün sayıldı: {satirlar.length - eksik - fazla} tam, {eksik} eksik, {fazla} fazla</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["#", "Raf", "Kod", "Ürün", "Sistemde", "Sayılan", "Fark", "Birim"].map((b) => <th key={b} className={kenar}>{b}</th>)}</tr></thead>
        <tbody>
          {satirlar.map((x, i) => (
            <tr key={x.id} className={x.fark ? "bg-zinc-100" : ""}>
              <td className={kenar}>{i + 1}</td><td className={kenar}>{x.urun.raf ?? ""}</td><td className={`${kenar} whitespace-nowrap`}>{x.urun.kod}</td><td className={kenar}>{x.urun.ad}</td>
              <td className={`${kenar} text-right`}>{miktar(x.sistem)}</td><td className={`${kenar} text-right font-semibold`}>{miktar(x.sayilan)}</td><td className={`${kenar} text-right font-semibold`}>{x.fark > 0 ? "+" : ""}{miktar(x.fark)}</td><td className={kenar}>{x.urun.birim}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.iptalNedeni && <p className={`${kenar} mt-2`}><b>İptal nedeni:</b> {s.iptalNedeni} ({s.iptalEden})</p>}
      <table className="mt-2 w-full break-inside-avoid border-collapse">
        <tbody>
          <tr>{["SAYAN", "KONTROL EDEN", "ONAYLAYAN"].map((b) => <th key={b} className={`${kenar} w-1/3 bg-zinc-200`}>{b}</th>)}</tr>
          <tr>{[s.kaydeden, "", ""].map((b, i) => <td key={i} className={`${kenar} h-20 text-center align-bottom`}>{b}</td>)}</tr>
        </tbody>
      </table>
      <p className="mt-1 text-[10px] text-zinc-500">Sistemdeki miktar, ürünün sayıldığı andaki miktardır. Sayılmayan ürünler bu tutanakta yer almaz.{s.kapatan ? ` Kapatan: ${s.kapatan}.` : ""}</p>
    </main>
  );
}

import { notFound } from "next/navigation";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { miktar, tarih, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { KABUL_SATIR_AD, kabulSatirDurumu } from "@/lib/kabulHesap";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Mal kabul tutanağı" };

const kenar = "border border-zinc-800 px-2 py-1";

/** Mal kabul tutanağı: beklenen, gelen, hasarlı miktarlar ve imzalar. Fiyat yazmaz, tedarikçiye ve nakliyeciye verilebilir. */
export default async function Tutanak({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("DEPO", "MUHASEBE");
  const id = Number((await params).id);
  const x = Number.isInteger(id) ? await db.malKabul.findUnique({ where: { id }, include: { tedarikci: true, stokGiris: { select: { faturaNo: true } }, satirlar: { orderBy: { sira: "asc" }, include: { urun: true } } } }) : null;
  if (!x || x.durum === "SAYILIYOR") notFound();
  const [ayar, firma] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true } })]);
  const belgeli = x.satirlar.some((s) => s.beklenen !== null);
  const satirlar = x.satirlar
    .map((s) => ({ s, ...kabulSatirDurumu({ beklenen: s.beklenen === null ? null : Number(s.beklenen), gelen: Number(s.gelen), hasarli: Number(s.hasarli), hizmet: s.urun?.tur === "HIZMET" }, belgeli) }))
    .filter((y) => y.durum !== "HIZMET");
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
            <td className={`${kenar} w-[34%]`} colSpan={2}><p><b>No:</b> {x.belgeNo}</p><p><b>Geliş tarihi:</b> {tarih(x.tarih)}</p></td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>MAL KABUL TUTANAĞI{x.durum === "IPTAL" ? " (İPTAL)" : ""}</th></tr>
          <tr><td className={`${kenar} w-[16%] bg-zinc-50 font-semibold`}>TEDARİKÇİ</td><td className={kenar}>{x.tedarikci.unvan}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>İRSALİYE NO</td><td className={kenar}>{x.irsaliyeNo ?? "-"}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>TESLİM EDEN</td><td className={kenar}>{x.teslimEden ?? "-"}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>FATURA NO</td><td className={kenar}>{x.stokGiris?.faturaNo ?? x.faturaNo ?? "-"}</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["#", "Kod", "Ürün", ...(belgeli ? ["Belgede"] : []), "Gelen", "Hasarlı", "Kabul edilen", "Birim", "Sonuç"].map((b) => <th key={b} className={kenar}>{b}</th>)}</tr></thead>
        <tbody>
          {satirlar.map((y) => (
            <tr key={y.s.id}>
              <td className={kenar}>{y.s.sira}</td><td className={`${kenar} whitespace-nowrap`}>{y.s.urun?.kod ?? ""}</td><td className={kenar}>{y.s.urun?.ad ?? y.s.belgeAdi}{y.s.not && <span className="block text-[10px] italic text-zinc-600">{y.s.not}</span>}</td>
              {belgeli && <td className={`${kenar} text-right`}>{y.s.beklenen === null ? "-" : miktar(y.s.beklenen)}</td>}
              <td className={`${kenar} text-right`}>{miktar(y.s.gelen)}</td><td className={`${kenar} text-right`}>{miktar(y.s.hasarli)}</td><td className={`${kenar} text-right font-semibold`}>{miktar(y.kabul)}</td><td className={kenar}>{y.s.birim}</td>
              <td className={`${kenar} whitespace-nowrap`}>{[KABUL_SATIR_AD[y.durum][1], Number(y.s.hasarli) > 0 ? "hasarlı" : ""].filter(Boolean).join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {x.not && <p className={`${kenar} mt-2 whitespace-pre-line`}><b>Not:</b> {x.not}</p>}
      <table className="mt-2 w-full border-collapse">
        <tbody>
          <tr><th className={`${kenar} w-1/2 bg-zinc-200`}>TESLİM EDEN</th><th className={`${kenar} bg-zinc-200`}>TESLİM ALAN</th></tr>
          <tr><td className={`${kenar} h-20 text-center align-bottom`}>{x.teslimEden ?? ""}</td><td className={`${kenar} h-20 text-center align-bottom`}>{x.tamamlayan ?? x.acan}</td></tr>
        </tbody>
      </table>
      <p className="mt-1 text-[10px] text-zinc-500">{x.tamamlanma ? `Tamamlanma: ${tarihSaat(x.tamamlanma)}` : ""}</p>
    </main>
  );
}

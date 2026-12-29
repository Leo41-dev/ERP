import { notFound } from "next/navigation";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { aracVergisi, aracVergiToplami } from "@/lib/aracAlisIadeHesap";
import { tarih, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Tedarikçiye araç iadesi" };

const kenar = "border border-zinc-800 px-2 py-1";
const etiket = `${kenar} w-[18%] bg-zinc-50 font-semibold`;

export default async function AracIadeBelgesi({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("arac.iade");
  const id = Number((await params).id);
  const x = Number.isInteger(id) ? await db.aracAlisIade.findUnique({ where: { id }, include: { tedarikci: true, fatura: { select: { tarih: true } }, kalemler: { orderBy: { id: "asc" }, include: { arac: { include: { model: { include: { marka: true } } } } } } } }) : null;
  if (!x) notFound();
  const c = x.tedarikci;
  const satirlar = x.kalemler.map((y) => ({ y, tutar: Number(y.tutar), kdvOrani: Number(y.kdvOrani), otvOrani: Number(y.otvOrani) }));
  const t = aracVergiToplami(satirlar);
  return (
    <main className="mx-auto max-w-[200mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; }`}</style>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={2}><BelgeKimligi firmaId={null} /></td>
            <td className={kenar} colSpan={2}><p><b>No:</b> {x.belgeNo}</p><p><b>Tarih:</b> {tarih(x.tarih)}</p></td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>TEDARİKÇİYE ARAÇ İADE BELGESİ{x.iptalZamani ? " (İPTAL)" : ""}</th></tr>
          <tr><td className={etiket}>TEDARİKÇİ</td><td className={kenar}>{c.unvan}{c.vkn || c.tckn ? ` · ${c.vkn ?? c.tckn}` : ""}</td><td className={etiket}>ALIŞ FATURASI</td><td className={kenar}>{x.alisFaturaNo ?? "-"}{x.fatura && ` · ${tarih(x.fatura.tarih)}`}</td></tr>
          <tr><td className={etiket}>NEDEN</td><td className={kenar}>{x.neden}</td><td className={etiket}>İADE FATURASI</td><td className={kenar}>{x.faturaNo ?? "-"}</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["Şase no", "Motor no", "Marka / model", "Yıl", "Renk", "Vergisiz", "ÖTV", "KDV", "Toplam"].map((b) => <th key={b} className={kenar}>{b}</th>)}</tr></thead>
        <tbody>
          {satirlar.map(({ y, ...s }) => {
            const v = aracVergisi(s.tutar, s.kdvOrani, s.otvOrani), a = y.arac;
            return (
              <tr key={y.id}>
                <td className={`${kenar} font-mono`}>{y.sase}</td><td className={`${kenar} font-mono`}>{a.motorNo ?? "-"}</td>
                <td className={kenar}>{a.model ? [a.model.marka.ad, a.model.model, a.model.altModel].filter(Boolean).join(" ") : "-"}</td><td className={kenar}>{a.yil ?? "-"}</td><td className={kenar}>{a.renk ?? "-"}</td>
                <td className={`${kenar} text-right`}>{tl(v.matrah)}</td><td className={`${kenar} text-right`}>{tl(v.otv)}<br />{yuzde(s.otvOrani)}</td><td className={`${kenar} text-right`}>{tl(v.kdv)}<br />{yuzde(s.kdvOrani)}</td><td className={`${kenar} text-right`}>{tl(s.tutar)}</td>
              </tr>
            );
          })}
          <tr className="font-semibold"><td className={`${kenar} text-right`} colSpan={5}>TOPLAM</td>{[t.matrah, t.otv, t.kdv, t.toplam].map((n, i) => <td key={i} className={`${kenar} text-right`}>{tl(n)}</td>)}</tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <tbody>
          <tr><th className={`${kenar} w-1/2 bg-zinc-200`}>TESLİM EDEN</th><th className={`${kenar} bg-zinc-200`}>TESLİM ALAN</th></tr>
          <tr><td className={`${kenar} h-20 text-center align-bottom`}>{x.kaydeden}</td><td className={`${kenar} h-20`} /></tr>
        </tbody>
      </table>
      <p className="mt-1 text-[10px] text-zinc-500">Bu belge fatura yerine geçmez.</p>
    </main>
  );
}

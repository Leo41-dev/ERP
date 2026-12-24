import { notFound } from "next/navigation";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { miktar, tarih, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Alış iadesi" };

const kenar = "border border-zinc-800 px-2 py-1";
const etiket = `${kenar} w-[18%] bg-zinc-50 font-semibold`;

export default async function AlisIadeBelgesi({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("alis.iade");
  const id = Number((await params).id);
  const x = Number.isInteger(id) ? await db.alisIade.findUnique({ where: { id }, include: { stokGiris: { include: { tedarikci: true } }, kalemler: { orderBy: { id: "asc" }, include: { girisKalemi: { include: { urun: true } } } } } }) : null;
  if (!x) notFound();
  const [ayar, firma] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true } })]);
  const t = x.stokGiris.tedarikci;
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
            <td className={kenar} colSpan={2}><p><b>No:</b> {x.belgeNo}</p><p><b>Tarih:</b> {tarih(x.tarih)}</p></td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>TEDARİKÇİYE İADE BELGESİ{x.iptalZamani ? " (İPTAL)" : ""}</th></tr>
          <tr><td className={etiket}>TEDARİKÇİ</td><td className={kenar}>{t?.unvan ?? "-"}{t?.vkn || t?.tckn ? ` · ${t.vkn ?? t.tckn}` : ""}</td><td className={etiket}>ALIŞ FATURASI</td><td className={kenar}>{x.stokGiris.faturaNo ?? "-"} · {tarih(x.stokGiris.tarih)}</td></tr>
          <tr><td className={etiket}>NEDEN</td><td className={kenar}>{x.neden}</td><td className={etiket}>İADE FATURASI</td><td className={kenar}>{x.faturaNo ?? "-"}</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["Kod", "Ürün", "Geri gönderilen", "Teslim alınmayan", "Birim", "Birim fiyat", "KDV", "Tutar"].map((b) => <th key={b} className={kenar}>{b}</th>)}</tr></thead>
        <tbody>
          {x.kalemler.map((y) => (
            <tr key={y.id}>
              <td className={kenar}>{y.girisKalemi.urun.kod}</td><td className={kenar}>{y.girisKalemi.faturaAdi ?? y.girisKalemi.urun.ad}</td>
              <td className={`${kenar} text-right`}>{miktar(y.stoktan)}</td><td className={`${kenar} text-right`}>{miktar(y.alinmayan)}</td><td className={kenar}>{y.girisKalemi.urun.birim}</td>
              <td className={`${kenar} text-right`}>{tl(y.girisKalemi.birimFiyat)}</td><td className={`${kenar} text-right`}>{yuzde(y.girisKalemi.kdvOrani)}</td><td className={`${kenar} text-right`}>{tl(y.tutar)}</td>
            </tr>
          ))}
          {([["KDV HARİÇ", x.araToplam], ["KDV", x.kdvToplam], ["TOPLAM", x.genelToplam]] as const).map(([ad, d]) => <tr key={ad} className="font-semibold"><td className={`${kenar} text-right`} colSpan={7}>{ad}</td><td className={`${kenar} text-right`}>{tl(d)}</td></tr>)}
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

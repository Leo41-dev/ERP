import { notFound } from "next/navigation";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { miktar, tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Alış fişi" };

const kenar = "border border-zinc-800 px-2 py-1";

/** Alış fişi: tedarikçi faturasının program kaydı, dosyaya koymak için. Fiyatlar yalnız maliyet yetkisi olana yazılır. */
export default async function AlisFisi({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.giris");
  const maliyet = maliyetGorur(k), id = Number((await params).id);
  const g = Number.isInteger(id) ? await db.stokGiris.findUnique({ where: { id }, include: { tedarikci: true, malKabuller: { select: { belgeNo: true } }, kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { kod: true, ad: true, birim: true, raf: true } } } } } }) : null;
  if (!g) notFound();
  return (
    <main className="mx-auto max-w-[200mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; }`}</style>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={2}><BelgeKimligi firmaId={null} /></td>
            <td className={`${kenar} w-[34%]`} colSpan={2}><p><b>Giriş no:</b> {g.girisNo}</p><p><b>Fatura tarihi:</b> {tarih(g.tarih)}</p></td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>ALIŞ FİŞİ{g.iptalZamani ? " (İPTAL)" : ""}</th></tr>
          <tr><td className={`${kenar} w-[16%] bg-zinc-50 font-semibold`}>TEDARİKÇİ</td><td className={kenar}>{g.tedarikci?.unvan ?? "-"}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>FATURA NO</td><td className={kenar}>{g.faturaNo ?? "-"}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>VERGİ NO</td><td className={kenar}>{g.tedarikci?.vkn ?? "-"}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>MAL KABUL</td><td className={kenar}>{g.malKabuller.map((x) => x.belgeNo).join(", ") || "-"}</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["#", "Kod", "Ürün", "Raf", "Miktar", "Birim", ...(maliyet ? ["Birim fiyat", "KDV", "Tutar"] : [])].map((b) => <th key={b} className={kenar}>{b}</th>)}</tr></thead>
        <tbody>
          {g.kalemler.map((x) => (
            <tr key={x.id}>
              <td className={kenar}>{x.sira}</td><td className={`${kenar} whitespace-nowrap`}>{x.urun.kod}</td><td className={kenar}>{x.urun.ad}</td><td className={kenar}>{x.urun.raf ?? ""}</td><td className={`${kenar} text-right`}>{miktar(x.miktar)}</td><td className={kenar}>{x.urun.birim}</td>
              {maliyet && <><td className={`${kenar} text-right`}>{tl(x.birimFiyat)}</td><td className={`${kenar} text-right`}>{yuzde(x.kdvOrani)}</td><td className={`${kenar} text-right`}>{tl(x.tutar)}</td></>}
            </tr>
          ))}
        </tbody>
      </table>
      {maliyet && (
        <table className="ml-auto mt-2 w-[45%] break-inside-avoid border-collapse">
          <tbody>{([["KDV hariç", g.araToplam], ["KDV", g.kdvToplam], ["Toplam", g.genelToplam]] as const).map(([ad, t]) => <tr key={ad}><td className={`${kenar} bg-zinc-50 font-semibold`}>{ad}</td><td className={`${kenar} text-right font-semibold`}>{tl(t)}</td></tr>)}</tbody>
        </table>
      )}
      {g.not && <p className={`${kenar} mt-2 whitespace-pre-line`}><b>Not:</b> {g.not}</p>}
      {g.iptalNedeni && <p className={`${kenar} mt-2`}><b>İptal nedeni:</b> {g.iptalNedeni} ({g.iptalEden})</p>}
      <p className="mt-1 text-[10px] text-zinc-500">Kaydeden: {g.kaydeden}, {tarihSaat(g.olusturma)}. {maliyet ? "Birim fiyat ve satır tutarları KDV hariçtir. " : ""}Bu belge iç kayıttır, fatura yerine geçmez.</p>
    </main>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { miktar, tarih, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { siparisOku, tedarikciyeKod } from "@/lib/siparis";
import { siparisToplami } from "@/lib/siparisHesap";

export const metadata = { title: "Satın alma siparişi" };

const kenar = "border border-zinc-800 px-2 py-1";

/** Tedarikçiye verilecek sipariş formu. ?fiyat=0 fiyatsız basar; alış fiyatını göremeyene hep fiyatsız gelir. */
export default async function SiparisYazdir({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fiyat?: string }> }) {
  const k = await yetkiIste("stok.siparis");
  const s = await siparisOku(Number((await params).id));
  if (!s) notFound();
  const secilen = (await searchParams).fiyat !== "0", fiyatli = maliyetGorur(k) && secilen && s.satirlar.some((x) => x.birimFiyat !== null);
  const [ayar, firma] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true } })]);
  const t = siparisToplami(s.satirlar), c = s.tedarikci;
  const notlu = s.satirlar.some((x) => x.not);
  return (
    <main className="mx-auto max-w-[200mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; }`}</style>
      <div className="mb-3 flex items-center justify-end gap-4 print:hidden">
        {maliyetGorur(k) && <Link href={`/yazdir/siparis/${s.id}${secilen ? "?fiyat=0" : ""}`} className="text-sm underline">{secilen ? "Fiyatsız göster" : "Fiyatlı göster"}</Link>}
        <YazdirButon />
      </div>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={2}>
              <p className="text-[13px] font-bold">{ayar["belge.baslik"]}</p>
              {firma && <p className="text-[10px] text-zinc-600">{[firma.unvan, firma.adres, [firma.vergiDairesi, firma.vkn].filter(Boolean).join(" / ")].filter(Boolean).join(" · ")}</p>}
            </td>
            <td className={`${kenar} w-[34%]`} colSpan={2}><p><b>Sipariş no:</b> {s.belgeNo}</p><p><b>Tarih:</b> {tarih(s.tarih)}</p>{s.beklenenTarih && <p><b>İstenen teslim:</b> {tarih(s.beklenenTarih)}</p>}</td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>SATIN ALMA SİPARİŞİ{s.durum === "IPTAL" ? " (İPTAL)" : ""}</th></tr>
          <tr><td className={`${kenar} w-[16%] bg-zinc-50 font-semibold`}>TEDARİKÇİ</td><td className={kenar}>{c.unvan}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>VERGİ NO</td><td className={kenar}>{[c.vergiDairesi, c.vkn ?? c.tckn].filter(Boolean).join(" / ") || "-"}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>ADRES</td><td className={kenar}>{[c.acikAdres, c.ilce, c.il].filter(Boolean).join(", ") || "-"}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>TELEFON</td><td className={kenar}>{telefonGoster(c.telefon)}</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["#", "Parça no", "Ürün", "Miktar", ...(notlu ? ["Not"] : []), ...(fiyatli ? ["Birim fiyat", "KDV", "Tutar"] : [])].map((b) => <th key={b} className={`${kenar} text-left`}>{b}</th>)}</tr></thead>
        <tbody>
          {s.satirlar.map((x) => (
            <tr key={x.id}>
              <td className={`${kenar} w-6`}>{x.sira}</td>
              <td className={`${kenar} font-mono`}>{tedarikciyeKod(x) || "-"}</td>
              <td className={kenar}>{x.ad}</td>
              <td className={`${kenar} whitespace-nowrap text-right font-semibold`}>{miktar(x.miktar)} {x.birim}</td>
              {notlu && <td className={kenar}>{x.not ?? ""}</td>}
              {fiyatli && <td className={`${kenar} whitespace-nowrap text-right`}>{tl(x.birimFiyat)}</td>}
              {fiyatli && <td className={`${kenar} text-right`}>{yuzde(x.kdvOrani)}</td>}
              {fiyatli && <td className={`${kenar} whitespace-nowrap text-right`}>{x.birimFiyat === null ? "-" : tl(x.miktar * x.birimFiyat)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {fiyatli && (
        <table className="ml-auto mt-2 w-1/3 border-collapse">
          <tbody>
            {([["KDV HARİÇ", t.ara], ["KDV", t.kdv], ["GENEL TOPLAM", t.genel]] as const).map(([ad, v]) => <tr key={ad}><td className={`${kenar} bg-zinc-50 font-semibold`}>{ad}</td><td className={`${kenar} text-right ${ad === "GENEL TOPLAM" ? "font-bold" : ""}`}>{tl(v)}</td></tr>)}
          </tbody>
        </table>
      )}
      {fiyatli && t.fiyatsiz > 0 && <p className="mt-1 text-right text-[10px] text-zinc-600">{t.fiyatsiz} kalemin fiyatı yazılmamıştır, toplama dahil değildir.</p>}
      {s.not && <p className="mt-3 whitespace-pre-line"><b>Not:</b> {s.not}</p>}
      <table className="mt-6 w-full table-fixed border-collapse">
        <tbody>
          <tr><th className={`${kenar} bg-zinc-200`}>SİPARİŞİ VEREN</th><th className={`${kenar} bg-zinc-200`}>TEDARİKÇİ ONAYI</th></tr>
          <tr><td className={`${kenar} h-20 text-center align-bottom`}>{s.olusturan}</td><td className={`${kenar} h-20`} /></tr>
        </tbody>
      </table>
    </main>
  );
}

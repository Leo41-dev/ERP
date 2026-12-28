import { notFound } from "next/navigation";
import { YazdirButon } from "@/components/YazdirButon";
import { tarihSaat, telefonGoster, tl } from "@/lib/bicim";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { cariBakiye } from "@/lib/cari";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { tutarYazi } from "@/lib/sayiYazi";

export const metadata = { title: "Tediye makbuzu" };

const kenar = "border border-zinc-800 px-2 py-1";

/** Kasadan / bankadan cariye yapılan ödemenin belgesi (tedarikçiye ödeme, müşteriye para iadesi dışı ödemeler) */
export default async function Tediye({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await yetkiIste("finans.gor");
  const id = Number((await searchParams).id);
  const x = Number.isInteger(id) ? await db.hesapHareketi.findUnique({ where: { id }, include: { tanim: { select: { ad: true } }, cari: true, hesap: true, kategori: true } }) : null;
  if (!x || !x.cari || Number(x.cikis) <= 0) notFound();
  const c = x.cari;
  const [ayar, firma, bakiye] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true } }), cariBakiye(c.id)]);
  const tutar = Number(x.cikis);

  return (
    <main className="mx-auto max-w-[148mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A5; margin: 8mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`}</style>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={2}>
              <p className="text-[13px] font-bold">{ayar["belge.baslik"]}</p>
              {firma && <p className="text-[10px] text-zinc-600">{[firma.unvan, firma.adres, [firma.vergiDairesi, firma.vkn].filter(Boolean).join(" / ")].filter(Boolean).join(" · ")}</p>}
            </td>
            <td className={`${kenar} w-[34%]`}>
              <p><b>Makbuz No:</b> {x.belgeSeriNo ?? `T-${x.id}`}</p>
              <p><b>Tarih:</b> {tarihSaat(x.tarih)}</p>
            </td>
          </tr>
          <tr><th colSpan={3} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>TEDİYE MAKBUZU{x.iptalZamani ? " (İPTAL)" : ""}</th></tr>
          <tr><td className={`${kenar} w-[28%] bg-zinc-50 font-semibold`}>ÖDENEN</td><td className={kenar} colSpan={2}>{c.unvan}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>TCKN / VKN</td><td className={kenar} colSpan={2}>{c.tckn ?? c.vkn ?? "-"}{c.telefon ? ` · ${telefonGoster(c.telefon)}` : ""}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>ÖDEME</td><td className={kenar} colSpan={2}>{[x.tanim?.ad, x.hesap.ad].filter(Boolean).join(" · ")}{x.belgeNo ? ` · belge ${x.belgeNo}` : ""}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>AÇIKLAMA</td><td className={kenar} colSpan={2}>{[x.kategori?.ad, x.aciklama].filter(Boolean).join(" · ") || "-"}</td></tr>
          <tr className="font-bold"><td className={kenar}>TUTAR</td><td className={`${kenar} text-right text-[13px]`} colSpan={2}>{tl(tutar)}</td></tr>
          <tr><td className={`${kenar} italic`} colSpan={3}>{tutarYazi(tutar)}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>GÜNCEL CARİ BAKİYE</td><td className={kenar} colSpan={2}>{tl(Math.abs(bakiye.bakiye))} {bakiye.bakiye > 0.004 ? "(bize borçlu)" : bakiye.bakiye < -0.004 ? "(bizim borcumuz)" : ""}</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <tbody>
          <tr><th className={`${kenar} bg-zinc-200`}>ÖDEYEN</th><th className={`${kenar} bg-zinc-200`}>TESLİM ALAN</th></tr>
          <tr>
            <td className={`${kenar} h-16 text-center align-bottom`}>{x.kaydeden ?? ""}</td>
            <td className={`${kenar} h-16 text-center align-bottom`}>{c.unvan}</td>
          </tr>
        </tbody>
      </table>
    </main>
  );
}

import { notFound } from "next/navigation";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import type { Suzgecler } from "@/lib/liste";
import { sayilmayanlar } from "@/lib/listeler/depo";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Sayım listesi" };

const kenar = "border border-zinc-800 px-2 py-1";

/** Elle doldurulacak sayım kâğıdı: sayılmamış ürünler raf sırasıyla. Sistemdeki miktar yazmaz, sayan kişiyi yönlendirmesin. */
export default async function SayimListesi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("stok.sayim");
  const id = Number((await params).id), p = await searchParams;
  const s = Number.isInteger(id) ? await db.sayim.findUnique({ where: { id }, include: { depo: { select: { ad: true } } } }) : null;
  if (!s || s.durum !== "ACIK") notFound();
  const { where, orderBy } = await sayilmayanlar(s, p);
  const l = await db.urun.findMany({ where, orderBy, select: { id: true, kod: true, ad: true, barkod: true, raf: true, birim: true } });
  return (
    <main className="mx-auto max-w-[200mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; }`}</style>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar}><BelgeKimligi firmaId={null} /></td>
            <td className={`${kenar} w-[34%]`}><p><b>Sayım no:</b> {s.sayimNo}</p><p><b>Basım:</b> {tarihSaat(new Date())}</p><p><b>Ürün:</b> {l.length}</p></td>
          </tr>
          <tr><th colSpan={2} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>SAYIM LİSTESİ · {s.aciklama}{k.cokluDepo ? ` · ${s.depo.ad}` : ""}{p.raf ? ` · raf ${p.raf}` : ""}</th></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["#", "Raf", "Kod", "Barkod", "Ürün", "Birim", "Sayılan", "Not"].map((b) => <th key={b} className={`${kenar} ${b === "Sayılan" ? "w-[14%]" : b === "Not" ? "w-[16%]" : ""}`}>{b}</th>)}</tr></thead>
        <tbody>
          {l.map((x, i) => (
            <tr key={x.id} className="h-7">
              <td className={kenar}>{i + 1}</td><td className={kenar}>{x.raf ?? ""}</td><td className={`${kenar} whitespace-nowrap`}>{x.kod}</td><td className={`${kenar} whitespace-nowrap`}>{x.barkod ?? ""}</td><td className={kenar}>{x.ad}</td><td className={kenar}>{x.birim}</td><td className={kenar} /><td className={kenar} />
            </tr>
          ))}
        </tbody>
      </table>
      <table className="mt-2 w-full break-inside-avoid border-collapse">
        <tbody>
          <tr>{["SAYAN", "TARİH VE SAAT", "PROGRAMA GİREN"].map((b) => <th key={b} className={`${kenar} w-1/3 bg-zinc-200`}>{b}</th>)}</tr>
          <tr>{[0, 1, 2].map((i) => <td key={i} className={`${kenar} h-16`} />)}</tr>
        </tbody>
      </table>
    </main>
  );
}

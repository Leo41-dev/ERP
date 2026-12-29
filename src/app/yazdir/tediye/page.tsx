import type { Cari, ParaBirimi } from "@prisma/client";
import { notFound } from "next/navigation";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { tarih, tarihSaat, kimlikTelefon, paraYaz, tl } from "@/lib/bicim";
import { cariBakiye } from "@/lib/cari";
import { db } from "@/lib/db";
import { kurYaz } from "@/lib/doviz/hesap";
import { para } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tutarYazi } from "@/lib/sayiYazi";

export const metadata = { title: "Tediye makbuzu" };

const kenar = "border border-zinc-800 px-2 py-1";

type Belge = { no: string; tarih: Date; tutar: number; odeme: string; aciklama: string | null; kaydeden: string | null; iptal: boolean; birim?: ParaBirimi; karsilik?: string | null; cari: Cari; evraklar: { ad: string; no: string | null; vade: Date | null; tutar: number }[] };

/** Birlikte verilen çek ve senetler tek makbuzda (evrak=1,2,3); hepsi aynı makbuz numarasını taşır */
async function evrakMakbuzu(idler: number[]): Promise<Belge | null> {
  const l = await db.verilenEvrak.findMany({ where: { id: { in: idler } }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: { cari: true, tanim: { select: { ad: true } }, tahsilat: { select: { cari: { select: { unvan: true } } } } } });
  if (!l.length || l.some((e) => e.belgeNo !== l[0].belgeNo)) return null;
  const e = l[0];
  return {
    no: e.belgeNo, tarih: e.tarih, tutar: para(l.reduce((t, x) => t + Number(x.tutar), 0)), odeme: e.tahsilatId ? "Müşteri çek / senedi (ciro)" : "Çek / senet", aciklama: e.tahsilatId ? null : e.aciklama, kaydeden: e.kaydeden, iptal: l.every((x) => x.iptalZamani), cari: e.cari,
    evraklar: l.map((x) => ({ ad: [x.tanim.ad, x.tahsilat && `(${x.tahsilat.cari.unvan})`, x.iptalZamani && "- iptal"].filter(Boolean).join(" "), no: x.evrakNo ?? (x.tahsilatId ? x.aciklama : null), vade: x.vade, tutar: Number(x.tutar) })),
  };
}

async function hareketMakbuzu(id: number): Promise<Belge | null> {
  const x = await db.hesapHareketi.findUnique({ where: { id }, include: { tanim: { select: { ad: true } }, cari: true, hesap: true, kategori: true, cariHareket: true } });
  // çek / senet ödemesinin makbuzu evrak verilirken kesilir
  if (!x || !x.cari || Number(x.cikis) <= 0 || x.verilenEvrakId) return null;
  const d = x.cariHareket?.doviz ? x.cariHareket : null;
  return { birim: x.hesap.paraBirimi, karsilik: d && `${paraYaz(d.dovizBorc, d.doviz!)} · kur ${kurYaz(Number(d.kur))} · ${tl(d.borc)}`, no: x.belgeSeriNo ?? `T-${x.id}`, tarih: x.tarih, tutar: Number(x.cikis), odeme: `${[x.tanim?.ad, x.hesap.ad].filter(Boolean).join(" · ")}${x.belgeNo ? ` · belge ${x.belgeNo}` : ""}`, aciklama: [x.kategori?.ad, x.aciklama].filter(Boolean).join(" · ") || null, kaydeden: x.kaydeden, iptal: !!x.iptalZamani, cari: x.cari, evraklar: [] };
}

/** Kasadan / bankadan cariye yapılan ödemenin belgesi (tedarikçiye ödeme, müşteriye para iadesi dışı ödemeler) */
export default async function Tediye({ searchParams }: { searchParams: Promise<{ id?: string; evrak?: string }> }) {
  await yetkiIste("finans.gor");
  const p = await searchParams;
  const idler = (p.evrak ?? p.id ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31).slice(0, 100);
  const x = !idler.length ? null : p.evrak ? await evrakMakbuzu(idler) : await hareketMakbuzu(idler[0]);
  if (!x) notFound();
  const c = x.cari;
  const bakiye = await cariBakiye(c.id);
  const tutar = x.tutar;

  return (
    <main className="mx-auto max-w-[148mm] bg-white p-6 text-[11px] text-zinc-900 print:p-0">
      <style>{`@page { size: A5; margin: 8mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`}</style>
      <div className="mb-3 flex justify-end print:hidden"><YazdirButon /></div>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={2}>
              <BelgeKimligi firmaId={null} boy="kucuk" />
            </td>
            <td className={`${kenar} w-[34%]`}>
              <p><b>Makbuz No:</b> {x.no}</p>
              <p><b>Tarih:</b> {tarihSaat(x.tarih)}</p>
            </td>
          </tr>
          <tr><th colSpan={3} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>TEDİYE MAKBUZU{x.iptal ? " (İPTAL)" : ""}</th></tr>
          <tr><td className={`${kenar} w-[28%] bg-zinc-50 font-semibold`}>ÖDENEN</td><td className={kenar} colSpan={2}>{c.unvan}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>TCKN / VKN</td><td className={kenar} colSpan={2}>{kimlikTelefon(c)}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>ÖDEME</td><td className={kenar} colSpan={2}>{x.odeme}</td></tr>
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>AÇIKLAMA</td><td className={kenar} colSpan={2}>{x.aciklama ?? "-"}</td></tr>
          {x.evraklar.map((e, i) => (
            <tr key={i}><td className={kenar}>{e.ad}</td><td className={kenar}>{[e.no && `No ${e.no}`, e.vade && `vade ${tarih(e.vade)}`].filter(Boolean).join(" · ") || "-"}</td><td className={`${kenar} text-right`}>{tl(e.tutar)}</td></tr>
          ))}
          <tr className="font-bold"><td className={kenar}>TUTAR</td><td className={`${kenar} text-right text-[13px]`} colSpan={2}>{paraYaz(tutar, x.birim ?? "TRY")}</td></tr>
          {(x.birim ?? "TRY") === "TRY" && <tr><td className={`${kenar} italic`} colSpan={3}>{tutarYazi(tutar)}</td></tr>}
          {x.karsilik && <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>KUR</td><td className={kenar} colSpan={2}>{x.karsilik}</td></tr>}
          <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>GÜNCEL CARİ BAKİYE</td><td className={kenar} colSpan={2}>{tl(Math.abs(bakiye.bakiye))} {bakiye.bakiye > 0.004 ? "(bize borçlu)" : bakiye.bakiye < -0.004 ? "(bizim borcumuz)" : ""}</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <tbody>
          <tr><th className={`${kenar} w-1/2 bg-zinc-200`}>ÖDEYEN</th><th className={`${kenar} bg-zinc-200`}>TESLİM ALAN</th></tr>
          <tr>
            <td className={`${kenar} h-16 text-center align-bottom`}>{x.kaydeden ?? ""}</td>
            <td className={`${kenar} h-16 text-center align-bottom`}>{c.unvan}</td>
          </tr>
        </tbody>
      </table>
    </main>
  );
}

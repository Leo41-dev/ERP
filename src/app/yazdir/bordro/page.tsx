import { notFound } from "next/navigation";
import { tarih, tl } from "@/lib/bicim";
import { ortalamaVade } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { PORTFOY } from "@/lib/finans";
import { para } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tutarYazi } from "@/lib/sayiYazi";
import { BelgeKagidi, BelgeUstu, Imzalar, kenar } from "../BelgeUstu";

export const metadata = { title: "Çek / senet bordrosu" };

/** Müşteriden alınan çek ve senetlerin bankaya teslim dökümü (alinan=1,2,3) */
async function BankaBordrosu({ idler }: { idler: number[] }) {
  const l = await db.tahsilat.findMany({ where: { id: { in: idler }, yontem: { in: PORTFOY }, evrakYeri: { not: null } }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: { tanim: { select: { ad: true } }, cari: { select: { unvan: true } }, evrakYerHesap: true } });
  const b = l[0]?.evrakYerHesap;
  if (!b || l.some((x) => x.evrakYerId !== b.id)) notFound();
  const toplam = para(l.reduce((t, x) => t + Number(x.tutar), 0)), ort = ortalamaVade(l.map((x) => ({ vade: x.vade, tutar: Number(x.tutar) })));
  return (
    <BelgeKagidi boy="A4">
      <BelgeUstu baslik={`ÇEK / SENET ${l[0].evrakYeri === "TEMINATTA" ? "TEMİNAT" : "TAHSİL"} BORDROSU`} sag={<p><b>Tarih:</b> {tarih(l[0].evrakYerTarihi)}</p>} />
      <table className="w-full border-collapse"><tbody><tr><td className={`${kenar} w-[18%] bg-zinc-50 font-semibold`}>BANKA</td><td className={kenar}>{[b.banka ?? b.ad, b.sube].filter(Boolean).join(" · ")}</td><td className={`${kenar} w-[18%] bg-zinc-50 font-semibold`}>HESAP / IBAN</td><td className={kenar}>{b.iban ?? b.hesapNo ?? b.ad}</td></tr></tbody></table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200 text-left">{["SIRA", "TÜR", "NO", "BANKASI", "BORÇLU", "VADE"].map((x) => <th key={x} className={kenar}>{x}</th>)}<th className={`${kenar} text-right`}>TUTAR</th></tr></thead>
        <tbody>
          {l.map((x, i) => (
            <tr key={x.id}>
              <td className={kenar}>{i + 1}</td><td className={kenar}>{x.tanim.ad}</td><td className={kenar}>{x.evrakNo ?? "-"}</td><td className={kenar}>{x.evrakBanka ?? "-"}</td><td className={kenar}>{x.kesideci ?? x.cari.unvan}</td><td className={kenar}>{tarih(x.vade)}</td><td className={`${kenar} text-right`}>{tl(x.tutar)}</td>
            </tr>
          ))}
          <tr className="font-bold"><td className={kenar} colSpan={5}>TOPLAM ({l.length} adet)</td><td className={kenar}>{ort && `Ort. ${tarih(ort)}`}</td><td className={`${kenar} text-right text-[13px]`}>{tl(toplam)}</td></tr>
          <tr><td className={`${kenar} italic`} colSpan={7}>{tutarYazi(toplam)}</td></tr>
        </tbody>
      </table>
      <p className="mt-2">Yukarıda dökümü yazılı çek ve senetler teslim edilmiştir.</p>
      <Imzalar alanlar={[{ baslik: "TESLİM EDEN" }, { baslik: "TESLİM ALAN BANKA", ad: b.banka ?? b.ad }]} />
    </BelgeKagidi>
  );
}

/** Birlikte verilen (aynı makbuz numaralı) çek ve senetlerin dökümü. evrak: içlerinden herhangi biri. İptal edilenler yazılmaz. */
export default async function Bordro({ searchParams }: { searchParams: Promise<{ evrak?: string; alinan?: string }> }) {
  const p = await searchParams;
  if (p.alinan) {
    await yetkiIste("tahsilat.yonet");
    return <BankaBordrosu idler={p.alinan.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31).slice(0, 500)} />;
  }
  await yetkiIste("finans.gor");
  const id = Number(p.evrak);
  const e = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.verilenEvrak.findUnique({ where: { id }, include: { cari: true } }) : null;
  if (!e) notFound();
  const hepsi = await db.verilenEvrak.findMany({ where: { belgeNo: e.belgeNo, cariId: e.cariId }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: { tanim: { select: { ad: true } }, hesap: { select: { ad: true, banka: true, sube: true } }, tahsilat: { select: { cari: { select: { unvan: true } } } } } });
  const gecerli = hepsi.filter((x) => !x.iptalZamani);
  const l = gecerli.length ? gecerli : hepsi; // tümü iptal edildiyse iptal bordrosu olarak basılır
  const toplam = para(l.reduce((t, x) => t + Number(x.tutar), 0));
  const ort = ortalamaVade(l.map((x) => ({ vade: x.vade, tutar: Number(x.tutar) })));
  const c = e.cari;
  return (
    <BelgeKagidi boy="A4">
      <BelgeUstu baslik={`${e.tahsilatId ? "ÇEK / SENET CİRO BORDROSU" : "ÇEK / SENET ÇIKIŞ BORDROSU"}${gecerli.length ? "" : " (İPTAL)"}`} sag={<><p><b>Bordro No:</b> {e.belgeNo}</p><p><b>Tarih:</b> {tarih(e.tarih)}</p></>} />
      <table className="w-full border-collapse">
        <tbody>
          <tr><td className={`${kenar} w-[18%] bg-zinc-50 font-semibold`}>VERİLEN</td><td className={kenar}>{c.unvan}</td><td className={`${kenar} w-[18%] bg-zinc-50 font-semibold`}>TCKN / VKN</td><td className={kenar}>{[c.vkn ?? c.tckn, c.vergiDairesi].filter(Boolean).join(" · ") || "-"}</td></tr>
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead>
          <tr className="bg-zinc-200 text-left">{["SIRA", "TÜR", "NO", e.tahsilatId ? "ALINDIĞI MÜŞTERİ" : "BANKA / HESAP", "VADE"].map((x) => <th key={x} className={kenar}>{x}</th>)}<th className={`${kenar} text-right`}>TUTAR</th></tr>
        </thead>
        <tbody>
          {l.map((x, i) => (
            <tr key={x.id}>
              <td className={kenar}>{i + 1}</td>
              <td className={kenar}>{x.tanim.ad}</td>
              <td className={kenar}>{x.evrakNo ?? (x.tahsilatId ? x.aciklama : null) ?? "-"}</td>
              <td className={kenar}>{x.tahsilat ? x.tahsilat.cari.unvan : x.hesap ? [x.hesap.banka ?? x.hesap.ad, x.hesap.sube].filter(Boolean).join(" · ") : "-"}</td>
              <td className={kenar}>{tarih(x.vade)}</td>
              <td className={`${kenar} text-right`}>{tl(x.tutar)}</td>
            </tr>
          ))}
          <tr className="font-bold"><td className={kenar} colSpan={4}>TOPLAM ({l.length} adet)</td><td className={kenar}>{ort && `Ort. ${tarih(ort)}`}</td><td className={`${kenar} text-right text-[13px]`}>{tl(toplam)}</td></tr>
          <tr><td className={`${kenar} italic`} colSpan={6}>{tutarYazi(toplam)}</td></tr>
        </tbody>
      </table>
      <p className="mt-2">Yukarıda dökümü yazılı çek ve senetler teslim edilmiştir.{hepsi.length > l.length && ` Bu bordrodan iptal edilen ${hepsi.length - l.length} evrak listede yoktur.`}</p>
      <Imzalar alanlar={[{ baslik: "TESLİM EDEN", ad: e.kaydeden }, { baslik: "TESLİM ALAN", ad: c.unvan }]} />
    </BelgeKagidi>
  );
}

import { notFound } from "next/navigation";
import { tarih, tl } from "@/lib/bicim";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { ortalamaVade } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { para } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { tutarYazi } from "@/lib/sayiYazi";
import { BelgeKagidi, BelgeUstu, Imzalar, kenar } from "../BelgeUstu";

export const metadata = { title: "Çek / senet bordrosu" };

/** Birlikte verilen (aynı makbuz numaralı) çek ve senetlerin dökümü. evrak: içlerinden herhangi biri. İptal edilenler yazılmaz. */
export default async function Bordro({ searchParams }: { searchParams: Promise<{ evrak?: string }> }) {
  await yetkiIste("finans.gor");
  const id = Number((await searchParams).evrak);
  const e = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.verilenEvrak.findUnique({ where: { id }, include: { cari: true } }) : null;
  if (!e) notFound();
  const [hepsi, ayar, firma] = await Promise.all([
    db.verilenEvrak.findMany({ where: { belgeNo: e.belgeNo, cariId: e.cariId }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: { tanim: { select: { ad: true } }, hesap: { select: { ad: true, banka: true, sube: true } }, tahsilat: { select: { cari: { select: { unvan: true } } } } } }),
    belgeAyarlari(),
    db.firma.findFirst({ where: { varsayilan: true } }),
  ]);
  const gecerli = hepsi.filter((x) => !x.iptalZamani);
  const l = gecerli.length ? gecerli : hepsi; // tümü iptal edildiyse iptal bordrosu olarak basılır
  const toplam = para(l.reduce((t, x) => t + Number(x.tutar), 0));
  const ort = ortalamaVade(l.map((x) => ({ vade: x.vade, tutar: Number(x.tutar) })));
  const c = e.cari;
  return (
    <BelgeKagidi boy="A4">
      <BelgeUstu ad={ayar["belge.baslik"]} firma={firma} baslik={`${e.tahsilatId ? "ÇEK / SENET CİRO BORDROSU" : "ÇEK / SENET ÇIKIŞ BORDROSU"}${gecerli.length ? "" : " (İPTAL)"}`} sag={<><p><b>Bordro No:</b> {e.belgeNo}</p><p><b>Tarih:</b> {tarih(e.tarih)}</p></>} />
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

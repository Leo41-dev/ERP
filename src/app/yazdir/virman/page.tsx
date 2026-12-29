import { notFound } from "next/navigation";
import { paraYaz, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { HESAP_TUR_AD } from "@/lib/hesapBolum";
import { yetkiIste } from "@/lib/oturum";
import { tutarYazi } from "@/lib/sayiYazi";
import { BelgeKagidi, BelgeUstu, Imzalar, kenar } from "../BelgeUstu";

export const metadata = { title: "Virman fişi" };

/** Hesaplar arası para aktarımının belgesi. id: virmanın iki hareketinden herhangi biri */
export default async function VirmanFisi({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await yetkiIste("finans.gor");
  const id = Number((await searchParams).id);
  const x = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.hesapHareketi.findUnique({ where: { id }, select: { virmanNo: true } }) : null;
  if (!x?.virmanNo) notFound();
  const uclar = await db.hesapHareketi.findMany({ where: { virmanNo: x.virmanNo }, orderBy: { id: "asc" }, include: { hesap: true } });
  const cikan = uclar.find((u) => Number(u.cikis) > 0), giren = uclar.find((u) => Number(u.giris) > 0);
  if (!cikan || !giren) notFound();
  const tutar = Number(cikan.cikis);
  const hesap = (h: typeof cikan.hesap) => <><b>{h.ad}</b> ({HESAP_TUR_AD[h.tur]}){[h.banka, h.sube, h.iban ?? h.hesapNo].some(Boolean) && <span className="text-zinc-600"> · {[h.banka, h.sube, h.iban ?? h.hesapNo].filter(Boolean).join(" · ")}</span>}</>;
  const satir = (ad: string, d: React.ReactNode) => <tr><td className={`${kenar} w-[28%] bg-zinc-50 font-semibold`}>{ad}</td><td className={kenar}>{d}</td></tr>;
  return (
    <BelgeKagidi boy="A5">
      <BelgeUstu baslik={`VİRMAN FİŞİ${cikan.iptalZamani ? " (İPTAL)" : ""}`} sag={<><p><b>Fiş No:</b> V-{cikan.id}</p><p><b>Tarih:</b> {tarihSaat(cikan.tarih)}</p></>} />
      <table className="w-full border-collapse">
        <tbody>
          {satir("ÇIKAN HESAP", hesap(cikan.hesap))}
          {satir("GİREN HESAP", hesap(giren.hesap))}
          {satir("BELGE NO", cikan.belgeNo ?? "-")}
          {satir("AÇIKLAMA", cikan.aciklama ?? "-")}
          <tr className="font-bold"><td className={kenar}>TUTAR</td><td className={`${kenar} text-right text-[13px]`}>{paraYaz(tutar, cikan.hesap.paraBirimi)}</td></tr>
          {giren.hesap.paraBirimi !== cikan.hesap.paraBirimi && <tr className="font-bold"><td className={kenar}>GİREN TUTAR</td><td className={`${kenar} text-right text-[13px]`}>{paraYaz(giren.giris, giren.hesap.paraBirimi)}</td></tr>}
          {cikan.hesap.paraBirimi === "TRY" && <tr><td className={`${kenar} italic`} colSpan={2}>{tutarYazi(tutar)}</td></tr>}
        </tbody>
      </table>
      <Imzalar alanlar={[{ baslik: "DÜZENLEYEN", ad: cikan.kaydeden }, { baslik: "TESLİM EDEN" }, { baslik: "TESLİM ALAN" }]} />
    </BelgeKagidi>
  );
}

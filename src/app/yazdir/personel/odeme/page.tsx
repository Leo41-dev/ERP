import { notFound } from "next/navigation";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { HESAP_TUR_AD } from "@/lib/hesapBolum";
import { yetkiIste } from "@/lib/oturum";
import { PARALI } from "@/lib/personelHesap";
import { tutarYazi } from "@/lib/sayiYazi";
import { BelgeKagidi, BelgeUstu, Imzalar, kenar } from "../../BelgeUstu";

export const metadata = { title: "Personel ödeme makbuzu" };

const BASLIK: Record<string, string> = { AVANS: "PERSONEL AVANS MAKBUZU", ODEME: "PERSONEL ÖDEME MAKBUZU", AVANS_IADE: "AVANS İADE MAKBUZU" };

/** Avans, maaş ödemesi ve avans iadesi makbuzu. id: virgülle birden çok; her makbuz ayrı sayfadır. */
export default async function PersonelMakbuzu({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  await yetkiIste("personel.maas");
  const idler = ((await searchParams).id ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2 ** 31).slice(0, 500);
  const [l, ayar] = await Promise.all([
    db.personelHareket.findMany({ where: { id: { in: idler }, tur: { in: [...PARALI] } }, orderBy: { id: "asc" }, include: { personel: { select: { adSoyad: true, gorev: true } }, hesapHareketi: { select: { hesap: { select: { ad: true, tur: true } } } } } }),
    belgeAyarlari(),
  ]);
  if (!l.length) notFound();
  const satir = (ad: string, d: React.ReactNode) => <tr><td className={`${kenar} w-[30%] bg-zinc-50 font-semibold`}>{ad}</td><td className={kenar}>{d}</td></tr>;
  return (
    <BelgeKagidi boy="A5">
      {l.map((x, i) => {
        const tutar = Number(x.alacak) + Number(x.borc), iade = x.tur === "AVANS_IADE";
        return (
          <section key={x.id} className={i < l.length - 1 ? "mb-10 break-after-page print:mb-0" : ""}>
            <BelgeUstu baslik={`${BASLIK[x.tur]}${x.iptalZamani ? " (İPTAL)" : ""}`} sag={<><p><b>Makbuz No:</b> {x.belgeNo}</p><p><b>Tarih:</b> {tarih(x.tarih)}</p></>} />
            <table className="w-full border-collapse">
              <tbody>
                {satir("PERSONEL", <><b>{x.personel.adSoyad}</b>{x.personel.gorev && ` · ${x.personel.gorev}`}</>)}
                {satir(iade ? "GİRDİĞİ HESAP" : "ÖDENDİĞİ HESAP", x.hesapHareketi ? `${x.hesapHareketi.hesap.ad} (${HESAP_TUR_AD[x.hesapHareketi.hesap.tur]})` : "-")}
                {satir("AÇIKLAMA", x.aciklama ?? "-")}
                <tr className="font-bold"><td className={kenar}>TUTAR</td><td className={`${kenar} text-right text-[13px]`}>{tl(tutar)}</td></tr>
                <tr><td className={`${kenar} italic`} colSpan={2}>{tutarYazi(tutar)}</td></tr>
              </tbody>
            </table>
            <Imzalar alanlar={[{ baslik: iade ? "TESLİM ALAN" : "ÖDEYEN", ad: x.kaydeden }, { baslik: iade ? "TESLİM EDEN" : "TESLİM ALAN", ad: x.personel.adSoyad }]} />
            <p className="mt-2 whitespace-pre-line text-[10px] text-zinc-600">{ayar["belge.personelOdemeNotu"]}</p>
          </section>
        );
      })}
    </BelgeKagidi>
  );
}

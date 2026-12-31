import { notFound } from "next/navigation";
import { miktar, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { BelgeKagidi, BelgeUstu, Imzalar, kenar } from "../../BelgeUstu";

export const metadata = { title: "Depo transfer fişi" };

/** Depolar arası transfer fişi: malla birlikte gider, iki depo da imzalar. Tutar yazmaz; sevk irsaliyesi yerine geçmez. */
export default async function TransferFisi({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("stok.transfer");
  const id = Number((await params).id);
  const t = Number.isInteger(id) ? await db.depoTransfer.findUnique({ where: { id }, include: { kaynak: true, hedef: true, kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { kod: true, ad: true, birim: true, raf: true } } } } } }) : null;
  if (!t) notFound();
  const depo = (baslik: string, d: { ad: string; adres: string | null }) => <tr><td className={`${kenar} w-[24%] bg-zinc-50 font-semibold`}>{baslik}</td><td className={kenar}><b>{d.ad}</b>{d.adres && ` · ${d.adres}`}</td></tr>;
  return (
    <BelgeKagidi boy="A4">
      <BelgeUstu baslik={`DEPO TRANSFER FİŞİ${t.iptalZamani ? " (İPTAL)" : ""}`} sag={<><p><b>No:</b> {t.belgeNo}</p><p><b>Tarih:</b> {tarihSaat(t.tarih)}</p></>} />
      <table className="w-full border-collapse"><tbody>{depo("ÇIKAN DEPO", t.kaynak)}{depo("GİREN DEPO", t.hedef)}</tbody></table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["#", "Kod", "Ürün", "Miktar", "Birim"].map((b) => <th key={b} className={kenar}>{b}</th>)}</tr></thead>
        <tbody>
          {t.kalemler.map((x) => (
            <tr key={x.id}><td className={kenar}>{x.sira}</td><td className={`${kenar} whitespace-nowrap`}>{x.urun.kod}</td><td className={kenar}>{x.urun.ad}</td><td className={`${kenar} text-right font-semibold`}>{miktar(x.miktar)}</td><td className={kenar}>{x.urun.birim}</td></tr>
          ))}
        </tbody>
      </table>
      {t.not && <p className={`${kenar} mt-2 whitespace-pre-line`}><b>Not:</b> {t.not}</p>}
      {t.iptalNedeni && <p className={`${kenar} mt-2`}><b>İptal nedeni:</b> {t.iptalNedeni} ({t.iptalEden})</p>}
      <Imzalar alanlar={[{ baslik: "TESLİM EDEN", ad: t.teslimEden }, { baslik: "TESLİM ALAN", ad: t.teslimAlan }]} />
      <p className="mt-1 text-[10px] text-zinc-500">Düzenleyen: {t.kaydeden}. Bu fiş firma içi belgedir; mal yola çıkıyorsa sevk irsaliyesi ayrıca düzenlenir.</p>
    </BelgeKagidi>
  );
}

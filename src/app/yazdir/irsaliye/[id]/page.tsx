import { notFound } from "next/navigation";
import { BelgeKimligi } from "@/components/BelgeKimligi";
import { miktar, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { GECERLI_E_IRSALIYE, resmiNo } from "@/lib/irsaliye";
import { yetkiIste } from "@/lib/oturum";
import { BelgeKagidi, Imzalar, kenar } from "../../BelgeUstu";

export const metadata = { title: "Sevk irsaliyesi" };

const etiket = `${kenar} w-[18%] bg-zinc-50 font-semibold`;

export default async function IrsaliyeBelgesi({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("irsaliye");
  const id = Number((await params).id);
  const i = Number.isInteger(id) ? await db.irsaliye.findUnique({ where: { id }, include: { cari: true, firma: true, satis: { select: { faturaNo: true } }, kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { kod: true } } } }, eIrsaliyeler: GECERLI_E_IRSALIYE } }) : null;
  if (!i) notFound();
  const no = resmiNo(i), e = i.eIrsaliyeler[0]?.belgeNo;
  const kapali = i.durum === "IPTAL" ? " (İPTAL)" : i.durum === "DONDU" ? " (MAL GERİ GELDİ)" : "";
  const alici = i.cari ?? i.firma, c = i.cari;
  const satir = (a: string, b: React.ReactNode, x: string, y: React.ReactNode) => <tr key={a}><td className={etiket}>{a}</td><td className={kenar}>{b}</td><td className={etiket}>{x}</td><td className={kenar}>{y}</td></tr>;
  return (
    <BelgeKagidi boy="A4" secenek={<p className="max-w-xl text-xs text-zinc-600">{e ? "E-irsaliyenin resmî görüntüsü entegratördedir; irsaliye ekranındaki \"Görüntüsü\" bağlantısından alın." : "En az üç nüsha düzenlenir; ikisi malı taşıyan araçta bulunur. Bu çıktı düz kâğıda resmî irsaliye yerine geçmez: e-irsaliye gönderin ya da anlaşmalı matbaada basılmış irsaliyeyi doldurup numarasını kayda yazın."}</p>}>
      <table className="w-full border-collapse">
        <tbody>
          <tr>
            <td className={kenar} colSpan={2}><BelgeKimligi firmaId={i.firmaId} /></td>
            <td className={kenar} colSpan={2}>
              <p><b>No:</b> {no ?? i.belgeNo}</p>
              {no && <p><b>Kayıt no:</b> {i.belgeNo}</p>}
              <p><b>Düzenleme:</b> {tarihSaat(i.duzenleme)}</p>
              <p><b>Fiili sevk:</b> {tarihSaat(i.sevk)}</p>
            </td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 text-center text-[13px] tracking-wide`}>SEVK İRSALİYESİ{kapali}</th></tr>
          {satir("ALICI", i.tur === "NAKIL" ? `${alici?.unvan ?? ""} (kendi işyerimiz)` : alici?.unvan ?? "-", "VERGİ DAİRESİ / NO", [alici?.vergiDairesi, c ? c.vkn ?? c.tckn : i.firma?.vkn].filter(Boolean).join(" / ") || "-")}
          {satir("ALICI ADRESİ", c ? [c.acikAdres, [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" ") || "-" : i.firma?.adres ?? "-", "FATURA", i.satis?.faturaNo ?? "-")}
          {satir("TESLİM ADRESİ", `${i.teslimAdresi} ${[i.teslimPosta, [i.teslimIlce, i.teslimIl].filter(Boolean).join("/")].filter(Boolean).join(" ")}`, "ÇIKIŞ ADRESİ", i.cikisAdresi ?? i.firma?.adres ?? "-")}
          {satir("ARAÇ / ŞOFÖR", [i.plaka, i.soforAd].filter(Boolean).join(" · ") || "-", "TAŞIYICI", [i.tasiyiciUnvan, i.tasiyiciVkn].filter(Boolean).join(" · ") || "-")}
        </tbody>
      </table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200">{["#", "Kod", "Malın cinsi", "Miktar", "Birim"].map((b) => <th key={b} className={kenar}>{b}</th>)}</tr></thead>
        <tbody>{i.kalemler.map((x) => <tr key={x.id}><td className={`${kenar} w-8 text-center`}>{x.sira}</td><td className={`${kenar} w-[16%]`}>{x.urun?.kod ?? "-"}</td><td className={kenar}>{x.aciklama}</td><td className={`${kenar} w-[12%] text-right`}>{miktar(x.miktar)}</td><td className={`${kenar} w-[10%]`}>{x.birim}</td></tr>)}</tbody>
      </table>
      {i.not && <p className={`${kenar} mt-2 whitespace-pre-line`}>{i.not}</p>}
      <Imzalar alanlar={[{ baslik: "TESLİM EDEN", ad: i.hazirlayan }, { baslik: "TAŞIYAN", ad: i.soforAd ?? i.tasiyiciUnvan }, { baslik: "TESLİM ALAN" }]} />
      {!no && <p className="mt-1 text-[10px] text-zinc-500">Bilgi amaçlı döküm; resmî sevk irsaliyesi yerine geçmez.</p>}
    </BelgeKagidi>
  );
}

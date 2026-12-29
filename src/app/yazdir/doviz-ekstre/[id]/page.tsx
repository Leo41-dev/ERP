import { notFound } from "next/navigation";
import { kimlikTelefon, paraYaz, tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dovizAcik } from "@/lib/doviz";
import { DOVIZ_AD, dovizMi, kurYaz } from "@/lib/doviz/hesap";
import { para } from "@/lib/normalize";
import { yetkiIste } from "@/lib/oturum";
import { BelgeKagidi, BelgeUstu, kenar } from "../../BelgeUstu";

export const metadata = { title: "Döviz ekstresi" };

const gun = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined);

/** Dövizli cari hesap ekstresi: /yazdir/doviz-ekstre/12?birim=USD&basla=2026-01-01&bitis=2026-12-31 */
export default async function DovizEkstre({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ birim?: string; basla?: string; bitis?: string }> }) {
  await yetkiIste("cari.bakiye");
  const id = Number((await params).id), p = await searchParams;
  const c = Number.isInteger(id) && id > 0 && id < 2 ** 31 && (await dovizAcik()) ? await db.cari.findUnique({ where: { id } }) : null;
  const birim = dovizMi(p.birim) ? p.birim : c?.dovizBirimi;
  if (!c || !dovizMi(birim)) notFound();
  const bas = gun(p.basla), bit = gun(p.bitis);
  const basla = bas ? new Date(`${bas}T00:00:00+03:00`) : undefined, bitis = bit ? new Date(`${bit}T23:59:59.999+03:00`) : undefined;
  const hepsi = await db.cariHareket.findMany({ where: { cariId: id, doviz: birim, ...(bitis ? { tarih: { lte: bitis } } : {}) }, orderBy: [{ tarih: "asc" }, { id: "asc" }] });
  const once = basla ? hepsi.filter((h) => h.tarih < basla) : [], l = basla ? hepsi.filter((h) => h.tarih >= basla) : hepsi;
  const net = (x: typeof hepsi) => para(x.reduce((t, h) => t + Number(h.dovizBorc) - Number(h.dovizAlacak), 0));
  const devir = net(once);
  let b = devir;
  const yaz = (n: number) => `${paraYaz(Math.abs(n), birim)} ${n > 0.004 ? "B" : n < -0.004 ? "A" : ""}`;
  const sag = `${kenar} text-right`;
  return (
    <BelgeKagidi boy="A4" secenek={
      <form className="flex items-center gap-2 text-xs">
        <input type="hidden" name="birim" value={birim} />
        <input type="date" name="basla" defaultValue={bas} className="rounded border border-zinc-300 px-2 py-1" />
        <span>-</span>
        <input type="date" name="bitis" defaultValue={bit} className="rounded border border-zinc-300 px-2 py-1" />
        <button className="rounded border border-zinc-300 px-2 py-1">Uygula</button>
      </form>
    }>
      <BelgeUstu baslik={`DÖVİZLİ CARİ HESAP EKSTRESİ · ${DOVIZ_AD[birim].toLocaleUpperCase("tr-TR")}`} sag={<><p><b>Tarih:</b> {tarih(new Date())}</p><p><b>Dönem:</b> {bas ? tarih(basla) : "Başlangıç"} - {bit ? tarih(bitis) : "Bugün"}</p></>} />
      <table className="w-full border-collapse"><tbody>
        <tr><td className={`${kenar} w-[18%] bg-zinc-50 font-semibold`}>ÜNVAN</td><td className={kenar}>{c.unvan}</td><td className={`${kenar} w-[34%]`}>{kimlikTelefon(c)}</td></tr>
      </tbody></table>
      <table className="mt-2 w-full border-collapse">
        <thead><tr className="bg-zinc-200 text-left"><th className={kenar}>TARİH</th><th className={kenar}>AÇIKLAMA</th><th className={sag}>KUR</th><th className={sag}>BORÇ</th><th className={sag}>ALACAK</th><th className={sag}>BAKİYE</th><th className={sag}>TL KARŞILIĞI</th></tr></thead>
        <tbody>
          {basla && <tr className="italic"><td className={kenar}>{tarih(basla)}</td><td className={kenar} colSpan={4}>Devir</td><td className={sag}>{yaz(devir)}</td><td className={kenar} /></tr>}
          {l.map((h) => {
            b = para(b + Number(h.dovizBorc) - Number(h.dovizAlacak));
            return (
              <tr key={h.id}>
                <td className={kenar}>{tarih(h.tarih)}</td><td className={kenar}>{h.aciklama}</td><td className={sag}>{h.kur ? kurYaz(Number(h.kur)) : ""}</td>
                <td className={sag}>{Number(h.dovizBorc) ? paraYaz(h.dovizBorc, birim) : ""}</td><td className={sag}>{Number(h.dovizAlacak) ? paraYaz(h.dovizAlacak, birim) : ""}</td><td className={sag}>{yaz(b)}</td>
                <td className={sag}>{tl(Number(h.borc) - Number(h.alacak))}</td>
              </tr>
            );
          })}
          <tr className="font-bold"><td className={kenar} colSpan={3}>TOPLAM</td><td className={sag}>{paraYaz(l.reduce((t, h) => t + Number(h.dovizBorc), 0), birim)}</td><td className={sag}>{paraYaz(l.reduce((t, h) => t + Number(h.dovizAlacak), 0), birim)}</td><td className={sag}>{yaz(b)}</td><td className={kenar} /></tr>
        </tbody>
      </table>
      <p className="mt-2 text-[10px] text-zinc-600">B: cari borçlu, A: cari alacaklı. TL karşılığı işlem günündeki kurla yazılmıştır; eksi tutar alacaktır.</p>
    </BelgeKagidi>
  );
}

import { notFound } from "next/navigation";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { bakiyeler, bekleyenEvraklar, gunSonu } from "@/lib/mutabakat";
import { mektupMetni } from "@/lib/mutabakatHesap";
import { yetkiIste } from "@/lib/oturum";
import { gunMu } from "@/lib/rapor/donem";
import { tutarYazi } from "@/lib/sayiYazi";
import { yetkiVar } from "@/lib/yetki";
import { BelgeKagidi, BelgeUstu, Imzalar, kenar } from "../BelgeUstu";

export const metadata = { title: "Mutabakat mektubu" };
const EN_COK = 300; // tarayıcı daha uzun belgeyi yazdırırken takılır

/** Seçilen gün sonundaki bakiyenin karşı tarafa onaylatıldığı mektup. id: tek cari; yon: bakiyesi olan bütün cariler (her biri ayrı sayfa) */
export default async function Mutabakat({ searchParams }: { searchParams: Promise<{ id?: string; yon?: string; tarih?: string }> }) {
  const k = await yetkiIste("cari.bakiye");
  const p = await searchParams;
  const id = Number(p.id), tek = p.id !== undefined;
  if (tek ? !(Number.isInteger(id) && id > 0 && id < 2 ** 31) : !yetkiVar(k, "rapor.aktar")) notFound();
  const bugun = bugunTr();
  const gun = gunMu(p.tarih) && p.tarih <= bugun ? p.tarih : bugun;
  const son = gunSonu(gun);
  const yon = p.yon === "borcumuz" ? "borcumuz" : "alacagimiz";
  const bakiye = await bakiyeler(son, tek ? [id] : undefined);
  const secilen = tek ? [id] : [...bakiye].filter(([, b]) => (yon === "borcumuz" ? b < -0.004 : b > 0.004)).map(([c]) => c);
  const [cariler, evrak, ayar, firma] = await Promise.all([
    db.cari.findMany({ where: { id: { in: secilen } }, orderBy: { unvan: "asc" }, take: EN_COK }),
    bekleyenEvraklar(son, tek ? [id] : undefined),
    belgeAyarlari(),
    db.firma.findFirst({ where: { varsayilan: true } }),
  ]);
  if (tek && !cariler.length) notFound();
  const gunYazi = tarih(new Date(`${gun}T12:00:00Z`));
  return (
    <BelgeKagidi boy="A4" secenek={
      <form className="flex items-center gap-2 text-xs">
        {tek ? <input type="hidden" name="id" value={id} /> : <input type="hidden" name="yon" value={yon} />}
        <label className="flex items-center gap-2">Bakiye tarihi <input type="date" name="tarih" defaultValue={gun} max={bugun} className="rounded border border-zinc-300 px-2 py-1" /></label>
        <button className="rounded border border-zinc-300 px-2 py-1">Uygula</button>
        {!tek && <span>{cariler.length} mektup{secilen.length > EN_COK && ` (${secilen.length} carinin ilk ${EN_COK} tanesi)`}</span>}
      </form>
    }>
      {!cariler.length && <p className="text-sm">Bu tarihte bakiyesi olan cari yok.</p>}
      {cariler.map((c, i) => {
        const b = bakiye.get(c.id) ?? 0;
        const evraklar = [[evrak.alinan.get(c.id) ?? 0, "sizden alınan ve henüz tahsil edilmemiş"], [evrak.verilen.get(c.id) ?? 0, "size verilen ve henüz ödenmemiş"]] as const;
        return (
          <section key={c.id} className={i ? "mt-10 border-t border-dashed border-zinc-400 pt-6 print:mt-0 print:break-before-page print:border-0 print:pt-0" : ""}>
            <BelgeUstu ad={ayar["belge.baslik"]} firma={firma} baslik={ayar["belge.mutabakatBaslik"]} sag={<><p><b>Düzenleme:</b> {tarih(new Date())}</p><p><b>Bakiye tarihi:</b> {gunYazi}</p></>} />
            <table className="w-full border-collapse">
              <tbody>
                <tr><td className={`${kenar} w-[18%] bg-zinc-50 font-semibold`}>CARİ</td><td className={kenar}>{c.unvan}</td><td className={`${kenar} w-[18%] bg-zinc-50 font-semibold`}>TCKN / VKN</td><td className={kenar}>{[c.vkn ?? c.tckn, c.vergiDairesi].filter(Boolean).join(" · ") || "-"}</td></tr>
                <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>ADRES</td><td className={kenar}>{[c.acikAdres, [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" ") || "-"}</td><td className={`${kenar} bg-zinc-50 font-semibold`}>TELEFON</td><td className={kenar}>{telefonGoster(c.telefon)}</td></tr>
              </tbody>
            </table>
            <p className="my-6 whitespace-pre-line text-[12px] leading-relaxed">{mektupMetni(ayar["belge.mutabakatMetni"], { cari: c.unvan, tarih: gunYazi, bakiye: b })}</p>
            <table className="w-full border-collapse">
              <tbody>
                <tr className="font-bold"><td className={`${kenar} w-[45%]`}>{gunYazi} BAKİYESİ</td><td className={`${kenar} text-right text-[13px]`}>{tl(Math.abs(b))} {b > 0.004 ? "(borcunuz)" : b < -0.004 ? "(alacağınız)" : ""}</td></tr>
                {Math.abs(b) > 0.004 && <tr><td className={`${kenar} italic`} colSpan={2}>{tutarYazi(Math.abs(b))}</td></tr>}
                {evraklar.map(([tutar, ad]) => tutar > 0 && <tr key={ad}><td className={kenar} colSpan={2}>Bakiyeden düşülmüş olan, {ad} çek ve senet toplamı: {tl(tutar)}</td></tr>)}
              </tbody>
            </table>
            <Imzalar alanlar={[{ baslik: "DÜZENLEYEN (KAŞE, İMZA)", ad: firma?.unvan ?? ayar["belge.baslik"] }]} />
            <p className="mb-1 mt-8 border-t-2 border-dashed border-zinc-500 pt-4 text-center text-[12px] font-bold">CEVAP BÖLÜMÜ</p>
            <p className="mb-3 text-[12px]">{gunYazi} tarihi itibarıyla {tl(Math.abs(b))} tutarındaki bakiye konusunda:</p>
            <table className="w-full border-collapse text-[12px]">
              <tbody>
                <tr><td className={`${kenar} py-2`}>☐ Mutabıkız.</td></tr>
                <tr><td className={`${kenar} py-2`}>☐ Mutabık değiliz. Kayıtlarımızdaki bakiye: ______________________ ₺ &nbsp; ☐ borç &nbsp; ☐ alacak</td></tr>
                <tr><td className={`${kenar} h-14 align-top`}>Açıklama:</td></tr>
              </tbody>
            </table>
            <Imzalar alanlar={[{ baslik: "TARİH" }, { baslik: "YETKİLİ ADI SOYADI" }, { baslik: "KAŞE, İMZA" }]} />
          </section>
        );
      })}
    </BelgeKagidi>
  );
}

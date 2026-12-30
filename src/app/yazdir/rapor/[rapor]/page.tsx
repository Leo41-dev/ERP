import { notFound } from "next/navigation";
import { RaporTablosu } from "@/components/RaporTablosu";
import { BelgeLogosu } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeKimligi } from "@/lib/belgeKimligi";
import { tarihSaat } from "@/lib/bicim";
import { yetkiIste } from "@/lib/oturum";
import { raporCalistir } from "@/lib/rapor";
import { ozetKolonlari, tabloSatirlari } from "@/lib/rapor/hesap";
import { aramaParametreleri } from "@/lib/rapor/istek";

export const metadata = { title: "Rapor" };
const EN_COK = 3000; // tarayıcı bundan uzun tabloyu yazdırırken takılır

export default async function RaporYazdir({ params, searchParams }: { params: Promise<{ rapor: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const k = await yetkiIste("rapor.aktar");
  const [v, kimlik] = await Promise.all([raporCalistir((await params).rapor, aramaParametreleri(await searchParams), k), belgeKimligi(null)]);
  if (!v) notFound();
  const yatay = v.istek.yon ? v.istek.yon === "yatay" : (v.istek.ozet ? ozetKolonlari(v.sonuc).length + 3 : v.sonuc.gorunen.length) > 6;
  const satir = tabloSatirlari(v.sonuc, v.istek.ozet).length;
  return (
    <main className={`mx-auto bg-white p-6 text-zinc-900 print:max-w-none print:p-0 ${yatay ? "max-w-[297mm]" : "max-w-[210mm]"}`}>
      <style>{`@page { size: A4 ${yatay ? "landscape" : "portrait"}; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; } thead { display: table-header-group; }`}</style>
      <div className="mb-3 flex items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-zinc-500">PDF için yazdırma penceresinde yazıcı olarak “PDF olarak kaydet” ya da “Microsoft Print to PDF” seçin.</p>
        <YazdirButon />
      </div>
      <header className="mb-3 flex items-end justify-between gap-4 border-b-2 border-zinc-800 pb-2">
        <div className="flex items-center gap-3">
          {!v.istek.logosuz && <BelgeLogosu kimlik={kimlik} className="max-h-[11mm] max-w-[36mm]" />}
          <div>
          <p className="text-[10px] text-zinc-600">{kimlik.baslik}</p>
          <h1 className="text-[15px] font-bold">{v.baslik}</h1>
          {v.istek.altyazi && <p className="text-[11px]">{v.istek.altyazi}</p>}
          <p className="text-[10px]">{[...v.ozet, `${v.sonuc.satirlar.length.toLocaleString("tr-TR")} kayıt`].join(" · ")}</p>
          </div>
        </div>
        <p className="whitespace-nowrap text-right text-[10px] text-zinc-600">{tarihSaat(new Date())}<br />{k.adSoyad}</p>
      </header>
      {satir > EN_COK && <p className="mb-2 text-xs font-semibold text-red-700">Rapor çok uzun: ilk {EN_COK.toLocaleString("tr-TR")} satır yazıldı ({satir.toLocaleString("tr-TR")} satırdan). Toplamlar bütün kayıtlarındır; tamamı için {"Excel'e"} aktarın.</p>}
      {v.sonuc.karisikPara && <p className="mb-2 text-xs">Kayıtlarda birden çok para birimi olduğu için tutarlar toplanmadı.</p>}
      <RaporTablosu v={v} dilim={[0, EN_COK]} yazdir />
    </main>
  );
}

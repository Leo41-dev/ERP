import { notFound } from "next/navigation";
import { BelgeLogosu } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { belgeKimligi } from "@/lib/belgeKimligi";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dokumAl } from "@/lib/kisiselDokum";
import { yetkiIste } from "@/lib/oturum";
import { degerYaz, sagaYasli } from "@/lib/rapor/hesap";

export const metadata = { title: "Kişisel veri dökümü" };

/** Müşteriye verilen belge: hakkında programda kayıtlı ne varsa */
export default async function KisiselVeriDokumu({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("kvkk.dokum");
  const id = Number((await params).id);
  const d = Number.isInteger(id) ? await dokumAl(id, "Yazdırma", k) : null;
  if (!d) notFound();
  const [ayar, f] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true } })]);
  return (
    <main className="mx-auto max-w-[210mm] bg-white p-6 text-[10px] text-zinc-900 print:max-w-none print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; } tr { break-inside: avoid; } thead { display: table-header-group; } h2 { break-after: avoid; }`}</style>
      <div className="mb-3 flex items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-zinc-500">PDF için yazdırma penceresinde yazıcı olarak “PDF olarak kaydet” ya da “Microsoft Print to PDF” seçin.</p>
        <YazdirButon />
      </div>
      <header className="mb-3 flex items-end justify-between gap-4 border-b-2 border-zinc-800 pb-2">
        <div><p>{ayar["belge.baslik"]}</p><h1 className="text-[15px] font-bold">Kişisel veri dökümü</h1><p className="text-[12px]">{d.unvan}</p></div>
        <div className="flex shrink-0 items-end gap-4"><p className="whitespace-nowrap">{tarih(new Date())}</p><BelgeLogosu kimlik={await belgeKimligi(null)} className="max-h-[14mm] max-w-[45mm]" /></div>
      </header>
      <p className="mb-3">6698 sayılı Kişisel Verilerin Korunması Kanunu&apos;nun 11. maddesi kapsamında, hakkınızda kayıtlı kişisel veriler aşağıdadır. Bilgilerinizde yanlışlık varsa düzeltilmesini, saklama nedeni kalmayanların silinmesini isteyebilirsiniz.{f && ` Veri sorumlusu: ${[f.unvan, f.adres, f.telefon, f.eposta].filter(Boolean).join(", ")}.`}</p>
      {d.bolumler.map((b) => (
        <section key={b.ad} className="mb-4">
          <h2 className="mb-1 text-[12px] font-bold">{b.ad}</h2>
          {b.aciklama && <p className="mb-1 text-zinc-600">{b.aciklama}</p>}
          {b.satirlar.length ? (
            <table className="w-full border-collapse">
              <thead><tr className="bg-zinc-200 text-left">{b.kolonlar.map((x) => <th key={x.a} className={`border border-zinc-400 px-1.5 py-1 ${sagaYasli(x) ? "text-right" : ""}`}>{x.ad}</th>)}</tr></thead>
              <tbody>{b.satirlar.map((s, i) => <tr key={i} className="align-top">{b.kolonlar.map((x) => <td key={x.a} className={`border border-zinc-400 px-1.5 py-1 ${sagaYasli(x) ? "whitespace-nowrap text-right" : x.tur === "metin" ? "whitespace-pre-line break-words" : "whitespace-nowrap"}`}>{degerYaz(s[x.a], x.tur)}</td>)}</tr>)}</tbody>
            </table>
          ) : <p>Programda aktarım kaydı yok.</p>}
        </section>
      ))}
    </main>
  );
}

import Link from "next/link";
import { SayfaBaslik } from "@/components/ui";
import { dovizAcik } from "@/lib/doviz";
import { yetkiIste } from "@/lib/oturum";
import { raporlari } from "@/lib/rapor";
import { acilisGorunumu, gorunumAdresi, gorunumler } from "@/lib/rapor/gorunum";
import { RAPOR_MODULLERI, type ModulAnahtari } from "@/lib/rapor/tur";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "Raporlar" };

/** Rapor merkezi: kullanıcının açabildiği raporlar modül modül; her raporun hazır görünümleri tek tıkla açılır */
export default async function Raporlar({ searchParams }: { searchParams: Promise<{ modul?: string }> }) {
  const k = await yetkiIste();
  const doviz = await dovizAcik();
  const l = raporlari(k).filter((r) => doviz || !r.a.startsWith("doviz-"));
  const kayitli = (await gorunumler(k)).filter((g) => l.some((r) => r.a === g.rapor));
  const moduller = (Object.keys(RAPOR_MODULLERI) as ModulAnahtari[]).filter((m) => l.some((r) => r.modul === m));
  const p = (await searchParams).modul;
  const secili = moduller.find((m) => m === p);
  const sekme = (m: string | undefined, ad: string) => <Link key={ad} href={m ? `/raporlar?modul=${m}` : "/raporlar"} aria-current={secili === m ? "page" : undefined} className={`whitespace-nowrap rounded-md border px-3 py-1.5 text-sm ${secili === m ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>{ad}</Link>;
  return (
    <>
      <SayfaBaslik baslik="Raporlar" aciklama={`Her raporda dönem, süzgeç, gruplama ve sütunlar değiştirilir, düzenlediğiniz rapor kendi adıyla saklanır${yetkiVar(k, "rapor.aktar") ? "; sonuç Excel'e aktarılır ya da yazdırılır (PDF)" : ""}.`} sag={yetkiVar(k, "analiz") && <Link href="/analiz" className="text-sm text-zinc-600 hover:underline">Grafikli analiz merkezi</Link>} />
      {l.length === 0 && <p className="rounded-lg border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">Yetkinizle açılabilen rapor yok.</p>}
      {moduller.length > 1 && <nav aria-label="Rapor modülleri" className="mb-5 flex flex-wrap gap-2">{sekme(undefined, "Tümü")}{moduller.map((m) => sekme(m, RAPOR_MODULLERI[m]))}</nav>}
      {!secili && kayitli.length > 0 && (
        <section className="mb-7">
          <h2 className="mb-2 text-sm font-semibold">Kaydedilen raporlar</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {kayitli.map((g) => (
              <Link key={g.id} href={gorunumAdresi(g)} className="rounded-lg border border-zinc-300 bg-white p-4 hover:border-zinc-500">
                <span className="text-sm font-semibold">★ {g.ad}</span>
                <span className="mt-1 block text-xs text-zinc-500">{l.find((r) => r.a === g.rapor)!.ad} · {g.benim ? (g.ortak ? "sizin, herkesle paylaşılan" : "sizin") : `paylaşan ${g.sahip ?? "-"}`}</span>
              </Link>
            ))}
          </div>
        </section>
      )}
      {moduller.filter((m) => !secili || m === secili).map((m) => (
        <section key={m} className="mb-7">
          <h2 className="mb-2 text-sm font-semibold">{RAPOR_MODULLERI[m]}</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {l.filter((r) => r.modul === m).map((r) => (
              <div key={r.a} className="rounded-lg border border-zinc-200 bg-white p-4 hover:border-zinc-400">
                <Link href={`/raporlar/${r.a}${r.hazir[0]?.sorgu && !acilisGorunumu(kayitli.filter((g) => g.rapor === r.a)) ? `?${r.hazir[0].sorgu}` : ""}`} className="text-sm font-semibold hover:underline">{r.ad}</Link>
                <p className="mt-1 line-clamp-2 text-xs text-zinc-500" title={r.aciklama}>{r.aciklama}</p>
                <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
                  {r.hazir.map((h) => <li key={h.ad}><Link href={`/raporlar/${r.a}?${h.sorgu || "gorunum=yok"}`} className="text-blue-700 hover:underline">{h.ad}</Link></li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}

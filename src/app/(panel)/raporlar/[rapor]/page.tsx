import Link from "next/link";
import { notFound } from "next/navigation";
import { RaporTablosu } from "@/components/RaporTablosu";
import { SayfaBaslik } from "@/components/ui";
import { yetkiIste } from "@/lib/oturum";
import { raporCalistir, raporlari } from "@/lib/rapor";
import { RAPOR_DONEM_AD } from "@/lib/rapor/donem";
import { degerYaz, grupSecenekleri, istekYaz, tabloSatirlari } from "@/lib/rapor/hesap";
import { aramaParametreleri } from "@/lib/rapor/istek";
import { RAPOR_MODULLERI } from "@/lib/rapor/tur";
import { yetkiVar } from "@/lib/yetki";
import { Grafik, type GrafikVeri } from "../../analiz/Grafik";
import { RaporFormu } from "./RaporFormu";

const SAYFA = 200;
const GRAFIK = 15; // çubuk sayısı
const dugme = "rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-50";

export async function generateMetadata({ params }: { params: Promise<{ rapor: string }> }) {
  const a = (await params).rapor;
  return { title: raporlari(await yetkiIste()).find((r) => r.a === a)?.ad ?? "Rapor" };
}

export default async function RaporSayfasi({ params, searchParams }: { params: Promise<{ rapor: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const k = await yetkiIste();
  const a = (await params).rapor;
  const p = aramaParametreleri(await searchParams);
  const v = await raporCalistir(a, p, k);
  if (!v) notFound();
  const { rapor: r, istek, sonuc: s } = v;
  const tanim = raporlari(k).find((x) => x.a === a)!;
  const sorgu = istekYaz(istek);
  const yol = `/raporlar/${r.a}`;

  const toplamSatir = tabloSatirlari(s, istek.ozet).length;
  const sayfaSayisi = Math.max(1, Math.ceil(toplamSatir / SAYFA));
  const sayfa = Math.min(sayfaSayisi, Math.max(1, Math.trunc(Number(p.get("sayfa"))) || 1));
  const kutular = s.gorunen.filter((x) => (x.top || x.oran) && s.toplam[x.a] !== null).slice(0, 7);

  // grafik: ilk gruplamanın ölçüsü; tarih gruplarında takvim sırası, diğerlerinde en büyükler
  const tarihli = istek.gruplar[0]?.includes("@");
  const g = tarihli ? s.gruplar.slice(-36) : s.gruplar.slice(0, GRAFIK);
  const degerler = g.map((x) => (s.olcu ? x.toplam[s.olcu.a] : x.adet));
  const grafik: GrafikVeri | null = g.length > 1 && !s.karisikPara && degerler.some((d) => (d ?? 0) > 0)
    ? { yon: tarihli ? "dikey" : "yatay", birim: s.olcu && ["tl", "tutar"].includes(s.olcu.tur) ? "tl" : "adet", kategoriler: g.map((x) => x.ad), seriler: [{ ad: s.olcu?.ad ?? "Kayıt", degerler, renk: "#2a78d6" }],
        ipucu: g.map((x) => [`Kayıt: ${x.adet.toLocaleString("tr-TR")}`, ...s.gorunen.filter((c) => c.top || c.oran).map((c) => `${c.ad}: ${degerYaz(x.toplam[c.a], c.tur) || "-"}`)]) }
    : null;

  return (
    <>
      <SayfaBaslik
        baslik={r.ad}
        aciklama={r.aciklama}
        sag={
          <div className="flex flex-wrap gap-2">
            <Link href={`/raporlar?modul=${r.modul}`} className={dugme}>{RAPOR_MODULLERI[r.modul]} raporları</Link>
            {yetkiVar(k, "rapor.aktar") && (
              <>
                <a href={`/yazdir/rapor/${r.a}?${sorgu}`} target="_blank" className={dugme}>Yazdır / PDF</a>
                <a href={`${yol}/excel?${sorgu}`} download className="rounded-md bg-green-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-green-600">{"Excel'e aktar"}</a>
              </>
            )}
          </div>
        }
      />
      <nav aria-label="Hazır görünümler" className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        {tanim.hazir.map((h) => <Link key={h.ad} href={`${yol}?${h.sorgu}`} className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs hover:border-zinc-500">{h.ad}</Link>)}
      </nav>
      <RaporFormu
        key={sorgu}
        v={{
          yol,
          donem: r.donem && istek.donem ? { ad: r.donem.ad, secili: istek.donem, secenekler: Object.entries(RAPOR_DONEM_AD).map(([x, ad]) => ({ a: x, ad })), bas: istek.bas ?? "", bit: istek.bit ?? "" } : null,
          q: istek.q,
          suzgecler: s.kolonlar.filter((x) => s.secenekler[x.a]).map((x) => ({ a: x.a, ad: x.ad, secili: istek.suz[x.a] ?? [], secenekler: s.secenekler[x.a], ek: !!x.gizli })),
          grupSecenekleri: grupSecenekleri(s.kolonlar),
          gruplar: istek.gruplar, ozet: istek.ozet, sirala: istek.sirala,
          kolonlar: s.kolonlar.map((x) => ({ a: x.a, ad: x.ad, acik: s.gorunen.includes(x) })),
        }}
      />
      <p className="mb-3 text-xs text-zinc-500">{[...v.ozet, `${s.satirlar.length.toLocaleString("tr-TR")} kayıt`].join(" · ")}</p>
      {s.karisikPara && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Kayıtlarda birden çok para birimi var, tutarlar toplanmadı. Toplam için para birimini süzün.</p>}
      {kutular.length > 0 && s.satirlar.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-3">
          {kutular.map((x) => (
            <div key={x.a} className="min-w-36 flex-1 rounded-lg border border-zinc-200 bg-white px-4 py-2.5">
              <p className="text-xs text-zinc-500">{x.ad}{x.top === "ort" ? " (ort.)" : ""}</p>
              <p className={`mt-0.5 whitespace-nowrap text-lg font-semibold tabular-nums ${(s.toplam[x.a] ?? 0) < 0 ? "text-red-700" : ""}`}>{degerYaz(s.toplam[x.a], x.tur)}</p>
            </div>
          ))}
        </div>
      )}
      {grafik && (
        <section className="mb-4 rounded-lg border border-zinc-200 bg-white p-4">
          <p className="mb-2 text-xs text-zinc-500">{v.grupAdlari[0]} · {s.olcu?.ad ?? "Kayıt sayısı"}{g.length < s.gruplar.length ? ` · grafikte ${tarihli ? "son" : "ilk"} ${g.length}, tamamı tabloda` : ""}</p>
          <Grafik v={grafik} />
        </section>
      )}
      <div className="max-h-[80vh] overflow-auto rounded-lg border border-zinc-200 bg-white">
        <RaporTablosu v={v} dilim={[(sayfa - 1) * SAYFA, sayfa * SAYFA]} />
        {!s.satirlar.length && <p className="p-6 text-center text-sm text-zinc-500">Bu seçimle kayıt bulunamadı. Dönemi genişletin ya da süzgeçleri kaldırın.</p>}
      </div>
      {sayfaSayisi > 1 && (
        <nav aria-label="Sayfalar" className="mt-3 flex items-center justify-end gap-3 text-sm">
          {sayfa > 1 && <Link href={`${yol}?${sorgu}&sayfa=${sayfa - 1}`} className={dugme}>Önceki</Link>}
          <span className="text-zinc-500">Sayfa {sayfa} / {sayfaSayisi}</span>
          {sayfa < sayfaSayisi && <Link href={`${yol}?${sorgu}&sayfa=${sayfa + 1}`} className={dugme}>Sonraki</Link>}
        </nav>
      )}
    </>
  );
}

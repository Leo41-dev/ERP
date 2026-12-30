import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { RaporTablosu } from "@/components/RaporTablosu";
import { SayfaBaslik } from "@/components/ui";
import { yetkiIste } from "@/lib/oturum";
import { raporCalistir, raporlari } from "@/lib/rapor";
import { acilisGorunumu, gorunumAdresi, gorunumler } from "@/lib/rapor/gorunum";
import { RAPOR_DONEM_AD } from "@/lib/rapor/donem";
import { EN_COK_HESAP, HESAP_ISLEMLERI, degerYaz, grupSecenekleri, hesabaGirer, istekYaz, tabloSatirlari, toplamli } from "@/lib/rapor/hesap";
import { aramaParametreleri } from "@/lib/rapor/istek";
import { RAPOR_MODULLERI } from "@/lib/rapor/tur";
import { yetkiVar } from "@/lib/yetki";
import { Grafik, type GrafikVeri } from "../../analiz/Grafik";
import { RaporFormu } from "./RaporFormu";

const SAYFA = 200;
const GRAFIK = 15; // çubuk sayısı
const dugme = "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm hover:bg-zinc-50";

export async function generateMetadata({ params }: { params: Promise<{ rapor: string }> }) {
  const a = (await params).rapor;
  return { title: raporlari(await yetkiIste()).find((r) => r.a === a)?.ad ?? "Rapor" };
}

export default async function RaporSayfasi({ params, searchParams }: { params: Promise<{ rapor: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const k = await yetkiIste();
  const a = (await params).rapor;
  const p = aramaParametreleri(await searchParams);
  const kayitli = await gorunumler(k, a);
  if (![...p.keys()].length) {
    const g = acilisGorunumu(kayitli);
    if (g) redirect(gorunumAdresi(g));
  }
  const v = await raporCalistir(a, p, k);
  if (!v) notFound();
  const { rapor: r, istek, sonuc: s } = v;
  const tanim = raporlari(k).find((x) => x.a === a)!;
  const sorgu = istekYaz(istek);
  const yol = `/raporlar/${r.a}`;
  const acik = kayitli.find((g) => String(g.id) === istek.gorunum);
  const paylasir = yetkiVar(k, "rapor.ortak");
  const cip = "rounded-full border px-3 py-1 text-xs hover:border-zinc-500";

  const toplamSatir = tabloSatirlari(s, istek.ozet).length;
  const sayfaSayisi = Math.max(1, Math.ceil(toplamSatir / SAYFA));
  const sayfa = Math.min(sayfaSayisi, Math.max(1, Math.trunc(Number(p.get("sayfa"))) || 1));
  const kutular = s.gorunen.filter((x) => toplamli(x) && s.toplam[x.a] !== null).slice(0, 7);

  // grafik: ilk gruplamanın ölçüsü; tarih gruplarında takvim sırası, diğerlerinde en büyükler
  const tarihli = istek.gruplar[0]?.includes("@");
  const g = tarihli ? s.gruplar.slice(-36) : s.gruplar.slice(0, GRAFIK);
  const degerler = g.map((x) => (s.olcu ? x.toplam[s.olcu.a] : x.adet));
  const grafik: GrafikVeri | null = g.length > 1 && !r.grafiksiz && !s.karisikPara && degerler.some((d) => (d ?? 0) > 0)
    ? { yon: tarihli ? "dikey" : "yatay", birim: s.olcu && ["tl", "tutar"].includes(s.olcu.tur) ? "tl" : "adet", kategoriler: g.map((x) => x.ad), seriler: [{ ad: s.olcu?.ad ?? "Kayıt", degerler, renk: "#2a78d6" }],
        ipucu: g.map((x) => [`Kayıt: ${x.adet.toLocaleString("tr-TR")}`, ...s.gorunen.filter(toplamli).map((c) => `${c.ad}: ${degerYaz(x.toplam[c.a], c.tur) || "-"}`)]) }
    : null;

  return (
    <>
      <SayfaBaslik
        baslik={v.baslik}
        aciklama={r.aciklama}
        sag={
          <div className="flex flex-wrap gap-2">
            <Link href={`/raporlar?modul=${r.modul}`} className={dugme}>{RAPOR_MODULLERI[r.modul]} raporları</Link>
            {yetkiVar(k, "rapor.aktar") && (
              <>
                <a href={`/yazdir/rapor/${r.a}?${sorgu}`} target="_blank" className={dugme}>Yazdır / PDF</a>
                <a href={`${yol}/excel?${sorgu}`} download className="inline-flex h-[38px] items-center rounded-md bg-green-700 px-3 text-sm font-medium text-white hover:bg-green-600">{"Excel'e aktar"}</a>
              </>
            )}
          </div>
        }
      />
      <nav aria-label="Hazır görünümler" className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        {kayitli.map((g) => <Link key={g.id} href={gorunumAdresi(g)} aria-current={g === acik ? "page" : undefined} title={g.benim ? "Sizin kaydettiğiniz rapor" : `Paylaşan: ${g.sahip ?? "-"}`} className={`${cip} ${g === acik ? "border-marka bg-marka text-white" : "border-zinc-500 bg-white font-medium"}`}>★ {g.ad}{g.ortak ? " (ortak)" : ""}</Link>)}
        {tanim.hazir.map((h) => <Link key={h.ad} href={`${yol}?${h.sorgu || "gorunum=yok"}`} className={`${cip} border-zinc-300 bg-white`}>{h.ad}</Link>)}
      </nav>
      <RaporFormu
        key={sorgu}
        v={{
          yol, rapor: r.a, gorunum: istek.gorunum ?? "",
          donem: r.donem && istek.donem ? { ad: r.donem.ad, secili: istek.donem, secenekler: Object.entries(RAPOR_DONEM_AD).map(([x, ad]) => ({ a: x, ad })), bas: istek.bas ?? "", bit: istek.bit ?? "" } : null,
          q: istek.q,
          suzgecler: s.kolonlar.filter((x) => s.secenekler[x.a]).map((x) => ({ a: x.a, ad: x.ad, secili: istek.suz[x.a] ?? [], secenekler: s.secenekler[x.a], ek: !!x.gizli })),
          grupSecenekleri: grupSecenekleri(s.kolonlar),
          gruplar: istek.gruplar, ozet: istek.ozet, sirala: istek.sirala,
          duzen: {
            kolonlar: [...s.gorunen, ...s.kolonlar.filter((x) => !s.gorunen.includes(x))].map((x) => ({ a: x.a, ad: x.ad, asil: x.asilAd ?? x.ad, acik: s.gorunen.includes(x), ...(x.hesap ? { hesap: `${x.hesap.sol}~${x.hesap.islem}~${x.hesap.sag}` } : {}) })),
            hesaplanabilir: s.kolonlar.filter(hesabaGirer).map((x) => ({ a: x.a, ad: x.ad })),
            islemler: Object.entries(HESAP_ISLEMLERI).map(([x, d]) => ({ a: x, ...d })), enCokHesap: EN_COK_HESAP,
            baslik: istek.baslik ?? "", varsayilanBaslik: r.ad, altyazi: istek.altyazi ?? "", yon: istek.yon ?? "", boy: istek.boy ?? "", logo: !istek.logosuz,
            acik: acik ? { id: acik.id, ad: acik.ad, ortak: acik.ortak, varsayilan: acik.varsayilan, degistirir: acik.ortak ? paylasir : acik.benim } : null,
            paylasir, aktarir: yetkiVar(k, "rapor.aktar"),
          },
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

"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { BELGE_PX, BelgeGovdesi, RULO_PX, RuloGovdesi, ornekDegerler } from "@/components/BelgeGovdesi";
import { KimlikGorunumu, RuloKimligi, type KimlikBilgisi } from "@/components/KimlikGorunumu";
import { tasi, useSurukle, YukariAsagi } from "@/components/siralama";
import { Buton, Girdi, HataKutusu, MetinAlani, Secim } from "@/components/ui";
import { EN_COK_EK, alanEklenir, type Duzen, type DuzenAlani, type DuzenBolumu, type Yazi } from "@/lib/belgeDuzeni/hesap";
import { ZORUNLU_AD, type Zorunlu } from "@/lib/belgeDuzeni/tanim";
import { satirDolu, yeniTablo, type BankaHesabi } from "@/lib/belgeDuzeni/tablo";
import { TabloDuzenleyici } from "./TabloDuzenleyici";
import { BaslikAraclari, YaziDuzenleyici } from "./YaziDuzenleyici";
import { belgeDuzeniKaydet, belgeDuzeniSil, type DuzenSonucu } from "./eylem";

type Veri = { belge: string; ad: string; aciklama: string; kagitSabit: boolean; surum: string; duzenli: boolean; duzen: Duzen; baslikAyari: string | null; asilBaslik: string; hesaplar: BankaHesabi[] | null; metinler: Record<string, string>; kimlik: KimlikBilgisi };

const yeniEk = (l: { a: string }[]) => `ek${Math.max(0, ...l.map((x) => Number(/^ek(\d+)$/.exec(x.a)?.[1] ?? 0))) + 1}`;
const kucuk = "!px-2 !py-1";
const satirIci = "min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 text-sm hover:border-zinc-300 focus:border-zinc-500 focus:bg-white focus:outline-none";

function Goster({ acik, zorunlu, ad, degis }: { acik: boolean; zorunlu?: Zorunlu; ad: string; degis: (a: boolean) => void }) {
  return zorunlu
    ? <span title={ZORUNLU_AD[zorunlu]} aria-label={`${ad}: ${ZORUNLU_AD[zorunlu]}`} className="w-4 cursor-help text-center text-xs">🔒</span>
    : <input type="checkbox" checked={acik} onChange={(e) => degis(e.target.checked)} aria-label={`${ad} belgede görünsün`} className="w-4" />;
}

function Alanlar({ b, degis }: { b: DuzenBolumu; degis: (l: DuzenAlani[]) => void }) {
  const l = b.alanlar;
  const surukle = useSurukle((x, y) => degis(tasi(l, x, y)));
  const yaz = (i: number, d: Partial<DuzenAlani>) => degis(l.map((x, j) => (j === i ? { ...x, ...d } : x)));
  return (
    <ul className="space-y-0.5">
      {l.map((x, i) => (
        <li key={x.a} {...surukle.kap(i)} className={`flex items-center gap-1.5 rounded border px-1 ${surukle.hedef(i) ? "border-blue-500 bg-blue-50" : "border-transparent"} ${x.acik ? "" : "opacity-55"}`}>
          <span {...surukle.tutamac(i)}>⠿</span>
          <Goster acik={x.acik} zorunlu={x.zorunlu} ad={x.ad} degis={(acik) => yaz(i, { acik })} />
          <input value={x.ad} maxLength={60} onChange={(e) => yaz(i, { ad: e.target.value })} aria-label={x.ek ? "Kendi alanınızın adı" : `${x.asilAd} alanının adı`} placeholder={x.ek ? "Alanın adı" : x.asilAd} className={satirIci} />
          {x.ek && <input value={x.metin} maxLength={200} onChange={(e) => yaz(i, { metin: e.target.value, ornek: e.target.value })} aria-label={`${x.ad || "Kendi alanınız"} yazısı`} placeholder="Yazısı (boşsa elle doldurulur)" className={`${satirIci} !border-zinc-200`} />}
          <YukariAsagi ad={x.ad} ilk={i === 0} son={i === l.length - 1} tasindi={(y) => degis(tasi(l, i, i + y))} />
          {x.ek && <button type="button" onClick={() => degis(l.filter((_, j) => j !== i))} aria-label={`${x.ad || "Alan"}: sil`} className="px-1 text-zinc-400 hover:text-red-700">✕</button>}
        </li>
      ))}
    </ul>
  );
}

/** Kullanıcının eklediği bölüm: üstte başlığı, altta içeriği (yazı ya da tablo) ayrı kutularda durur */
function KendiBolumu({ b, belgePx, hesaplar, degis }: { b: DuzenBolumu; belgePx: number; hesaplar: BankaHesabi[] | null; degis: (y: Partial<DuzenBolumu>) => void }) {
  const tablo = b.gorunum === "tablo";
  const bos = tablo ? !b.tablo?.satirlar.some(satirDolu) : !b.metin?.trim();
  const sec = (t: boolean) => degis(t ? { gorunum: "tablo", tablo: b.tablo ?? yeniTablo() } : { gorunum: undefined });
  const grup = "rounded-md border border-zinc-200 bg-zinc-50 p-2", ust = "text-xs font-semibold text-zinc-700";
  return (
    <>
      <div className={grup}>
        <label className="block"><span className={`${ust} mb-1 block`}>Bölümün başlığı</span><Girdi className={kucuk} value={b.baslik ?? ""} maxLength={80} onChange={(e) => degis({ baslik: e.target.value })} placeholder="Başlıksız" /></label>
        <details className="mt-1.5">
          <summary className="w-fit cursor-pointer text-xs text-blue-700 hover:underline">Başlığın yazı biçimi</summary>
          <div className="mt-1.5"><BaslikAraclari v={b.baslikBicim} degis={(baslikBicim) => degis({ baslikBicim })} /></div>
        </details>
      </div>
      <div className={grup}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className={ust}>Başlığın altına gelecek</span>
          <span role="group" aria-label="Bölümün içeriği" className="inline-flex overflow-hidden rounded-md border border-zinc-300">
            {[false, true].map((t) => <button key={String(t)} type="button" aria-pressed={t === tablo} onClick={() => t !== tablo && sec(t)} className={`px-3 py-1 text-sm ${t === tablo ? "bg-zinc-800 text-white" : "bg-white hover:bg-zinc-100"}`}>{t ? "Tablo" : "Yazı"}</button>)}
          </span>
        </div>
        {tablo ? <TabloDuzenleyici t={b.tablo ?? yeniTablo()} hesaplar={hesaplar} degis={(t) => degis({ tablo: t })} /> : <YaziDuzenleyici metin={b.metin ?? ""} bicim={b.bicim} belgePx={belgePx} degis={degis} />}
        {bos && <p className="mt-2 text-xs text-amber-700">{tablo ? "Tabloya henüz bir şey yazılmadı." : "Bu bölümün içi boş, belgede yalnız başlığı basılır. Yukarıdaki kutuya yazın ya da Tablo'yu seçin."}</p>}
      </div>
    </>
  );
}

/** Belgenin düzenleyicisi: solda bölümler ve alanlar, sağda örnek verili canlı önizleme */
export function BelgeDuzenleyici({ v }: { v: Veri }) {
  const router = useRouter();
  const [d, setD] = useState(v.duzen);
  const [metinler, setMetinler] = useState(v.metinler);
  const [acikBolum, setAcikBolum] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [tamam, setTamam] = useState(false);
  const [bekliyor, basla] = useTransition();
  const degisti = JSON.stringify([d, metinler]) !== JSON.stringify([v.duzen, v.metinler]);

  // kaydedince ya da program düzenine dönünce sunucudaki son hali gelir
  const okunan = useRef(v.surum);
  useEffect(() => {
    if (okunan.current === v.surum) return;
    okunan.current = v.surum;
    setD(v.duzen);
    setMetinler(v.metinler);
  }, [v]);

  // kaydedilmemiş değişiklikle sayfa kapanırsa tarayıcı sorar
  useEffect(() => {
    if (!degisti) return;
    const sor = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", sor);
    return () => window.removeEventListener("beforeunload", sor);
  }, [degisti]);

  const ust = d.bolumler[0], digerleri = d.bolumler.slice(1); // üst bilginin yeri sabittir
  const bolumleriYaz = (l: DuzenBolumu[]) => { setTamam(false); setD({ ...d, bolumler: [ust, ...l] }); };
  const bolumYaz = (a: string, y: Partial<DuzenBolumu>) => { setTamam(false); setD({ ...d, bolumler: d.bolumler.map((b) => (b.a === a ? { ...b, ...y } : b)) }); };
  const surukle = useSurukle((x, y) => bolumleriYaz(tasi(digerleri, x, y)));
  const metinYaz = (a: string, y: string) => { setTamam(false); setMetinler({ ...metinler, [a]: y }); };
  const baslik = v.baslikAyari ? metinler[v.baslikAyari] : d.baslik;

  const bolumEkle = (tablo: boolean) => {
    const a = yeniEk(d.bolumler);
    bolumleriYaz([...digerleri, { a, ad: "Kendi bölümünüz", tur: "metin", stil: "kutu", acik: true, ek: true, baslik: "YENİ BÖLÜM", metin: "", alanlar: [], ...(tablo ? { gorunum: "tablo", tablo: yeniTablo() } : {}) }]);
    setAcikBolum(a);
    requestAnimationFrame(() => document.getElementById(`bolum-${a}`)?.scrollIntoView({ block: "center" }));
  };

  const sonuc = (r: DuzenSonucu) => { if ("hata" in r) setHata(r.hata); else { setTamam(true); router.refresh(); } };
  const kaydet = () => {
    setHata(null);
    const bolumler = d.bolumler.map((b) => ({ a: b.a, acik: b.acik, ...(b.baslik === undefined ? {} : { baslik: b.baslik }), ...(b.ek ? { metin: b.metin, bicim: b.bicim, baslikBicim: b.baslikBicim, gorunum: b.gorunum, tablo: b.tablo } : {}), alanlar: b.alanlar.map((x) => ({ a: x.a, acik: x.acik, ad: x.ad, ...(x.ek ? { metin: x.metin } : {}) })) }));
    basla(async () => sonuc(await belgeDuzeniKaydet({ belge: v.belge, surum: v.surum, metinler, duzen: { baslik: d.baslik, yazi: d.yazi, kagit: d.kagit, logo: d.logo, bolumler } })));
  };

  const bolum = (b: DuzenBolumu, i: number) => {
    const acik = acikBolum === b.a, sabit = b.tur === "ust", icerik = b.alanlar.length > 0 || !!b.ayar || !!b.ek || b.baslik !== undefined || alanEklenir(b.tur);
    return (
      <li key={b.a} id={`bolum-${b.a}`} {...(sabit ? {} : surukle.kap(i))} className={`rounded-md border bg-white ${!sabit && surukle.hedef(i) ? "border-blue-500" : "border-zinc-200"}`}>
        <div className={`flex items-center gap-1.5 px-2 py-1.5 ${b.acik ? "" : "opacity-55"}`}>
          {sabit ? <span className="w-4" /> : <span {...surukle.tutamac(i)}>⠿</span>}
          <Goster acik={b.acik} zorunlu={b.zorunlu} ad={b.ad} degis={(x) => bolumYaz(b.a, { acik: x })} />
          <button type="button" disabled={!icerik} aria-expanded={icerik ? acik : undefined} onClick={() => setAcikBolum(acik ? null : b.a)} className="min-w-0 flex-1 truncate px-1 text-left text-sm font-medium">{b.ek ? b.baslik || "Kendi bölümünüz" : b.ad}{icerik && <span aria-hidden className="ml-1.5 text-xs text-zinc-400">{acik ? "▴" : "▾"}</span>}</button>
          {sabit ? <span className="text-xs text-zinc-400">hep üstte</span> : <YukariAsagi ad={b.ad} ilk={i === 0} son={i === digerleri.length - 1} tasindi={(y) => bolumleriYaz(tasi(digerleri, i, i + y))} />}
          {b.ek && <button type="button" onClick={() => bolumleriYaz(digerleri.filter((x) => x.a !== b.a))} aria-label="Bölümü sil" className="px-1 text-zinc-400 hover:text-red-700">✕</button>}
        </div>
        {acik && icerik && (
          <div className="space-y-2 border-t border-zinc-100 px-2 py-2">
            {b.baslik !== undefined && !b.ek && <label className="flex items-center gap-2 text-xs text-zinc-600"><span className="shrink-0">Bölüm başlığı</span><Girdi className={kucuk} value={b.baslik} maxLength={80} onChange={(e) => bolumYaz(b.a, { baslik: e.target.value })} placeholder="Başlıksız" /></label>}
            {b.ek && <KendiBolumu b={b} belgePx={(d.kagit === "rulo" ? RULO_PX : BELGE_PX)[d.yazi]} hesaplar={v.hesaplar} degis={(y) => bolumYaz(b.a, y)} />}
            {b.ayar && <MetinAlani value={metinler[b.ayar] ?? ""} rows={4} onChange={(e) => metinYaz(b.ayar!, e.target.value)} aria-label={b.ad} placeholder="Boş bırakılırsa programın metni kullanılır" />}
            {b.alanlar.length > 0 && <Alanlar b={b} degis={(alanlar) => bolumYaz(b.a, { alanlar })} />}
            {alanEklenir(b.tur) && b.alanlar.filter((x) => x.ek).length < EN_COK_EK.alan && (
              <button type="button" className="text-xs text-blue-700 hover:underline" onClick={() => bolumYaz(b.a, { alanlar: [...b.alanlar, { a: yeniEk(b.alanlar), ad: b.tur === "imza" ? "YENİ İMZA" : "YENİ ALAN", asilAd: "", ornek: "", metin: "", acik: true, ek: true }] })}>+ {b.tur === "imza" ? "İmza kutusu ekle" : "Kendi alanımı ekle"}</button>
            )}
          </div>
        )}
      </li>
    );
  };

  const onizleme: Duzen = { ...d, baslik: baslik || v.asilBaslik };
  const degerler = ornekDegerler(onizleme, Object.fromEntries(d.bolumler.flatMap((b) => (b.ayar ? [[b.a, metinler[b.ayar] ?? ""]] : []))));
  const kagit = { A4: "w-[210mm] min-h-[297mm] p-[10mm]", A5: "w-[148mm] min-h-[210mm] p-[8mm]", rulo: "w-[80mm] p-[3mm] font-mono text-[11px]" }[d.kagit];
  const cerceve = useRef<HTMLDivElement>(null);
  const [olcek, setOlcek] = useState(0.7);
  useEffect(() => {
    const e = cerceve.current;
    if (!e) return;
    const mm = { A4: 210, A5: 148, rulo: 80 }[d.kagit] * (96 / 25.4);
    const o = new ResizeObserver(() => setOlcek(Math.min(1, (e.clientWidth - 32) / mm)));
    o.observe(e);
    return () => o.disconnect();
  }, [d.kagit]);

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(22rem,2fr)_3fr]">
      <div>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Buton type="button" onClick={kaydet} disabled={bekliyor || !degisti}>{bekliyor ? "Kaydediliyor" : "Kaydet"}</Buton>
          <Buton type="button" tur="ikincil" disabled={bekliyor || !degisti} onClick={() => { setD(v.duzen); setMetinler(v.metinler); setHata(null); }}>Vazgeç</Buton>
          {v.duzenli && <Buton type="button" tur="ikincil" disabled={bekliyor} title="Alanları, sırayı ve eklediklerinizi programın ilk haline döndürür" onClick={() => basla(async () => sonuc(await belgeDuzeniSil(v.belge)))}>Program düzenine dön</Buton>}
          {tamam && !degisti && <span role="status" className="text-sm text-green-700">Kaydedildi.</span>}
          {degisti && <span className="text-xs text-amber-700">Kaydedilmemiş değişiklik var</span>}
        </div>
        <HataKutusu mesaj={hata} />
        <div className="mb-3 grid gap-2 rounded-md border border-zinc-200 bg-white p-3">
          <label className="block"><span className="mb-1 block text-xs font-medium text-zinc-600">Belge başlığı</span><Girdi className={kucuk} value={baslik} maxLength={120} placeholder={v.asilBaslik} onChange={(e) => (v.baslikAyari ? metinYaz(v.baslikAyari, e.target.value) : setD({ ...d, baslik: e.target.value }))} /></label>
          <div className="flex flex-wrap items-end gap-3">
            <label><span className="mb-1 block text-xs font-medium text-zinc-600">Yazı boyu</span><Secim className={kucuk} value={d.yazi} onChange={(e) => setD({ ...d, yazi: e.target.value as Yazi })}><option value="kucuk">Küçük</option><option value="normal">Normal</option><option value="buyuk">Büyük</option></Secim></label>
            {!v.kagitSabit && <label><span className="mb-1 block text-xs font-medium text-zinc-600">Kâğıt</span><Secim className={kucuk} value={d.kagit} onChange={(e) => setD({ ...d, kagit: e.target.value as "A4" | "A5" })}><option value="A4">A4</option><option value="A5">A5</option></Secim></label>}
            <label className="flex items-center gap-2 pb-1.5 text-sm"><input type="checkbox" checked={d.logo} onChange={(e) => setD({ ...d, logo: e.target.checked })} /> Logo basılsın</label>
          </div>
        </div>
        <ul className="mb-1.5">{bolum(ust, -1)}</ul>
        <ol className="space-y-1.5">{digerleri.map(bolum)}</ol>
        {digerleri.filter((b) => b.ek).length < EN_COK_EK.bolum && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md border border-dashed border-zinc-400 p-2 text-sm">
            <span className="mr-auto px-1">Kendi bölümümü ekle</span>
            <Buton type="button" tur="ikincil" onClick={() => bolumEkle(false)}>+ Yazı</Buton>
            <Buton type="button" tur="ikincil" onClick={() => bolumEkle(true)}>+ Tablo</Buton>
          </div>
        )}
        <p className="mt-2 text-xs text-zinc-500">🔒 işaretli alan yasal olarak ya da belgenin anlaşılması için gereklidir; adı ve yeri değişir, belgeden çıkarılamaz. Kayıtta bilgi yoksa ya da belgeyi basan kişinin yetkisi yetmiyorsa o alan basılmaz.</p>
      </div>
      <div ref={cerceve} className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-auto rounded-md border border-zinc-200 bg-zinc-200 p-4">
        <p className="mb-2 text-center text-xs text-zinc-600">Önizleme (örnek bilgilerle)</p>
        <div style={{ zoom: olcek }} className={`kagit-yazisi mx-auto bg-white shadow ${kagit}`} aria-label="Belge önizlemesi">
          {d.kagit === "rulo"
            ? <RuloGovdesi duzen={onizleme} degerler={degerler} kimlik={<RuloKimligi kimlik={v.kimlik} logo={d.logo} />} />
            : <BelgeGovdesi duzen={onizleme} degerler={degerler} kimlik={<KimlikGorunumu kimlik={v.kimlik} boy={d.kagit === "A5" ? "kucuk" : "normal"} logo={d.logo} />} />}
        </div>
      </div>
    </div>
  );
}

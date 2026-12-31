"use client";
import { usePathname, useRouter } from "next/navigation";
import { Component, startTransition, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type SyntheticEvent } from "react";
import { AcikIsler, dosyaAdresi, type AcikIs } from "@/lib/acikIsler";
import type { Bitti } from "@/lib/pencere";
import { AcikIslerBaglami, IsBaglami, useAcikIsler } from "./acikIsBaglami";
import { BulunamadiEkrani } from "./BulunamadiEkrani";
import { HataEkrani } from "./HataEkrani";
import { GENISLIK, kapanan, KAPAT_SORUSU, PencereBaglami, useBildir, type PencereDegeri, type PencereGenislik } from "./Pencere";

type Is = AcikIs<ReactNode>;
const BOS: Is[] = [];
const useListe = () => { const depo = useAcikIsler(); return useSyncExternalStore(depo.abone, depo.liste, () => BOS); };

const isBul = (hedef: EventTarget | null) => { const no = (hedef as Element | null)?.closest?.("[data-is]")?.getAttribute("data-is"); return no ? Number(no) : null; };

/** Panel düzeninde bir kez kullanılır. Kullanıcı değişince (key) bütün açık işler silinir. */
export function AcikIslerSaglayici({ kullaniciId, children }: { kullaniciId: number; children: ReactNode }) {
  const [depo] = useState(() => new AcikIsler<ReactNode>());
  const yol = usePathname(), router = useRouter();
  useEffect(() => { depo.ekranDegisti(yol); }, [depo, yol]);

  useEffect(() => {
    let indiriliyor = 0;
    const etkilesim = (e: Event) => {
      depo.etkilesim = isBul(e.target);
      const a = e.type === "click" ? (e.target as Element | null)?.closest?.("a") : null;
      if (a && dosyaAdresi(a.pathname)) indiriliyor = Date.now();
    };
    // Next, üstünden başka ekrana geçilmiş pencere adımına dönünce alttaki ekranı bulamayıp takılabiliyor; adım atlanır
    const geri = (e: PopStateEvent) => {
      const pencereAdimi = JSON.stringify(history.state ?? "").includes('"(.)');
      if (pencereAdimi && !depo.geriGelinen(location.pathname + location.search)) { e.stopImmediatePropagation(); history.back(); return; }
      depo.kapaniyor = false;
    };
    // program ya da pencere kapanırken, sayfa yenilenirken
    const ayrilma = (e: BeforeUnloadEvent) => { if (depo.kaydedilmemis().length && Date.now() - indiriliyor > 3000) e.preventDefault(); };
    // süzgeç ve arama formları sayfayı baştan yükler; açık iş varken yalnız ekran değişir, yarım formlar durur
    const gonderim = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement, d = e.submitter as HTMLButtonElement | null;
      if (e.defaultPrevented || !depo.liste().length || f.method !== "get" || (f.target && f.target !== "_self") || d?.hasAttribute("formaction")) return;
      const u = new URL(f.getAttribute("action") || location.pathname, location.href);
      if (u.origin !== location.origin || dosyaAdresi(u.pathname)) return;
      e.preventDefault();
      u.search = new URLSearchParams([...new FormData(f, d)].map(([a, v]) => [a, String(v)])).toString();
      router.push(u.pathname + u.search);
    };
    // masaüstü menüsündeki "Ana ekran" (masaustu/main.cjs)
    const git = (e: Event) => { e.preventDefault(); router.push((e as CustomEvent<string>).detail); };
    for (const t of ["pointerdown", "click", "keydown"]) window.addEventListener(t, etkilesim, true);
    window.addEventListener("popstate", geri, true);
    window.addEventListener("beforeunload", ayrilma);
    window.addEventListener("submit", gonderim);
    window.addEventListener("erp:git", git);
    return () => {
      for (const t of ["pointerdown", "click", "keydown"]) window.removeEventListener(t, etkilesim, true);
      window.removeEventListener("popstate", geri, true);
      window.removeEventListener("beforeunload", ayrilma);
      window.removeEventListener("submit", gonderim);
      window.removeEventListener("erp:git", git);
    };
  }, [depo, router]);

  // birden çok program penceresi aynı oturumu kullanır: birinde çıkılır ya da başkası girerse diğerleri de yenilenir
  useEffect(() => {
    const k = new BroadcastChannel(OTURUM_KANALI);
    k.onmessage = (e: MessageEvent<number | null>) => { if (e.data !== kullaniciId) { depo.temizle(); location.reload(); } };
    k.postMessage(kullaniciId);
    return () => k.close();
  }, [depo, kullaniciId]);

  return <AcikIslerBaglami.Provider value={depo}>{children}</AcikIslerBaglami.Provider>;
}
const OTURUM_KANALI = "erp-oturum";

/** Giriş ekranında: bu bilgisayardaki öbür program pencereleri de çıkış yapar */
export function OturumKapandi() {
  useEffect(() => { const k = new BroadcastChannel(OTURUM_KANALI); k.postMessage(null); k.close(); }, []);
  return null;
}

/** Çıkış düğmesi: yarım iş varsa önce sorar */
export function CikisDugmesi({ className }: { className?: string }) {
  const depo = useAcikIsler();
  return <button className={className} onClick={(e) => { const n = depo.kaydedilmemis().length; if (n && !confirm(`Kaydedilmemiş ${n} iş var, çıkınca silinir. Çıkılsın mı?`)) e.preventDefault(); }}>Çıkış yap</button>;
}

/* ---------- içerik ---------- */

/** Formun kendi hata ve yönlendirme sınırı: kaydedip başka ekrana geçen form biter, öbür açık işler etkilenmez */
class Sinir extends Component<{ onYon: (adres: string, degistir: boolean) => void; children: ReactNode }, { hata: (Error & { digest?: string }) | null }> {
  state = { hata: null as (Error & { digest?: string }) | null };
  static getDerivedStateFromError(hata: Error) { return { hata }; }
  static yon(hata: { digest?: string }) { const d = hata.digest?.split(";"); return d?.[0] === "NEXT_REDIRECT" ? { adres: d.slice(2, -2).join(";"), degistir: d[1] === "replace" } : null; }
  componentDidCatch(hata: Error & { digest?: string }) { const y = Sinir.yon(hata); if (y) this.props.onYon(y.adres, y.degistir); }
  render() {
    const { hata } = this.state;
    if (!hata) return this.props.children;
    if (Sinir.yon(hata)) return null;
    return <div className="py-10">{hata.digest?.startsWith("NEXT_HTTP_ERROR_FALLBACK;404") ? <BulunamadiEkrani /> : <HataEkrani error={hata} />}</div>;
  }
}

/** Yenilenen içerik geçiş olarak işlenir: yeni veri gelene kadar form ekranda kalır */
function Icerik({ x, onHazir }: { x: Is; onHazir: () => void }) {
  const [icerik, setIcerik] = useState<{ i: ReactNode }>({ i: x.icerik });
  useEffect(() => { startTransition(() => setIcerik((o) => (o.i === x.icerik ? o : { i: x.icerik }))); }, [x.icerik]);
  return <>{icerik.i}<Hazir key={x.surum} onHazir={onHazir} /></>;
}
function Hazir({ onHazir }: { onHazir: () => void }) { useEffect(onHazir); return null; }

const metin = (e: Element | null) => (e instanceof HTMLInputElement ? e.value : e?.textContent ?? "").trim();
/** Çubukta görünen ad: ekranın başlığı ve varsa müşterinin ya da kaydın adı */
function adBul(kok: HTMLElement, sabit: string) {
  const baslik = sabit || metin(kok.querySelector(".sayfa-baslik :is(h1, h2)"));
  const kim = ["[data-is-adi]", "input[name=unvan]", "input[name=musteriAd]", "input[name=adSoyad]", "input[name=ad]"].map((s) => metin(kok.querySelector(s))).find(Boolean);
  return [baslik || "Form", kim && !baslik.includes(kim) ? kim : ""].filter(Boolean).join(" · ");
}

function useIs(x: Is) {
  const depo = useAcikIsler(), router = useRouter();
  const kok = useRef<HTMLElement | null>(null);
  const adla = useCallback(() => { if (kok.current) depo.adla(x.id, adBul(kok.current, x.baslik)); }, [depo, x.id, x.baslik]);
  const onYon = useCallback((adres: string, degistir: boolean) => { depo.kaldir(x.id); startTransition(() => (degistir ? router.replace(adres) : router.push(adres))); }, [depo, router, x.id]);
  const dokun = useCallback((e: SyntheticEvent, degisti: boolean) => {
    if ((e.target as Element).closest("form[role=search], [data-is-disi]")) return;
    depo.dokun(x.id, degisti);
    if (degisti) adla();
  }, [depo, x.id, adla]);
  const olaylar = useMemo(() => ({
    onInput: (e: SyntheticEvent) => dokun(e, true),
    onClick: (e: SyntheticEvent) => { if ((e.target as Element).closest("button")) dokun(e, false); },
    onPointerDown: (e: SyntheticEvent) => { if (e.target instanceof HTMLCanvasElement) dokun(e, true); }, // imza
    onSubmit: () => depo.gonderildi(x.id),
  }), [depo, dokun, x.id]);
  const geriDon = useCallback(() => { depo.kapaniyor = true; router.back(); }, [depo, router]);
  return { depo, router, kok, adla, onYon, olaylar, geriDon };
}

/** Yarım kalan form yeniden istendiğinde: neden dolu geldiği ve boşunun nasıl açılacağı */
function DevamNotu({ x }: { x: Is }) {
  const depo = useAcikIsler();
  if (!x.devam || !x.degisti) return null;
  return (
    <p data-is-disi role="status" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
      Yarım bıraktığınız form kaldığı yerden açıldı.
      <button type="button" onClick={() => depo.ikinci(x.id)} className="font-medium underline">Bu dursun, yeni boş form aç</button>
    </p>
  );
}

/* ---------- tam sayfa formlar ---------- */

/** main içinde durur; satış ekranı gibi korunan sayfaları çizer. Başka ekrandayken gizlenir. */
export function TamSayfalar() {
  return useListe().filter((x) => x.tur === "tam").map((x) => <TamSayfa key={x.id} x={x} />);
}
function TamSayfa({ x }: { x: Is }) {
  const { kok, adla, onYon, olaylar } = useIs(x);
  return (
    <div ref={(e) => { kok.current = e; }} data-is={x.id} hidden={!x.sahip} {...olaylar}>
      <IsBaglami.Provider value={x.id}>
        <DevamNotu x={x} />
        <Sinir key={x.surum} onYon={onYon}><Suspense fallback={<Yukleniyor />}><Icerik x={x} onHazir={adla} /></Suspense></Sinir>
      </IsBaglami.Provider>
    </div>
  );
}
const Yukleniyor = () => <p className="py-16 text-center text-sm text-zinc-500">Yükleniyor...</p>;

/* ---------- pencereler ---------- */

export function AcikPencereler() {
  return useListe().filter((x) => x.tur !== "tam").map((x) => <AcikPencere key={x.id} x={x} />);
}

const ODAKLANIR = 'a[href], button:not(:disabled), input:not(:disabled):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';

/** Üst çubuğun altında açılan pencere. Arkasını kilitlemez: menü, arama ve alttaki ekran çalışır; başka ekrana geçilince arkaya alınır. */
function AcikPencere({ x }: { x: Is }) {
  const { depo, router, kok, adla, onYon, olaylar, geriDon } = useIs(x);
  const bildir = useBildir();
  const onde = depo.gorunur(x);
  const sonOdak = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const d = kok.current;
    if (!onde || !d || d.contains(document.activeElement)) return;
    if (sonOdak.current?.isConnected) sonOdak.current.focus(); else d.focus();
  }, [onde, kok]);
  const deger = useMemo<PencereDegeri>(() => ({
    kapat: () => {
      const son = depo.bul(x.id);
      if (!son || (son.degisti && !confirm(KAPAT_SORUSU))) return;
      depo.kaldir(x.id);
      if (son.tur === "rota" && son.sahip) geriDon();
    },
    bitir: (b: Bitti) => {
      const son = depo.bul(x.id);
      if (!son) return;
      const donulecek = son.tur === "rota" && !!son.sahip;
      bildir(b, donulecek);
      depo.kaldir(x.id);
      if (donulecek) { kapanan.current = true; geriDon(); } else router.refresh();
    },
  }), [depo, router, bildir, x.id, geriDon]);
  const kucult = () => { adla(); const geri = x.tur === "rota" && !!x.sahip; depo.kucult(x.id); if (geri) geriDon(); };
  const tus = (e: KeyboardEvent) => {
    if (e.target instanceof Element && e.target.closest("dialog.kilitli")) return;
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); deger.kapat(); }
    if (e.key !== "Tab" || e.ctrlKey || e.altKey) return;
    // Tab formun içinde döner; menüye F tuşları ya da fareyle geçilir
    const l = [...(kok.current?.querySelectorAll<HTMLElement>(ODAKLANIR) ?? [])].filter((o) => o.offsetParent && o.tabIndex >= 0);
    const [son, ilk] = e.shiftKey ? [l[0], l.at(-1)] : [l.at(-1), l[0]];
    if (ilk && (document.activeElement === son || (e.shiftKey && document.activeElement === kok.current))) { e.preventDefault(); ilk.focus(); }
  };
  const dugme = "flex h-8 w-8 items-center justify-center rounded-md leading-none text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900";
  return (
    <dialog
      ref={(e) => { kok.current = e; }}
      open
      hidden={!onde}
      data-is={x.id}
      tabIndex={-1}
      aria-label={x.ad || undefined}
      className={`pencere whitespace-normal text-left overflow-hidden rounded-xl border border-zinc-400 bg-zinc-50 p-0 text-zinc-900 shadow-2xl outline-none ${GENISLIK[(x.genislik as PencereGenislik | undefined) ?? "genis"]}`}
      {...olaylar}
      onFocus={(e) => { if (e.target !== e.currentTarget) sonOdak.current = e.target; }}
      onKeyDown={tus}
    >
      <PencereBaglami.Provider value={deger}>
        <IsBaglami.Provider value={x.id}>
          <div data-is-disi className="absolute right-3 top-3 z-20 flex">
            <button type="button" onClick={kucult} aria-label="Pencereyi küçült" title="Küçült: form üstteki Açık işler satırında durur" className={`${dugme} pb-2 text-lg`}>_</button>
            <button type="button" onClick={deger.kapat} aria-label="Pencereyi kapat" title="Kapat (Esc)" className={`${dugme} text-xl`}>×</button>
          </div>
          <div className="pencere-ic overflow-y-auto overscroll-contain px-5 pb-5">
            {x.tur === "ic" && <div className="sayfa-baslik mb-6"><h2 className="text-xl font-semibold tracking-tight">{x.baslik}</h2></div>}
            <DevamNotu x={x} />
            <Sinir key={x.surum} onYon={onYon}><Suspense fallback={<Yukleniyor />}><Icerik x={x} onHazir={adla} /></Suspense></Sinir>
          </div>
        </IsBaglami.Provider>
      </PencereBaglami.Provider>
    </dialog>
  );
}

/* ---------- üst çubuktaki satır ---------- */

/** Arkada duran iş varken görünür; tıklanınca form kaldığı yerden açılır */
export function AcikIsCubugu() {
  const l = useListe(), depo = useContext(AcikIslerBaglami)!, router = useRouter();
  if (!l.some((x) => !depo.gorunur(x) && x.dokunuldu)) return null;
  const goster = (x: Is) => { const adres = depo.goster(x.id, location.pathname); if (adres) router.push(adres); };
  const kapat = (x: Is) => { if (!x.degisti || confirm(`“${x.ad}” kaydedilmedi. Kapatılsın mı?`)) depo.kaldir(x.id); };
  return (
    <nav aria-label="Açık işler" className="flex items-center gap-1.5 overflow-x-auto border-t border-white/15 bg-zinc-900 px-4 py-1 text-xs lg:px-6">
      <span className="mr-1 shrink-0 text-zinc-400">Açık işler</span>
      {l.map((x) => {
        const acik = depo.gorunur(x);
        return (
          <span key={x.id} className={`flex shrink-0 items-center rounded-md border ${acik ? "border-white/70 bg-white/20 text-white" : "border-white/25 bg-white/5 text-zinc-200 hover:bg-white/15"}`}>
            <button type="button" onClick={() => goster(x)} aria-current={acik || undefined} title={acik ? `${x.ad}, şu an açık` : `${x.ad}, kaldığı yerden aç`} className="max-w-64 truncate py-1 pl-2.5 pr-2">
              {x.degisti && <span aria-hidden className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" />}{x.ad || "Form"}{x.degisti && <span className="sr-only"> (kaydedilmedi)</span>}
            </button>
            {!(x.sahip && x.tur !== "ic") && <button type="button" onClick={() => kapat(x)} aria-label={`${x.ad} işini kapat`} title="Kapat" className="px-2 py-1 text-zinc-400 hover:text-white">×</button>}
          </span>
        );
      })}
    </nav>
  );
}

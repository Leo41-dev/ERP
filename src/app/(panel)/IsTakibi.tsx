"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { rozetler, rozetToplami, rozetYazisi, type IsGrubu, type IsVerisi, type Rozet } from "@/lib/islerHesap";
import { haberOkundu } from "./isler/eylem";

/** Liste bu genişlikten itibaren sayfanın yanında sabit durur (Tailwind 2xl); dar ekranda üstte açılır */
const GENIS = "(min-width: 96rem)";
const TAZELEME = 60_000;

type Deger = { veri: IsVerisi; sabit: boolean; ustte: boolean; degistir: () => void; kapat: () => void; oku: (idler: number[]) => void };
const Baglam = createContext<Deger | null>(null);
export const useIsler = () => useContext(Baglam)!;

/** Panel düzeninde bir kez kullanılır: işleri sayfa değişince, pencereye dönülünce ve dakikada bir tazeler */
export function IsSaglayici({ ilk, sabitAcik, children }: { ilk: IsVerisi; sabitAcik: boolean; children: ReactNode }) {
  const yol = `${usePathname()}?${useSearchParams()}`; // satış kaydı gibi işlemler yalnız adresin sorgusunu değiştirir
  const [veri, setVeri] = useState(ilk);
  const [sabit, setSabit] = useState(sabitAcik);
  const [ustte, setUstte] = useState(false);
  const okunan = useRef(new Set<number>()); // okundu işareti sunucuya varmadan gelen yanıt haberi geri getirmesin
  const istek = useRef(0);
  const yaz = useCallback((v: IsVerisi) => setVeri({ ...v, haberler: v.haberler.filter((h) => !okunan.current.has(h.id)) }), []);
  const tazele = useCallback(async () => {
    const no = ++istek.current;
    try {
      const r = await fetch("/isler", { cache: "no-store" });
      if (r.ok && no === istek.current) yaz(await r.json());
    } catch { /* bağlantı yoksa eldeki liste kalır, sonraki tazelemede düzelir */ }
  }, [yaz]);
  // sunucu düzeni yeniden ürettiyse (kayıt sonrası) gelen veri günceldir
  useEffect(() => { istek.current++; yaz(ilk); }, [ilk, yaz]);
  const ilkYol = useRef(yol);
  useEffect(() => {
    if (ilkYol.current === yol) return;
    ilkYol.current = yol;
    setUstte(false);
    void tazele();
  }, [yol, tazele]);
  useEffect(() => {
    const gorunurse = () => { if (document.visibilityState === "visible") void tazele(); };
    const t = setInterval(gorunurse, TAZELEME);
    document.addEventListener("visibilitychange", gorunurse);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", gorunurse); };
  }, [tazele]);
  useEffect(() => {
    if (!ustte) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setUstte(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [ustte]);
  // menü ekran genişliğine göre iki satıra inebilir; liste her zaman onun altından başlar
  useEffect(() => {
    const ust = document.getElementById("ust-cubuk");
    if (!ust) return;
    const o = new ResizeObserver(() => document.documentElement.style.setProperty("--ust-cubuk", `${ust.offsetHeight}px`));
    o.observe(ust);
    return () => o.disconnect();
  }, []);
  const deger = useMemo<Deger>(() => {
    const sabitle = (a: boolean) => { setSabit(a); document.cookie = `is_takibi=${a ? "acik" : "kapali"}; path=/; max-age=31536000; samesite=lax`; };
    return {
      veri, sabit, ustte,
      degistir: () => (matchMedia(GENIS).matches ? sabitle(!sabit) : setUstte(!ustte)),
      kapat: () => (matchMedia(GENIS).matches ? sabitle(false) : setUstte(false)),
      oku: (idler) => { idler.forEach((i) => okunan.current.add(i)); yaz(veri); void haberOkundu(idler); },
    };
  }, [veri, sabit, ustte, yaz]);
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

const renk = (r: Rozet) => (r.gec ? "bg-amber-400 text-zinc-950" : "bg-zinc-500 text-white"); // geciken iş sarı: kırmızı menüde kaybolmaz
function Sayi({ r, className = "" }: { r: Rozet; className?: string }) {
  return <span className={`inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none tabular-nums ${renk(r)} ${className}`}>{rozetYazisi(r.adet)}<span className="sr-only"> {r.gec ? "bekleyen iş, geciken var" : "bekleyen iş"}</span></span>;
}

/** Üst menüde modülün, birkaç modülün toplamının ("Diğer") ya da açılan listedeki bağlantının yanındaki bekleyen iş sayısı */
export function MenuRozeti({ modul, moduller, liste }: { modul?: string; moduller?: string[]; liste?: string }) {
  const { veri } = useIsler();
  const r = useMemo(() => rozetler(veri), [veri]);
  const x = moduller ? rozetToplami(r.modul, moduller) : modul ? r.modul[modul] : liste ? r.liste[liste] : undefined;
  return x ? <Sayi r={x} className="ml-1.5 shrink-0" /> : null;
}

/** Üst çubuktaki düğme: listeyi açar kapatır */
export function IsTakibiDugmesi() {
  const { veri, degistir } = useIsler();
  const { toplam } = rozetler(veri);
  const haber = veri.haberler.length;
  return (
    <button type="button" onClick={degistir} className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-white/20 bg-white/5 px-3 py-1.5 text-sm text-zinc-100 hover:bg-white/15">
      İş takibi
      {toplam.adet > 0 && <Sayi r={toplam} />}
      {haber > 0 && <span className="inline-flex h-4 items-center rounded-full bg-green-700 px-1.5 text-[10px] font-semibold leading-none text-white">{haber} yeni</span>}
    </button>
  );
}

const ILK_SATIR = 3;
function Grup({ g, acik }: { g: IsGrubu; acik: boolean }) {
  const [hepsi, setHepsi] = useState(false);
  const isler = hepsi ? g.isler : g.isler.slice(0, ILK_SATIR);
  return (
    <details open={acik} className="group/is border-b border-zinc-100 last:border-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-zinc-50 [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="text-xs text-zinc-400 transition-transform group-open/is:rotate-90">›</span>
        <span className="min-w-0 flex-1">{g.ad}</span>
        <span className={`text-xs tabular-nums ${g.gec ? "font-semibold text-red-700" : "text-zinc-500"}`}>{g.adet}</span>
      </summary>
      <ul className="pb-2">
        {isler.map((x, i) => (
          <li key={`${x.id}-${i}`}>
            <Link href={x.href} className="block py-1.5 pl-8 pr-4 hover:bg-zinc-50">
              <span className="block truncate text-sm">{x.ad}</span>
              {x.not && <span className={`block truncate text-xs ${x.gec ? "text-red-700" : "text-zinc-500"}`} title={x.not}>{x.not}</span>}
            </Link>
          </li>
        ))}
        {!hepsi && g.isler.length > ILK_SATIR && <li><button type="button" onClick={() => setHepsi(true)} className="py-1 pl-8 text-xs text-blue-700 hover:underline">{g.adet - ILK_SATIR} tane daha</button></li>}
        {hepsi && g.adet > g.isler.length && <li className="py-1 pl-8 text-xs text-zinc-500">{g.href ? <Link href={g.href} className="text-blue-700 hover:underline">Bütün listeyi aç ({g.adet})</Link> : `${g.adet - g.isler.length} iş daha var; üsttekiler bittikçe görünür.`}</li>}
      </ul>
    </details>
  );
}

/** Sağdaki liste. Geniş ekranda sayfanın yanında durur, dar ekranda düğmeyle üstte açılır. */
export function IsTakibi() {
  const { veri, sabit, ustte, kapat, oku } = useIsler();
  const { gruplar, bekleyenler, haberler } = veri;
  const bos = !gruplar.length && !bekleyenler.length && !haberler.length;
  if (!sabit && !ustte) return null;
  return (
    <aside
      data-is-takibi={sabit ? "acik" : "kapali"}
      aria-label="İş takibi"
      className={`${ustte ? "fixed inset-y-0 right-0 z-40 w-[min(92vw,20rem)] shadow-2xl 2xl:sticky 2xl:z-10 2xl:w-72 2xl:shadow-none" : "sticky z-10 hidden w-72 2xl:block"} ${sabit ? "" : "2xl:hidden"} top-0 h-screen shrink-0 overflow-y-auto border-l border-zinc-200 bg-white 2xl:top-[var(--ust-cubuk)] 2xl:h-[calc(100vh-var(--ust-cubuk))]`}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-zinc-200 bg-white px-4 py-2.5">
        <h2 className="text-sm font-semibold">İş takibi</h2>
        <span className="ml-auto mr-2 flex gap-3 text-xs"><Link href="/gorevler" className="text-blue-700 hover:underline">Görevler</Link><Link href="/gorevler/yeni" className="text-blue-700 hover:underline">Görev ekle</Link></span>
        <button type="button" onClick={kapat} aria-label="İş takibini kapat" className="rounded px-1.5 text-lg leading-none text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">×</button>
      </div>
      {haberler.length > 0 && (
        <section aria-label="Haberler" className="border-b border-green-200 bg-green-50 py-1.5">
          <ul>
            {haberler.map((h) => (
              <li key={h.id} className="flex items-start gap-1 py-1 pl-4 pr-2">
                <Link href={h.href} onClick={() => oku([h.id])} className="min-w-0 flex-1 text-sm text-green-900 hover:underline">{h.mesaj}</Link>
                <button type="button" onClick={() => oku([h.id])} aria-label="Okundu" title="Okundu" className="rounded px-1.5 leading-5 text-green-800 hover:bg-green-100">✓</button>
              </li>
            ))}
          </ul>
          {haberler.length > 2 && <button type="button" onClick={() => oku(haberler.map((h) => h.id))} className="px-4 py-1 text-xs text-green-800 hover:underline">Hepsini okudum</button>}
        </section>
      )}
      {bekleyenler.length > 0 && (
        <section aria-label="Beklediklerim">
          <h3 className="px-4 pb-1 pt-3 text-xs font-semibold text-zinc-500">Başkasından beklediğim</h3>
          {bekleyenler.map((g) => <Grup key={g.kod} g={g} acik />)}
        </section>
      )}
      {gruplar.length > 0 && (
        <section aria-label="Yapılacaklar" className={bekleyenler.length ? "border-t-4 border-zinc-100" : ""}>
          {bekleyenler.length > 0 && <h3 className="px-4 pb-1 pt-3 text-xs font-semibold text-zinc-500">Yapacağım</h3>}
          {gruplar.map((g, i) => <Grup key={g.kod} g={g} acik={i < 3} />)}
        </section>
      )}
      {bos && <p className="px-4 py-6 text-sm text-zinc-500">Bekleyen işiniz yok.</p>}
    </aside>
  );
}

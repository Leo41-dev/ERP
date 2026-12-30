"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useActionState, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Bitti } from "@/lib/pencere";
import { Buton } from "./ui";

/* ---------- bildirim: pencere kapanınca altta kalan ekranda görünür ---------- */

const BildirimBaglami = createContext<(b: Bitti) => void>(() => {});

/** Panel düzeninde bir kez kullanılır. Pencereden kayıt yapılınca kısa bilgi gösterir ve alttaki ekranı yeniler. */
export function BildirimSaglayici({ children }: { children: ReactNode }) {
  const router = useRouter();
  const yol = usePathname();
  const [bildirim, setBildirim] = useState<{ no: number; b: Bitti; yol: string | null } | null>(null);
  const bildir = useCallback((b: Bitti) => setBildirim({ no: Date.now(), b, yol: null }), []);
  const ilkYol = useRef(yol);
  // pencere kapanıp alttaki sayfanın adresine dönülünce veriler tazelenir; başka sayfaya geçilince bilgi kalkar
  useEffect(() => {
    if (ilkYol.current === yol) return;
    ilkYol.current = yol;
    setBildirim((x) => (x ? (x.yol === null ? { ...x, yol } : x.yol === yol ? x : null) : x));
    if (kapanan.current) { kapanan.current = false; router.refresh(); }
  }, [yol, router]);
  return (
    <BildirimBaglami.Provider value={bildir}>
      {children}
      {bildirim && (
        <div key={bildirim.no} role="status" className="fixed bottom-5 right-5 z-40 flex max-w-xl flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-green-300 bg-green-50 py-3 pl-4 pr-2 text-sm text-green-900 shadow-lg">
          <span className="font-medium">{bildirim.b.mesaj}</span>
          {bildirim.b.baglantilar?.map((x) => (
            <Link key={x.href} href={x.href} target={x.yeniSekme ? "_blank" : undefined} className="rounded-md bg-marka px-3 py-1.5 text-white hover:bg-marka-koyu">{x.ad}</Link>
          ))}
          <button type="button" onClick={() => setBildirim(null)} aria-label="Bilgiyi kapat" className="rounded px-2 py-1 text-lg leading-none text-green-800 hover:bg-green-100">×</button>
        </div>
      )}
    </BildirimBaglami.Provider>
  );
}
/** Pencere dışındaki işlemin bilgisini aynı yerde gösterir */
export const useBildir = () => useContext(BildirimBaglami);
/** pencere kayıtla kapandı, alttaki sayfa yenilenecek (tek panel, tek pencere olduğu için modül düzeyinde) */
const kapanan = { current: false };

/* ---------- pencere ---------- */

type PencereDegeri = { kapat: () => void; bitir: (b: Bitti) => void };
const PencereBaglami = createContext<PencereDegeri | null>(null);
/** Pencere içindeyse kapatma işlevleri, tam sayfadaysa null */
export const usePencere = () => useContext(PencereBaglami);

const GENISLIK = { dar: "w-[min(96vw,34rem)]", orta: "w-[min(96vw,64rem)]", islem: "w-[min(96vw,76rem)]", genis: "w-[min(97vw,88rem)]" };
export type PencereGenislik = keyof typeof GENISLIK;

/** Ortak kabuk: Esc, × ve dışarı tıklama kapatır; alanlara bir şey yazıldıysa önce sorar. */
function Kabuk({ genislik, baslik, onKapat, onBitir, children }: { genislik: PencereGenislik; baslik?: string; onKapat: () => void; onBitir: (b: Bitti) => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const degisti = useRef(false);
  useEffect(() => {
    const d = ref.current;
    if (!d || d.open) return;
    d.showModal();
    // tarayıcı ilk odağı × düğmesine verir; forma bırakılır
    if (document.activeElement?.getAttribute("aria-label") === "Pencereyi kapat") d.focus();
  }, []);
  const deger = useMemo<PencereDegeri>(() => ({
    kapat: () => { if (!degisti.current || confirm("Yazdıklarınız kaydedilmedi. Pencere kapatılsın mı?")) onKapat(); },
    bitir: onBitir,
  }), [onKapat, onBitir]);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={baslik}
      className={`pencere m-auto whitespace-normal text-left max-h-[95vh] max-w-none overflow-hidden rounded-xl bg-zinc-50 p-0 text-zinc-900 shadow-2xl outline-none backdrop:bg-zinc-900/50 ${GENISLIK[genislik]}`}
      onInput={() => { degisti.current = true; }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); deger.kapat(); } }}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); deger.kapat(); } }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) deger.kapat(); }}
    >
      <PencereBaglami.Provider value={deger}>
        <button type="button" onClick={deger.kapat} aria-label="Pencereyi kapat" title="Kapat (Esc)" className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-md text-xl leading-none text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900">×</button>
        <div className="max-h-[95vh] overflow-y-auto px-5 pb-5">
          {baslik && <div className="sayfa-baslik mb-6"><h2 className="text-xl font-semibold tracking-tight">{baslik}</h2></div>}
          {children}
        </div>
      </PencereBaglami.Provider>
    </dialog>
  );
}

/** Adresi olan pencere: @pencere yuvasındaki sayfalar bunun içinde açılır; kapanınca alttaki sayfaya dönülür. */
export function RotaPenceresi({ genislik = "genis", children }: { genislik?: PencereGenislik; children: ReactNode }) {
  const router = useRouter();
  const bildir = useContext(BildirimBaglami);
  const kapandi = useRef(false);
  const kapat = useCallback(() => { if (!kapandi.current) { kapandi.current = true; router.back(); } }, [router]);
  const bitir = useCallback((b: Bitti) => { bildir(b); kapanan.current = true; kapat(); }, [bildir, kapat]);
  return <Kabuk genislik={genislik} onKapat={kapat} onBitir={bitir}>{children}</Kabuk>;
}

/** Sayfa içi pencere: düğmeye basınca açılır, adres değişmez. İçerik yalnızca açıkken kurulur. */
export function AcilirPencere({ acik: ilk = false, dugme, dugmeSinif, tur, baslik, genislik = "orta", children }: { acik?: boolean /* sayfa açılınca pencere de açılsın */; dugme: string; dugmeSinif?: string; tur?: "ana" | "ikincil" | "tehlike" | "yazi"; baslik: string; genislik?: PencereGenislik; children: ReactNode }) {
  const [acik, setAcik] = useState(ilk);
  const router = useRouter();
  const bildir = useContext(BildirimBaglami);
  const kapat = useCallback(() => setAcik(false), []);
  const bitir = useCallback((b: Bitti) => { bildir(b); setAcik(false); router.refresh(); }, [bildir, router]);
  return (
    <>
      {tur === "yazi"
        ? <button type="button" onClick={() => setAcik(true)} className={dugmeSinif}>{dugme}</button>
        : <Buton type="button" tur={tur} onClick={() => setAcik(true)} className={dugmeSinif}>{dugme}</Buton>}
      {acik && <Kabuk genislik={genislik} baslik={baslik} onKapat={kapat} onBitir={bitir}>{children}</Kabuk>}
    </>
  );
}

/* ---------- formlar ---------- */

/**
 * useActionState'in pencereyi bilen hali. Pencere içindeyken forma gizli "pencere" alanı eklenir;
 * işlem `tamamla` ile biterse (lib/pencere.ts) pencere kapanır ve bilgi alttaki ekranda gösterilir.
 */
export function useFormEylemi<D extends { bitti?: Bitti }>(eylem: (d: D | undefined, f: FormData) => Promise<D | undefined>) {
  const p = usePencere();
  const islenen = useRef<Bitti | null>(null);
  const bitir = (b: Bitti) => { if (islenen.current !== b) { islenen.current = b; p?.bitir(b); } };
  const [durum, gonder, bekliyor] = useActionState<D | undefined, FormData>(async (d, f) => {
    const r = await eylem(d as D | undefined, f);
    // kayıttan sonra yenilenen sayfa formu kaldırırsa ("bu kabulün faturası işlenmiş" gibi) aşağıdaki etki hiç çalışmaz; pencere yine kapanır
    if (p && r?.bitti) setTimeout(bitir, 60, r.bitti);
    return r;
  }, undefined);
  const bitti = durum?.bitti;
  useEffect(() => { if (bitti) bitir(bitti); });
  const yolla = (f: FormData) => { if (p) f.set("pencere", "1"); gonder(f); };
  // bittiğinde düğme kapalı kalır, pencere kapanana kadar ikinci kayıt atılamaz
  return [durum, yolla, bekliyor || !!bitti] as const;
}

/** Formun alt çubuğu: pencerede hep görünür kalır ve Vazgeç düğmesi eklenir */
export function FormAlt({ children }: { children: ReactNode }) {
  const p = usePencere();
  return (
    <div className="form-alt flex flex-wrap items-center gap-3">
      {children}
      {p && <Buton type="button" tur="ikincil" onClick={p.kapat}>Vazgeç</Buton>}
    </div>
  );
}

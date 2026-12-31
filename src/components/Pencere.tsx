"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useActionState, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { icerikIzi } from "@/lib/acikIsler";
import type { Bitti } from "@/lib/pencere";
import { AcikIslerBaglami, useAcikIsler } from "./acikIsBaglami";
import { Buton } from "./ui";

/* ---------- bildirim: pencere kapanınca altta kalan ekranda görünür ---------- */

/** kapanacak: bilgi pencereyle birlikte verildi, adres birazdan alttaki sayfaya dönecek */
const BildirimBaglami = createContext<(b: Bitti, kapanacak?: boolean) => void>(() => {});

/** Panel düzeninde bir kez kullanılır. Pencereden kayıt yapılınca kısa bilgi gösterir ve alttaki ekranı yeniler. */
export function BildirimSaglayici({ children }: { children: ReactNode }) {
  const router = useRouter();
  const yol = usePathname();
  const [bildirim, setBildirim] = useState<{ no: number; b: Bitti; yol: string | null } | null>(null);
  const bildir = useCallback((b: Bitti, kapanacak = true) => setBildirim({ no: Date.now(), b, yol: kapanacak ? null : location.pathname }), []);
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
/** adresi olan pencere kayıtla kapandı, alttaki sayfa yenilenecek (tek panel olduğu için modül düzeyinde) */
export const kapanan = { current: false };

/* ---------- pencere ---------- */

export type PencereDegeri = { kapat: () => void; bitir: (b: Bitti) => void };
export const PencereBaglami = createContext<PencereDegeri | null>(null);
/** Pencere içindeyse kapatma işlevleri, tam sayfadaysa null */
export const usePencere = () => useContext(PencereBaglami);

export const GENISLIK = { dar: "w-[min(96vw,34rem)]", orta: "w-[min(96vw,64rem)]", islem: "w-[min(96vw,76rem)]", genis: "w-[min(97vw,88rem)]" };
export type PencereGenislik = keyof typeof GENISLIK;
export const KAPAT_SORUSU = "Yazdıklarınız kaydedilmedi. Pencere kapatılsın mı?";

/** Kilitli kabuk: onay, iptal nedeni gibi kısa pencereler ve pencere içinden açılanlar. Kapanana kadar arkası kullanılamaz. */
function KilitliKabuk({ genislik, baslik, onKapat, onBitir, children }: { genislik: PencereGenislik; baslik: string; onKapat: () => void; onBitir: (b: Bitti) => void; children: ReactNode }) {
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
    kapat: () => { if (!degisti.current || confirm(KAPAT_SORUSU)) onKapat(); },
    bitir: onBitir,
  }), [onKapat, onBitir]);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={baslik}
      className={`pencere kilitli m-auto whitespace-normal text-left max-h-[95vh] max-w-none overflow-hidden rounded-xl bg-zinc-50 p-0 text-zinc-900 shadow-2xl outline-none backdrop:bg-zinc-900/50 ${GENISLIK[genislik]}`}
      onInput={() => { degisti.current = true; }}
      onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); deger.kapat(); } }}
      onCancel={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); deger.kapat(); } }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) deger.kapat(); }}
    >
      <PencereBaglami.Provider value={deger}>
        <button type="button" onClick={deger.kapat} aria-label="Pencereyi kapat" title="Kapat (Esc)" className="absolute right-3 top-3 z-20 flex h-8 w-8 items-center justify-center rounded-md text-xl leading-none text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900">×</button>
        <div className="max-h-[95vh] overflow-y-auto px-5 pb-5">
          <div className="sayfa-baslik mb-6"><h2 className="text-xl font-semibold tracking-tight">{baslik}</h2></div>
          {children}
        </div>
      </PencereBaglami.Provider>
    </dialog>
  );
}

/**
 * Adresi olan pencere: @pencere yuvasındaki sayfalar bunun içinde açılır. İçeriği panel düzenindeki AcikPencereler çizer;
 * kullanıcı başka ekrana geçince yarım form silinmesin, "Açık işler" çubuğunda dursun diye.
 */
export function RotaPenceresi({ genislik = "genis", children }: { genislik?: PencereGenislik; children: ReactNode }) {
  useSayfaIsi("rota", children, genislik);
  return null;
}

/** Tam sayfa form (satış ekranı): içeriği TamSayfalar çizer, başka ekrana geçince yarım form "Açık işler" satırında durur. */
export function TamSayfaIsi({ children }: { children: ReactNode }) {
  useSayfaIsi("tam", children);
  return null;
}

function useSayfaIsi(tur: "rota" | "tam", icerik: ReactNode, genislik?: PencereGenislik) {
  const depo = useAcikIsler();
  const [sahip] = useState(() => ({}));
  const son = useRef({ adres: "", icerik });
  useEffect(() => () => { son.current.adres = ""; depo.ayril(sahip); }, [depo, sahip]);
  useEffect(() => {
    const adres = location.pathname + location.search, ayni = son.current.adres === adres;
    son.current = { adres, icerik };
    // kapatılan pencere, alttaki sayfaya dönülürken yenilenirse yeniden açılmaz
    if (tur === "rota" && ayni && !depo.sahipli(sahip)) return;
    depo.yenile(sahip, { tur, anahtar: adres, adres, yol: location.pathname, icerik, genislik });
  }, [depo, sahip, tur, icerik, genislik]);
}

type AcilirProps = { acik?: boolean /* sayfa açılınca pencere de açılsın */; dugme: string; dugmeSinif?: string; tur?: "ana" | "ikincil" | "tehlike" | "yazi"; baslik: string; genislik?: PencereGenislik; kilitli?: boolean /* onay, iptal gibi kısa işlem: arkası kilitlenir */; children: ReactNode };

/** Sayfa içi pencere: düğmeye basınca açılır, adres değişmez. İçerik yalnızca açıkken kurulur. */
export function AcilirPencere({ acik: ilk = false, dugme, dugmeSinif, tur, baslik, genislik = "orta", kilitli, children }: AcilirProps) {
  const icte = !!usePencere(); // pencere içinden açılan pencere onun üstünde kilitli durur
  const depo = useContext(AcikIslerBaglami), router = useRouter(); // panel dışında (yazdırma ekranı) açık iş çubuğu yoktur
  const kilit = kilitli || icte || !depo;
  const [acik, setAcik] = useState(ilk);
  const bildir = useContext(BildirimBaglami);
  const kapat = useCallback(() => setAcik(false), []);
  const bitir = useCallback((b: Bitti) => { bildir(b, false); setAcik(false); router.refresh(); }, [bildir, router]);
  const [sahip] = useState(() => ({}));
  const son = useRef({ baslik, dugme, genislik, children });
  useEffect(() => { son.current = { baslik, dugme, genislik, children }; if (!kilit) depo?.guncelle(sahip, children); });
  const ac = useCallback(() => {
    if (!depo) return;
    const x = depo.sahipli(sahip), yol = location.pathname;
    if (x) { depo.goster(x.id, yol); return; }
    const s = son.current, { iz, tam } = icerikIzi(s.children); // başka satırın formu yanlışlıkla geri gelmesin
    depo.ac(sahip, { tur: "ic", anahtar: `${yol}|${s.dugme}|${s.baslik}|${tam || depo.tekDugme(`${s.dugme}|${s.baslik}`) ? iz : Math.random()}`, adres: yol, yol, icerik: s.children, baslik: s.baslik, genislik: s.genislik });
  }, [depo, sahip]);
  useEffect(() => {
    if (kilit) return;
    const ad = `${dugme}|${baslik}`;
    depo?.dugme(ad, 1);
    return () => depo?.dugme(ad, -1);
  }, [depo, kilit, dugme, baslik]);
  useEffect(() => {
    if (kilit) return;
    if (ilk) ac();
    return () => depo?.ayril(sahip);
  }, [depo, sahip, kilit, ilk, ac]);
  const tikla = kilit ? () => setAcik(true) : ac;
  return (
    <>
      {tur === "yazi"
        ? <button type="button" onClick={tikla} className={dugmeSinif}>{dugme}</button>
        : <Buton type="button" tur={tur} onClick={tikla} className={dugmeSinif}>{dugme}</Buton>}
      {kilit && acik && <KilitliKabuk genislik={genislik} baslik={baslik} onKapat={kapat} onBitir={bitir}>{children}</KilitliKabuk>}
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

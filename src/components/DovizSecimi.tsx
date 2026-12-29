"use client";
import { useEffect, useRef, useState } from "react";
import { Alan, Girdi } from "@/components/ui";
import { DOVIZ_AD, dovizeCevir, kurOku, kurYaz, type Birim } from "@/lib/doviz/hesap";

export type DovizBilgisi = { birim: Birim; kur: number | null; kurTarihi: string | null; elle: boolean };
export const simge = (b: Birim) => (b === "EUR" ? "€" : "$");
const say = (n: number) => n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Dövizli cariyle işlemde kur alanı; form gönderilince lib/doviz dovizSecimiOku okur. Cari TL ise hiçbir şey göstermez.
 * Kur, formun tarih alanı değişince o günün kayıtlı kuruyla yenilenir. yalnizKur: "yalnız TL" seçeneği sunulmaz.
 */
export function DovizSecimi({ cariId, satisId, tutar, tarihAlani = "tarih", yalnizKur, onDegis, not, className = "" }: {
  cariId: number | string | null | undefined; satisId?: number | string | null; tutar?: number | null; tarihAlani?: string; yalnizKur?: boolean; not?: string; onDegis?: (d: { birim: Birim; kur: number | null } | null) => void; className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [gun, setGun] = useState("");
  const [b, setB] = useState<DovizBilgisi | null>(null);
  const [kur, setKur] = useState("");
  const [tl, setTl] = useState(false);
  const bildir = useRef(onDegis);
  bildir.current = onDegis;

  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const oku = () => {
      const a = form.elements.namedItem(tarihAlani);
      setGun(a instanceof HTMLInputElement ? a.value : "");
    };
    const degisti = (e: Event) => { if ((e.target as HTMLInputElement).name === tarihAlani) oku(); };
    oku();
    form.addEventListener("change", degisti);
    return () => form.removeEventListener("change", degisti);
  }, [tarihAlani]);

  useEffect(() => {
    let gecerli = true;
    if (!cariId) { setB(null); return; }
    fetch(`/doviz/durum?cari=${cariId}${gun ? `&tarih=${gun}` : ""}${satisId ? `&satis=${satisId}` : ""}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((x: DovizBilgisi | null) => {
        if (!gecerli) return;
        setB(x);
        setKur(x?.kur ? String(x.kur).replace(".", ",") : "");
      });
    return () => { gecerli = false; };
  }, [cariId, satisId, gun]);

  const sayi = kurOku(kur);
  useEffect(() => { bildir.current?.(b && !tl ? { birim: b.birim, kur: sayi } : null); }, [b, tl, sayi]);

  return (
    <div ref={ref} className={b ? `rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-950 ${className}` : "hidden"}>
      {b && (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <Alan etiket={`İşlem kuru (1 ${simge(b.birim)} kaç ₺)`}>
            <Girdi name="dovizKur" inputMode="decimal" value={kur} onChange={(e) => setKur(e.target.value)} readOnly={!b.elle} disabled={tl} className="!w-32" />
          </Alan>
          <p className="min-w-56 flex-1 pb-1 text-xs">
            {tl ? "Bu işlem carinin yalnız TL hesabına yazılır." : (
              <>
                Bu cari {DOVIZ_AD[b.birim]} ile izleniyor.{" "}
                {sayi && tutar ? <b>{say(tutar)} ₺ = {say(dovizeCevir(tutar, sayi))} {simge(b.birim)}. </b> : null}
                {b.kur ? `Kayıtlı kur ${kurYaz(b.kur)} (${b.kurTarihi!.split("-").reverse().join(".")}).` : `Bu gün için kayıtlı kur yok${b.elle ? "; kuru yazın." : ". Döviz kurları sayfasından girilmesini isteyin."}`}
              </>
            )}
          </p>
          {b.elle && !yalnizKur && (
            <label className="flex items-center gap-1.5 pb-1 text-xs"><input type="checkbox" name="dovizTl" value="1" checked={tl} onChange={(e) => setTl(e.target.checked)} /> Yalnız TL hesabına yaz</label>
          )}
          {not && <p className="w-full text-xs">{not}</p>}
        </div>
      )}
    </div>
  );
}

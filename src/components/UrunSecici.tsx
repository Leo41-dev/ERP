"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { anahtar } from "@/lib/normalize";
import { depodaki } from "@/lib/depoHesap";
import { okutulanKod } from "@/lib/okutma";
import type { UrunBulunan } from "@/app/(panel)/stok/ara/route";

export type { UrunBulunan };

/**
 * Stok kartı arayan metin kutusu. Yazdıkça /stok/ara'dan öneri getirir; barkod okutulup Enter'a basılınca
 * tek ve tam eşleşen ürün doğrudan seçilir. Seçilmeden yazılan metin serbest satır olarak kalır.
 */
export function UrunSecici({
  deger, onYazi, onSec, onKod, yerelAra, secili, placeholder, autoFocus, name, className, depoId, mod,
}: {
  /** Yerine yenisi geçmiş eski kartlar: boşsa stoğu varken çıkar, "yeni" hiç çıkmaz (sipariş), "hepsi" hep çıkar (sayım, giriş, transfer) */
  mod?: "yeni" | "hepsi";
  /** Birden fazla depo açıksa listede bu depodaki miktar yazılır */
  depoId?: number;
  deger: string;
  onYazi: (s: string) => void;
  onSec: (u: UrunBulunan) => void;
  /** Seri okutma: barkod/kod görünümlü metin Enter ile aramadan doğrudan buraya verilir; aramada sonuç çıkmayan metin de buraya düşer */
  onKod?: (kod: string) => void;
  /** Sunucuya sormadan eklenen sonuçlar (satışta stoktaki araçlar, teklifte araç modelleri: tur "ARAC"; önceki serbest satırlar: tur "SERBEST"); listede üstte, serbest satırlar altta durur */
  yerelAra?: (q: string) => UrunBulunan[];
  secili: boolean;
  placeholder?: string;
  autoFocus?: boolean;
  name?: string;
  className?: string;
}) {
  const [liste, setListe] = useState<UrunBulunan[]>([]);
  const [acik, setAcik] = useState(false);
  const [imlec, setImlec] = useState(0);
  const sira = useRef(0);
  const kapanis = useRef<ReturnType<typeof setTimeout>>(undefined);
  const yerel = useRef(yerelAra);
  useEffect(() => { yerel.current = yerelAra; });
  const ara = useCallback(async (q: string): Promise<UrunBulunan[]> => {
    const r = await fetch(`/stok/ara?q=${encodeURIComponent(q)}${mod ? `&mod=${mod}` : ""}`).catch(() => null);
    const kartlar: UrunBulunan[] = r?.ok ? await r.json() : [];
    const yerelSonuc = yerel.current?.(q) ?? [];
    // serbest satır en altta durur, aynı adlı stok kartı varsa hiç çıkmaz: Enter stoktan düşmeyecek satırı seçmesin
    const serbest = yerelSonuc.filter((x) => x.tur === "SERBEST" && !kartlar.some((u) => anahtar(u.ad) === anahtar(x.ad)));
    return [...yerelSonuc.filter((x) => x.tur !== "SERBEST"), ...kartlar, ...serbest];
  }, [mod]);

  useEffect(() => {
    const no = ++sira.current; // kutu boşaltılınca da artar: yoldaki eski aramanın sonucu listeye düşmez
    if (secili || deger.trim().length < 2) {
      setListe([]);
      return;
    }
    const t = setTimeout(async () => {
      const l = await ara(deger.trim());
      if (no === sira.current) {
        setListe(l);
        setImlec(0);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [deger, secili, ara]);

  const sec = (u: UrunBulunan) => {
    onSec(u);
    setAcik(false);
    setListe([]);
  };

  return (
    <div className={`relative ${className ?? ""}`}>
      <input
        name={name}
        value={deger}
        autoFocus={autoFocus}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => {
          onYazi(e.target.value);
          setAcik(true);
        }}
        // kutuya hemen geri dönülürse önceki çıkışın kapatması yeni listeyi gizlemesin
        onFocus={() => { clearTimeout(kapanis.current); setAcik(true); }}
        onBlur={() => { kapanis.current = setTimeout(() => setAcik(false), 150); }}
        onKeyDown={async (e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setImlec((i) => Math.min(i + 1, liste.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setImlec((i) => Math.max(i - 1, 0)); }
          else if (e.key === "Escape") setAcik(false);
          else if (e.key === "Enter" && !secili && deger.trim()) {
            e.preventDefault();
            if (acik && liste[imlec]) return sec(liste[imlec]);
            if (onKod && /\d/.test(deger) && !/\s/.test(deger.trim())) return onKod(deger.trim());
            // barkod okuyucu metni yazıp hemen Enter gönderir; listeyi beklemeden tam eşleşme aranır
            const l = await ara(deger.trim());
            const tam = l.find((u) => u.barkod === deger.trim() || u.kod === deger.trim().toLocaleUpperCase("tr-TR") || u.kod === okutulanKod(deger)) ?? l.find((u) => u.eski?.some((e) => e.barkod === deger.trim() || e.kod === deger.trim().toLocaleUpperCase("tr-TR")));
            if (tam) sec(tam);
            else if (!l.length && onKod) onKod(deger.trim());
            else { setListe(l); setAcik(true); }
          }
        }}
        className={`w-full rounded-md border px-3 py-2 text-sm uppercase focus:outline-none ${secili ? "border-blue-300 bg-blue-50/50 focus:border-blue-500" : "border-zinc-300 bg-white focus:border-zinc-500"}`}
      />
      {acik && liste.length > 0 && (
        <ul className="absolute left-0 right-0 z-20 mt-1 max-h-72 min-w-[min(26rem,85vw)] overflow-auto rounded-md border border-zinc-200 bg-white py-1 text-sm shadow-lg">
          {liste.map((u, i) => (
            <li key={`${u.tur}-${u.id}`}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => sec(u)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left ${i === imlec ? "bg-zinc-100" : ""}`}
              >
                <span className="min-w-0 truncate"><span className="font-mono text-xs text-zinc-500">{u.kod}</span> {u.ad}{u.ureticiKodu && !u.ad.includes(u.ureticiKodu) && <span className="ml-1.5 font-mono text-xs text-zinc-400">{u.ureticiKodu}</span>}
                  {u.yeni && <span className="block text-xs text-amber-700">eski parça, yerine {u.yeni.kod} geçti</span>}
                  {u.eski && <span className="block truncate text-xs text-zinc-500">eski kodu {u.eski.map((e) => `${e.kod}${e.miktar > 0 ? ` (elde ${e.miktar.toLocaleString("tr-TR")} ${u.birim})` : ""}`).join(", ")}</span>}
                </span>
                <span className={`shrink-0 text-xs tabular-nums ${u.tur === "ARAC" ? "font-medium text-blue-700" : u.tur === "HIZMET" || u.tur === "SERBEST" ? "text-zinc-400" : depodaki(u, depoId) <= 0 ? "text-red-600" : "text-zinc-500"}`}>
                  {u.tur === "ARAC" ? "araç" : u.tur === "HIZMET" ? "hizmet" : u.tur === "SERBEST" ? "önceki teklif" : `${depodaki(u, depoId).toLocaleString("tr-TR")} ${u.birim}${u.ayrilan ? ` (${u.ayrilan.toLocaleString("tr-TR")} ayrılmış)` : ""}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

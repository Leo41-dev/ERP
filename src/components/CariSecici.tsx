"use client";
import { useEffect, useRef, useState } from "react";
import { Alan, Girdi } from "@/components/ui";
import { telefonGoster } from "@/lib/bicim";

export type CariBulunan = { id: number; unvan: string; telefon: string | null; il?: string | null; ilce?: string | null };

/** Aynı adlı müşteriler ayırt edilsin diye adın yanında yazılan telefon ve yer */
export const cariYeri = (c: CariBulunan) => [c.telefon && telefonGoster(c.telefon), [c.ilce, c.il].filter(Boolean).join("/")].filter(Boolean).join(" · ");

/**
 * Cari arayıp seçen kutu (/musteriler/ara). Seçilen cari gizli "cariId" alanıyla gönderilir;
 * seçilmeden yazılan metin onYazi ile dışarı verilir (ör. yeni müşteri adı olarak kullanmak için).
 */
export function CariSecici({ etiket = "Cari (isteğe bağlı)", hata, placeholder = "Ad, telefon, kimlik no", ilk = null, onSec, onYazi, odakla, ad = "cariId" }: {
  etiket?: string; hata?: string; placeholder?: string; ilk?: CariBulunan | null; onSec?: (c: CariBulunan | null) => void; onYazi?: (s: string) => void; odakla?: boolean; ad?: string;
}) {
  const [yazi, setYazi] = useState("");
  const [secili, setSecili] = useState<CariBulunan | null>(ilk);
  const [liste, setListe] = useState<CariBulunan[]>([]);
  const sira = useRef(0);
  useEffect(() => {
    if (secili || yazi.trim().length < 2) return setListe([]);
    const no = ++sira.current;
    const t = setTimeout(async () => {
      const r = await fetch(`/musteriler/ara?q=${encodeURIComponent(yazi.trim())}`).catch(() => null);
      const l: CariBulunan[] = r?.ok ? await r.json() : [];
      if (no === sira.current) setListe(l);
    }, 250);
    return () => clearTimeout(t);
  }, [yazi, secili]);
  const sec = (c: CariBulunan | null) => { setSecili(c); setListe([]); onSec?.(c); };
  return (
    <Alan etiket={etiket} hata={hata} className="relative">
      <input type="hidden" name={ad} value={secili?.id ?? ""} />
      <Girdi value={secili ? secili.unvan : yazi} onChange={(e) => { if (secili) sec(null); setYazi(e.target.value); onYazi?.(e.target.value); }} placeholder={placeholder} autoComplete="off" autoFocus={odakla} />
      {liste.length > 0 && (
        <ul className="absolute z-10 mt-1 w-full rounded-md border border-zinc-200 bg-white text-sm shadow">
          {liste.map((c) => (
            <li key={c.id}><button type="button" className="block w-full px-3 py-1.5 text-left hover:bg-zinc-50" onClick={() => sec(c)}>{c.unvan}{cariYeri(c) && <span className="ml-2 text-xs text-zinc-500">{cariYeri(c)}</span>}</button></li>
          ))}
        </ul>
      )}
    </Alan>
  );
}

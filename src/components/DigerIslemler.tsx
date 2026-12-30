"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BaglantiButon, Buton } from "./ui";

type Islem = { ad: string; href: string; yeniSekme?: boolean };

/**
 * Kart başlığındaki seyrek kullanılan işlemler. Başlıkta asıl iş ve sık kullanılan bir iki düğme kalır, gerisi buraya girer.
 * Gizlenecek işlem false/null verilir. Tek işlem kalırsa liste açılmaz, düğme olarak durur.
 * children: adres olmayan işlem (SilButonu liste).
 */
export function DigerIslemler({ islemler, children }: { islemler: (Islem | false | null | undefined | "")[]; children?: ReactNode }) {
  const kutu = useRef<HTMLDivElement>(null);
  const [acik, setAcik] = useState(false);
  const [sola, setSola] = useState(false);
  useEffect(() => {
    if (!acik) return;
    const disari = (e: PointerEvent) => { if (!kutu.current?.contains(e.target as Node)) setAcik(false); };
    document.addEventListener("pointerdown", disari);
    return () => document.removeEventListener("pointerdown", disari);
  }, [acik]);

  const l = islemler.filter((x) => !!x);
  const ek = !!children;
  if (!l.length && !ek) return null;
  if (l.length === 1 && !ek) return <BaglantiButon tur="ikincil" href={l[0].href} target={l[0].yeniSekme ? "_blank" : undefined}>{l[0].ad}</BaglantiButon>;
  const satir = "block w-full whitespace-nowrap px-3 py-2 text-left text-sm text-zinc-700 hover:bg-marka-acik hover:text-marka-koyu";
  return (
    <div
      ref={kutu}
      className="relative"
      onKeyDown={(e) => { if (e.key === "Escape" && acik) { e.stopPropagation(); setAcik(false); kutu.current?.querySelector("button")?.focus(); } }}
      onBlur={(e) => { if (e.relatedTarget && !kutu.current?.contains(e.relatedTarget)) setAcik(false); }}
    >
      <Buton type="button" tur="ikincil" aria-expanded={acik} onClick={() => { setSola((kutu.current?.getBoundingClientRect().right ?? 999) < 240); setAcik(!acik); }}>
        Diğer işlemler<span aria-hidden className="ml-1.5 text-xs text-zinc-500">▾</span>
      </Buton>
      {acik && (
        <ul className={`absolute top-full z-30 mt-1 min-w-52 rounded-lg border border-zinc-200 bg-white py-1 shadow-xl ${sola ? "left-0" : "right-0"}`}>
          {l.map((x) => <li key={x.href}><Link href={x.href} target={x.yeniSekme ? "_blank" : undefined} onClick={() => setAcik(false)} className={satir}>{x.ad}</Link></li>)}
          {ek && <li className={l.length ? "mt-1 border-t border-zinc-100 pt-1" : ""}>{children}</li>}
        </ul>
      )}
    </div>
  );
}

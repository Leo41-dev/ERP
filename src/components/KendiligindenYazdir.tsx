"use client";
import { useEffect } from "react";

/** Belge açılınca yazdırma penceresini kendiliğinden getirir (adreste yazdir=1); logo ve imza yüklenmeden basılmaz. */
export function KendiligindenYazdir() {
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const bas = () => { t = setTimeout(() => window.print(), 200); };
    if (document.readyState === "complete") bas(); else window.addEventListener("load", bas, { once: true });
    return () => { clearTimeout(t); window.removeEventListener("load", bas); };
  }, []);
  return null;
}

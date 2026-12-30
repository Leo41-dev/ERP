"use client";
import { createContext, useContext, type ReactNode } from "react";
import type { Kisayol } from "@/lib/kisayol";

const Kisayollar = createContext<readonly Kisayol[]>([]);

/** Panel düzeni kişinin kısayollarını buradan dağıtır */
export function KisayolSaglayici({ liste, children }: { liste: Kisayol[]; children: ReactNode }) {
  return <Kisayollar.Provider value={liste}>{children}</Kisayollar.Provider>;
}

/** Adresin kısayol tuşu; yoksa undefined */
export const useTus = (href: string) => useContext(Kisayollar).find((x) => x.href === href)?.tus;

/** Düğmenin ya da menü satırının yanında kısayol ipucu; adresin kısayolu yoksa bir şey göstermez */
export function Tus({ href, className = "" }: { href: string; className?: string }) {
  const tus = useTus(href);
  return tus ? <kbd className={`ml-2 hidden whitespace-nowrap rounded border border-current px-1 font-sans text-[10px] leading-4 opacity-60 lg:inline-block ${className}`}>{tus}</kbd> : null;
}

/** Üst menü başlığındaki ipucu: adın altında durur ki 16 başlık tek satıra sığsın */
export function BaslikTusu({ href }: { href: string }) {
  const tus = useTus(href);
  return tus ? <kbd className="absolute inset-x-0 bottom-0.5 hidden text-center font-sans text-[9px] font-normal leading-none opacity-70 lg:block">{tus}</kbd> : null;
}

/** Yardım metninin içinde " (kısayolu F1)" */
export function TusNotu({ href }: { href: string }) {
  const tus = useTus(href);
  return tus ? <> (kısayolu <b>{tus}</b>)</> : null;
}

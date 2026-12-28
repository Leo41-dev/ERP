import { kisayolTusu } from "@/lib/kisayol";

/** Düğmenin ya da menü satırının yanında kısayol ipucu; adresin kısayolu yoksa bir şey göstermez */
export function Tus({ href, className = "" }: { href: string; className?: string }) {
  const tus = kisayolTusu(href);
  return tus ? <kbd className={`ml-2 hidden rounded border border-current px-1 font-sans text-[10px] leading-4 opacity-60 lg:inline-block ${className}`}>{tus}</kbd> : null;
}

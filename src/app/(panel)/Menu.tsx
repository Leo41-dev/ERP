"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SyntheticEvent } from "react";
import { BaslikTusu, Tus } from "@/components/Tus";
import type { MenuOgesi } from "@/lib/moduller";
import { MenuRozeti } from "./IsTakibi";

/** Üzerine gelince ya da odaklanınca açılan kutu; yalnız geniş ekranda */
const ACILAN = "acilan absolute left-0 top-full z-30 hidden pt-1 lg:group-focus-within:block lg:group-hover:block";
/** Ekranın sağına sığmayan kutuyu sola kaydırır */
const sigdir = (e: SyntheticEvent<HTMLElement>) => {
  const kutu = e.currentTarget.querySelector<HTMLElement>(".acilan");
  if (kutu) kutu.style.left = `${Math.min(0, document.documentElement.clientWidth - 8 - e.currentTarget.getBoundingClientRect().left - kutu.offsetWidth)}px`;
};
const dugmeSinif = (aktif: boolean) => `relative flex items-center whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm dar:px-2 lg:pb-3 lg:pt-1 transition-colors ${aktif ? "bg-marka font-medium text-white ring-1 ring-inset ring-white/15" : "text-zinc-300 hover:bg-white/10 hover:text-white group-hover:bg-white/10 group-hover:text-white"}`;

/** Üst menü: modüller yan yana; üzerine gelince modülün sık işlemleri açılır (formlar pencerede gelir). Kişinin kaldırdıkları sonda "Diğer" altındadır. Dar ekranda yatay kayar. */
export function Menu({ ogeler }: { ogeler: MenuOgesi[] }) {
  const yol = usePathname();
  const icinde = (href: string) => (href === "/" ? yol === "/" : yol === href || yol.startsWith(`${href}/`));
  // Çek ve senet gibi kendi menüsü olmayan ekranda, onu listeleyen ilk bölüm işaretlenir
  const aktif = (ogeler.find((o) => icinde(o.href)) ?? ogeler.find((o) => o.islemler.some((i) => icinde(i.href))))?.href;
  const gizliler = ogeler.filter((o) => o.gizli);
  const digerAktif = gizliler.some((o) => o.href === aktif);
  return (
    <nav aria-label="Modüller" className="flex gap-0.5 overflow-x-auto lg:flex-wrap lg:overflow-visible">
      {ogeler.filter((o) => !o.gizli).map((o) => (
        <div key={o.href} onPointerEnter={sigdir} onFocus={sigdir} className="group relative">
          <Link
            href={o.href}
            aria-current={o.href === aktif ? "page" : undefined}
            className={dugmeSinif(o.href === aktif)}
          >
            {o.ad}
            <BaslikTusu href={o.href} />
            {o.modul && <MenuRozeti modul={o.modul} />}
          </Link>
          {o.islemler.length > 0 && (
            <div className={ACILAN}>
              <ul className="min-w-48 rounded-lg border border-zinc-200 bg-white py-1 shadow-xl">
                {o.islemler.map((i) => (
                  <li key={i.href}>
                    {/* tıklayınca odak bırakılır ki menü pencerenin arkasında açık kalmasın */}
                    <Link href={i.href} onClick={(e) => e.currentTarget.blur()} className="flex items-center justify-between whitespace-nowrap px-3 py-1.5 text-sm text-zinc-700 hover:bg-marka-acik hover:text-marka-koyu">{i.ad}<span className="flex items-center"><MenuRozeti liste={i.href} /><Tus href={i.href} /></span></Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ))}
      {gizliler.length > 0 && (
        <div onPointerEnter={sigdir} onFocus={sigdir} className="group relative">
          <button type="button" aria-haspopup="true" className={`${dugmeSinif(digerAktif)} max-lg:hidden`}>Diğer<MenuRozeti moduller={gizliler.flatMap((o) => o.modul ?? [])} /></button>
          {/* dar ekranda açılan liste çıkmaz; ana ekrandaki modül kutularına götürür */}
          <Link href="/#moduller" className={`${dugmeSinif(digerAktif)} lg:hidden`}>Diğer<MenuRozeti moduller={gizliler.flatMap((o) => o.modul ?? [])} /></Link>
          <div className={ACILAN}>
            <div className="max-h-[75vh] w-80 overflow-y-auto rounded-lg border border-zinc-200 bg-white py-1 shadow-xl">
              {gizliler.map((o) => (
                <div key={o.href} className="border-b border-zinc-100 py-1">
                  <Link href={o.href} onClick={(e) => e.currentTarget.blur()} aria-current={o.href === aktif ? "page" : undefined} className="flex items-center px-3 py-1 text-sm font-medium text-zinc-800 hover:bg-zinc-100">{o.ad}{o.modul && <MenuRozeti modul={o.modul} />}<Tus href={o.href} /></Link>
                  {o.islemler.length > 0 && (
                    <div className="flex flex-wrap gap-x-3 px-3 text-xs">
                      {o.islemler.map((i) => <Link key={i.href} href={i.href} onClick={(e) => e.currentTarget.blur()} className="py-1 text-blue-700 hover:underline">{i.ad}</Link>)}
                    </div>
                  )}
                </div>
              ))}
              <Link href="/menu" onClick={(e) => e.currentTarget.blur()} className="block px-3 py-2 text-sm text-zinc-700 hover:bg-zinc-100">Menüyü düzenle</Link>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}

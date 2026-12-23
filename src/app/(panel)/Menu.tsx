"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Oge = { ad: string; href: string; islemler: { href: string; ad: string }[] };

/** Üst menü: modüller yan yana; üzerine gelince modülün sık işlemleri açılır (formlar pencerede gelir). Dar ekranda yatay kayar. */
export function Menu({ ogeler }: { ogeler: Oge[] }) {
  const yol = usePathname();
  const aktif = ogeler.find((o) => (o.href === "/" ? yol === "/" : yol === o.href || yol.startsWith(`${o.href}/`)))?.href;
  return (
    <nav aria-label="Modüller" className="flex gap-0.5 overflow-x-auto lg:flex-wrap lg:overflow-visible">
      {ogeler.map((o) => (
        <div key={o.href} className="group relative">
          <Link
            href={o.href}
            aria-current={o.href === aktif ? "page" : undefined}
            className={`block whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm ${o.href === aktif ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100 group-hover:bg-zinc-100"}`}
          >
            {o.ad}
          </Link>
          {o.islemler.length > 0 && (
            <div className="invisible absolute left-0 top-full z-30 hidden pt-1 opacity-0 transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100 lg:block">
              <ul className="min-w-48 rounded-md border border-zinc-200 bg-white py-1 shadow-lg">
                {o.islemler.map((i) => (
                  <li key={i.href}>
                    {/* tıklayınca odak bırakılır ki menü pencerenin arkasında açık kalmasın */}
                    <Link href={i.href} onClick={(e) => e.currentTarget.blur()} className="block whitespace-nowrap px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100">{i.ad}</Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ))}
    </nav>
  );
}

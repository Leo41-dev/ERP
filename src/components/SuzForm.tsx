"use client";
import type { ComponentProps } from "react";

/** Süzgeç formunun kendisi: seçim kutusu değişince beklemeden süzer, hazır aralık seçilince tarih kutularını doldurur */
export function SuzForm(p: ComponentProps<"form">) {
  return (
    <form
      role="search"
      {...p}
      onChange={(e) => {
        const s = e.target as unknown;
        if (!(s instanceof HTMLSelectElement)) return;
        if (s.dataset.hazirTarih !== undefined) {
          const o = s.selectedOptions[0];
          for (const a of ["bas", "bit"] as const) {
            const g = e.currentTarget.elements.namedItem(a);
            if (g instanceof HTMLInputElement) g.value = o?.dataset[a] ?? "";
          }
        }
        e.currentTarget.requestSubmit();
      }}
    />
  );
}

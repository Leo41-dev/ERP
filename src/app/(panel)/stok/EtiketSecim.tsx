"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const ETIKET_FORMU = "etiket";

/** Stok listesindeki kutularla (name="u", form="etiket") seçilen ürünleri etiket ekranına götürür */
export function EtiketSecim() {
  const router = useRouter();
  const [uyari, setUyari] = useState(false);
  const kutular = () => [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][form=${ETIKET_FORMU}]`)];
  return (
    <form
      id={ETIKET_FORMU}
      className="flex items-center gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const l = new FormData(e.currentTarget).getAll("u");
        setUyari(!l.length);
        if (l.length) router.push(`/stok/etiket?u=${l.join(",")}`);
      }}
    >
      {uyari && <span className="text-amber-700">Önce ürünleri işaretleyin.</span>}
      <button type="button" className="hover:underline" onClick={() => { const l = kutular(); const sec = l.some((x) => !x.checked); for (const x of l) x.checked = sec; }}>Bu sayfadakileri seç / bırak</button>
      <button className="hover:underline">Seçilenlere etiket bas</button>
    </form>
  );
}

"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { sablonAdi, sayfadaki, type Sablon } from "@/lib/etiketHesap";

const HATIRLA = "aracEtiketSablonu"; // her bilgisayarın yazıcısı ayrı, son seçim o bilgisayarda kalır

/** Araç etiketi baskısında şablon seçimi; seçim adrese (?s=) yazılır */
export function EtiketPano({ sablonlar, s, bos }: { sablonlar: Sablon[]; s: Sablon; bos: number }) {
  const router = useRouter();
  const yol = usePathname();
  const p = useSearchParams();
  const git = (ek: Record<string, string>) => {
    const y = new URLSearchParams(p);
    for (const [a, d] of Object.entries(ek)) y.set(a, d);
    router.replace(`${yol}?${y}`, { scroll: false });
  };
  const secildi = p.has("s");
  useEffect(() => {
    const id = localStorage.getItem(HATIRLA);
    if (secildi || !id || Number(id) === s.id || !sablonlar.some((x) => x.id === Number(id))) return;
    const y = new URLSearchParams(window.location.search);
    y.set("s", id);
    router.replace(`${yol}?${y}`, { scroll: false });
  }, [secildi, s.id, sablonlar, router, yol]);
  return (
    <>
      <select aria-label="Etiket şablonu" value={s.id} onChange={(e) => { localStorage.setItem(HATIRLA, e.target.value); git({ s: e.target.value, bos: "0" }); }} className="rounded-md border border-zinc-300 px-2 py-1.5">
        {sablonlar.map((x) => <option key={x.id} value={x.id}>{sablonAdi(x)}</option>)}
      </select>
      {s.kagit === "TABAKA" && (
        <label className="flex items-center gap-1 text-zinc-600">Kullanılmış etiket<input type="number" min={0} max={sayfadaki(s) - 1} value={bos} onChange={(e) => git({ bos: e.target.value || "0" })} className="w-16 rounded-md border border-zinc-300 px-2 py-1" /></label>
      )}
    </>
  );
}

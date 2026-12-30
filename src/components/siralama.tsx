"use client";
import { useState, type DragEvent } from "react";

/** Listede öğeyi başka yere taşır; düzenleyicilerin ortak sıralaması */
export function tasi<T>(l: readonly T[], nereden: number, nereye: number): T[] {
  if (nereden === nereye || nereden < 0 || nereye < 0 || nereden >= l.length || nereye >= l.length) return [...l];
  const y = [...l];
  y.splice(nereye, 0, ...y.splice(nereden, 1));
  return y;
}

/** Fareyle sürükleyerek sıralama. kap: satıra, tutamac: satırdaki ⠿ işaretine verilir (yazı kutuları sürüklenmesin) */
export function useSurukle(tasindi: (nereden: number, nereye: number) => void) {
  const [tutulan, setTutulan] = useState<number | null>(null);
  const [uzerinde, setUzerinde] = useState<number | null>(null);
  const bitir = () => { setTutulan(null); setUzerinde(null); };
  return {
    kap: (i: number) => ({
      onDragOver: (e: DragEvent) => { if (tutulan !== null) { e.preventDefault(); e.stopPropagation(); if (uzerinde !== i) setUzerinde(i); } },
      onDrop: (e: DragEvent) => { if (tutulan !== null) { e.preventDefault(); e.stopPropagation(); tasindi(tutulan, i); bitir(); } },
    }),
    tutamac: (i: number) => ({
      draggable: true,
      onDragStart: (e: DragEvent) => { e.stopPropagation(); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); setTutulan(i); },
      onDragEnd: bitir,
      title: "Sürükleyerek taşıyın",
      className: "cursor-grab select-none px-0.5 text-zinc-400 hover:text-zinc-700",
    }),
    hedef: (i: number) => tutulan !== null && uzerinde === i && tutulan !== i,
  };
}

export function YukariAsagi({ ad, ilk, son, tasindi }: { ad: string; ilk: boolean; son: boolean; tasindi: (yon: -1 | 1) => void }) {
  const d = "rounded px-1 text-xs text-zinc-500 hover:bg-zinc-200 disabled:opacity-25";
  return (
    <span className="whitespace-nowrap">
      <button type="button" className={d} disabled={ilk} onClick={() => tasindi(-1)} aria-label={`${ad}: yukarı`} title="Yukarı">▲</button>
      <button type="button" className={d} disabled={son} onClick={() => tasindi(1)} aria-label={`${ad}: aşağı`} title="Aşağı">▼</button>
    </span>
  );
}

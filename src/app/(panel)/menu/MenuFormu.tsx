"use client";
import { useRef, useState } from "react";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Buton } from "@/components/ui";
import { menuKaydet } from "./eylem";

export type Satir = { modul: string; ad: string; goster: boolean };

const okSinif = "flex h-7 w-7 items-center justify-center rounded text-zinc-600 hover:bg-zinc-200 disabled:opacity-25 disabled:hover:bg-transparent";

export function MenuFormu({ ilk, varsayilan }: { ilk: Satir[]; varsayilan: Satir[] }) {
  const [, gonder, bekliyor] = useFormEylemi(menuKaydet);
  const [liste, setListe] = useState(ilk);
  const [suruklenen, setSuruklenen] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  // sıra değişikliği alana yazmak sayılmaz; pencere kapanırken "kaydedilmedi" diye sorabilsin
  const degistir = (y: Satir[]) => { setListe(y); form.current?.dispatchEvent(new Event("input", { bubbles: true })); };
  const tasi = (modul: string, yer: number) => {
    const s = liste.find((x) => x.modul === modul);
    if (!s || yer < 0 || yer >= liste.length || liste[yer] === s) return;
    const y = liste.filter((x) => x !== s);
    y.splice(yer, 0, s);
    degistir(y);
  };
  return (
    <form ref={form} action={gonder}>
      <ol className="mb-4 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
        {liste.map((s, i) => (
          <li
            key={s.modul}
            draggable
            onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", s.ad); setSuruklenen(s.modul); }}
            onDragOver={(e) => { if (suruklenen) { e.preventDefault(); if (suruklenen !== s.modul) tasi(suruklenen, i); } }}
            onDrop={(e) => e.preventDefault()}
            onDragEnd={() => setSuruklenen(null)}
            className={`flex items-center gap-2 px-3 py-1 text-sm ${suruklenen === s.modul ? "bg-blue-50" : ""}`}
          >
            <input type="hidden" name="sira" value={s.modul} />
            <span aria-hidden title="Sürükleyip taşıyın" className="cursor-grab select-none text-zinc-400">⠿</span>
            <label className="flex flex-1 items-center gap-2 py-1">
              <input type="checkbox" name="goster" value={s.modul} checked={s.goster} onChange={(e) => setListe(liste.map((x) => (x === s ? { ...s, goster: e.target.checked } : x)))} className="h-4 w-4" />
              <span className={s.goster ? "" : "text-zinc-500"}>{s.ad}</span>
              {!s.goster && <span className="text-xs text-zinc-500">Diğer altında</span>}
            </label>
            <button type="button" onClick={() => tasi(s.modul, i - 1)} disabled={i === 0} aria-label={`${s.ad}: öne al`} title="Öne al" className={okSinif}>↑</button>
            <button type="button" onClick={() => tasi(s.modul, i + 1)} disabled={i === liste.length - 1} aria-label={`${s.ad}: arkaya al`} title="Arkaya al" className={okSinif}>↓</button>
          </li>
        ))}
      </ol>
      <FormAlt>
        <Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton>
        <Buton type="button" tur="ikincil" onClick={() => degistir(varsayilan)}>Varsayılana dön</Buton>
      </FormAlt>
    </form>
  );
}

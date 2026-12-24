"use client";
import { useState } from "react";

/** Ürün kartındaki fotoğraflar: büyük görüntü ve altında küçükler */
export function ResimGalerisi({ idler, ad }: { idler: number[]; ad: string }) {
  const [secili, setSecili] = useState(0);
  const id = idler[secili] ?? idler[0];
  return (
    <div className="mb-4 rounded-lg border border-zinc-200 bg-white p-3">
      <a href={`/stok/resim/${id}`} target="_blank" title="Büyük aç">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`/stok/resim/${id}`} alt={ad} className="h-56 w-full object-contain" />
      </a>
      {idler.length > 1 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {idler.map((x, i) => (
            <button key={x} type="button" onClick={() => setSecili(i)} aria-label={`${i + 1}. fotoğraf`} aria-pressed={x === id} className={`rounded border p-0.5 ${x === id ? "border-zinc-900" : "border-zinc-200 hover:border-zinc-400"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/stok/resim/${x}`} alt="" className="h-12 w-12 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

"use client";
import { useState, type ComponentProps } from "react";

/** Dosya seçme düğmesi: tarayıcının kendi "Choose file" yazısı yerine bizim düğmemiz görünür. */
export function DosyaSec({ yazi, onChange, disabled, ...p }: Omit<ComponentProps<"input">, "type" | "className"> & { yazi: string }) {
  const [ad, setAd] = useState("");
  return (
    <span className="flex flex-wrap items-center gap-3">
      <span className={`relative cursor-pointer rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-zinc-50 focus-within:border-zinc-500 ${disabled ? "opacity-50" : ""}`}>
        {yazi}
        <input
          {...p} type="file" disabled={disabled} className="absolute inset-0 w-full cursor-pointer opacity-0" title={yazi} aria-label={p["aria-label"] ?? yazi}
          onChange={(e) => { const d = [...(e.target.files ?? [])]; setAd(d.length > 1 ? `${d.length} dosya` : d[0]?.name ?? ""); onChange?.(e); }}
        />
      </span>
      {ad && <span className="max-w-60 truncate text-sm text-zinc-600">{ad}</span>}
    </span>
  );
}

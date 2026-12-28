"use client";
/* eslint-disable @next/next/no-img-element */
import { startTransition, useActionState, useState } from "react";
import { logoHazirla } from "@/components/resim";
import { HataKutusu } from "@/components/ui";
import type { AyarDurum } from "./eylem";

/** Firma logosu: seçilince küçültülüp hemen kaydedilir. SVG tarayıcıda PNG'ye çevrilir, sunucuya SVG gitmez. */
export function LogoFormu({ eylem, logoId, unvan }: { eylem: (d: AyarDurum, f: FormData) => Promise<AyarDurum>; logoId: number | null; unvan: string }) {
  const [d, gonder, bekliyor] = useActionState(eylem, undefined);
  const [hata, setHata] = useState<string>();
  const sec = async (dosya: File | undefined) => {
    if (!dosya) return;
    setHata(undefined);
    try {
      const f = new FormData();
      f.set("logo", await logoHazirla(dosya));
      startTransition(() => gonder(f));
    } catch {
      setHata("Bu dosya resim olarak okunamadı. PNG, JPG, WEBP ya da SVG seçin.");
    }
  };
  const kaldir = () => {
    if (confirm(`"${unvan}" logosu kaldırılsın mı?`)) startTransition(() => gonder(new FormData()));
  };
  return (
    <div className="mt-3 space-y-2 border-t border-zinc-100 pt-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-16 w-40 items-center justify-center rounded-md border border-zinc-200 bg-white p-2">
          {logoId ? <img src={`/logo/${logoId}`} alt={`${unvan} logosu`} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-zinc-500">Logo yok</span>}
        </div>
        <label className={`relative cursor-pointer rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50 focus-within:border-zinc-500 ${bekliyor ? "opacity-50" : ""}`}>
          {bekliyor ? "Kaydediliyor..." : logoId ? "Logoyu değiştir" : "Logo seç"}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" disabled={bekliyor} className="absolute inset-0 w-full cursor-pointer opacity-0" onChange={(e) => { void sec(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        {logoId && <button type="button" disabled={bekliyor} onClick={kaldir} className="text-xs text-zinc-500 hover:text-red-600">Logoyu kaldır</button>}
        <p className="text-xs text-zinc-500">Yazdırılan bütün belgelerin üstünde çıkar. Beyaz kâğıtta okunan bir logo seçin.</p>
      </div>
      <HataKutusu mesaj={hata ?? d?.hata} />
      {d?.tamam && <p className="text-xs text-green-700">{d.tamam}</p>}
    </div>
  );
}

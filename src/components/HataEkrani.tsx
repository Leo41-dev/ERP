"use client";
import { useEffect } from "react";
import { Buton } from "./ui";

/** Beklenmeyen hatada görünen ekran (error.tsx dosyaları). Hatanın kendisi sunucu günlüğüne aynı kodla yazılır. */
export function HataEkrani({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div role="alert" className="mx-auto max-w-lg rounded-lg border border-zinc-200 bg-white p-6 text-zinc-900">
      <h1 className="text-lg font-semibold">Bu işlem tamamlanamadı</h1>
      <p className="mt-2 text-sm text-zinc-600">Beklenmeyen bir sorun çıktı. Kayıt yapıyorduysanız tekrar girmeden önce listeden kaydedilip kaydedilmediğine bakın.</p>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-zinc-600">
        <li>Program yeni güncellendiyse sayfayı yenilemek yeter.</li>
        <li>Her ekranda aynısı oluyorsa ana bilgisayarda programı kapatıp açın.</li>
      </ul>
      <div className="mt-5 flex flex-wrap gap-2">
        <Buton type="button" onClick={() => window.location.reload()}>Sayfayı yenile</Buton>
        <Buton type="button" tur="ikincil" onClick={() => window.location.assign("/")}>Ana ekrana dön</Buton>
      </div>
      {error.digest && <p className="mt-4 text-xs text-zinc-500">Yardım isterken bu kodu söyleyin: <span className="font-mono">{error.digest}</span></p>}
    </div>
  );
}

"use client";
import { useState } from "react";
import { MetinAlani } from "@/components/ui";

/** Anahtarın tamamı. Ağdaki bilgisayarda (http) tarayıcı panoya yazdırmaz; tıklayınca seçilir, Ctrl+C ile alınır. */
export function Kopyala({ metin }: { metin: string }) {
  const [durum, setDurum] = useState("");
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-zinc-600 hover:text-zinc-900">Anahtarı göster</summary>
      <MetinAlani
        readOnly rows={4} value={metin} aria-label="Lisans anahtarı" className="mt-1 w-80 whitespace-pre-wrap break-all font-mono text-xs"
        onClick={(e) => {
          e.currentTarget.select();
          navigator.clipboard?.writeText(metin).then(() => setDurum("Kopyalandı."), () => setDurum("Seçildi, Ctrl+C ile kopyalayın."));
          if (!navigator.clipboard) setDurum("Seçildi, Ctrl+C ile kopyalayın.");
        }}
      />
      <span role="status" className="text-green-700">{durum || "Kopyalamak için üstüne tıklayın."}</span>
    </details>
  );
}

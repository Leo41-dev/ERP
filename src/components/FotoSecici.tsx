"use client";
import { useEffect, useRef, useState } from "react";
import { kucult } from "@/components/resim";
import { HataKutusu } from "@/components/ui";

/** Fotoğraf seçme ya da telefonla çekme: tarayıcıda küçültülür, formla "foto" alanında gönderilir. Kullanan bileşen, gönderimden sonra key ile boşaltır. */
export function FotoSecici({ sinir, hata, onAdet }: { sinir: number; hata?: string; onAdet?: (adet: number) => void }) {
  const gonderilen = useRef<HTMLInputElement>(null);
  const [liste, setListe] = useState<{ src: string; dosya: File }[]>([]);
  const [isleniyor, setIsleniyor] = useState(false);
  const [uyari, setUyari] = useState<string | null>(null);
  const adresler = useRef<string[]>([]);
  useEffect(() => () => adresler.current.forEach((x) => URL.revokeObjectURL(x)), []);
  useEffect(() => {
    const d = new DataTransfer();
    liste.forEach((x) => d.items.add(x.dosya));
    if (gonderilen.current) gonderilen.current.files = d.files;
    onAdet?.(liste.length);
  }, [liste, onAdet]);
  const ekle = async (dosyalar: File[]) => {
    setUyari(null);
    setIsleniyor(true);
    const yer = sinir - liste.length;
    const yeni: typeof liste = [];
    let okunamayan = 0;
    for (const f of dosyalar.slice(0, yer)) {
      try {
        const dosya = await kucult(f);
        const src = URL.createObjectURL(dosya);
        adresler.current.push(src);
        yeni.push({ src, dosya });
      } catch { okunamayan++; }
    }
    setListe((l) => [...l, ...yeni]);
    setIsleniyor(false);
    if (okunamayan) setUyari(`${okunamayan} dosya fotoğraf olarak açılamadı. JPEG ya da PNG seçin.`);
    else if (dosyalar.length > yer) setUyari(`En fazla ${sinir} fotoğraf eklenebilir, kalanlar alınmadı.`);
  };
  return (
    <div>
      <input ref={gonderilen} type="file" name="foto" multiple hidden tabIndex={-1} aria-hidden />
      <div className="flex flex-wrap gap-3">
        {liste.map((x, i) => (
          <div key={x.src} className="w-28">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={x.src} alt={`${i + 1}. fotoğraf`} className="h-24 w-28 rounded border border-zinc-200 bg-white object-cover" />
            <button type="button" className="mt-1 text-xs text-zinc-600 underline" aria-label={`${i + 1}. fotoğrafı çıkar`} onClick={() => setListe((l) => l.filter((y) => y !== x))}>Çıkar</button>
          </div>
        ))}
        {liste.length < sinir && (
          <label className="flex h-24 w-28 cursor-pointer items-center justify-center rounded border border-dashed border-zinc-300 text-center text-xs text-zinc-600 focus-within:border-zinc-600 hover:border-zinc-500">
            {isleniyor ? "Hazırlanıyor..." : "Fotoğraf ekle"}
            <input type="file" accept="image/*" multiple className="sr-only" disabled={isleniyor} onChange={(e) => { const d = [...(e.target.files ?? [])]; e.target.value = ""; if (d.length) void ekle(d); }} />
          </label>
        )}
      </div>
      <HataKutusu mesaj={uyari ?? hata} />
    </div>
  );
}

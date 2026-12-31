"use client";
import { useState, useTransition, type FormEvent } from "react";
import { AcilirPencere, FormAlt, usePencere } from "./Pencere";
import { Alan, Buton, Girdi, HataKutusu } from "./ui";

/** İptal gibi neden isteyen işlemler. (Tarayıcının prompt kutusu masaüstü uygulamasında çalışmaz.) */
export function NedenPenceresi({ baslik, aciklama, eylem, bitti, dugme = "İptal" }: { baslik: string; aciklama: string; eylem: (neden: string) => Promise<{ hata?: string }>; bitti: string; dugme?: string }) {
  return (
    <AcilirPencere tur="yazi" dugme={dugme} dugmeSinif="text-xs text-red-600 hover:underline" baslik={baslik} genislik="dar" kilitli>
      <NedenFormu aciklama={aciklama} eylem={eylem} bitti={bitti} baslik={baslik} />
    </AcilirPencere>
  );
}

function NedenFormu({ aciklama, eylem, bitti, baslik }: { aciklama: string; eylem: (neden: string) => Promise<{ hata?: string }>; bitti: string; baslik: string }) {
  const p = usePencere();
  const [hata, setHata] = useState("");
  const [bekliyor, basla] = useTransition();
  const gonder = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const neden = String(new FormData(e.currentTarget).get("neden") ?? "");
    basla(async () => {
      const r = await eylem(neden);
      if (r.hata) setHata(r.hata);
      else p?.bitir({ mesaj: bitti });
    });
  };
  return (
    <form onSubmit={gonder} className="space-y-4">
      <p className="text-sm text-zinc-600">{aciklama}</p>
      <HataKutusu mesaj={hata} />
      <Alan etiket="Neden"><Girdi name="neden" required autoFocus /></Alan>
      <FormAlt><Buton tur="tehlike" disabled={bekliyor}>{bekliyor ? "İşleniyor..." : baslik}</Buton></FormAlt>
    </form>
  );
}

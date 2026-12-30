"use client";
import { useState, useTransition } from "react";
import { sifirlamadan } from "@/components/form";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu } from "@/components/ui";
import { elleVerildi, musteriyeHaber } from "../eylem";

/** Tek dokunuşluk işlem; hata yanında yazar */
export function IslemButonu({ eylem, yazi, buton = false }: { eylem: () => Promise<{ hata?: string }>; yazi: string; buton?: boolean }) {
  const [hata, setHata] = useState("");
  const [bekliyor, basla] = useTransition();
  const calis = () => basla(async () => setHata((await eylem()).hata ?? ""));
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {buton ? <Buton type="button" tur="ikincil" disabled={bekliyor} onClick={calis}>{yazi}</Buton> : <button type="button" disabled={bekliyor} onClick={calis} className="text-xs text-blue-700 hover:underline disabled:opacity-50">{yazi}</button>}
      {hata && <span role="alert" className="text-xs text-red-600">{hata}</span>}
    </span>
  );
}

export function HaberVer({ id, telefon, dugme }: { id: number; telefon: string; dugme?: string }) {
  return <AcilirPencere {...(dugme ? { tur: "yazi" as const, dugme, dugmeSinif: "text-xs text-blue-700 hover:underline" } : { dugme: "Müşteri arandı" })} baslik="Müşteriye haber ver" genislik="dar"><HaberFormu id={id} telefon={telefon} /></AcilirPencere>;
}
function HaberFormu({ id, telefon }: { id: number; telefon: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(musteriyeHaber.bind(null, id));
  const [sonuc, setSonuc] = useState("ulasildi");
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <p className="text-lg font-semibold tabular-nums">{telefon}</p>
      <HataKutusu mesaj={d?.genel} />
      <fieldset className="flex gap-4 text-sm">
        {[["ulasildi", "Haber verildi"], ["ulasilamadi", "Ulaşılamadı"]].map(([a, ad]) => <label key={a} className="flex items-center gap-2"><input type="radio" name="sonuc" value={a} checked={sonuc === a} onChange={() => setSonuc(a)} /> {ad}</label>)}
      </fieldset>
      <Alan etiket="Not (isteğe bağlı)"><Girdi name="not" placeholder={sonuc === "ulasildi" ? "Ör. cumartesi alacak" : "Ör. akşam yeniden aranacak"} /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

export function VerildiIsaretle({ satirId, ad, kalan }: { satirId: number; ad: string; kalan: string }) {
  return <AcilirPencere tur="yazi" dugme="Verildi işaretle" dugmeSinif="text-xs text-blue-700 hover:underline" baslik="Müşteriye verildi" genislik="dar"><VerildiFormu satirId={satirId} ad={ad} kalan={kalan} /></AcilirPencere>;
}
function VerildiFormu({ satirId, ad, kalan }: { satirId: number; ad: string; kalan: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(elleVerildi.bind(null, satirId));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <p className="text-sm text-zinc-600">{ad}. Satışla verilen mal kendiliğinden düşer; burayı yalnız satışı başka adla yapılmış mal için kullanın. Stok ve müşteri hesabı değişmez.</p>
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Verilen miktar" hata={d?.hatalar?.miktar}><Girdi name="miktar" inputMode="decimal" defaultValue={kalan} autoFocus /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Verildi yaz"}</Buton></FormAlt>
    </form>
  );
}

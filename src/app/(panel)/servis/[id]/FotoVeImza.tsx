"use client";
import { useActionState, useState, useRef, useTransition } from "react";
import { sifirlamadan } from "@/components/form";
import { FotoSecici } from "@/components/FotoSecici";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { ServisImzasi } from "@/components/ServisImzasi";
import { Buton, HataKutusu } from "@/components/ui";
import { servisFotoEkle, servisFotoSil, servisImzaAl, type ServisDurumu } from "../eylem";

export function FotoEkle({ id, sinir }: { id: number; sinir: number }) {
  const [d, gonder, bekliyor] = useActionState<ServisDurumu, FormData>(servisFotoEkle.bind(null, id), undefined);
  const [adet, setAdet] = useState(0);
  // başarılı eklemeden sonra seçici boşalır; hatada seçilenler kalır
  const sira = useRef(0), son = useRef(d);
  if (son.current !== d) { son.current = d; if (d?.tamam) sira.current++; }
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-2">
      <FotoSecici key={sira.current} sinir={sinir} onAdet={setAdet} />
      <div className="flex items-center gap-3">{adet > 0 && <Buton disabled={bekliyor}>{bekliyor ? "Yükleniyor..." : "Fotoğrafları kaydet"}</Buton>}<HataKutusu mesaj={d?.genel} />{d?.tamam && <p className="text-sm text-green-700">{d.tamam}</p>}</div>
    </form>
  );
}

export function FotoSil({ id, fotoId }: { id: number; fotoId: number }) {
  const [bekliyor, baslat] = useTransition();
  return <button type="button" disabled={bekliyor} onClick={() => confirm("Fotoğraf silinsin mi? Silindiği geçmişe yazılır.") && baslat(() => servisFotoSil(id, fotoId))} className="text-xs text-red-600 hover:underline disabled:opacity-50">Sil</button>;
}

/** Kabul ya da teslim fişini ekranda imzalatma penceresi */
export function ImzaAl({ id, teslim, dugme, metin, musteri, ozet }: { id: number; teslim: boolean; dugme: string; metin: string; musteri: string; ozet: string }) {
  return (
    <AcilirPencere dugme={dugme} tur="yazi" dugmeSinif="font-medium text-blue-700 hover:underline" baslik={teslim ? "Teslim fişini imzalat" : "Kabul fişini imzalat"}>
      <ImzaFormu id={id} teslim={teslim} metin={metin} musteri={musteri} ozet={ozet} />
    </AcilirPencere>
  );
}

function ImzaFormu({ id, teslim, metin, musteri, ozet }: { id: number; teslim: boolean; metin: string; musteri: string; ozet: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(servisImzaAl.bind(null, id, teslim));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <p className="whitespace-pre-line text-sm">{ozet}</p>
      <ServisImzasi metin={metin} ad={musteri} etiket={teslim ? "Teslim alanın imzası" : "Müşterinin imzası"} hatalar={d?.hatalar ?? {}} />
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "İmzayı kaydet"}</Buton></FormAlt>
    </form>
  );
}

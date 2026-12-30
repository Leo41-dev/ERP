"use client";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import { AcilirPencere, FormAlt, useBildir, usePencere } from "@/components/Pencere";
import { Alan, Buton, HataKutusu, MetinAlani } from "@/components/ui";
import { NOT_SINIRI } from "@/lib/odemeOnayHesap";
import { odemeNotuEkle, odemeNotuGoruldu, odemeOnayla, odemeSor, onayGeriAl } from "./eylem";

type Sonuc = { hata?: string; tamam?: string };

/** Tek tıkla yapılan işlem; sonucu ekranın köşesinde yazar */
function Islem({ eylem, yazi, sinif = "text-xs text-zinc-600 hover:underline" }: { eylem: () => Promise<Sonuc>; yazi: string; sinif?: string }) {
  const [bekliyor, basla] = useTransition();
  const [hata, setHata] = useState("");
  const bildir = useBildir();
  return (
    <>
      <button type="button" disabled={bekliyor} className={`${sinif} disabled:opacity-50`} onClick={() => basla(async () => { const r = await eylem(); setHata(r.hata ?? ""); if (r.tamam) bildir({ mesaj: r.tamam }); })}>{yazi}</button>
      {hata && <span role="alert" className="block whitespace-normal text-xs text-red-600">{hata}</span>}
    </>
  );
}

export const OnaylaButonu = ({ id, iz }: { id: number; iz: string }) => <Islem eylem={() => odemeOnayla([{ id, iz }])} yazi="Onayla" sinif="rounded border border-green-700 bg-white px-2 py-0.5 text-xs font-medium text-green-800 hover:bg-green-50" />;
export const OnayGeriAlButonu = ({ id }: { id: number }) => <Islem eylem={() => onayGeriAl(id)} yazi="Onayı geri al" />;
export const NotGorulduButonu = ({ id }: { id: number }) => <Islem eylem={() => odemeNotuGoruldu(id)} yazi="İnceledim" sinif="rounded border border-green-700 bg-white px-2 py-0.5 text-xs font-medium text-green-800 hover:bg-green-50" />;

function MetinFormu({ eylem, etiket, ipucu, dugme }: { eylem: (m: string) => Promise<Sonuc>; etiket: string; ipucu: string; dugme: string }) {
  const p = usePencere();
  const [hata, setHata] = useState("");
  const [bekliyor, basla] = useTransition();
  const gonder = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const metin = String(new FormData(e.currentTarget).get("metin") ?? "");
    basla(async () => { const r = await eylem(metin); if (r.hata) setHata(r.hata); else p?.bitir({ mesaj: r.tamam ?? "Kaydedildi." }); });
  };
  return (
    <form onSubmit={gonder} className="space-y-4">
      <HataKutusu mesaj={hata} />
      <Alan etiket={etiket}><MetinAlani name="metin" required autoFocus maxLength={NOT_SINIRI} placeholder={ipucu} /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : dugme}</Buton></FormAlt>
    </form>
  );
}

export const SorButonu = ({ id, iz }: { id: number; iz: string }) => (
  <AcilirPencere tur="yazi" dugme="Soru sor" dugmeSinif="text-xs text-zinc-600 hover:underline" baslik="Ödemeyi alana sor" genislik="dar">
    <MetinFormu eylem={(m) => odemeSor(id, iz, m)} etiket="Sorunuz" ipucu="Ör. Nakit yazılmış, kasada yok. Kartla mı alındı?" dugme="Soruyu gönder" />
  </AcilirPencere>
);

export const OdemeNotuButonu = ({ hedef, yazi = "Not yaz" }: { hedef: { servisId: number } | { tahsilatId: number }; yazi?: string }) => (
  <AcilirPencere tur="yazi" dugme={yazi} dugmeSinif="text-xs text-blue-700 hover:underline" baslik="Ödeme notu" genislik="dar">
    <MetinFormu eylem={(m) => odemeNotuEkle(hedef, m)} etiket="Not (muhasebe görür)" ipucu="Ör. Kalanı cuma günü havale edecek" dugme="Notu kaydet" />
  </AcilirPencere>
);

/** Listedeki kutuların (name="odeme", value="id:iz") toplu onayı */
export function TopluOnay({ adet }: { adet: number }) {
  const [secili, setSecili] = useState(0);
  const [hata, setHata] = useState("");
  const [bekliyor, basla] = useTransition();
  const bildir = useBildir();
  const kutular = () => [...document.querySelectorAll<HTMLInputElement>('input[name="odeme"]')];
  useEffect(() => {
    const say = () => setSecili(kutular().filter((x) => x.checked).length);
    say();
    document.addEventListener("change", say);
    return () => document.removeEventListener("change", say);
  }, [adet]);
  const hepsi = (v: boolean) => { kutular().forEach((x) => { x.checked = v; }); setSecili(v ? kutular().length : 0); };
  const onayla = () => basla(async () => {
    const r = await odemeOnayla(kutular().filter((x) => x.checked).map((x) => { const [id, iz] = x.value.split(":"); return { id: Number(id), iz }; }));
    setHata(r.hata ?? "");
    hepsi(false);
    if (r.tamam) bildir({ mesaj: r.tamam });
  });
  return (
    <div className="mb-2 flex flex-wrap items-center gap-3 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={secili > 0 && secili === adet} onChange={(e) => hepsi(e.target.checked)} /> Bu sayfadakilerin hepsini seç</label>
      <Buton type="button" disabled={bekliyor || !secili} onClick={onayla}>{bekliyor ? "Onaylanıyor..." : `Seçilenleri onayla${secili ? ` (${secili})` : ""}`}</Buton>
      {hata && <span role="alert" className="text-xs text-red-600">{hata}</span>}
    </div>
  );
}

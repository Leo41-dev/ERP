"use client";
import { useState } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { talepKaydet, talepSonucu } from "./eylem";

export function TalepFormu({ servisId, id = null, iz, v, bugun }: { servisId: number; id?: number | null; iz?: string; v: { cari: CariBulunan | null; talepNo: string; tarih: string; tutar: string; not: string }; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(talepKaydet.bind(null, servisId, id));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-3">
      <div className="empty:hidden md:col-span-3"><HataKutusu mesaj={d?.genel} /></div>
      {iz && <input type="hidden" name="iz" value={iz} />}
      <div className="md:col-span-2"><CariSecici etiket="Bedeli ödeyecek firma (üretici, distribütör)" placeholder="Firma adı" ilk={v.cari} hata={h.cariId} odakla={!v.cari} /></div>
      <Alan etiket="Talep tarihi" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={v.tarih} max={bugun} required /></Alan>
      <Alan etiket="İstenen tutar (KDV dahil)" hata={h.tutar}><Girdi name="tutar" inputMode="decimal" defaultValue={v.tutar} required /></Alan>
      <Alan etiket="Firmanın verdiği talep no" className="md:col-span-2"><Girdi name="talepNo" defaultValue={v.talepNo} placeholder="Sonradan da yazılabilir" /></Alan>
      <Alan etiket="Not" className="md:col-span-3"><MetinAlani name="not" rows={2} defaultValue={v.not} placeholder="Ör. eski parça kargoyla gönderildi" /></Alan>
      <div className="md:col-span-3"><FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : id ? "Düzelt" : "Talebi kaydet"}</Buton></FormAlt></div>
    </form>
  );
}

/** Yanıt kaydedilince sayfa yenilenir ve form gizlenir; bileşen yerinde kalır ki pencere kapanıp bilgi gösterilsin (acik) */
export function SonucFormu({ acik, id, tutar, kdvOranlari, bugun }: { acik: boolean; id: number; tutar: string; kdvOranlari: { deger: string; ad: string }[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(talepSonucu.bind(null, id));
  const h = d?.hatalar ?? {};
  const [sonuc, setSonuc] = useState("KABUL");
  const kabul = sonuc === "KABUL";
  if (!acik) return null;
  return (
    <Kart baslik="Firmanın yanıtı" className="mb-4">
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-3">
      <div className="empty:hidden md:col-span-3"><HataKutusu mesaj={d?.genel} /></div>
      <div className="flex gap-2 md:col-span-3" role="radiogroup" aria-label="Yanıt">
        {[["KABUL", "Kabul edildi"], ["RET", "Reddedildi"]].map(([a, ad]) => (
          <label key={a} className={`cursor-pointer rounded-md border px-3 py-1.5 text-sm ${sonuc === a ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white"}`}>
            <input type="radio" name="sonuc" value={a} checked={sonuc === a} onChange={() => setSonuc(a)} className="sr-only" /> {ad}
          </label>
        ))}
      </div>
      <Alan etiket="Yanıt tarihi" hata={h.sonucTarihi}><Girdi name="sonucTarihi" type="date" defaultValue={bugun} max={bugun} required /></Alan>
      {kabul && (
        <>
          <Alan etiket="Kabul edilen tutar (KDV dahil)" hata={h.kabulTutar}><Girdi name="kabulTutar" inputMode="decimal" defaultValue={tutar} required /></Alan>
          <Alan etiket="İçindeki KDV" hata={h.kdvOrani}><Secim name="kdvOrani" defaultValue={kdvOranlari[0]?.deger}>{kdvOranlari.map((x) => <option key={x.deger} value={x.deger}>{x.ad}</option>)}</Secim></Alan>
          <Alan etiket="Fatura / dekont no"><Girdi name="belgeNo" /></Alan>
          <label className="flex items-start gap-2 text-sm md:col-span-2 md:mt-6"><input type="checkbox" name="cariyeYaz" defaultChecked className="mt-0.5" /><span>Firmanın hesabına alacağımız olarak yaz<span className="block text-xs text-zinc-500">Bu bedeli Satış ekranından ayrıca fatura edecekseniz işareti kaldırın, yoksa iki kez yazılır.</span></span></label>
        </>
      )}
      <Alan etiket={kabul ? "Not" : "Ret nedeni"} hata={h.sonucNotu} className="md:col-span-3"><Girdi name="sonucNotu" key={sonuc} placeholder={kabul ? "Ör. bedel yerine parça gönderildi" : ""} /></Alan>
      <div className="md:col-span-3"><FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Yanıtı kaydet"}</Buton></FormAlt></div>
    </form>
    </Kart>
  );
}

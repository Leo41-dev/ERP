"use client";
import type { SmsOlay } from "@prisma/client";
import { useActionState, useState } from "react";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, MetinAlani } from "@/components/ui";
import { sablonDoldur, sablonHatasi, SMS_ALANLARI, SMS_OLAY, SMS_OLAYLARI, smsBoyu, smsTemizle } from "@/lib/sms/metin";
import { smsMesajlariKaydet } from "./eylem";

type Veri = { olaylar: Record<SmsOlay, { acik: boolean; metin: string }>; turkce: boolean; firmaAdi: string; telefon: string; gecerlilikSaat: number };
const boyYaz = (m: string) => { const b = smsBoyu(m); return `${b.karakter} karakter, ${b.adet} SMS`; };

/** Mesaj metinleri; altında örnek müşteriyle önizleme ve kaç SMS tuttuğu */
export function MesajAyarlari({ ilk }: { ilk: Veri }) {
  const [v, setV] = useState(ilk);
  const [d, gonder, bekliyor] = useActionState(smsMesajlariKaydet, undefined);
  const olayYaz = (o: SmsOlay, y: Partial<Veri["olaylar"][SmsOlay]>) => setV((e) => ({ ...e, olaylar: { ...e.olaylar, [o]: { ...e.olaylar[o], ...y } } }));
  const ornek = { "müşteri": "Ahmet Yılmaz", "araç": "Cfmoto Cforce 450", "servis no": "SRV-2027-0042", tutar: "2.400 TL", firma: v.firmaAdi, telefon: v.telefon };
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid justify-items-start gap-4">
      <div className="grid w-full gap-3 md:grid-cols-3">
        <Alan etiket="Mesajda görünecek firma adı"><Girdi name="firmaAdi" value={v.firmaAdi} onChange={(e) => setV({ ...v, firmaAdi: e.target.value })} /></Alan>
        <Alan etiket="Müşterinin arayacağı telefon"><Girdi name="telefon" value={v.telefon} onChange={(e) => setV({ ...v, telefon: e.target.value })} /></Alan>
        <Alan etiket="İnternet yoksa en çok kaç saat beklesin"><Girdi name="gecerlilikSaat" type="number" min={1} max={72} value={v.gecerlilikSaat} onChange={(e) => setV({ ...v, gecerlilikSaat: Number(e.target.value) })} /></Alan>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="turkce" checked={v.turkce} onChange={(e) => setV({ ...v, turkce: e.target.checked })} className="mt-0.5" />
        <span>Türkçe harflerle gönder. <span className="text-zinc-500">ş, ğ, ı, İ, ç iki karakter sayılır ve bir SMS 160 yerine 155 karakter olur; kapatılırsa s, g, i, c yazılır.</span></span>
      </label>
      <p className="text-sm text-zinc-500">Kullanılabilecek alanlar: {SMS_ALANLARI.map((a) => <code key={a} className="mr-1.5 rounded bg-zinc-100 px-1 text-xs text-zinc-700">{`{${a}}`}</code>)} Tutar yoksa (garanti gibi) tutarın geçtiği cümle gönderilmez.</p>
      <div className="grid w-full gap-4 lg:grid-cols-2">
        {SMS_OLAYLARI.map((o) => {
          const { acik, metin } = v.olaylar[o];
          const hata = metin.trim() ? sablonHatasi(metin) : null;
          const dolu = sablonDoldur(metin.trim() || SMS_OLAY[o].metin, ornek);
          const giden = smsTemizle(dolu, v.turkce);
          return (
            <div key={o} className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name={`olay.${o}`} checked={acik} onChange={(e) => olayYaz(o, { acik: e.target.checked })} /> {SMS_OLAY[o].ad}<span className="font-normal text-zinc-500">{SMS_OLAY[o].ne}</span></label>
              <MetinAlani name={`metin.${o}`} rows={3} value={metin} placeholder={SMS_OLAY[o].metin} onChange={(e) => olayYaz(o, { metin: e.target.value })} aria-label={`${SMS_OLAY[o].ad} metni`} className={acik ? "" : "opacity-50"} />
              {hata ? <p className="text-xs text-red-600">{hata}</p> : (
                <p className="text-xs text-zinc-500">
                  <span className="block text-zinc-700">{giden}</span>
                  {boyYaz(giden)}{v.turkce && smsBoyu(giden).turkce && <> · Türkçe harfsiz {boyYaz(smsTemizle(dolu, false))}</>}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3"><Buton disabled={bekliyor}>Mesajları kaydet</Buton><HataKutusu mesaj={d?.hata} />{d?.tamam && <p className="text-sm text-green-700">{d.tamam}</p>}</div>
    </form>
  );
}

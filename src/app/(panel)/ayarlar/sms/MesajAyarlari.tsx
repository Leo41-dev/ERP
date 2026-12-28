"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { SmsYazi } from "@/components/SmsYazi";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu } from "@/components/ui";
import { sablonHatasi, SMS_ALANLARI, SMS_OLAY, SMS_OLAYLARI, type OtomatikOlay } from "@/lib/sms/metin";
import { smsMesajlariKaydet, smsTaslakKaydet, smsTaslakSil } from "./eylem";

type Veri = { olaylar: Record<OtomatikOlay, { acik: boolean; metin: string }>; turkce: boolean; firmaAdi: string; telefon: string; gecerlilikSaat: number };
const metinHatasi = (m: string) => (m.trim() ? sablonHatasi(m) : null);

/** Kendiliğinden giden mesajların metinleri */
export function MesajAyarlari({ ilk }: { ilk: Veri }) {
  const [v, setV] = useState(ilk);
  const [d, gonder, bekliyor] = useActionState(smsMesajlariKaydet, undefined);
  const olayYaz = (o: OtomatikOlay, y: Partial<Veri["olaylar"][OtomatikOlay]>) => setV((e) => ({ ...e, olaylar: { ...e.olaylar, [o]: { ...e.olaylar[o], ...y } } }));
  const ornek = { ...SMS_ALANLARI, firma: v.firmaAdi, telefon: v.telefon };
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid justify-items-start gap-4">
      <div className="grid w-full gap-3 md:grid-cols-3">
        <Alan etiket="Mesajda görünecek firma adı"><Girdi name="firmaAdi" value={v.firmaAdi} onChange={(e) => setV({ ...v, firmaAdi: e.target.value })} /></Alan>
        <Alan etiket="Müşterinin arayacağı telefon"><Girdi name="telefon" value={v.telefon} onChange={(e) => setV({ ...v, telefon: e.target.value })} /></Alan>
        <Alan etiket="İnternet yoksa en çok kaç saat beklesin"><Girdi name="gecerlilikSaat" type="number" min={1} max={72} value={v.gecerlilikSaat} onChange={(e) => setV({ ...v, gecerlilikSaat: Number(e.target.value) })} /></Alan>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="turkce" checked={v.turkce} onChange={(e) => setV({ ...v, turkce: e.target.checked })} className="mt-0.5" />
        <span>Türkçe harflerle gönder. <span className="text-zinc-500">ş, ğ, ı, İ, ç iki karakter sayılır ve bir SMS 160 yerine 155 karakter olur; kapatılırsa s, g, i, c yazılır. Kesin sayıyı SMS firması belirler.</span></span>
      </label>
      <p className="text-sm text-zinc-500">Süslü parantez içindeki bilgi servis kaydından gelir; &quot;Bilgi ekle&quot; ile eklenir. Bilgi kayıtta yoksa (ör. garantide tutar) geçtiği cümle gönderilmez.</p>
      <div className="grid w-full gap-4 lg:grid-cols-2">
        {SMS_OLAYLARI.map((o) => (
          <div key={o} className="space-y-2">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" name={`olay.${o}`} checked={v.olaylar[o].acik} onChange={(e) => olayYaz(o, { acik: e.target.checked })} /> {SMS_OLAY[o].ad}<span className="font-normal text-zinc-500">{SMS_OLAY[o].ne}</span></label>
            <SmsYazi name={`metin.${o}`} etiket={`${SMS_OLAY[o].ad} metni`} deger={v.olaylar[o].metin} yaz={(metin) => olayYaz(o, { metin })} placeholder={SMS_OLAY[o].metin} alanlar={ornek} turkce={v.turkce} hata={metinHatasi(v.olaylar[o].metin)} soluk={!v.olaylar[o].acik} />
          </div>
        ))}
      </div>
      <div className="flex items-center gap-3"><Buton disabled={bekliyor}>Mesajları kaydet</Buton><HataKutusu mesaj={d?.hata} />{d?.tamam && <p className="text-sm text-green-700">{d.tamam}</p>}</div>
    </form>
  );
}

type Taslak = { id: number; ad: string; metin: string };
type Ortak = { turkce: boolean; firmaAdi: string; telefon: string };

function TaslakFormu({ taslak, turkce, firmaAdi, telefon }: Ortak & { taslak?: Taslak }) {
  const [v, setV] = useState({ ad: taslak?.ad ?? "", metin: taslak?.metin ?? "" });
  const [d, gonder, bekliyor] = useActionState(smsTaslakKaydet.bind(null, taslak?.id ?? null), undefined);
  const [siliniyor, sil] = useTransition();
  useEffect(() => { if (d?.tamam && !taslak) setV({ ad: "", metin: "" }); }, [d, taslak]);
  return (
    <form onSubmit={sifirlamadan(gonder)} className={`space-y-2 rounded-md border p-3 ${taslak ? "border-zinc-200" : "border-dashed border-zinc-300"}`}>
      <Girdi name="ad" value={v.ad} onChange={(e) => setV({ ...v, ad: e.target.value })} placeholder="Yeni taslağın adı" aria-label="Taslak adı" className="font-medium" />
      <SmsYazi name="metin" etiket="Taslak metni" deger={v.metin} yaz={(metin) => setV((e) => ({ ...e, metin }))} alanlar={{ ...SMS_ALANLARI, firma: firmaAdi, telefon }} turkce={turkce} hata={metinHatasi(v.metin)} />
      <div className="flex flex-wrap items-center gap-3">
        <Buton tur="ikincil" disabled={bekliyor}>{taslak ? "Kaydet" : "Taslak ekle"}</Buton>
        {taslak && <button type="button" disabled={siliniyor} onClick={() => confirm(`"${taslak.ad}" taslağı silinsin mi?`) && sil(() => smsTaslakSil(taslak.id))} className="text-xs text-red-600 hover:underline disabled:opacity-50">Sil</button>}
        <HataKutusu mesaj={d?.hata} />{d?.tamam && <p className="text-xs text-green-700">{d.tamam}</p>}
      </div>
    </form>
  );
}

/** Servis kaydından elle gönderilen hazır metinler */
export function Taslaklar({ liste, ...ortak }: Ortak & { liste: Taslak[] }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {liste.map((t) => <TaslakFormu key={t.id} taslak={t} {...ortak} />)}
      <TaslakFormu {...ortak} />
    </div>
  );
}

"use client";
import { useState, useTransition } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { MusteriAraclari } from "@/components/MusteriAraclari";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { IstenmeyenHatirlatma } from "@/components/IstenmeyenHatirlatma";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { RANDEVU_SURELERI, aramadanMusteri } from "@/lib/randevuHesap";
import { randevuGelmedi, randevuIptal, randevuKaydet } from "./eylem";

export type RandevuFormVerisi = { gun: string; saat: string; sureDk: number; cari: CariBulunan | null; musteriAd: string; telefon: string; cihaz: string; marka: string; model: string; seriNo: string; plaka: string; konu: string; teknisyenId: string };

const sureAdi = (dk: number) => (dk < 60 ? `${dk} dakika` : `${(dk / 60).toLocaleString("tr-TR")} saat`);

export function RandevuFormu({ id, v, cihazlar, teknisyenler }: { id: number | null; v: RandevuFormVerisi; cihazlar: string[]; teknisyenler: { id: number; adSoyad: string }[] }) {
  const [d, gonder, bekliyor] = useFormEylemi(randevuKaydet.bind(null, id));
  const h = d?.hatalar ?? {};
  const [cari, setCari] = useState(v.cari);
  const [yeni, setYeni] = useState({ musteriAd: v.cari ? "" : v.musteriAd, telefon: v.telefon });
  const [arac, setArac] = useState<{ anahtar: string; cihaz: string; marka: string; model: string; seriNo: string; plaka: string }>({ anahtar: "", cihaz: v.cihaz, marka: v.marka, model: v.model, seriNo: v.seriNo, plaka: v.plaka });
  const alan = (k: "cihaz" | "marka" | "model" | "seriNo" | "plaka") => ({ name: k, value: arac[k], onChange: (e: { target: { value: string } }) => setArac((x) => ({ ...x, [k]: e.target.value })) });
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      {d?.onayIste && <input type="hidden" name="cakismaOnay" value="1" />}
      <Kart baslik="Gün ve iş">
        <div className="grid gap-3 md:grid-cols-4">
          <Alan etiket="Gün" hata={h.tarih}><Girdi name="gun" type="date" defaultValue={v.gun} required /></Alan>
          <Alan etiket="Saat"><Girdi name="saat" type="time" defaultValue={v.saat} required /></Alan>
          <Alan etiket="Ayrılan süre"><Secim name="sureDk" defaultValue={v.sureDk}>{RANDEVU_SURELERI.map((s) => <option key={s} value={s}>{sureAdi(s)}</option>)}</Secim></Alan>
          <Alan etiket="Teknisyen"><Secim name="teknisyenId" defaultValue={v.teknisyenId}><option value="">Atanmadı</option>{teknisyenler.map((t) => <option key={t.id} value={t.id}>{t.adSoyad}</option>)}</Secim></Alan>
          <Alan etiket="Yapılacak iş" hata={h.konu} className="md:col-span-4"><MetinAlani name="konu" rows={2} defaultValue={v.konu} placeholder="Ör. 2.000 km bakımı, frenden ses geliyor" /></Alan>
        </div>
      </Kart>
      <div className="esit grid gap-4 md:grid-cols-2">
        <Kart baslik="Müşteri">
          <div className="space-y-3">
            <CariSecici etiket="Kayıtlı müşteri" ilk={cari} hata={h.musteri} onSec={setCari} onYazi={(s) => setYeni((x) => aramadanMusteri(s, x))} />
            {cari && <MusteriAraclari cariId={cari.id} secili={arac.anahtar}
              onSec={(c) => setArac((x) => ({ anahtar: c.anahtar, cihaz: c.cihaz && cihazlar.includes(c.cihaz) ? c.cihaz : x.cihaz, marka: c.marka ?? "", model: c.model ?? "", seriNo: c.seriNo ?? "", plaka: c.plaka ?? "" }))}
              onBaska={() => setArac((x) => ({ ...x, anahtar: "", marka: "", model: "", seriNo: "", plaka: "" }))} />}
            {!cari && (
              <div className="grid gap-3 md:grid-cols-2">
                <Alan etiket="Kayıtlı değilse adı soyadı"><Girdi name="musteriAd" value={yeni.musteriAd} onChange={(e) => setYeni({ ...yeni, musteriAd: e.target.value })} /></Alan>
                <Alan etiket="Telefon" hata={h.telefon}><Girdi name="telefon" inputMode="tel" value={yeni.telefon} onChange={(e) => setYeni({ ...yeni, telefon: e.target.value })} placeholder="5xx xxx xx xx" /></Alan>
                <p className="text-xs text-zinc-500 md:col-span-2">Müşteri kartı, araç gelip servis kaydı açılınca oluşur.</p>
              </div>
            )}
          </div>
        </Kart>
        <Kart baslik="Araç / cihaz">
          <div className="grid gap-3 md:grid-cols-2">
            <Alan etiket="Cihaz türü" hata={h.cihaz}><Secim {...alan("cihaz")}>{cihazlar.map((c) => <option key={c}>{c}</option>)}</Secim></Alan>
            <Alan etiket="Plaka"><Girdi {...alan("plaka")} /></Alan>
            <Alan etiket="Marka"><Girdi {...alan("marka")} /></Alan>
            <Alan etiket="Model"><Girdi {...alan("model")} /></Alan>
            <Alan etiket="Şase / seri no" className="md:col-span-2"><Girdi {...alan("seriNo")} className="font-mono" /></Alan>
          </div>
        </Kart>
      </div>
      <IstenmeyenHatirlatma cariId={cari?.id} seriNo={arac.seriNo} plaka={arac.plaka} cihaz={arac.cihaz} marka={arac.marka} model={arac.model} />
      {d?.uyari && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{d.uyari}</p>}
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : d?.onayIste ? "Yine de kaydet" : id ? "Değişikliği kaydet" : "Randevuyu kaydet"}</Buton></FormAlt>
    </form>
  );
}

export function GelmediButonu({ id }: { id: number }) {
  const [bekliyor, baslat] = useTransition();
  return <button type="button" disabled={bekliyor} onClick={() => baslat(() => randevuGelmedi(id))} className="text-xs text-zinc-600 hover:underline disabled:opacity-50">Gelmedi</button>;
}

export function RandevuIptal({ id, ad }: { id: number; ad: string }) {
  return <NedenPenceresi baslik="Randevuyu iptal et" aciklama={`${ad} randevusu iptal edilecek. Müşteriye haber vermeyi unutmayın.`} eylem={randevuIptal.bind(null, id)} bitti="Randevu iptal edildi." />;
}

"use client";
import { useState } from "react";
import { BenzerMusteriler } from "@/components/BenzerMusteriler";
import { CariSecici, cariYeri, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { miktar as miktarYaz, tl } from "@/lib/bicim";
import { BIRIMLER } from "@/lib/dogrulama/urun";
import { sayi } from "@/lib/normalize";
import type { MusteriSiparisDurumu } from "./eylem";

export type FormTalebi = { id: number | null; urun: { id: number; kod: string; ad: string; birim: string; miktar: number; ayrilan?: number } | null; ad: string; birim: string; miktar: number; fiyat: number | null; not: string; verilen?: number };
export type MusteriSiparisFormVerisi = { cari: CariBulunan | null; tarih: string; sozTarihi: string; not: string; iz?: string; satirlar: FormTalebi[] };

type Satir = { anahtar: number; id: number | null; urun: FormTalebi["urun"]; yazi: string; birim: string; miktar: string; fiyat: string; not: string; verilen: number };
let sayac = 0;
const bos = (): Satir => ({ anahtar: ++sayac, id: null, urun: null, yazi: "", birim: "Adet", miktar: "1", fiyat: "", not: "", verilen: 0 });
const virgul = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 3, useGrouping: false });
const izgara = "md:grid-cols-[1fr_5rem_4.5rem_9rem_14rem_3.5rem]";

/** servis: parça servisteki araç için isteniyorsa; müşteri o kayıttan gelir ve değişmez */
export function MusteriSiparisFormu({ eylem, veri, bugun, servis, musteriSabit }: {
  eylem: (d: MusteriSiparisDurumu, f: FormData) => Promise<MusteriSiparisDurumu>; veri: MusteriSiparisFormVerisi; bugun: string;
  servis?: { id: number; no: string; arac: string; beklenebilir: boolean }; musteriSabit?: boolean;
}) {
  const [d, gonder, bekliyor] = useFormEylemi(eylem);
  const h = d?.hatalar ?? {};
  const [cari, setCari] = useState(veri.cari);
  const [secim, setSecim] = useState(0); // kayıtlı kart seçilince arama kutusu o kartla yeniden açılır
  const [yazi, setYazi] = useState("");
  const [telefon, setTelefon] = useState("");
  const [gizle, setGizle] = useState<object | null>(null);
  const [hizmet, setHizmet] = useState<string | null>(null);
  const [satirlar, setSatirlar] = useState<Satir[]>(() => (veri.satirlar.length ? veri.satirlar.map((x) => ({ ...bos(), id: x.id, urun: x.urun, yazi: x.urun ? `${x.urun.kod} · ${x.urun.ad}` : x.ad, birim: x.birim, miktar: virgul(x.miktar), fiyat: x.fiyat === null ? "" : virgul(x.fiyat), not: x.not, verilen: x.verilen ?? 0 })) : [bos()]));
  const benzer = d?.benzer && d.benzer !== gizle && !cari ? d.benzer : null;
  const guncelle = (a: number, x: Partial<Satir>) => setSatirlar((l) => l.map((y) => (y.anahtar === a ? { ...y, ...x } : y)));
  const sec = (x: Satir, u: UrunBulunan) => {
    if (u.tur === "HIZMET") return setHizmet(u.ad);
    setHizmet(null);
    guncelle(x.anahtar, { urun: u, yazi: `${u.kod} · ${u.ad}`, birim: u.birim, fiyat: u.satisFiyati ? virgul(u.satisFiyati) : "" });
  };
  const toplam = satirlar.reduce((t, x) => t + (sayi(x.miktar) ?? 0) * (sayi(x.fiyat) ?? 0), 0);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      {veri.iz && <input type="hidden" name="iz" value={veri.iz} />}
      {servis && <input type="hidden" name="servisId" value={servis.id} />}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Kart baslik="Müşteri">
          {musteriSabit && cari ? (
            <div className="text-sm"><input type="hidden" name="cariId" value={cari.id} /><p className="font-medium">{cari.unvan}</p><p className="text-zinc-500">{cariYeri(cari) || "Telefonu yazılmamış"}</p>{servis && <p className="mt-1 text-zinc-600">Servis {servis.no} · {servis.arac}</p>}</div>
          ) : (
            <div className="space-y-3">
              <CariSecici key={secim} etiket="Müşteri" ilk={cari} hata={h.musteri} onSec={setCari} onYazi={setYazi} odakla={!cari} placeholder="Ad, telefon, kimlik no. Kayıtlı değilse adını yazın" />
              <input type="hidden" name="yeniAd" value={cari ? "" : yazi} />
              {cari ? <p className="text-xs text-zinc-500">{cariYeri(cari) || "Telefonu yazılmamış"}</p> : (
                <Alan etiket="Kayıtlı değilse telefonu" hata={h.telefon}><Girdi name="yeniTelefon" inputMode="tel" value={telefon} onChange={(e) => setTelefon(e.target.value)} placeholder="5xx xxx xx xx" /></Alan>
              )}
              {benzer && <BenzerMusteriler b={benzer} onSec={(c) => { setGizle(benzer); setCari(c); setSecim((x) => x + 1); }} />}
            </div>
          )}
        </Kart>
        <Kart baslik="Sipariş">
          <div className="grid gap-3 md:grid-cols-2">
            <Alan etiket="Tarih" hata={h.tarih}><Girdi type="date" name="tarih" defaultValue={veri.tarih} max={bugun} /></Alan>
            <Alan etiket="Müşteriye söylenen gün (isteğe bağlı)" hata={h.sozTarihi}><Girdi type="date" name="sozTarihi" defaultValue={veri.sozTarihi} /></Alan>
            <Alan etiket="Not (sipariş fişinde basılır)" className="md:col-span-2"><Girdi name="not" defaultValue={veri.not} /></Alan>
          </div>
        </Kart>
      </div>
      <Kart baslik="İstenen parça ve ürünler" sag={toplam > 0 ? <span className="text-sm font-semibold">{tl(toplam)}</span> : undefined}>
        <div className="space-y-3">
          <div className={`hidden gap-2 text-xs text-zinc-500 md:grid ${izgara}`}><span>Ürün</span><span>Miktar</span><span>Birim</span><span>Söylenen fiyat</span><span>Satır notu</span><span /></div>
          {satirlar.map((x) => {
            const serbest = x.urun ? Math.max(0, x.urun.miktar - (x.urun.ayrilan ?? 0)) : 0;
            return (
              <div key={x.anahtar} className="rounded-md border border-zinc-100 p-2 md:border-0 md:p-0">
                <input type="hidden" name="m_id" value={x.id ?? ""} />
                <input type="hidden" name="m_urun" value={x.urun?.id ?? ""} />
                <input type="hidden" name="m_ad" value={x.urun ? "" : x.yazi} />
                <div className={`grid grid-cols-2 gap-2 ${izgara}`}>
                  <UrunSecici className="col-span-2 md:col-span-1" deger={x.yazi} secili={!!x.urun} placeholder="Ürün ara, barkod okut ya da adını yaz" onYazi={(s) => guncelle(x.anahtar, { yazi: s, urun: null })} onSec={(u) => sec(x, u)} />
                  <Girdi name="m_miktar" inputMode="decimal" value={x.miktar} onChange={(e) => guncelle(x.anahtar, { miktar: e.target.value })} aria-label="Miktar" />
                  {x.urun
                    ? <span className="self-center text-sm text-zinc-500"><input type="hidden" name="m_birim" value={x.birim} />{x.birim}</span>
                    : <Secim name="m_birim" value={x.birim} onChange={(e) => guncelle(x.anahtar, { birim: e.target.value })} aria-label="Birim" className="!px-1">{BIRIMLER.map((b) => <option key={b}>{b}</option>)}</Secim>}
                  <Girdi name="m_fiyat" inputMode="decimal" value={x.fiyat} onChange={(e) => guncelle(x.anahtar, { fiyat: e.target.value })} aria-label="Söylenen birim fiyat, vergiler dahil" placeholder="Söylenmedi" />
                  <Girdi name="m_not" value={x.not} onChange={(e) => guncelle(x.anahtar, { not: e.target.value })} aria-label="Satır notu" placeholder="Renk, ölçü, parça no..." />
                  <Buton type="button" tur="ikincil" onClick={() => setSatirlar((l) => l.filter((y) => y.anahtar !== x.anahtar))} disabled={satirlar.length === 1 || x.verilen > 0}>Sil</Buton>
                </div>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-500">
                  {x.urun && (serbest > 0 ? <span className="text-green-700">Stokta {miktarYaz(serbest)} {x.birim} boşta, kaydedince müşteriye ayrılır</span> : <span>Stokta boşta yok</span>)}
                  {x.verilen > 0 && <span className="text-green-700">{miktarYaz(x.verilen)} {x.birim} verildi</span>}
                  {!x.urun && x.yazi.trim() && <span className="text-amber-700">Stok kartı yok; mal gelince açılan karta kendiliğinden bağlanır.</span>}
                </p>
              </div>
            );
          })}
        </div>
        {hizmet && <p className="mt-2 text-xs text-amber-700">{hizmet} bir hizmet kartı; siparişe yalnız parça ve ürün yazılır.</p>}
        {h.satirlar && <p className="mt-2 text-xs text-red-600">{h.satirlar}</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Buton type="button" tur="ikincil" onClick={() => setSatirlar((l) => [...l, bos()])}>Satır ekle</Buton>
          <span className="text-xs text-zinc-500">Fiyatlar vergiler dahil. Kapora buradan değil, siparişin ekranındaki &quot;Kapora al&quot; ile alınır.</span>
        </div>
      </Kart>
      {servis?.beklenebilir && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="parcaBekle" defaultChecked /> Servis kaydının durumunu &quot;Parça bekleniyor&quot; yap</label>}
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : benzer ? "Farklı kişi, yeni kart aç ve kaydet" : veri.iz ? "Değişikliği kaydet" : "Siparişi kaydet"}</Buton></FormAlt>
    </form>
  );
}

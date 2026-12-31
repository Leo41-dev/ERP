"use client";
import { useState } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { depodaki } from "@/lib/depoHesap";
import { sayi } from "@/lib/normalize";
import { transferKaydet } from "./eylem";

type Satir = { anahtar: number; urun: UrunBulunan | null; yazi: string; miktar: string };
const bos = (): Satir => ({ anahtar: Date.now() + Math.random(), urun: null, yazi: "", miktar: "" });
const dolu = (u: UrunBulunan): Satir => ({ ...bos(), urun: u, yazi: `${u.kod} · ${u.ad}`, miktar: "1" });
const yaz = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 3, useGrouping: false });

export function TransferFormu({ depolar, kaynak, hedef, ilk, teslimEden }: { depolar: { id: number; ad: string }[]; kaynak: number; hedef: number; ilk: UrunBulunan | null; teslimEden: string }) {
  const [durum, gonder, bekliyor] = useFormEylemi(transferKaydet);
  const [kaynakId, setKaynak] = useState(kaynak);
  const [hedefId, setHedef] = useState(hedef);
  const [satirlar, setSatirlar] = useState<Satir[]>(() => (ilk ? [dolu(ilk), bos()] : [bos()]));
  const guncelle = (a: number, d: Partial<Satir>) => setSatirlar((l) => l.map((x) => (x.anahtar === a ? { ...x, ...d } : x)));
  // barkod okuyucuyla arka arkaya okutulabilir: aynı ürün yeniden okutulursa adedi artar, boş satır hep kalır
  const sec = (a: number, u: UrunBulunan) =>
    setSatirlar((l) => {
      const diger = l.find((x) => x.urun?.id === u.id && x.anahtar !== a);
      const y = diger
        ? l.map((x) => (x === diger ? { ...x, miktar: yaz((sayi(x.miktar) ?? 0) + 1) } : x.anahtar === a ? { ...bos(), anahtar: Date.now() + Math.random() } : x))
        : l.map((x) => (x.anahtar === a ? { ...dolu(u), anahtar: a } : x));
      return y.every((x) => x.urun) ? [...y, bos()] : y;
    });
  // iki depo aynı olamaz: biri diğerinin seçimine getirilirse yer değiştirirler
  const kaynakSec = (id: number) => { if (id === hedefId) setHedef(kaynakId); setKaynak(id); };
  const hedefSec = (id: number) => { if (id === kaynakId) setKaynak(hedefId); setHedef(id); };
  const secenekler = depolar.map((d) => <option key={d.id} value={d.id}>{d.ad}</option>);
  const kaynakAd = depolar.find((d) => d.id === kaynakId)?.ad;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={durum?.genel} />
      <Kart>
        <div className="grid gap-4 md:grid-cols-2">
          <Alan etiket="Malın çıkacağı depo"><Secim name="kaynakId" value={kaynakId} onChange={(e) => kaynakSec(Number(e.target.value))}>{secenekler}</Secim></Alan>
          <Alan etiket="Malın gireceği depo"><Secim name="hedefId" value={hedefId} onChange={(e) => hedefSec(Number(e.target.value))}>{secenekler}</Secim></Alan>
          <Alan etiket="Teslim eden"><Girdi name="teslimEden" defaultValue={teslimEden} /></Alan>
          <Alan etiket="Teslim alan"><Girdi name="teslimAlan" placeholder="Fişte imza yerinde yazar" /></Alan>
          <Alan etiket="Not" className="md:col-span-2"><Girdi name="not" /></Alan>
        </div>
      </Kart>
      <Kart baslik="Ürünler">
        <div className="space-y-2">
          {satirlar.map((x, i) => {
            const var_ = x.urun ? depodaki(x.urun, kaynakId) : 0;
            const az = !!x.urun && (sayi(x.miktar) ?? 0) > var_;
            return (
              <div key={x.anahtar}>
                <input type="hidden" name="s_urun" value={x.urun?.id ?? ""} />
                <div className="grid grid-cols-[1fr_7rem_4rem_auto] items-center gap-2">
                  <UrunSecici mod="hepsi" deger={x.yazi} secili={!!x.urun} depoId={kaynakId} autoFocus={!x.yazi && i === satirlar.length - 1} placeholder="Ürün ara ya da barkod okut" onYazi={(s) => guncelle(x.anahtar, { yazi: s, urun: null })} onSec={(u) => sec(x.anahtar, u)} />
                  <Girdi name="s_miktar" inputMode="decimal" value={x.miktar} onChange={(e) => guncelle(x.anahtar, { miktar: e.target.value })} aria-label="Miktar" placeholder="Miktar" />
                  <span className="text-sm text-zinc-500">{x.urun?.birim}</span>
                  <Buton type="button" tur="ikincil" disabled={satirlar.length === 1} onClick={() => setSatirlar((l) => l.filter((y) => y.anahtar !== x.anahtar))}>Sil</Buton>
                </div>
                {x.urun && <p className={`mt-0.5 text-xs ${az ? "text-red-600" : "text-zinc-500"}`}>{kaynakAd} deposunda {yaz(var_)} {x.urun.birim}{az ? " (yetersiz)" : ""}</p>}
              </div>
            );
          })}
        </div>
      </Kart>
      <FormAlt><Buton type="submit" disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Transferi kaydet"}</Buton></FormAlt>
    </form>
  );
}

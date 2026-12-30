"use client";
import { useEffect, useRef, useState } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { miktar as miktarYaz, tl, yuzde } from "@/lib/bicim";
import { BIRIMLER } from "@/lib/dogrulama/urun";
import { sayi } from "@/lib/normalize";
import { siparisToplami } from "@/lib/siparisHesap";
import { dahaUcuzu, gunYaz, kurAciklamasi, siparisFiyati, type TedarikciFiyati } from "@/lib/tedarikciHesap";
import type { SiparisDurumu } from "./eylem";
import { FiyatKarsilastirma } from "./FiyatKarsilastirma";

/** Forma dolu gelen satır: düzenleme, kopya ya da öneri. gelen: bu satırdan teslim alınmış miktar. */
export type FormSatiri = { id: number | null; urun: { id: number; kod: string; ad: string; birim: string; miktar: number } | null; ad: string; birim: string; miktar: number; fiyat: number | null; kdv: number; not: string; gelen?: number; bilgi?: string; elle?: boolean /* fiyat kayıtlı siparişten: firma değişince değişmez */ };
export type SiparisFormVerisi = { tedarikciId: number | null; tarih: string; beklenenTarih: string; not: string; surum?: string; satirlar: FormSatiri[] };

type Satir = { anahtar: number; id: number | null; urun: FormSatiri["urun"]; yazi: string; birim: string; miktar: string; fiyat: string; kdv: string; not: string; gelen: number; bilgi?: string; elle: boolean; sonAlis: number | null };
let sayac = 0;
const bos = (): Satir => ({ anahtar: ++sayac, id: null, urun: null, yazi: "", birim: "Adet", miktar: "", fiyat: "", kdv: "0.2", not: "", gelen: 0, elle: false, sonAlis: null });
const fiyatYaz = (n: number | null) => (n ? virgul(n) : "");
const virgul = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 4, useGrouping: false });

export function SiparisFormu({ eylem, veri, tedarikciler, kdvOranlari, bugun, fiyatli, fiyatlar: ilkFiyatlar = {} }: {
  eylem: (d: SiparisDurumu, f: FormData) => Promise<SiparisDurumu>; veri: SiparisFormVerisi; tedarikciler: { id: number; unvan: string }[]; kdvOranlari: string[]; bugun: string; fiyatli: boolean;
  fiyatlar?: Record<number, TedarikciFiyati[]>; // ürün → tedarikçi fiyatları; yalnız maliyeti görene verilir
}) {
  const [durum, gonder, bekliyor] = useFormEylemi(eylem);
  const [tedarikciId, setTedarikciId] = useState(veri.tedarikciId ? String(veri.tedarikciId) : "");
  const [satirlar, setSatirlar] = useState<Satir[]>(() => veri.satirlar.length
    ? veri.satirlar.map((x) => ({ ...bos(), id: x.id, urun: x.urun, yazi: x.urun ? `${x.urun.kod} · ${x.urun.ad}` : x.ad, birim: x.birim, miktar: virgul(x.miktar), fiyat: x.fiyat === null ? "" : virgul(x.fiyat), kdv: String(x.kdv), not: x.not, gelen: x.gelen ?? 0, bilgi: x.bilgi, elle: !!x.elle && x.fiyat !== null }))
    : [bos()]);
  const [fiyatlar, setFiyatlar] = useState(ilkFiyatlar);
  const [hizmet, setHizmet] = useState<string | null>(null);
  const h = durum?.hatalar ?? {};
  const guncelle = (a: number, d: Partial<Satir>) => setSatirlar((l) => l.map((x) => (x.anahtar === a ? { ...x, ...d } : x)));
  const sec = (x: Satir, u: UrunBulunan) => {
    if (u.tur === "HIZMET") return setHizmet(u.ad);
    setHizmet(null);
    const sonAlis = u.sonAlis || null;
    guncelle(x.anahtar, { urun: u, yazi: `${u.kod} · ${u.ad}`, birim: u.birim, kdv: String(u.kdvOrani), sonAlis, elle: false, bilgi: undefined, fiyat: fiyatYaz(siparisFiyati(fiyatlar[u.id], Number(tedarikciId) || null, sonAlis)) });
    if (fiyatli && !fiyatlar[u.id]) void fiyatGetir(u.id);
  };
  // yanıt gelene kadar firma değişmiş olabilir: fiyat, o anda seçili firmaya göre yazılır
  const seciliFirma = useRef(tedarikciId);
  useEffect(() => { seciliFirma.current = tedarikciId; }, [tedarikciId]);
  const fiyatGetir = async (id: number) => {
    const r = await fetch(`/stok/siparis/fiyat?u=${id}`).catch(() => null);
    if (!r?.ok) return;
    const l: TedarikciFiyati[] = await r.json();
    setFiyatlar((m) => ({ ...m, [id]: l }));
    setSatirlar((s) => s.map((x) => (x.urun?.id === id && !x.elle ? { ...x, fiyat: fiyatYaz(siparisFiyati(l, Number(seciliFirma.current) || null, x.sonAlis)) } : x)));
  };
  /** Firma değişince elle yazılmamış fiyatlar o firmanınkiyle değişir */
  const firmaSec = (id: string) => {
    setTedarikciId(id);
    if (Number(id) && fiyatli) setSatirlar((l) => l.map((x) => (x.urun && !x.elle && fiyatlar[x.urun.id] ? { ...x, fiyat: fiyatYaz(siparisFiyati(fiyatlar[x.urun.id], Number(id), x.sonAlis)) } : x)));
  };
  const toplam = siparisToplami(satirlar.map((x) => ({ miktar: sayi(x.miktar) ?? 0, birimFiyat: sayi(x.fiyat), kdvOrani: Number(x.kdv) })));
  const izgara = fiyatli ? "md:grid-cols-[1fr_6rem_4.5rem_8rem_5.5rem_7rem_12rem_auto]" : "md:grid-cols-[1fr_6rem_4.5rem_16rem_auto]";

  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={durum?.genel} />
      {veri.surum && <input type="hidden" name="surum" value={veri.surum} />}
      <Kart>
        <div className="grid gap-4 md:grid-cols-4">
          {tedarikciId === "yeni" ? (
            <>
              <Alan etiket="Yeni tedarikçi ünvanı" hata={h.tedarikci}><Girdi name="tedarikciUnvan" className="uppercase" autoFocus /></Alan>
              <div className="flex items-end gap-2">
                <Alan etiket="VKN / TCKN" className="flex-1"><Girdi name="tedarikciVkn" inputMode="numeric" /></Alan>
                <Buton type="button" tur="ikincil" onClick={() => setTedarikciId("")}>Listeden seç</Buton>
              </div>
            </>
          ) : (
            <div className="flex items-end gap-2 md:col-span-2">
              <Alan etiket="Tedarikçi" hata={h.tedarikci} className="flex-1">
                <Secim name="tedarikciId" value={tedarikciId} onChange={(e) => firmaSec(e.target.value)}>
                  <option value="">Seçin</option>
                  {tedarikciler.map((t) => <option key={t.id} value={t.id}>{t.unvan}</option>)}
                </Secim>
              </Alan>
              <Buton type="button" tur="ikincil" onClick={() => setTedarikciId("yeni")}>Yeni tedarikçi</Buton>
            </div>
          )}
          <Alan etiket="Sipariş tarihi" hata={h.tarih}><Girdi type="date" name="tarih" defaultValue={veri.tarih} max={bugun} /></Alan>
          <Alan etiket="Beklenen teslim (isteğe bağlı)" hata={h.beklenenTarih}><Girdi type="date" name="beklenenTarih" defaultValue={veri.beklenenTarih} /></Alan>
          <Alan etiket="Tedarikçiye not (siparişte basılır)" className="md:col-span-4"><Girdi name="not" defaultValue={veri.not} /></Alan>
        </div>
      </Kart>

      <Kart baslik="Ürünler" sag={fiyatli && toplam.genel > 0 ? <span className="text-sm font-semibold">{tl(toplam.genel)}</span> : undefined}>
        <div className="space-y-3">
          <div className={`hidden gap-2 text-xs text-zinc-500 md:grid ${izgara}`}>
            <span>Ürün</span><span>Miktar</span><span>Birim</span>{fiyatli && <><span>Fiyat (KDV hariç)</span><span>KDV</span><span className="text-right">Tutar</span></>}<span>Satır notu</span><span />
          </div>
          {satirlar.map((x, i) => {
            const f = x.urun ? fiyatlar[x.urun.id] : undefined, firma = Number(tedarikciId) || null;
            const buFirma = f?.find((y) => y.tedarikciId === firma), ucuz = firma ? dahaUcuzu(f, firma, sayi(x.fiyat)) : null;
            const tutar = (sayi(x.miktar) ?? 0) * (sayi(x.fiyat) ?? 0);
            return (
              <div key={x.anahtar} className="rounded-md border border-zinc-100 p-2 md:border-0 md:p-0">
                <input type="hidden" name="s_id" value={x.id ?? ""} />
                <input type="hidden" name="s_urun" value={x.urun?.id ?? ""} />
                <input type="hidden" name="s_ad" value={x.urun ? "" : x.yazi} />
                {!fiyatli && <input type="hidden" name="s_kdv" value={x.kdv} />}
                <div className={`grid grid-cols-2 gap-2 ${izgara}`}>
                  <UrunSecici mod="yeni" className="col-span-2 md:col-span-1" deger={x.yazi} secili={!!x.urun} autoFocus={!x.yazi && i === satirlar.length - 1} placeholder="Ürün ara ya da barkod okut" onYazi={(s) => guncelle(x.anahtar, { yazi: s, urun: null })} onSec={(u) => sec(x, u)} />
                  <Girdi name="s_miktar" inputMode="decimal" value={x.miktar} onChange={(e) => guncelle(x.anahtar, { miktar: e.target.value })} aria-label="Miktar" />
                  {x.urun
                    ? <span className="self-center text-sm text-zinc-500"><input type="hidden" name="s_birim" value={x.birim} />{x.birim}</span>
                    : <Secim name="s_birim" value={x.birim} onChange={(e) => guncelle(x.anahtar, { birim: e.target.value })} aria-label="Birim" className="!px-1">{BIRIMLER.map((b) => <option key={b}>{b}</option>)}</Secim>}
                  {fiyatli && (
                    <>
                      <Girdi name="s_fiyat" inputMode="decimal" value={x.fiyat} onChange={(e) => guncelle(x.anahtar, { fiyat: e.target.value, elle: e.target.value.trim() !== "" })} aria-label="Birim fiyat" placeholder="Bilinmiyor" />
                      <Secim name="s_kdv" value={x.kdv} onChange={(e) => guncelle(x.anahtar, { kdv: e.target.value })} aria-label="KDV">
                        {(kdvOranlari.includes(x.kdv) ? kdvOranlari : [...kdvOranlari, x.kdv]).map((o) => <option key={o} value={o}>{yuzde(Number(o))}</option>)}
                      </Secim>
                      <span className="self-center text-right text-sm tabular-nums">{tutar ? tl(tutar) : "-"}</span>
                    </>
                  )}
                  <Girdi name="s_not" value={x.not} onChange={(e) => guncelle(x.anahtar, { not: e.target.value })} aria-label="Satır notu" placeholder="Renk, beden..." />
                  <Buton type="button" tur="ikincil" onClick={() => setSatirlar((l) => l.filter((y) => y.anahtar !== x.anahtar))} disabled={satirlar.length === 1 || x.gelen > 0}>Sil</Buton>
                </div>
                <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-zinc-500">
                  {x.bilgi ? <span>{x.bilgi}</span> : x.urun && <span>Stokta {miktarYaz(x.urun.miktar)} {x.birim}</span>}
                  {!x.elle && buFirma?.fiyat != null && <span>{kurAciklamasi(buFirma) || `Bu firmanın ${gunYaz(buFirma.gun!)} fiyatı`}</span>}
                  {ucuz && <span className="text-amber-700">{ucuz.unvan} daha ucuz: {tl(ucuz.tl)}</span>}
                  {x.gelen > 0 && <span className="text-green-700">{miktarYaz(x.gelen)} {x.birim} geldi</span>}
                  {!x.urun && x.yazi.trim() && <span className="text-amber-700">Stok kartı yok. Listeden seçmezseniz mal gelince yeni kart açılır.</span>}
                </p>
              </div>
            );
          })}
        </div>
        {hizmet && <p className="mt-2 text-xs text-amber-700">{hizmet} bir hizmet kartı; siparişe yalnız stoğa girecek ürün yazılır.</p>}
        {h.satirlar && <p className="mt-2 text-xs text-red-600">{h.satirlar}</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Buton type="button" tur="ikincil" onClick={() => setSatirlar((l) => [...l, bos()])}>Satır ekle</Buton>
          {fiyatli && <span className="text-xs text-zinc-500">KDV hariç {tl(toplam.ara)} · KDV {tl(toplam.kdv)}</span>}
        </div>
      </Kart>
      {fiyatli && (
        <FiyatKarsilastirma
          satirlar={satirlar.flatMap((x) => (x.urun && fiyatlar[x.urun.id]?.length ? [{ anahtar: x.anahtar, urun: x.urun, miktar: sayi(x.miktar) ?? 0, birim: x.birim, fiyatlar: fiyatlar[x.urun.id] }] : []))}
          urunSayisi={satirlar.filter((x) => x.urun || x.yazi.trim()).length} secili={Number(tedarikciId) || null} secilebilir={tedarikciler.map((t) => t.id)} sec={(id) => firmaSec(String(id))}
        />
      )}
      <FormAlt><Buton type="submit" disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Siparişi kaydet"}</Buton></FormAlt>
    </form>
  );
}

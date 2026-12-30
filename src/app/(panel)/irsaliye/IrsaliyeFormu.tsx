"use client";
import { useRef, useState } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { DepoAlani } from "@/components/DepoAlani";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { miktar as miktarYaz } from "@/lib/bicim";
import type { DepoSecimi } from "@/lib/depo";
import { depodaki } from "@/lib/depoHesap";
import { BIRIMLER } from "@/lib/dogrulama/urun";
import { IRSALIYE_TUR_AD } from "@/lib/irsaliyeHesap";
import { cariAdresi, type IrsaliyeDurumu } from "./eylem";

export type SevkAlanlari = Partial<Record<"matbuNo" | "duzenleme" | "sevk" | "cikisAdresi" | "teslimAdresi" | "teslimIl" | "teslimIlce" | "teslimPosta" | "plaka" | "soforAd" | "soforTckn" | "tasiyiciUnvan" | "tasiyiciVkn" | "not", string>>;
/** Satıştan ya da alış iadesinden gelen satır; kalan: bu sevke yazılabilecek en çok miktar */
export type HazirSatir = { kalemId: number | null; aciklama: string; birim: string; toplam: number; giden: number; kalan: number };
type Arac = { id: number; sase: string; ad: string };
type Satir = { anahtar: number; urun: UrunBulunan | null; yazi: string; birim: string; miktar: string };

let sayac = 0;
const bos = (): Satir => ({ anahtar: ++sayac, urun: null, yazi: "", birim: "Adet", miktar: "1" });
const virgul = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 3, useGrouping: false });
const TURLER = ["SATIS", "NAKIL", "DIGER"] as const;
const TUR_NOT = {
  SATIS: "Faturası sonra kesilecek satış. Mal stoktan şimdi düşer; irsaliyeyi satışa çevirince ikinci kez düşmez. Fatura, teslimden sonra en geç 7 gün içinde kesilmelidir.",
  NAKIL: "Kendi işyerleriniz arasında taşınan mal. Stok ve cari değişmez.",
  DIGER: "Satış olmayan gönderi. Stok ve cari değişmez.",
};

/** mod: "yeni" tek başına, "hazir" satış ya da alış iadesinden, "duzelt" yalnız sevk bilgileri */
export function IrsaliyeFormu({ eylem, mod, alanlar, hazir = [], araclar = [], kilitliMiktar = false, gecmisGirer, depolar = null, cari = null }: {
  cari?: CariBulunan | null;
  depolar?: DepoSecimi | null;  eylem: (d: IrsaliyeDurumu, f: FormData) => Promise<IrsaliyeDurumu>; mod: "yeni" | "hazir" | "duzelt"; alanlar: SevkAlanlari; hazir?: HazirSatir[]; araclar?: Arac[]; kilitliMiktar?: boolean; gecmisGirer: boolean;
}) {
  const [durum, gonder, bekliyor] = useFormEylemi(eylem);
  const h = durum?.hatalar ?? {};
  const [tur, setTur] = useState<(typeof TURLER)[number]>("SATIS");
  const [depoId, setDepoId] = useState(depolar?.secili);
  const [satirlar, setSatirlar] = useState<Satir[]>(() => [bos()]);
  const [hizmet, setHizmet] = useState<string | null>(null);
  const [adres, setAdres] = useState({ teslimAdresi: alanlar.teslimAdresi ?? "", teslimIl: alanlar.teslimIl ?? "", teslimIlce: alanlar.teslimIlce ?? "" });
  const istek = useRef(0);
  const guncelle = (a: number, d: Partial<Satir>) => setSatirlar((l) => l.map((x) => (x.anahtar === a ? { ...x, ...d } : x)));
  const cariSec = async (c: CariBulunan | null) => {
    const no = ++istek.current;
    const a = c && (await cariAdresi(c.id));
    if (a && no === istek.current) setAdres({ teslimAdresi: a.adres, teslimIl: a.il, teslimIlce: a.ilce });
  };
  const aracAra = (q: string): UrunBulunan[] => {
    const p = q.toLocaleUpperCase("tr-TR").split(/\s+/);
    return araclar.filter((a) => p.every((w) => `${a.ad} ${a.sase}`.toLocaleUpperCase("tr-TR").includes(w)) && !satirlar.some((s) => s.urun?.tur === "ARAC" && s.urun.id === a.id)).slice(0, 8)
      .map((a) => ({ id: a.id, kod: a.sase, ad: a.ad, birim: "Adet", tur: "ARAC", miktar: 1, satisFiyati: null, kdvOrani: 0, otvOrani: 0, barkod: a.sase }));
  };
  const sec = (x: Satir, u: UrunBulunan) => {
    if (u.tur === "HIZMET") return setHizmet(u.ad);
    setHizmet(null);
    guncelle(x.anahtar, { urun: u, yazi: `${u.kod} · ${u.ad}`, birim: u.birim, ...(u.tur === "ARAC" ? { miktar: "1" } : {}) });
  };
  const adresAlani = (ad: keyof typeof adres, etiket: string, sinif = "") => <Alan etiket={etiket} hata={h[ad]} className={sinif}><Girdi name={ad} className="uppercase" value={adres[ad]} onChange={(e) => setAdres((a) => ({ ...a, [ad]: e.target.value }))} /></Alan>;
  const alan = (ad: keyof SevkAlanlari, etiket: string, ek: React.ComponentProps<"input"> = {}, sinif = "") => <Alan etiket={etiket} hata={h[ad]} className={sinif}><Girdi {...ek} name={ad} defaultValue={alanlar[ad]} /></Alan>;

  return (
    <form onSubmit={sifirlamadan(gonder)} onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }} className="space-y-4">
      <HataKutusu mesaj={durum?.genel} />
      {durum?.eksiUyari && <p className="whitespace-pre-line rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{durum.eksiUyari}</p>}
      {durum?.eksiOnay && <input type="hidden" name="eksiOnay" value="1" />}

      {mod === "yeni" && (
        <Kart>
          <div className="grid gap-4 md:grid-cols-2">
            <Alan etiket="Ne için gönderiliyor" hata={h.tur}>
              <Secim name="tur" value={tur} onChange={(e) => setTur(e.target.value as typeof tur)}>{TURLER.map((t) => <option key={t} value={t}>{IRSALIYE_TUR_AD[t]}</option>)}</Secim>
            </Alan>
            {tur !== "NAKIL" && <CariSecici etiket="Kime" ilk={cari} hata={h.cariId} onSec={cariSec} />}
            {tur === "SATIS" && <DepoAlani secim={depolar} etiket="Malın çıkacağı depo" deger={depoId} onDegis={setDepoId} hata={h.depo} />}
          </div>
          <p className="mt-2 text-xs text-zinc-500">{TUR_NOT[tur]}</p>
        </Kart>
      )}

      {mod !== "duzelt" && (
        <Kart baslik="Gönderilen mal">
          {mod === "hazir" ? (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-zinc-500"><tr><th className="pb-2 font-medium">Mal</th><th className="pb-2 pr-4 text-right font-medium">Toplam</th><th className="pb-2 pr-4 text-right font-medium">Önce giden</th><th className="w-40 pb-2 font-medium">Bu sevkte</th></tr></thead>
              <tbody className="divide-y divide-zinc-100">
                {hazir.map((x, i) => (
                  <tr key={x.kalemId ?? i} className={x.kalan ? "" : "text-zinc-400"}>
                    <td className="py-2 pr-3">{x.aciklama}</td>
                    <td className="pr-4 text-right tabular-nums">{miktarYaz(x.toplam)}</td>
                    <td className="pr-4 text-right tabular-nums">{x.giden ? miktarYaz(x.giden) : "-"}</td>
                    <td className="py-1">
                      {kilitliMiktar ? `${miktarYaz(x.kalan)} ${x.birim}` : (
                        <span className="flex items-center gap-2"><input type="hidden" name="s_kalem" value={x.kalemId ?? ""} /><Girdi name="s_miktar" inputMode="decimal" defaultValue={x.kalan ? virgul(x.kalan) : ""} readOnly={!x.kalan} aria-label={`${x.aciklama} miktarı`} />{x.birim}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="space-y-2">
              {satirlar.map((x, i) => {
                const arac = x.urun?.tur === "ARAC";
                return (
                  <div key={x.anahtar} className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_7rem_7rem_auto]">
                    <input type="hidden" name="s_urun" value={x.urun && !arac ? x.urun.id : ""} />
                    <input type="hidden" name="s_arac" value={arac ? x.urun!.id : ""} />
                    <input type="hidden" name="s_ad" value={x.urun ? "" : x.yazi} />
                    <UrunSecici mod="hepsi" className="col-span-2 md:col-span-1" deger={x.yazi} secili={!!x.urun} yerelAra={aracAra} depoId={tur === "SATIS" ? depoId : undefined} placeholder="Ürün ya da araç şasesi ara, barkod okut" autoFocus={i > 0 && i === satirlar.length - 1} onYazi={(s) => guncelle(x.anahtar, { yazi: s, urun: null })} onSec={(u) => sec(x, u)} />
                    <Girdi name="s_miktar" inputMode="decimal" value={x.miktar} readOnly={arac} onChange={(e) => guncelle(x.anahtar, { miktar: e.target.value })} aria-label="Miktar" />
                    {x.urun ? <span className="self-center text-sm text-zinc-500"><input type="hidden" name="s_birim" value={x.birim} />{x.birim}{!arac && ` · ${tur === "SATIS" && depolar ? "depoda" : "stokta"} ${miktarYaz(depodaki(x.urun, tur === "SATIS" ? depoId : null))}`}</span> : <Secim name="s_birim" value={x.birim} onChange={(e) => guncelle(x.anahtar, { birim: e.target.value })} aria-label="Birim">{BIRIMLER.map((b) => <option key={b}>{b}</option>)}</Secim>}
                    <Buton type="button" tur="ikincil" disabled={satirlar.length === 1} onClick={() => setSatirlar((l) => l.filter((y) => y.anahtar !== x.anahtar))}>Sil</Buton>
                    {!x.urun && x.yazi.trim() && tur === "SATIS" && <p className="col-span-2 text-xs text-amber-700 md:col-span-4">Listeden seçilmedi: irsaliyeye yazılır, stoktan düşmez.</p>}
                  </div>
                );
              })}
              <Buton type="button" tur="ikincil" onClick={() => setSatirlar((l) => [...l, bos()])}>Satır ekle</Buton>
            </div>
          )}
          {hizmet && <p className="mt-2 text-xs text-amber-700">{hizmet} bir hizmet kartı; irsaliyeye yalnız taşınan mal yazılır.</p>}
          {h.satirlar && <p className="mt-2 text-xs text-red-600">{h.satirlar}</p>}
        </Kart>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Kart baslik="Nereye, ne zaman">
          <div className="grid gap-3 md:grid-cols-2">
            {mod !== "duzelt" && gecmisGirer && alan("duzenleme", "Düzenleme zamanı (boşsa şimdi)", { type: "datetime-local" })}
            {alan("sevk", mod === "duzelt" ? "Fiili sevk zamanı" : "Fiili sevk zamanı (boşsa şimdi)", { type: "datetime-local" })}
            {adresAlani("teslimAdresi", "Teslim adresi", "md:col-span-2")}
            {adresAlani("teslimIl", "İl")}
            {adresAlani("teslimIlce", "İlçe")}
            {alan("teslimPosta", "Posta kodu (e-irsaliyede zorunlu)", { inputMode: "numeric", maxLength: 5 })}
            {alan("cikisAdresi", "Çıkış adresi (boşsa firma adresi)", { className: "uppercase" })}
          </div>
        </Kart>
        <Kart baslik="Kim taşıyor">
          <div className="grid gap-3 md:grid-cols-2">
            {alan("plaka", "Plaka", { className: "uppercase" })}
            {alan("matbuNo", "Matbu irsaliye no (varsa)", { className: "uppercase" })}
            {alan("soforAd", "Şoför adı soyadı", { className: "uppercase" })}
            {alan("soforTckn", "Şoför TCKN", { inputMode: "numeric", maxLength: 11 })}
            {alan("tasiyiciUnvan", "Kargo / nakliye firması", { className: "uppercase" })}
            {alan("tasiyiciVkn", "Taşıyıcı VKN", { inputMode: "numeric", maxLength: 11 })}
            <Alan etiket="Not (irsaliyede basılır)" className="md:col-span-2"><MetinAlani name="not" rows={2} defaultValue={alanlar.not} /></Alan>
          </div>
          <p className="mt-2 text-xs text-zinc-500">Kendi aracınızla gidiyorsa plaka ve şoför, kargoyla gidiyorsa taşıyıcı firma yazılır. E-irsaliyede ikisinden biri eksiksiz olmalıdır.</p>
        </Kart>
      </div>
      <FormAlt><Buton type="submit" disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : mod === "duzelt" ? "Kaydet" : "İrsaliyeyi kaydet"}</Buton></FormAlt>
    </form>
  );
}

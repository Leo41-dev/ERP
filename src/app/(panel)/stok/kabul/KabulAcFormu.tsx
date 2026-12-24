"use client";
import { useEffect, useState, useTransition } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { gelenFaturaDosyasi } from "@/lib/efatura/tarayici";
import { xmlOku } from "../giris/eylem";
import { kabulAc } from "./eylem";

type Satir = { anahtar: number; urun: UrunBulunan | null; yazi: string; belgeAdi: string; birim: string; barkod: string; esleme: string; miktar: string; fiyat: string; kdv: string };
const bos = (): Satir => ({ anahtar: Date.now() + Math.random(), urun: null, yazi: "", belgeAdi: "", birim: "Adet", barkod: "", esleme: "", miktar: "", fiyat: "", kdv: "" });
const virgul = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 4, useGrouping: false });

export function KabulAcFormu({ tedarikciler, bugun, efatura }: { tedarikciler: { id: number; unvan: string }[]; bugun: string; efatura?: string }) {
  const [durum, gonder, bekliyor] = useFormEylemi(kabulAc);
  const [okunuyor, baslat] = useTransition();
  const [xmlHata, setXmlHata] = useState<string | null>(null);
  const [uyarilar, setUyarilar] = useState<string[]>([]);
  const [tedarikciId, setTedarikciId] = useState("");
  const [yeniTed, setYeniTed] = useState({ unvan: "", vkn: "" });
  const [belge, setBelge] = useState({ kaynak: "ELLE", no: "", tarih: "" });
  const [irsaliye, setIrsaliye] = useState("");
  const [satirlar, setSatirlar] = useState<Satir[]>([]);
  const h = durum?.hatalar ?? {};
  const guncelle = (a: number, d: Partial<Satir>) => setSatirlar((l) => l.map((x) => (x.anahtar === a ? { ...x, ...d } : x)));

  const xmlYukle = (kaynak: File | string) =>
    baslat(async () => {
      setXmlHata(null);
      let f: File;
      try {
        f = typeof kaynak === "string" ? await gelenFaturaDosyasi(kaynak) : kaynak;
      } catch (e) {
        return setXmlHata((e as Error).message);
      }
      const fd = new FormData();
      fd.set("dosya", f);
      const r = await xmlOku(fd);
      if ("hata" in r) return setXmlHata(r.hata);
      setUyarilar(r.uyarilar);
      if (r.tur === "FATURA") setBelge({ kaynak: "E_FATURA", no: r.faturaNo, tarih: r.tarih });
      else { setBelge({ kaynak: "E_IRSALIYE", no: "", tarih: "" }); setIrsaliye(r.faturaNo); }
      if (r.tedarikci.id) setTedarikciId(String(r.tedarikci.id));
      else { setTedarikciId("yeni"); setYeniTed({ unvan: r.tedarikci.unvan, vkn: r.tedarikci.vkn }); }
      setSatirlar(r.satirlar.map((x) => ({
        ...bos(), urun: x.urun, yazi: x.urun ? `${x.urun.kod} · ${x.urun.ad}` : x.ad, belgeAdi: x.ad, birim: x.birim, barkod: x.barkod, esleme: x.anahtar, miktar: virgul(x.miktar),
        fiyat: r.tur === "FATURA" ? virgul(x.birimFiyat) : "", kdv: x.kdvOrani === null ? "" : String(x.kdvOrani),
      })));
    });

  useEffect(() => {
    if (efatura) xmlYukle(efatura);
  }, [efatura]);

  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={durum?.genel} />
      <input type="hidden" name="kaynak" value={belge.kaynak} />
      <input type="hidden" name="faturaNo" value={belge.no} />
      <input type="hidden" name="faturaTarihi" value={belge.tarih} />
      <div className="grid items-start gap-4 xl:grid-cols-[1fr_2fr]">
        <Kart baslik="E-fatura ya da e-irsaliye ile doldur (isteğe bağlı)">
          <input type="file" accept=".xml,text/xml" aria-label="XML dosyası" onChange={(e) => e.target.files?.[0] && xmlYukle(e.target.files[0])} className="text-sm" disabled={okunuyor} />
          {okunuyor && <span className="text-sm text-zinc-500">Okunuyor...</span>}
          <p className="mt-2 text-xs text-zinc-500">Belgedeki ürünler beklenen liste olur; saydıkça eksik ve fazla görünür. Belge yoksa listeyi boş bırakıp doğrudan sayabilirsiniz.</p>
          {belge.kaynak === "E_FATURA" && <p className="mt-2 text-sm text-blue-800">Fatura {belge.no} yüklendi. Kabul tamamlanırken tedarikçi carisine de işlenebilir.</p>}
          <HataKutusu mesaj={xmlHata} />
          {uyarilar.length > 0 && <ul className="mt-2 list-disc space-y-0.5 rounded-md bg-amber-50 py-2 pl-7 pr-3 text-sm text-amber-800">{uyarilar.map((u) => <li key={u}>{u}</li>)}</ul>}
        </Kart>
        <Kart baslik="Teslimat">
          <div className="grid gap-4 md:grid-cols-4">
            {tedarikciId === "yeni" ? (
              <>
                <Alan etiket="Yeni tedarikçi ünvanı" hata={h.tedarikci} className="md:col-span-2"><Girdi name="tedarikciUnvan" value={yeniTed.unvan} onChange={(e) => setYeniTed({ ...yeniTed, unvan: e.target.value })} className="uppercase" /></Alan>
                <Alan etiket="VKN / TCKN"><Girdi name="tedarikciVkn" value={yeniTed.vkn} onChange={(e) => setYeniTed({ ...yeniTed, vkn: e.target.value })} inputMode="numeric" /></Alan>
                <Buton type="button" tur="ikincil" className="self-end" onClick={() => setTedarikciId("")}>Listeden seç</Buton>
              </>
            ) : (
              <>
                <Alan etiket="Tedarikçi" hata={h.tedarikci} className="md:col-span-3">
                  <Secim name="tedarikciId" value={tedarikciId} onChange={(e) => setTedarikciId(e.target.value)}>
                    <option value="">Seçin</option>
                    {tedarikciler.map((t) => <option key={t.id} value={t.id}>{t.unvan}</option>)}
                  </Secim>
                </Alan>
                <Buton type="button" tur="ikincil" className="self-end" onClick={() => setTedarikciId("yeni")}>Yeni tedarikçi</Buton>
              </>
            )}
            <Alan etiket="Geliş tarihi" hata={h.tarih}><Girdi type="date" name="tarih" defaultValue={bugun} max={bugun} /></Alan>
            <Alan etiket="İrsaliye no"><Girdi name="irsaliyeNo" value={irsaliye} onChange={(e) => setIrsaliye(e.target.value)} className="uppercase" /></Alan>
            <Alan etiket="Teslim eden (kargo, sürücü, plaka)" className="md:col-span-2"><Girdi name="teslimEden" /></Alan>
            <Alan etiket="Not" className="md:col-span-4"><Girdi name="not" /></Alan>
          </div>
          {belge.kaynak !== "E_FATURA" && <label className="mt-3 flex items-center gap-2 text-sm text-zinc-700"><input type="checkbox" name="bedelsiz" /> Bedelsiz geldi (garanti parçası, numune): fatura beklenmez, maliyeti 0 sayılır</label>}
        </Kart>
      </div>

      <Kart baslik="Beklenen ürünler (isteğe bağlı)" sag={<span className="text-xs text-zinc-500">{satirlar.length ? `${satirlar.length} satır` : "Liste yok, gelen ne varsa sayılacak"}</span>}>
        <div className="space-y-2">
          {satirlar.map((x) => (
            <div key={x.anahtar}>
              {([["s_urun", x.urun?.id ?? ""], ["s_ad", x.urun ? "" : x.yazi], ["s_belgeAdi", x.belgeAdi], ["s_tur", "YEDEK_PARCA"], ["s_birim", x.urun?.birim ?? x.birim], ["s_barkod", x.barkod], ["s_anahtar", x.esleme], ["s_fiyat", x.fiyat], ["s_kdv", x.kdv]] as const).map(([ad, d]) => <input key={ad} type="hidden" name={ad} value={d} />)}
              <div className="grid grid-cols-[1fr_7rem_4rem_auto] items-center gap-2">
                <UrunSecici deger={x.yazi} secili={!!x.urun} autoFocus={!x.yazi} placeholder="Ürün ara ya da barkod okut" onYazi={(s) => guncelle(x.anahtar, { yazi: s, urun: null })} onSec={(u) => guncelle(x.anahtar, { urun: u, yazi: `${u.kod} · ${u.ad}` })} />
                <Girdi name="s_miktar" inputMode="decimal" value={x.miktar} onChange={(e) => guncelle(x.anahtar, { miktar: e.target.value })} aria-label="Beklenen miktar" placeholder="Miktar" />
                <span className="text-sm text-zinc-500">{x.urun?.birim ?? x.birim}</span>
                <Buton type="button" tur="ikincil" onClick={() => setSatirlar((l) => l.filter((y) => y.anahtar !== x.anahtar))}>Sil</Buton>
              </div>
              {!x.urun && x.yazi.trim() && <p className="mt-0.5 text-xs text-amber-700">Stok kartı yok. Listeden seçmezseniz mal gelince yeni kart açılır.</p>}
              {x.urun && x.belgeAdi && x.belgeAdi !== x.urun.ad && <p className="mt-0.5 text-xs text-zinc-500">Belgede: {x.belgeAdi}</p>}
            </div>
          ))}
        </div>
        {h.satirlar && <p className="mt-2 text-xs text-red-600">{h.satirlar}</p>}
        <Buton type="button" tur="ikincil" className={satirlar.length ? "mt-3" : ""} onClick={() => setSatirlar((l) => [...l, bos()])}>Satır ekle</Buton>
      </Kart>
      <FormAlt><Buton type="submit" disabled={bekliyor || okunuyor}>{bekliyor ? "Açılıyor..." : "Kabulü aç ve saymaya başla"}</Buton></FormAlt>
    </form>
  );
}

"use client";
import { DosyaSec } from "@/components/DosyaSec";
import { useEffect, useState, useTransition } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { gelenFaturaDosyasi } from "@/lib/efatura/tarayici";
import { DepoAlani } from "@/components/DepoAlani";
import type { DepoSecimi } from "@/lib/depo";
import type { KabulSiparisi } from "@/lib/siparis";
import { xmlOku } from "../giris/eylem";
import { kabulAc } from "./eylem";

type Satir = { anahtar: number; urun: UrunBulunan | null; yazi: string; belgeAdi: string; birim: string; barkod: string; esleme: string; miktar: string; fiyat: string; kdv: string; siparis: string };
const bos = (): Satir => ({ anahtar: Date.now() + Math.random(), urun: null, yazi: "", belgeAdi: "", birim: "Adet", barkod: "", esleme: "", miktar: "", fiyat: "", kdv: "", siparis: "" });
const virgul = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 4, useGrouping: false });

const siparistenSatir = (x: KabulSiparisi["satirlar"][number]): Satir => ({
  ...bos(), siparis: String(x.id), birim: x.birim, miktar: virgul(x.kalan), belgeAdi: x.urun ? "" : x.ad, yazi: x.urun ? `${x.urun.kod} · ${x.urun.ad}` : x.ad,
  urun: x.urun && { ...x.urun, tur: "DIGER", miktar: 0, satisFiyati: null, kdvOrani: 0, otvOrani: 0, barkod: null },
});
const gunYaz = (s: string) => s.split("-").reverse().join(".");

export function KabulAcFormu({ tedarikciler, bugun, efatura, siparisler, siparisId, kor, depolar }: { depolar: DepoSecimi | null; tedarikciler: { id: number; unvan: string }[]; bugun: string; efatura?: string; siparisler: KabulSiparisi[]; siparisId?: number; kor: boolean }) {
  const ilk = siparisler.find((x) => x.id === siparisId);
  const [durum, gonder, bekliyor] = useFormEylemi(kabulAc);
  const [okunuyor, baslat] = useTransition();
  const [xmlHata, setXmlHata] = useState<string | null>(null);
  const [uyarilar, setUyarilar] = useState<string[]>([]);
  const [tedarikciId, setTedarikciId] = useState(ilk ? String(ilk.tedarikciId) : "");
  const [secilenSiparis, setSiparis] = useState(ilk ? String(ilk.id) : "");
  const [yeniTed, setYeniTed] = useState({ unvan: "", vkn: "" });
  const [belge, setBelge] = useState({ kaynak: "ELLE", no: "", tarih: "" });
  const [irsaliye, setIrsaliye] = useState("");
  const [satirlar, setSatirlar] = useState<Satir[]>(() => ilk?.satirlar.map(siparistenSatir) ?? []);
  const h = durum?.hatalar ?? {};
  const guncelle = (a: number, d: Partial<Satir>) => setSatirlar((l) => l.map((x) => (x.anahtar === a ? { ...x, ...d } : x)));

  const acik = siparisler.filter((x) => String(x.tedarikciId) === tedarikciId);
  const siparis = acik.some((x) => String(x.id) === secilenSiparis) ? secilenSiparis : ""; // tedarikçi değişince seçim düşer
  // siparişin kalanı beklenen liste olur; belge yüklendiyse belgedeki liste kalır, sipariş yalnız karşılaştırılır
  const siparisSec = (id: string) => {
    setSiparis(id);
    if (belge.kaynak !== "ELLE") return;
    setSatirlar((l) => [...(siparisler.find((x) => String(x.id) === id)?.satirlar.map(siparistenSatir) ?? []), ...l.filter((x) => !x.siparis)]);
  };
  const tedarikciSec = (id: string) => {
    setTedarikciId(id);
    if (siparis) siparisSec("");
  };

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
      <div className="esit grid gap-4 xl:grid-cols-[1fr_2fr]">
        <Kart baslik="E-fatura ya da e-irsaliye ile doldur (isteğe bağlı)">
          <DosyaSec yazi="XML dosyası seç" accept=".xml,text/xml" onChange={(e) => e.target.files?.[0] && xmlYukle(e.target.files[0])} disabled={okunuyor} />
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
                  <Secim name="tedarikciId" value={tedarikciId} onChange={(e) => tedarikciSec(e.target.value)}>
                    <option value="">Seçin</option>
                    {tedarikciler.map((t) => <option key={t.id} value={t.id}>{t.unvan}</option>)}
                  </Secim>
                </Alan>
                <Buton type="button" tur="ikincil" className="self-end" onClick={() => tedarikciSec("yeni")}>Yeni tedarikçi</Buton>
              </>
            )}
            {acik.length > 0 && (
              <Alan etiket="Satın alma siparişi" className="md:col-span-4">
                <Secim name="siparisId" value={siparis} onChange={(e) => siparisSec(e.target.value)}>
                  <option value="">Siparişsiz geldi</option>
                  {acik.map((x) => <option key={x.id} value={x.id}>{x.belgeNo} · {gunYaz(x.tarih)}{x.satirlar.length ? ` · ${x.satirlar.length} kalem bekleniyor` : ""}</option>)}
                </Secim>
                {!siparis && <span className="mt-1 block text-xs text-amber-700">Bu tedarikçiye verilmiş açık sipariş var. Mal o siparişten geldiyse seçin, kalanı kendiliğinden düşsün.</span>}
                {siparis && belge.kaynak !== "ELLE" && <span className="mt-1 block text-xs text-zinc-500">Belgedeki liste sayılır; siparişle farkı kabul ekranında gösterilir.</span>}
                {siparis && kor && belge.kaynak === "ELLE" && <span className="mt-1 block text-xs text-zinc-500">Beklenen ürünler siparişten gelir; miktarları sayım bitince görünür.</span>}
              </Alan>
            )}
            <Alan etiket="Geliş tarihi" hata={h.tarih}><Girdi type="date" name="tarih" defaultValue={bugun} max={bugun} /></Alan>
            <Alan etiket="İrsaliye no"><Girdi name="irsaliyeNo" value={irsaliye} onChange={(e) => setIrsaliye(e.target.value)} className="uppercase" /></Alan>
            <Alan etiket="Teslim eden (kargo, sürücü, plaka)" className="md:col-span-2"><Girdi name="teslimEden" /></Alan>
            <DepoAlani secim={depolar} etiket="Malın gireceği depo" className="md:col-span-2" />
            <Alan etiket="Not" className="md:col-span-4"><Girdi name="not" /></Alan>
          </div>
          {belge.kaynak !== "E_FATURA" && <label className="mt-3 flex items-center gap-2 text-sm text-zinc-700"><input type="checkbox" name="bedelsiz" /> Bedelsiz geldi (garanti parçası, numune): fatura beklenmez, maliyeti 0 sayılır</label>}
        </Kart>
      </div>

      <Kart baslik="Beklenen ürünler (isteğe bağlı)" sag={<span className="text-xs text-zinc-500">{satirlar.length ? `${satirlar.length} satır` : "Liste yok, gelen ne varsa sayılacak"}</span>}>
        <div className="space-y-2">
          {satirlar.map((x) => (
            <div key={x.anahtar}>
              {([["s_urun", x.urun?.id ?? ""], ["s_ad", x.urun ? "" : x.yazi], ["s_belgeAdi", x.belgeAdi], ["s_birim", x.urun?.birim ?? x.birim], ["s_barkod", x.barkod], ["s_anahtar", x.esleme], ["s_fiyat", x.fiyat], ["s_kdv", x.kdv], ["s_siparis", x.siparis]] as const).map(([ad, d]) => <input key={ad} type="hidden" name={ad} value={d} />)}
              <div className="grid grid-cols-[1fr_7rem_4rem_auto] items-center gap-2">
                <UrunSecici mod="hepsi" deger={x.yazi} secili={!!x.urun} autoFocus={!x.yazi} placeholder="Ürün ara ya da barkod okut" onYazi={(s) => guncelle(x.anahtar, { yazi: s, urun: null, siparis: x.urun ? "" : x.siparis })} onSec={(u) => guncelle(x.anahtar, { urun: u, yazi: `${u.kod} · ${u.ad}` })} />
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

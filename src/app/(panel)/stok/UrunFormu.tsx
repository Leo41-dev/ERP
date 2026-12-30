"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { useState, useTransition } from "react";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { BIRIMLER } from "@/lib/dogrulama/urun";
import type { Tanim, VergiSecenek } from "@/lib/stokTanim";
import { fiyattanKarOrani, marjliFiyat } from "@/lib/stokHesap";
import { secenekli } from "@/lib/vergi";
import { vergiDegerYaz, vergiDegerYazi, vergiDegerOku, type EkVergi } from "@/lib/vergiHesap";
import { sayi } from "@/lib/normalize";
import { tl, yuzde } from "@/lib/bicim";
import type { DepoSecimi } from "@/lib/depo";
import { AcilisStogu, Fotograflar, OzellikSatirlari, TanimSecimi, UyumluModeller } from "./UrunDetayAlanlari";
import { TedarikciSatirlari, YerineGecen, type DegisenParca, type FormSatiriTedarikci } from "./TedarikciAlanlari";
import { barkodOlustur, type UrunDurum } from "./eylem";

type Eylem = (d: UrunDurum, f: FormData) => Promise<UrunDurum>;
type Alanlar = "ad" | "kod" | "barkod" | "grupId" | "markaId" | "birim" | "raf" | "kritikStok" | "satisFiyati" | "kdvOrani" | "otvOrani" | "fiyatTipi" | "karOrani" | "alisFiyati" | "not" | "aciklama" | "ureticiKodu" | "esdegerKodlar" | "tedarikciId" | "garantiAy" | "mensei";
export type UrunVarsayilan = Partial<Record<Alanlar, string>> & { aktif?: boolean; hizmet?: boolean };
/** "Ek bilgiler" altındaki alanlar; hata bunlardan birindeyse bölüm açılır */
const EK_ALANLAR = ["aciklama", "ozellikler", "resimler", "uyum", "tedarikciId", "yeniUrunId", "garantiAy"] as const;

export function UrunFormu({ id = null, iz, eylem, v = {}, gruplar, markalar, yeni, maliyetGoster, yonetici, bazMaliyet = null, kdvOranlari, otvOranlari, vergiTanimlari, seciliVergiler = [], tedarikciler, modeller, ozellikAdlari, ozellikler = [], uyumlar = [], resimler = [], depolar, urunTedarikcileri = [], dovizli = false, yeniUrun = null, yerine }: {
  urunTedarikcileri?: FormSatiriTedarikci[];
  dovizli?: boolean; // dövizli cari açık: teklif fiyatı dövizle yazılabilir
  yeniUrun?: DegisenParca | null; // bu kartın yerine geçen
  yerine?: DegisenParca; // yeni kart bu eski kartın yerine geçecek
  iz?: string;
  depolar?: DepoSecimi | null; // yeni kartta açılış stoğunun gireceği depo
  id?: number | null; // kayıtlı ürün
  eylem: Eylem;
  v?: UrunVarsayilan;
  gruplar: Tanim[];
  markalar: Tanim[];
  yeni?: boolean;
  maliyetGoster: boolean;
  yonetici: boolean;
  bazMaliyet?: number | null; // alış fiyatı yoksa kâr oranında kullanılan ortalama maliyet
  kdvOranlari: string[];
  otvOranlari: string[];
  vergiTanimlari: VergiSecenek[];
  seciliVergiler?: { vergiId: number; deger: number }[];
  tedarikciler: { id: number; unvan: string }[];
  modeller: { id: number; ad: string }[];
  ozellikAdlari: string[];
  ozellikler?: { ad: string; deger: string }[];
  uyumlar?: number[];
  resimler?: number[];
}) {
  const [hizmet, setHizmet] = useState(v.hizmet ?? false);
  const [durum, gonder, bekliyor] = useFormEylemi(eylem);
  const h = durum?.hatalar ?? {};
  const [ekAcik, setEkAcik] = useState(!yeni || !!yerine || !!v.aciklama || !!v.ureticiKodu || ozellikler.length + uyumlar.length + urunTedarikcileri.length > 0);
  const [islenen, setIslenen] = useState(durum);
  if (islenen !== durum) {
    setIslenen(durum);
    if (EK_ALANLAR.some((a) => h[a])) setEkAcik(true);
  }
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      {iz && <input type="hidden" name="iz" value={iz} />}
      <HataKutusu mesaj={durum?.genel} />
      {yeni && <input type="hidden" name="yeni" value="1" />}
      {yerine && <input type="hidden" name="yerine" value={yerine.id} />}
      {durum?.benzer && (
        <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <input type="hidden" name="benzerOnay" value={durum.benzer.id} />
          Bu ürün için kart açılmış olabilir: <a href={`/stok/${durum.benzer.id}`} target="_blank" className="font-medium underline">{durum.benzer.kod} · {durum.benzer.ad}</a>. Yine de ayrı kart açmak için yeniden Kaydet&apos;e basın.
        </div>
      )}
      <div className="esit grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
      <Kart baslik="Ürün">
        <div className="grid gap-4 md:grid-cols-3">
          <Alan etiket="Ürün adı" hata={h.ad} className="md:col-span-3"><Girdi name="ad" defaultValue={v.ad} required className="uppercase" autoFocus={yeni} /></Alan>
          <Alan etiket="Stok kodu" hata={h.kod}><Girdi name="kod" defaultValue={v.kod} placeholder="Boşsa otomatik" className="font-mono uppercase placeholder:normal-case" /></Alan>
          <BarkodAlani id={id} ilk={v.barkod} hata={h.barkod} />
          <Alan etiket="Üretici / OEM kodu"><Girdi name="ureticiKodu" defaultValue={v.ureticiKodu} placeholder="ör. 0800-011300" className="font-mono uppercase" /></Alan>
          <TanimSecimi etiket="Grup" ad="grupId" yeniAd="yeniGrup" liste={gruplar} secili={v.grupId} hata={h.grupId} eklenebilir={yonetici} />
          <TanimSecimi etiket="Marka" ad="markaId" yeniAd="yeniMarka" liste={markalar} secili={v.markaId} hata={h.markaId} eklenebilir={yonetici} />
          <Alan etiket="Birim">
            <Secim name="birim" defaultValue={v.birim ?? "Adet"}>{BIRIMLER.map((b) => <option key={b}>{b}</option>)}</Secim>
          </Alan>
          {!hizmet && <Alan etiket="Raf / yer"><Girdi name="raf" defaultValue={v.raf} className="uppercase" /></Alan>}
          {!hizmet && <Alan etiket="Kritik stok seviyesi" hata={h.kritikStok}><Girdi name="kritikStok" inputMode="decimal" defaultValue={v.kritikStok} placeholder="Bu miktarda uyarır" /></Alan>}
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input type="checkbox" name="hizmet" checked={hizmet} onChange={(e) => setHizmet(e.target.checked)} /> Hizmet, stok tutulmaz
        </label>
        {h.hizmet && <p className="mt-1 text-xs text-red-600">{h.hizmet}</p>}
        {!yonetici && <p className="mt-2 text-xs text-zinc-500">Listede olmayan grup ve markayı yöneticiye eklettirin.</p>}
      </Kart>
      </div>
      <div className="space-y-4">
      <Kart baslik="Fiyat ve vergiler">
        <FiyatAlanlari v={v} h={h} maliyetGoster={maliyetGoster} bazMaliyet={bazMaliyet} kdvOranlari={kdvOranlari} otvOranlari={otvOranlari} vergiTanimlari={vergiTanimlari} seciliVergiler={seciliVergiler} />
      </Kart>
      {yeni && !hizmet && <Kart baslik="Açılış stoğu"><AcilisStogu depolar={depolar} hatalar={h} alisVar={maliyetGoster} /></Kart>}
      </div>
      </div>
      {/* yeni kartta istenince açılır; dolu gelen ya da hatası olan bölüm açık durur */}
      <details open={ekAcik} onToggle={(e) => setEkAcik(e.currentTarget.open)}>
        <summary className="mb-4 cursor-pointer text-sm"><span className="font-semibold">Ek bilgiler</span> <span className="text-zinc-500">fotoğraf, açıklama, uyumlu araçlar, tedarikçi, garanti</span></summary>
      <div className="esit grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
      <Kart baslik="Açıklama ve özellikler">
        <div className="space-y-4">
          <Alan etiket="Ürün açıklaması" hata={h.aciklama}><MetinAlani name="aciklama" rows={5} defaultValue={v.aciklama} placeholder="Ürünün ne olduğu, nerede kullanıldığı, kutu içeriği" /></Alan>
          <OzellikSatirlari ilk={ozellikler} adlar={ozellikAdlari} hata={h.ozellikler} />
        </div>
      </Kart>
      <Kart baslik="Fotoğraflar"><Fotograflar ilk={resimler} hata={h.resimler} /></Kart>
      </div>
      <div className="space-y-4">
      {!hizmet && <Kart baslik="Uyumlu araçlar"><UyumluModeller modeller={modeller} ilk={uyumlar} hata={h.uyum} /></Kart>}
      <Kart baslik="Tedarik ve garanti">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="md:col-span-3"><TedarikciSatirlari ilk={urunTedarikcileri} ana={v.tedarikciId ?? ""} tedarikciler={tedarikciler} fiyatli={maliyetGoster} dovizli={dovizli} hata={h.tedarikciId} /></div>
          <Alan etiket="Eşdeğer / eski kodlar" className="md:col-span-3"><Girdi name="esdegerKodlar" defaultValue={v.esdegerKodlar} placeholder="Virgülle ayırın; aramada bu kodlarla da bulunur" className="font-mono uppercase placeholder:normal-case" /></Alan>
          {!yeni && !hizmet && <YerineGecen ilk={yeniUrun} hata={h.yeniUrunId} />}
          <Alan etiket="Garanti (ay)" hata={h.garantiAy}><Girdi name="garantiAy" inputMode="numeric" defaultValue={v.garantiAy} /></Alan>
          <Alan etiket="Menşei"><Girdi name="mensei" defaultValue={v.mensei} className="uppercase" /></Alan>
        </div>
      </Kart>
      <Kart>
        <Alan etiket="İç not (yalnızca program içinde görünür)"><MetinAlani name="not" defaultValue={v.not} /></Alan>
        {!yeni && (
          <label className="mt-3 flex items-center gap-2 text-sm">
            <input type="checkbox" name="aktif" defaultChecked={v.aktif ?? true} /> Aktif (pasif ürünler satışta listelenmez)
          </label>
        )}
      </Kart>
      </div>
      </div>
      </details>
      <FormAlt><Buton type="submit" disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

/** Barkodu olmayan ürün ve hizmete iş yeri içi barkod; dolu barkodun yanında düğme çıkmaz */
function BarkodAlani({ id, ilk, hata }: { id: number | null; ilk?: string; hata?: string }) {
  const [barkod, setBarkod] = useState(ilk ?? "");
  const [sorun, setSorun] = useState<string>();
  const [bekliyor, basla] = useTransition();
  const olustur = () => basla(async () => {
    setSorun(undefined);
    try {
      const b = await barkodOlustur(id);
      setBarkod((x) => x || b); // beklerken barkod okutulduysa o kalır
    } catch {
      setSorun("Barkod oluşturulamadı, yeniden deneyin.");
    }
  });
  return (
    <div>
      <Alan etiket="Barkod" hata={hata ?? sorun}><Girdi name="barkod" value={barkod} onChange={(e) => setBarkod(e.target.value)} className="font-mono" /></Alan>
      {!barkod && <button type="button" onClick={olustur} disabled={bekliyor} className="mt-1 text-xs font-medium text-blue-700 hover:underline disabled:opacity-50">{bekliyor ? "Oluşturuluyor..." : "Barkod oluştur"}</button>}
    </div>
  );
}

type Hatalar = Partial<Record<string, string>>;

/** Satış fiyatı ya elle girilir ya da son alış fiyatı üzerine kâr oranıyla hesaplanır; vergiler dahil gösterilir. */
function FiyatAlanlari({ v, h, maliyetGoster, bazMaliyet, kdvOranlari, otvOranlari, vergiTanimlari, seciliVergiler }: {
  v: UrunVarsayilan;
  h: Hatalar;
  maliyetGoster: boolean;
  bazMaliyet: number | null;
  kdvOranlari: string[];
  otvOranlari: string[];
  vergiTanimlari: VergiSecenek[];
  seciliVergiler: { vergiId: number; deger: number }[];
}) {
  // seçili ek vergi → ürüne özel değer (ekranda yazıldığı biçimde; boşsa tanımın varsayılanı)
  const [ekSecim, setEkSecim] = useState<Record<number, string>>(() =>
    Object.fromEntries(seciliVergiler.map((x) => { const t = vergiTanimlari.find((y) => y.id === x.vergiId); return [x.vergiId, t ? String(vergiDegerYaz(t.hesap, x.deger)).replace(".", ",") : ""]; })),
  );
  const ekler: EkVergi[] = vergiTanimlari.filter((t) => t.id in ekSecim).map((t) => {
    const n = sayi(ekSecim[t.id]);
    return { ad: t.ad, hesap: t.hesap, deger: n === null ? t.deger : vergiDegerOku(t.hesap, n), kdvMatrahina: t.kdvMatrahina, kesinti: t.kesinti };
  });
  const [tip, setTip] = useState(v.fiyatTipi ?? "SABIT");
  const [fiyat, setFiyat] = useState(v.satisFiyati ?? "");
  const [kar, setKar] = useState(v.karOrani ?? "");
  const [alis, setAlis] = useState(v.alisFiyati ?? "");
  const [kdv, setKdv] = useState(v.kdvOrani ?? "0.2");
  const [otv, setOtv] = useState(v.otvOrani ?? "0");
  const baz = sayi(alis) || bazMaliyet;
  const k = Number(kdv), o = Number(otv);
  const hesaplanan = tip === "MARJ" && baz && sayi(kar) !== null ? marjliFiyat(baz, sayi(kar)! / 100, k, o, ekler) : null;
  const mevcutKar = tip === "SABIT" && sayi(fiyat) ? fiyattanKarOrani(sayi(fiyat)!, baz, k, o, ekler) : null;
  const kilitli = !maliyetGoster && v.fiyatTipi === "MARJ"; // maliyet görmeyen kullanıcı kâr oranıyla hesaplanan fiyatı değiştiremez
  return (
    <div className="space-y-4">
      {maliyetGoster && (
        <div className="flex flex-wrap gap-4 text-sm">
          {([["SABIT", "Satış fiyatını elle gir"], ["MARJ", "Kâr oranıyla hesapla"]] as const).map(([d, ad]) => (
            <label key={d} className="flex items-center gap-2">
              <input type="radio" name="fiyatTipi" value={d} checked={tip === d} onChange={() => setTip(d)} /> {ad}
            </label>
          ))}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {maliyetGoster && (
          <Alan etiket="Son alış fiyatı (KDV hariç)" hata={h.alisFiyati}>
            <Girdi name="alisFiyati" inputMode="decimal" value={alis} onChange={(e) => setAlis(e.target.value)} placeholder={bazMaliyet ? `ort. maliyet ${bazMaliyet.toLocaleString("tr-TR")}` : ""} />
          </Alan>
        )}
        {tip === "MARJ" && maliyetGoster ? (
          <>
            <Alan etiket="Kâr oranı (maliyet üzerine, %)" hata={h.karOrani}>
              <Girdi name="karOrani" inputMode="decimal" value={kar} onChange={(e) => setKar(e.target.value)} placeholder="ör. 35" />
            </Alan>
            <Alan etiket="Satış fiyatı (vergiler dahil)">
              <p className="py-2 text-sm font-medium">{hesaplanan !== null ? tl(hesaplanan) : <span className="font-normal text-zinc-500">{baz ? "Kâr oranını yazın" : "Önce alış fiyatını yazın"}</span>}</p>
            </Alan>
          </>
        ) : (
          <Alan etiket="Satış fiyatı (vergiler dahil)" hata={h.satisFiyati}>
            <Girdi name={kilitli ? undefined : "satisFiyati"} inputMode="decimal" value={fiyat} onChange={(e) => setFiyat(e.target.value)} disabled={kilitli} />
          </Alan>
        )}
        <Alan etiket="KDV" hata={h.kdvOrani}>
          <Secim name="kdvOrani" value={kdv} onChange={(e) => setKdv(e.target.value)}>
            {secenekli(kdvOranlari, kdv).map((x) => <option key={x} value={x}>{yuzde(Number(x))}</option>)}
          </Secim>
        </Alan>
        <Alan etiket="ÖTV" hata={h.otvOrani}>
          <Secim name="otvOrani" value={otv} onChange={(e) => setOtv(e.target.value)}>
            <option value="0">Yok</option>
            {secenekli(otvOranlari, otv === "0" ? null : otv).map((x) => <option key={x} value={x}>{yuzde(Number(x))}</option>)}
          </Secim>
        </Alan>
      </div>
      {vergiTanimlari.length > 0 && (
        <div>
          <input type="hidden" name="vergiFormu" value="1" />
          <p className="mb-2 text-sm font-medium">Diğer vergiler</p>
          <div className="grid gap-2 md:grid-cols-2">
            {vergiTanimlari.map((t) => {
              const secili = t.id in ekSecim;
              return (
                <div key={t.id} className="flex items-center gap-2 text-sm">
                  <label className="flex flex-1 items-center gap-2">
                    <input
                      type="checkbox"
                      name="vergi"
                      value={t.id}
                      checked={secili}
                      onChange={(e) => setEkSecim((x) => { const y = { ...x }; if (e.target.checked) y[t.id] = ""; else delete y[t.id]; return y; })}
                    />
                    {t.ad}{t.aktif ? "" : " (pasif)"}{t.kesinti && <span className="text-xs text-zinc-500">kesinti</span>}
                  </label>
                  {secili && (
                    <Girdi
                      name={`vergi_${t.id}`}
                      value={ekSecim[t.id]}
                      onChange={(e) => setEkSecim((x) => ({ ...x, [t.id]: e.target.value }))}
                      placeholder={vergiDegerYazi(t.hesap, t.deger)}
                      inputMode="decimal"
                      className="!w-32"
                      aria-label={`${t.ad} oranı`}
                    />
                  )}
                </div>
              );
            })}
          </div>
          {h.vergiler && <p className="mt-1 text-xs text-red-700">{h.vergiler}</p>}
        </div>
      )}
      <p className="text-xs text-zinc-500">
        {kilitli
          ? "Bu ürünün fiyatı kâr oranıyla hesaplanıyor; değiştirmek için yöneticiye başvurun."
          : tip === "MARJ"
            ? "Fiyat, son alış fiyatına kâr oranı eklenip üzerine ÖTV ve KDV konarak hesaplanır. Yeni stok girişinde alış fiyatı değişince satış fiyatı da kendiliğinden güncellenir."
            : mevcutKar !== null && maliyetGoster
              ? `Bu fiyatla maliyet üzerine kâr ${yuzde(mevcutKar)}. Satış fiyatı satışta ürün seçilince gelir, orada değiştirilebilir.`
              : "Satış fiyatı satışta ürün seçilince otomatik gelir, orada değiştirilebilir."}
      </p>
    </div>
  );
}

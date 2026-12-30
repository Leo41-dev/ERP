"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { useRef, useState } from "react";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { yuzde } from "@/lib/bicim";
import { anahtar, sayi } from "@/lib/normalize";
import { teklifEkVergi, teklifHesapla } from "@/lib/satis/hesap";
import { teklifMusterisi, type TeklifDurumu } from "./eylem";
import { secenekli } from "@/lib/vergi";
import { vergiEtiketi } from "@/lib/vergiHesap";

export type ModelSecenek = { id: number; etiket: string; otv: number | null; stok: number; fiyat: number | null };
export type TeklifBaslangic = {
  cari: CariBulunan | null;
  musteriAd: string; telefon: string; eposta: string; kimlikNo: string; gecerlilik: string; odemeKosullari: string; not: string; firmaId: number | null;
  kalemler: { aciklama: string; modelId: number | null; urun: UrunBulunan | null; miktar: string; fiyat: string; kdv: string; otv: string }[];
};
type Kalem = TeklifBaslangic["kalemler"][number] & { anahtar: number };

const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
const virgul = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 2, useGrouping: false });
const anahtarUret = () => Date.now() + Math.random();
const bosKalem = (): Kalem => ({ anahtar: anahtarUret(), aciklama: "", modelId: null, urun: null, miktar: "1", fiyat: "", kdv: "0.2", otv: "0" });

export function TeklifFormu({ iz, eylem, modeller, otvOranlari, kdvOranlari, oneriler, firmalar, baslangic, dugme, surecId }: {
  iz?: string;
  kdvOranlari: string[];
  eylem: (d: TeklifDurumu, f: FormData) => Promise<TeklifDurumu>;
  modeller: ModelSecenek[];
  otvOranlari: number[];
  oneriler: string[];
  firmalar: { id: number; unvan: string; varsayilan: boolean }[];
  baslangic: TeklifBaslangic;
  dugme: string;
  surecId?: number;
}) {
  const [durum, gonder, bekliyor] = useFormEylemi(eylem);
  const h = durum?.hatalar ?? {};
  const [kalemler, setKalemler] = useState<Kalem[]>(() => (baslangic.kalemler.length ? baslangic.kalemler.map((x) => ({ ...x, anahtar: anahtarUret() })) : [bosKalem()]));
  // kayıtlı müşteri seçilince bilgileri dolar; teklif doğrudan onun kartına bağlanır
  const [musteri, setMusteri] = useState({ musteriAd: baslangic.musteriAd, telefon: baslangic.telefon, eposta: baslangic.eposta, kimlikNo: baslangic.kimlikNo });
  const istek = useRef(0);
  const cariSec = async (c: CariBulunan | null) => {
    const no = ++istek.current;
    const m = c && (await teklifMusterisi(c.id));
    if (m && no === istek.current) setMusteri(m);
  };
  const alan = (ad: keyof typeof musteri) => ({ name: ad, value: musteri[ad], onChange: (e: { target: { value: string } }) => setMusteri((x) => ({ ...x, [ad]: e.target.value })) });
  const otvSecenek = [...new Set([0, ...otvOranlari])].sort((a, b) => a - b);

  const hesap = teklifHesapla(
    kalemler
      .map((k) => ({ aciklama: k.aciklama, modelId: k.modelId, miktar: sayi(k.miktar) ?? 0, birimFiyat: sayi(k.fiyat) ?? 0, kdvOrani: Number(k.kdv), otvOrani: k.urun ? k.urun.otvOrani : Number(k.otv), ekler: k.urun?.ekVergiler }))
      .filter((k) => k.miktar > 0 && k.birimFiyat > 0),
  );

  const ekVergi = teklifEkVergi({ genelToplam: hesap.genelToplam, araToplam: hesap.matrah, otvToplam: hesap.otv, kdvToplam: hesap.kdv });

  const guncelle = (a: number, alan: "aciklama" | "miktar" | "fiyat" | "kdv" | "otv", d: string) =>
    setKalemler((l) =>
      l.map((k) => {
        if (k.anahtar !== a) return k;
        const yeni = { ...k, [alan]: d };
        if (alan === "aciklama") {
          // yazılan ad bir araç modeline denk geliyorsa satır araç satırı olur, modelin varsayılan ÖTV'si önerilir
          const m = modeller.find((x) => x.etiket.toLocaleUpperCase("tr-TR") === d.trim().toLocaleUpperCase("tr-TR"));
          yeni.modelId = m?.id ?? null;
          // karttan seçilmiş ad değiştirilirse satır serbest metne döner
          if (k.urun) Object.assign(yeni, { urun: null, otv: "0" });
          if (m && m.otv !== null && yeni.otv === "0") yeni.otv = String(m.otv);
          // modelin satış fiyatı gelir; elle yazılmış fiyata dokunulmaz
          const onceki = modeller.find((x) => x.id === k.modelId)?.fiyat;
          if (m && (!k.fiyat || (onceki && k.fiyat === virgul(onceki)))) yeni.fiyat = m.fiyat ? virgul(m.fiyat) : "";
        }
        return yeni;
      }),
    );
  const sec = (a: number, u: UrunBulunan) => {
    if (u.tur === "ARAC" || u.tur === "SERBEST") return guncelle(a, "aciklama", u.ad);
    setKalemler((l) => l.map((k) => (k.anahtar === a ? { ...k, urun: u, modelId: null, aciklama: u.ad, fiyat: u.satisFiyati ? virgul(u.satisFiyati) : k.fiyat, kdv: String(u.kdvOrani), otv: String(u.otvOrani) } : k)));
  };
  /** Stok kartlarının yanında araç modelleri ve önceki tekliflerde serbest yazılan satırlar */
  const yerelAra = (q: string): UrunBulunan[] => {
    const kelimeler = q.split(/\s+/).map(anahtar).filter(Boolean);
    const uyar = (ad: string) => kelimeler.length > 0 && kelimeler.every((w) => anahtar(ad).includes(w));
    const satir = (id: number, ad: string, tur: string): UrunBulunan => ({ id, kod: "", ad, birim: "Adet", tur, miktar: 0, satisFiyati: tur === "ARAC" ? modeller.find((m) => m.id === id)?.fiyat ?? null : null, kdvOrani: 0, otvOrani: 0, barkod: null });
    return [
      ...modeller.filter((m) => uyar(m.etiket)).slice(0, 8).map((m) => satir(m.id, m.etiket, "ARAC")),
      ...oneriler.filter((o) => uyar(o) && anahtar(o) !== anahtar(q)).slice(0, 3).map((o, i) => satir(i, o, "SERBEST")),
    ];
  };

  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      {iz && <input type="hidden" name="iz" value={iz} />}
      <HataKutusu mesaj={durum?.genel} />
      {surecId && <input type="hidden" name="surecId" value={surecId} />}
      <Kart baslik="Müşteri">
        <div className="grid gap-3 md:grid-cols-4">
          <CariSecici etiket="Kayıtlı müşteri ara" ilk={baslangic.cari} onSec={cariSec} />
          <Alan etiket="Ad soyad / ünvan" hata={h.musteriAd}><Girdi {...alan("musteriAd")} required className="uppercase" /></Alan>
          <Alan etiket="Telefon" hata={h.telefon}><Girdi {...alan("telefon")} inputMode="tel" placeholder="5xx xxx xx xx" /></Alan>
          <Alan etiket="E-posta" hata={h.eposta}><Girdi {...alan("eposta")} type="email" /></Alan>
          <Alan etiket="TCKN / VKN (isteğe bağlı)" hata={h.kimlikNo}><Girdi {...alan("kimlikNo")} inputMode="numeric" /></Alan>
          <Alan etiket="Geçerlilik tarihi" hata={h.gecerlilik}><Girdi name="gecerlilik" type="date" defaultValue={baslangic.gecerlilik} required /></Alan>
          {firmalar.length > 1 && (
            <Alan etiket="Teklifi veren firma" className="md:col-span-2">
              <Secim name="firmaId" defaultValue={String(baslangic.firmaId ?? firmalar.find((f) => f.varsayilan)?.id ?? firmalar[0].id)}>
                {firmalar.map((f) => <option key={f.id} value={f.id}>{f.unvan}</option>)}
              </Secim>
            </Alan>
          )}
        </div>
        <p className="mt-2 text-xs text-zinc-500">Teklif müşteri kaydı açmaz. Kayıtlı müşteri seçilirse, ya da telefonu veya kimlik numarası bir müşteriye aitse, teklif o müşterinin kartında da görünür.</p>
      </Kart>

      <Kart baslik="Kalemler" sag={<span className="text-sm font-semibold">{tl(hesap.genelToplam)}</span>}>
        {/* barkod okuyucunun Enter'ı teklifi kaydetmesin */}
        <div className="space-y-2" onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}>
          <div className="hidden grid-cols-[1fr_4.5rem_9rem_6rem_5.5rem_8rem_3.5rem] gap-2 text-xs text-zinc-500 md:grid">
            <span>Araç modeli, ürün ya da hizmet</span><span>Adet</span><span>Birim fiyat (vergiler dahil)</span><span>ÖTV</span><span>KDV</span><span className="text-right">Tutar</span><span />
          </div>
          {kalemler.map((k) => {
            const tutar = (sayi(k.miktar) ?? 0) * (sayi(k.fiyat) ?? 0);
            const model = modeller.find((m) => m.id === k.modelId);
            return (
              <div key={k.anahtar}>
                <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_4.5rem_9rem_6rem_5.5rem_8rem_3.5rem]">
                  <input type="hidden" name="kalem_model" value={k.modelId ?? ""} />
                  <input type="hidden" name="kalem_urun" value={k.urun?.id ?? ""} />
                  <UrunSecici name="kalem_aciklama" className="col-span-2 md:col-span-1" placeholder="Araç modeli, barkod, ürün adı ya da serbest metin" deger={k.aciklama} secili={!!k.urun || !!k.modelId} yerelAra={yerelAra} onYazi={(d) => guncelle(k.anahtar, "aciklama", d)} onSec={(u) => sec(k.anahtar, u)} />
                  <Girdi name="kalem_miktar" inputMode="decimal" value={k.miktar} onChange={(e) => guncelle(k.anahtar, "miktar", e.target.value)} aria-label="Adet" />
                  <Girdi name="kalem_fiyat" inputMode="decimal" placeholder="Fiyat" value={k.fiyat} onChange={(e) => guncelle(k.anahtar, "fiyat", e.target.value)} aria-label="Birim fiyat" />
                  {k.urun ? (
                    <span className="self-center px-2 text-sm text-zinc-600" title="Ürün kartından gelir"><input type="hidden" name="kalem_otv" value={k.otv} />{k.urun.otvOrani ? yuzde(k.urun.otvOrani) : "Yok"}</span>
                  ) : (
                    <Secim name="kalem_otv" value={k.otv} onChange={(e) => guncelle(k.anahtar, "otv", e.target.value)} aria-label="ÖTV">
                      {otvSecenek.map((o) => <option key={o} value={String(o)}>{o ? yuzde(o) : "Yok"}</option>)}
                    </Secim>
                  )}
                  <Secim name="kalem_kdv" value={k.kdv} onChange={(e) => guncelle(k.anahtar, "kdv", e.target.value)} aria-label="KDV">
                    {secenekli(kdvOranlari, k.kdv).map((o) => <option key={o} value={o}>{yuzde(Number(o))}</option>)}
                  </Secim>
                  <span className="self-center text-right text-sm">{tutar ? tl(tutar) : "-"}</span>
                  <Buton type="button" tur="ikincil" onClick={() => setKalemler((l) => l.filter((x) => x.anahtar !== k.anahtar))} disabled={kalemler.length === 1} className="!px-2">Sil</Buton>
                </div>
                {model && <p className="mt-0.5 text-xs text-zinc-500">Araç modeli · {model.stok ? `${model.stok} adet stokta` : "şu an stokta yok"}</p>}
                {k.urun && (
                  <p className="mt-0.5 text-xs text-zinc-500">
                    <span className="font-mono">{k.urun.kod}</span>
                    {k.urun.tur === "HIZMET" ? " · hizmet" : ` · stokta ${k.urun.miktar.toLocaleString("tr-TR")} ${k.urun.birim}`}
                    {k.urun.ekVergiler?.map((v) => ` · ${vergiEtiketi(v)}`)}
                  </p>
                )}
              </div>
            );
          })}
        </div>
        {h.kalemler && <p className="mt-2 text-xs text-red-600">{h.kalemler}</p>}
        {kalemler.some((k) => k.modelId && !Number(k.otv)) && <p className="mt-2 text-xs text-amber-700">Araç satırında ÖTV “Yok” duruyor. Toplam değişmez ama vergi kırılımı ÖTV’siz yazılır; satışta oran yeniden sorulur.</p>}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Buton type="button" tur="ikincil" onClick={() => setKalemler((l) => [...l, bosKalem()])}>Satır ekle</Buton>
          <span className="text-xs text-zinc-500">Matrah {tl(hesap.matrah)} · ÖTV {tl(hesap.otv)} · KDV {tl(hesap.kdv)}{ekVergi > 0 && ` · Diğer vergiler ${tl(ekVergi)}`}</span>
        </div>
      </Kart>

      <Kart baslik="Koşullar ve notlar">
        <div className="grid gap-3 md:grid-cols-2">
          <Alan etiket="Ödeme koşulları"><MetinAlani name="odemeKosullari" defaultValue={baslangic.odemeKosullari} placeholder="Peşin / kredi kartına 6 taksit / senetli..." /></Alan>
          <Alan etiket="Not (teklifte görünür)"><MetinAlani name="not" defaultValue={baslangic.not} placeholder="Teslim süresi, hediye aksesuar..." /></Alan>
        </div>
      </Kart>

      <FormAlt><Buton type="submit" disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : `${dugme} · ${tl(hesap.genelToplam)}`}</Buton></FormAlt>
    </form>
  );
}

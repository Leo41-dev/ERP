"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import Link from "next/link";
import { useState } from "react";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { KapanacakFaturalar } from "@/components/KapanacakFaturalar";
import { sifirlamadan } from "@/components/form";
import { DovizSecimi, simge } from "@/components/DovizSecimi";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { Alan, Buton, Girdi, HataKutusu, MetinAlani, Secim } from "@/components/ui";
import { tl } from "@/lib/bicim";
import { icindekiKdv } from "@/lib/masrafKdv";
import { sayi } from "@/lib/normalize";
import { HESAP_BOLUMLERI, HESAP_TUR_AD, bolumTurleri, hesapBolumu, hesapUyar, uygunHesaplar, type HesapBolumu } from "@/lib/hesapBolum";
import { kurYaz } from "@/lib/doviz/hesap";
import type { HesapTur, OdemeYontem, ParaBirimi } from "@prisma/client";
import { hareketIptal, hareketKaydet, type FinansDurum } from "./eylem";

export type HesapVerisi = {
  iz: string; // form açıldığındaki hali (lib/duzeltme.ts)
  ad: string; tur: string; firmaId: number | null; banka: string | null; sube: string | null; hesapNo: string | null; iban: string | null;
  paraBirimi: string; acilisBakiye: number; acilisTarihi: string; aciklama: string | null; aktif: boolean;
};

export function HesapFormu({ eylem, hesap, turler, firmalar, bugun }: { eylem: (d: FinansDurum, f: FormData) => Promise<FinansDurum>; hesap?: HesapVerisi; turler: HesapTur[]; firmalar: { id: number; unvan: string }[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(eylem);
  const h = d?.hatalar ?? {};
  const [tur, setTur] = useState(hesap?.tur ?? turler[0]);
  const banka = tur !== "KASA";
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-3">
      <HataKutusu mesaj={d?.genel} />
      {hesap && <input type="hidden" name="iz" value={hesap.iz} />}
      <Alan etiket={banka ? "Hesap adı" : "Kasa adı"} hata={h.ad}><Girdi name="ad" defaultValue={hesap?.ad} placeholder={banka ? "Ör. Ziraat TL" : "Ör. Merkez kasa"} required /></Alan>
      {turler.length > 1 ? (
        <Alan etiket="Tür" hata={h.tur}>
          <Secim name="tur" value={tur} onChange={(e) => setTur(e.target.value)}>
            {turler.map((t) => <option key={t} value={t}>{HESAP_TUR_AD[t]}</option>)}
          </Secim>
        </Alan>
      ) : <input type="hidden" name="tur" value={tur} />}
      <Alan etiket="Para birimi">
        <Secim name="paraBirimi" defaultValue={hesap?.paraBirimi ?? "TRY"}><option value="TRY">TL</option><option value="EUR">Euro</option><option value="USD">Dolar</option></Secim>
      </Alan>
      {banka && (
        <>
          <Alan etiket="Banka"><Girdi name="banka" defaultValue={hesap?.banka ?? ""} /></Alan>
          <Alan etiket="Şube"><Girdi name="sube" defaultValue={hesap?.sube ?? ""} /></Alan>
          <Alan etiket="Hesap / kart no"><Girdi name="hesapNo" defaultValue={hesap?.hesapNo ?? ""} /></Alan>
          {tur === "BANKA" && <Alan etiket="IBAN" hata={h.iban} className="md:col-span-2"><Girdi name="iban" defaultValue={hesap?.iban ?? ""} placeholder="TR.." className="font-mono" /></Alan>}
        </>
      )}
      {firmalar.length > 1 && (
        <Alan etiket="Firma">
          <Secim name="firmaId" defaultValue={String(hesap?.firmaId ?? "")}>
            <option value="">Ortak</option>
            {firmalar.map((f) => <option key={f.id} value={f.id}>{f.unvan}</option>)}
          </Secim>
        </Alan>
      )}
      <Alan etiket={hesap ? "Açılış bakiyesi" : banka ? "Bugün hesaptaki para" : "Bugün kasadaki para"} hata={h.acilisBakiye}><Girdi name="acilisBakiye" inputMode="decimal" defaultValue={hesap ? String(hesap.acilisBakiye).replace(".", ",") : ""} placeholder="0" /></Alan>
      <Alan etiket={hesap ? "Açılış tarihi" : "Hangi günün parası"}><Girdi name="acilisTarihi" type="date" defaultValue={hesap?.acilisTarihi ?? bugun} /></Alan>
      {hesap && <p className="text-xs text-zinc-500 md:col-span-3">Açılış bakiyesi değişirse hesabın bütün bakiyesi aynı fark kadar değişir. Eski ve yeni değer hesabın geçmişinde kalır.</p>}
      <Alan etiket="Not" className="md:col-span-3"><MetinAlani name="aciklama" rows={2} defaultValue={hesap?.aciklama ?? ""} /></Alan>
      {hesap && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="aktif" defaultChecked={hesap.aktif} /> Aktif (pasif hesap ödeme ekranlarında görünmez)</label>}
      <div className="md:col-span-3">
        <FormAlt>
          <Buton disabled={bekliyor}>{hesap ? "Kaydet" : banka ? "Hesabı aç" : "Kasayı aç"}</Buton>
          {d?.tamam && <span className="text-sm text-green-700">{d.tamam}</span>}
        </FormAlt>
      </div>
    </form>
  );
}

type Secenek = { id: number; ad: string };
type Kategori = Secenek & { tur: "GELIR" | "GIDER" };
type HesapSecenegi = Secenek & { tur: HesapTur; paraBirimi?: ParaBirimi };

/** bolum: Kasa ya da Banka'dan açıldıysa giriş ve çıkış yalnız o bölümün hesaplarından; virmanda bütün hesaplar */
export function HareketFormu({ doviz, bolum, hesaplar, yontemler, kategoriler, kdvOranlari, hesapId, tur: ilkTur, bugun, cari, tutar: ilkTutar, tekrar, fatura }: { fatura?: string; tekrar?: { id: number; donem: string; ad: string; kategoriId: string; kdvOrani: string }; doviz?: boolean; bolum?: HesapBolumu | null; hesaplar: HesapSecenegi[]; yontemler: (Secenek & { tur: OdemeYontem; hesapId: number | null })[]; kategoriler: Kategori[]; kdvOranlari: number[]; hesapId?: number; tur?: string; bugun: string; cari?: CariBulunan | null; tutar?: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(hareketKaydet);
  const h = d?.hatalar ?? {};
  const [tur, setTur] = useState(ilkTur && ["GIRIS", "CIKIS", "VIRMAN"].includes(ilkTur) ? ilkTur : "CIKIS");
  const [yontem, setYontem] = useState("");
  const [kategori, setKategori] = useState(tekrar?.kategoriId ?? "");
  const [tutar, setTutar] = useState(ilkTutar ?? "");
  const [oran, setOran] = useState(tekrar && kdvOranlari.includes(Number(tekrar.kdvOrani)) ? tekrar.kdvOrani : "");
  const [elleKdv, setElleKdv] = useState<string | null>(null); // elle değiştirilmediyse orandan hesaplanır
  const kdv = elleKdv ?? (oran && sayi(tutar) ? icindekiKdv(sayi(tutar)!, Number(oran)).toFixed(2).replace(".", ",") : "");
  const bolumHesaplari = bolum ? hesaplar.filter((x) => hesapBolumu(x.tur) === bolum) : hesaplar;
  const [hesap, setHesap] = useState(String(hesapId ?? (bolum ? tekHesap(bolumHesaplari) : "")));
  const secilenYontem = tur === "VIRMAN" ? undefined : yontemler.find((y) => String(y.id) === yontem);
  const yonteminHesaplari = (y?: { tur: OdemeYontem }) => uygunHesaplar(bolumHesaplari, y?.tur, { elle: true });
  const cikanlar = tur === "VIRMAN" ? hesaplar : yonteminHesaplari(secilenYontem);
  // bu bölümde uyan hesabı olmayan (kasada kart gibi) ya da varsayılan hesabı öbür bölümde olan yöntem seçilmez
  const uygunYontemler = yontemler.filter((y) => {
    if (!bolum) return true;
    const varsayilan = hesaplar.find((x) => x.id === y.hesapId && hesapUyar(y.tur, x.tur, true));
    return yonteminHesaplari(y).length > 0 && (!varsayilan || hesapBolumu(varsayilan.tur) === bolum);
  });
  // elle hesap seçilmediyse yöntemin varsayılan hesabı gelir
  const aday = hesap || String(secilenYontem?.hesapId ?? "");
  const secili = cikanlar.some((x) => String(x.id) === aday) ? aday : "";
  // yöntem değişince ona uymayan hesap seçimi temizlenir
  const yontemSec = (id: string) => { setYontem(id); if (!yonteminHesaplari(yontemler.find((y) => String(y.id) === id)).some((x) => String(x.id) === hesap)) setHesap(""); };
  const [cariId, setCariId] = useState<number | null>(cari?.id ?? null);
  const [ilkFatura] = useState(fatura ? [fatura] : []);
  // carinin gideri yazılmış açık masraf faturası varsa ödeme yeniden gider yazamaz
  const [masrafVar, setMasrafVar] = useState(false), kategorisiz = tur === "CIKIS" && !!cariId && masrafVar;
  const [hedef, setHedef] = useState(bolum ? tekHesap(hesaplar.filter((x) => x.tur === (bolum === "kasa" ? "BANKA" : "KASA"))) : "");
  // dövizli cari açıksa hesabın parası tutarın yanında yazar; farklı paralı hesaplar arasında iki tutar girilir
  const birimi = (id: string) => (doviz ? hesaplar.find((x) => String(x.id) === id)?.paraBirimi : undefined);
  const cikanBirim = birimi(secili), girenBirim = tur === "VIRMAN" ? birimi(hedef) : undefined;
  const isaret = (b?: ParaBirimi) => (!b ? "" : ` (${b === "TRY" ? "₺" : simge(b)})`);
  const cevirme = !!cikanBirim && !!girenBirim && cikanBirim !== girenBirim;
  const [kesinti, setKesinti] = useState("");
  const giderler = kategoriler.filter((k) => k.tur === "GIDER");
  // kart parası bankaya kesintiyle geçer; kasa ve banka arasındaki virmanda sorulmaz
  const kesintili = tur === "VIRMAN" && !cevirme && hesaplar.find((x) => String(x.id) === secili)?.tur === "POS";
  const [hedefTutar, setHedefTutar] = useState("");
  const [t1, t2] = [sayi(tutar), sayi(hedefTutar)];
  const kats = kategoriler.filter((k) => k.tur === (tur === "GIRIS" ? "GELIR" : "GIDER"));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-3">
      <HataKutusu mesaj={d?.genel} />
      {tekrar && <><input type="hidden" name="tekrarId" value={tekrar.id} /><input type="hidden" name="tekrarDonem" value={tekrar.donem} /><input type="hidden" name="tur" value="CIKIS" /></>}
      {!tekrar && <div className="flex gap-2 md:col-span-3" role="radiogroup" aria-label="İşlem">
        {[["CIKIS", "Çıkış (masraf, ödeme)"], ["GIRIS", "Giriş (gelir)"], ["VIRMAN", "Virman (kasa ve banka arası)"]].map(([k, v]) => (
          <label key={k} className={`cursor-pointer rounded-md border px-3 py-2 text-sm ${tur === k ? "border-marka bg-marka text-white" : "border-zinc-300 bg-white"}`}>
            <input type="radio" name="tur" value={k} checked={tur === k} onChange={() => { setTur(k); setKategori(""); }} className="sr-only" /> {v}
          </label>
        ))}
      </div>}
      {tur !== "VIRMAN" && (
        <Alan etiket="Ödeme yöntemi" hata={h.tanimId}>
          <Secim name="tanimId" value={yontem} onChange={(e) => yontemSec(e.target.value)}>
            <option value="">Belirtilmedi</option>
            {uygunYontemler.map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}
          </Secim>
        </Alan>
      )}
      <Alan etiket={tur === "VIRMAN" ? "Çıkan hesap" : "Hesap"} hata={h.hesapId}>
        <Secim name="hesapId" value={secili} onChange={(e) => setHesap(e.target.value)} required>
          <option value="" disabled>Seçin</option>
          <HesapSecenekleri hesaplar={cikanlar} />
        </Secim>
      </Alan>
      {tur === "VIRMAN" ? (
        <Alan etiket="Giren hesap" hata={h.hedefId}>
          <Secim name="hedefId" value={hedef} onChange={(e) => setHedef(e.target.value)} required>
            <option value="" disabled>Seçin</option>
            <HesapSecenekleri hesaplar={hesaplar} />
          </Secim>
        </Alan>
      ) : (
        <Alan etiket="Kategori" hata={h.kategoriId}>
          <Secim name="kategoriId" value={kategorisiz ? "" : kategori} disabled={kategorisiz} onChange={(e) => setKategori(e.target.value)}>
            <option value="">Seçin (müşteri ya da tedarikçi ödemesinde boş kalır)</option>
            {kats.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
          </Secim>
          {kategorisiz && <span className="mt-1 block text-xs text-amber-700">Bu carinin gideri yazılmış, ödenmemiş faturası var; ödemede kategori seçilmez. Ayrı bir giderse önce faturasını <Link href="/cari-fis/yeni?tur=MASRAF" className="underline">girin</Link> ya da cariyi boş bırakın.</span>}
        </Alan>
      )}
      <Alan etiket={`${cevirme ? "Çıkan tutar" : kesintili ? "POS'tan çıkan toplam" : "Tutar"}${isaret(cikanBirim)}`} hata={h.tutar}><Girdi name="tutar" inputMode="decimal" value={tutar} onChange={(e) => setTutar(e.target.value)} required /></Alan>
      {cevirme && (
        <Alan etiket={`Giren tutar${isaret(girenBirim)}`} hata={h.hedefTutar}>
          <Girdi name="hedefTutar" inputMode="decimal" value={hedefTutar} onChange={(e) => setHedefTutar(e.target.value)} required />
          {t1 && t2 ? <span className="mt-1 block text-xs text-zinc-500">Kur {kurYaz(cikanBirim === "TRY" ? t1 / t2 : t2 / t1)}</span> : null}
        </Alan>
      )}
      {kesintili && (
        <>
          <Alan etiket="Bankanın kestiği komisyon (varsa)" hata={h.komisyon}>
            <Girdi name="komisyon" inputMode="decimal" value={kesinti} onChange={(e) => setKesinti(e.target.value)} />
            {sayi(tutar) && sayi(kesinti) ? <span className="mt-1 block text-xs text-zinc-500">Bankaya geçecek: {tl(sayi(tutar)! - sayi(kesinti)!)}</span> : null}
          </Alan>
          {sayi(kesinti) ? <Alan etiket="Komisyonun kategorisi" hata={h.komisyonKategori}><Secim name="komisyonKategori" defaultValue={String(giderler.find((x) => /komisyon/i.test(x.ad))?.id ?? "")} required><option value="" disabled>Seçin</option>{giderler.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim></Alan> : null}
        </>
      )}
      <Alan etiket="Tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} /></Alan>
      <Alan etiket="Belge no (dekont, fatura)"><Girdi name="belgeNo" /></Alan>
      {tur === "CIKIS" && kategori && !kategorisiz && (
        <>
          <Alan etiket="KDV oranı (isteğe bağlı)">
            <Secim name="kdvOrani" value={oran} onChange={(e) => { setOran(e.target.value); setElleKdv(null); }}>
              <option value="">KDV girilmeyecek</option>
              {kdvOranlari.map((x) => <option key={x} value={x}>%{(x * 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</option>)}
            </Secim>
          </Alan>
          {oran && <Alan etiket="Tutarın içindeki KDV" hata={h.kdvTutar}><Girdi name="kdvTutar" inputMode="decimal" value={kdv} onChange={(e) => setElleKdv(e.target.value)} /></Alan>}
          <p className="self-end pb-2 text-xs text-zinc-500">Faturası olan masrafta KDV, KDV raporunda indirilecek sayılır; gelir gider özetine KDV&apos;siz tutar yazılır.</p>
        </>
      )}
      {tur !== "VIRMAN" && <CariSecici placeholder="Tedarikçi, müşteri, personel..." hata={h.cariId} ilk={cari ?? null} onSec={(c) => setCariId(c?.id ?? null)} />}
      {tur === "CIKIS" && <KapanacakFaturalar cariId={cariId} tutar={tutar} onTutar={setTutar} ilk={ilkFatura} onMasraf={setMasrafVar} className="md:col-span-3" />}
      {doviz && tur !== "VIRMAN" && <DovizSecimi cariId={cariId} tutar={!cikanBirim || cikanBirim === "TRY" ? sayi(tutar) : null} className="md:col-span-3" yalnizKur={!!cikanBirim && cikanBirim !== "TRY"} />}
      <Alan etiket="Açıklama" className="md:col-span-3"><Girdi name="aciklama" defaultValue={tekrar?.ad} /></Alan>
      <p className="text-xs text-zinc-500 md:col-span-3">
        {tur === "VIRMAN" ? (kesintili ? "Kart satışlarının parası hesaba geçince girin: kalan tutar bankaya girer, komisyon masraf yazılır. Virman iptal edilirse komisyon da iptal olur." : "Para bir hesaptan çıkar, öbürüne girer; gelir ya da gider yazılmaz.") : "Müşteri, tedarikçi ya da personel seçerseniz onun hesabından da düşülür (ör. tedarikçiye ödeme). Müşteriden satış parası alıyorsanız Tahsilat ekranını kullanın."}
      </p>
      <div className="md:col-span-3"><FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt></div>
    </form>
  );
}

/** Tek seçenek varsa baştan seçili gelir */
const tekHesap = (l: Secenek[]) => (l.length === 1 ? String(l[0].id) : "");

/** Listede iki bölüm birden varsa Kasa ve Banka başlıkları altında */
function HesapSecenekleri({ hesaplar }: { hesaplar: HesapSecenegi[] }) {
  const gruplar = (Object.keys(HESAP_BOLUMLERI) as HesapBolumu[]).map((b) => ({ b, l: hesaplar.filter((x) => bolumTurleri(b).includes(x.tur)) })).filter((g) => g.l.length);
  const secenek = (x: HesapSecenegi) => <option key={x.id} value={x.id}>{x.ad}</option>;
  return gruplar.length > 1 ? gruplar.map((g) => <optgroup key={g.b} label={HESAP_BOLUMLERI[g.b].ad}>{g.l.map(secenek)}</optgroup>) : hesaplar.map(secenek);
}

export function HareketIptalButonu({ id }: { id: number }) {
  return <NedenPenceresi baslik="Hareketi iptal et" aciklama="Hareket silinmez; iptal işaretlenir ve bakiyeden düşülür. Cariye bağlıysa ters kayıt atılır." eylem={(n) => hareketIptal(id, n)} bitti="Hareket iptal edildi." />;
}

"use client";
import { useEffect, useState, type ReactNode } from "react";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { CariSecici, cariYeri } from "@/components/CariSecici";
import { DosyaSec } from "@/components/DosyaSec";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Hucre, Kart, MetinAlani, Secim, Tablo } from "@/components/ui";
import { tl } from "@/lib/bicim";
import { para, sayi } from "@/lib/normalize";
import type { CariAday } from "@/lib/personelCari";
import { HAREKET_AD, IZIN_AD, PARALI } from "@/lib/personelHesap";
import type { PersonelHareketTur } from "@prisma/client";
import { izinGunuOner, izinIptal, izinKaydet, personelBelgeDuzelt, personelBelgeEkle, personelCariSec, personelHareketDuzelt, personelHareketIptal, personelHareketKaydet, tahakkukKaydet, topluOde, ucretKaydet, type PersonelDurum } from "./eylem";

type Eylem = (d: PersonelDurum, f: FormData) => Promise<PersonelDurum>;
type Hesap = { id: number; ad: string };
const virgul = (n: number) => n.toFixed(2).replace(".", ",");

export type PersonelVerisi = {
  adSoyad: string; gorev: string | null; bolum: string | null; iseGiris: string; istenCikis: string; kullaniciId: number | null; izinDevir: string; izinDevirTarihi: string; yillikIzin: number | null;
  ozel: { tckn: string | null; dogumTarihi: string; telefon: string | null; eposta: string | null; adres: string | null; iban: string | null; acilKisi: string | null; acilTelefon: string | null; cikisNedeni: string | null; not: string | null } | null;
};

/** ozel: kişisel alanlar gösterilsin mi. maasSor: yeni kartta ilk maaş da yazılsın mı. */
export function PersonelFormu({ eylem, p, ozel, maasSor, kullanicilar, bolumler, iz }: { eylem: Eylem; iz?: string; p?: PersonelVerisi; ozel: boolean; maasSor: boolean; kullanicilar: { id: number; adSoyad: string }[]; bolumler: string[] }) {
  const [d, gonder, bekliyor] = useFormEylemi(eylem);
  const h = d?.hatalar ?? {};
  const o = p?.ozel;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      {iz && <input type="hidden" name="iz" value={iz} />}
      <HataKutusu mesaj={d?.genel} />
      <div className={`grid gap-4 ${ozel ? "lg:grid-cols-2" : ""}`}>
        <Kart baslik="İş bilgileri">
          <div className="grid gap-3 sm:grid-cols-2">
            <Alan etiket="Ad soyad" hata={h.adSoyad} className="sm:col-span-2"><Girdi name="adSoyad" defaultValue={p?.adSoyad} required autoFocus={!p} /></Alan>
            <Alan etiket="Görev"><Girdi name="gorev" defaultValue={p?.gorev ?? ""} placeholder="Ör. Teknisyen" /></Alan>
            <Alan etiket="Bölüm"><Girdi name="bolum" defaultValue={p?.bolum ?? ""} list="personel-bolumleri" placeholder="Ör. Servis" /></Alan>
            <datalist id="personel-bolumleri">{bolumler.map((b) => <option key={b} value={b} />)}</datalist>
            <Alan etiket="İşe giriş" hata={h.iseGiris}><Girdi type="date" name="iseGiris" defaultValue={p?.iseGiris} required /></Alan>
            {p ? <Alan etiket="Ayrılış (son çalıştığı gün)" hata={h.istenCikis}><Girdi type="date" name="istenCikis" defaultValue={p.istenCikis} /></Alan>
              : maasSor ? <Alan etiket="Aylık net maaş (TL)" hata={h.maas}><Girdi name="maas" inputMode="decimal" placeholder="Sonra da yazılabilir" /></Alan> : <span />}
            {p && ozel && <Alan etiket="Ayrılış nedeni" className="sm:col-span-2"><Girdi name="cikisNedeni" defaultValue={o?.cikisNedeni ?? ""} /></Alan>}
            <Alan etiket="Programdaki kullanıcısı" hata={h.kullaniciId} className="sm:col-span-2">
              <Secim name="kullaniciId" defaultValue={String(p?.kullaniciId ?? "")}><option value="">Yok</option>{kullanicilar.map((k) => <option key={k.id} value={k.id}>{k.adSoyad}</option>)}</Secim>
            </Alan>
          </div>
          <fieldset className="mt-4 border-t border-zinc-200 pt-3">
            <legend className="float-left mb-2 w-full text-xs font-semibold text-zinc-600">Yıllık izin</legend>
            <p className="clear-both mb-2 text-xs text-zinc-500">Programdan önce çalışmaya başlayanın bugüne kadar kalan izni burada yazılır. Yazılmazsa işe girişten bu yana bütün yılların hakkı kullanılmamış sayılır.</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Alan etiket="Kalan izin (gün)" hata={h.izinDevir}><Girdi name="izinDevir" inputMode="decimal" defaultValue={p?.izinDevir} /></Alan>
              <Alan etiket="Hangi gün itibarıyla" hata={h.izinDevirTarihi}><Girdi type="date" name="izinDevirTarihi" defaultValue={p?.izinDevirTarihi} /></Alan>
              <Alan etiket="Yıllık hakkı (gün)" hata={h.yillikIzin}><Girdi name="yillikIzin" inputMode="numeric" defaultValue={p?.yillikIzin ?? ""} placeholder="Kıdeme göre" /></Alan>
            </div>
          </fieldset>
        </Kart>
        {ozel && (
          <Kart baslik="Kişisel bilgiler" sag={<span className="text-xs text-zinc-500">Yalnız yetkisi olan görür, hepsi isteğe bağlı</span>}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Alan etiket="TC kimlik no" hata={h.tckn}><Girdi name="tckn" inputMode="numeric" maxLength={11} defaultValue={o?.tckn ?? ""} /></Alan>
              <Alan etiket="Doğum tarihi" hata={h.dogumTarihi}><Girdi type="date" name="dogumTarihi" defaultValue={o?.dogumTarihi} /></Alan>
              <Alan etiket="Telefon" hata={h.telefon}><Girdi name="telefon" inputMode="tel" defaultValue={o?.telefon ?? ""} placeholder="05xx" /></Alan>
              <Alan etiket="E-posta" hata={h.eposta}><Girdi name="eposta" type="email" defaultValue={o?.eposta ?? ""} /></Alan>
              <Alan etiket="IBAN (maaş hesabı)" hata={h.iban} className="sm:col-span-2"><Girdi name="iban" defaultValue={o?.iban ?? ""} placeholder="TR.." className="font-mono" /></Alan>
              <Alan etiket="Adres" className="sm:col-span-2"><MetinAlani name="adres" rows={2} defaultValue={o?.adres ?? ""} /></Alan>
              <Alan etiket="Acil durumda aranacak kişi"><Girdi name="acilKisi" defaultValue={o?.acilKisi ?? ""} /></Alan>
              <Alan etiket="Acil telefon" hata={h.acilTelefon}><Girdi name="acilTelefon" inputMode="tel" defaultValue={o?.acilTelefon ?? ""} /></Alan>
              <Alan etiket="Not" className="sm:col-span-2"><MetinAlani name="not" rows={2} defaultValue={o?.not ?? ""} /></Alan>
            </div>
          </Kart>
        )}
      </div>
      {d?.cariSor && (
        <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <input type="hidden" name="cariOnay" value={d.cariSor.onay} />
          <p className="mb-2 font-medium">Bu personel kayıtlı bir müşteriniz olabilir. Hangisi olduğunu seçip kaydedin.</p>
          <div className="space-y-1.5"><CariAdaylari liste={d.cariSor.liste} /><Secenek deger="yeni">Hiçbiri, yeni cari kartı aç</Secenek></div>
        </div>
      )}
      <FormAlt><Buton disabled={bekliyor}>{p ? "Kaydet" : "Personeli kaydet"}</Buton></FormAlt>
    </form>
  );
}

function Secenek({ deger, children, ...x }: { deger: string; children: ReactNode; defaultChecked?: boolean; onChange?: () => void }) {
  return <label className="flex items-center gap-2"><input type="radio" name="cariSecim" value={deger} required {...x} /><span>{children}</span></label>;
}
const CariAdaylari = ({ liste, onSec }: { liste: CariAday[]; onSec?: () => void }) => liste.map((c) => <Secenek key={c.id} deger={String(c.id)} onChange={onSec}><span className="font-medium">{c.unvan}</span> <span className="text-xs">{cariYeri(c) || `müşteri no ${c.id}`}</span></Secenek>);

/** Personelin müşteri kartını seçme ve değiştirme. ara: müşterilerde arama yapabiliyor mu. */
export function CariKartiFormu({ personelId, adaylar, ara }: { personelId: number; adaylar: CariAday[]; ara: boolean }) {
  const [d, gonder, bekliyor] = useFormEylemi(personelCariSec.bind(null, personelId));
  const [arar, setArar] = useState(false);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3 text-sm">
      <HataKutusu mesaj={d?.genel} />
      <p className="text-zinc-600">Personelin müşteri olarak kartı hangisi? Müşteri kartlarındaki kayıtlar değişmez.</p>
      <div className="space-y-2">
        <CariAdaylari liste={adaylar} onSec={() => setArar(false)} />
        {ara && <Secenek deger="ara" onChange={() => setArar(true)}>Başka bir müşteri kartı</Secenek>}
        {arar && <CariSecici etiket="Müşteri" odakla />}
        <Secenek deger="yeni" onChange={() => setArar(false)}>Yeni cari kartı aç</Secenek>
      </div>
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

export function UcretFormu({ personelId, ay, maas }: { personelId: number; ay: string; maas: number | null }) {
  const [d, gonder, bekliyor] = useFormEylemi(ucretKaydet.bind(null, personelId));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      {maas !== null && <p className="text-sm text-zinc-600">Şimdiki maaş {tl(maas)}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Alan etiket="Aylık net maaş (TL)" hata={h.tutar}><Girdi name="tutar" inputMode="decimal" required autoFocus /></Alan>
        <Alan etiket="Hangi aydan itibaren" hata={h.ay}><Girdi type="month" name="ay" defaultValue={ay} required /></Alan>
      </div>
      <Alan etiket="Açıklama"><Girdi name="aciklama" placeholder="Ör. Yıl başı zammı" /></Alan>
      <p className="text-xs text-zinc-500">Daha önce yazılmış ayların maaşı değişmez.</p>
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

const ACIKLAMA: Partial<Record<PersonelHareketTur, string>> = {
  AVANS: "Kasa ya da bankadan çıkar, sonraki maaşından düşer. Gider sayılmaz.",
  ODEME: "Yazılmış maaşın ödemesi. Kasa ya da bankadan çıkar; gider maaş yazılırken işlendiği için yeniden sayılmaz.",
  AVANS_IADE: "Personelin geri verdiği avans. Kasa ya da bankaya girer.",
  EK_ODEME: "Prim, ikramiye, fazla mesai gibi hak ediş. Gidere yazılır, sonra maaşla birlikte ödenir.",
  KESINTI: "Ödenecek tutardan düşer ve gideri azaltır. Avans için kullanmayın, avans kendiliğinden düşer.",
  ACILIS: "Programa geçerken kalan borç ya da avans. Gider sayılmaz, kasa ve banka değişmez.",
};

export function HareketFormu({ personelId, bakiye, ilkTur, hesaplar, bugun }: { personelId: number; bakiye: number; ilkTur: PersonelHareketTur; hesaplar: Hesap[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(personelHareketKaydet.bind(null, personelId));
  const h = d?.hatalar ?? {};
  const [tur, setTur] = useState(ilkTur);
  const oneri = tur === "ODEME" && bakiye > 0 ? virgul(bakiye) : tur === "AVANS_IADE" && bakiye < 0 ? virgul(-bakiye) : "";
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="İşlem" hata={h.tur}>
        <Secim name="tur" value={tur} onChange={(e) => setTur(e.target.value as PersonelHareketTur)}>
          {(["AVANS", "ODEME", "AVANS_IADE", "EK_ODEME", "KESINTI", "ACILIS"] as const).map((t) => <option key={t} value={t}>{HAREKET_AD[t]}</option>)}
        </Secim>
      </Alan>
      <p className="text-xs text-zinc-500">{ACIKLAMA[tur]}</p>
      {tur === "ACILIS" && <Alan etiket="Bakiye"><Secim name="yon"><option value="alacak">Personelin alacağı (ödenmemiş maaş)</option><option value="borc">Personelin borcu (avans)</option></Secim></Alan>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Alan etiket="Tutar (TL)" hata={h.tutar}><Girdi key={tur} name="tutar" inputMode="decimal" defaultValue={oneri} required /></Alan>
        <Alan etiket="Tarih" hata={h.tarih}><Girdi type="date" name="tarih" defaultValue={bugun} max={bugun} required /></Alan>
      </div>
      {PARALI.includes(tur) && <HesapSecimi hesaplar={hesaplar} etiket={tur === "AVANS_IADE" ? "Paranın gireceği hesap" : "Paranın çıkacağı hesap"} />}
      <Alan etiket="Açıklama"><Girdi name="aciklama" /></Alan>
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

function HesapSecimi({ hesaplar, etiket, hata }: { hesaplar: Hesap[]; etiket: string; hata?: string }) {
  if (!hesaplar.length) return <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Önce Kasa ya da Banka bölümünden bir TL hesabı açın.</p>;
  return (
    <Alan etiket={etiket} hata={hata}>
      <Secim name="hesapId" required defaultValue={hesaplar.length === 1 ? String(hesaplar[0].id) : ""}>
        {hesaplar.length > 1 && <option value="">Seçin</option>}
        {hesaplar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
      </Secim>
    </Alan>
  );
}

export type IzinKaydi = { id: number; iz: string; tur: string; baslangic: string; bitis: string; gun: string; aciklama: string | null };

const DUZELT_SINIF = "text-xs text-zinc-700 underline-offset-2 hover:underline";
export function IzinDuzelt({ x, kisi }: { x: IzinKaydi; kisi: { id: number; ad: string; kalan: number } }) {
  return <AcilirPencere dugme="Düzelt" tur="yazi" dugmeSinif={DUZELT_SINIF} baslik="İzni düzelt"><IzinFormu x={x} kisiler={[kisi]} personelId={kisi.id} bugun={x.baslangic} /></AcilirPencere>;
}

type HareketKaydi = { id: number; iz: string; tur: PersonelHareketTur; donemli: boolean; alacakli: boolean; tutar: string; tarih: string; hesapId: number | null; aciklama: string | null };
export function HareketDuzelt({ x, hesaplar, bugun }: { x: HareketKaydi; hesaplar: Hesap[]; bugun: string }) {
  return <AcilirPencere dugme="Düzelt" tur="yazi" dugmeSinif={DUZELT_SINIF} genislik="dar" baslik={`${HAREKET_AD[x.tur]} düzelt`}><HareketDuzeltFormu x={x} hesaplar={hesaplar} bugun={bugun} /></AcilirPencere>;
}

function HareketDuzeltFormu({ x, hesaplar, bugun }: { x: HareketKaydi; hesaplar: Hesap[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(personelHareketDuzelt.bind(null, x.id));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <input type="hidden" name="iz" value={x.iz} />
      {x.tur === "ACILIS" && <Alan etiket="Bakiye"><Secim name="yon" defaultValue={x.alacakli ? "alacak" : "borc"}><option value="alacak">Personelin alacağı (ödenmemiş maaş)</option><option value="borc">Personelin borcu (avans)</option></Secim></Alan>}
      <Alan etiket="Tutar (TL)" hata={h.tutar}><Girdi name="tutar" inputMode="decimal" defaultValue={x.tutar} required /></Alan>
      {!x.donemli && <Alan etiket="Tarih" hata={h.tarih}><Girdi type="date" name="tarih" defaultValue={x.tarih} max={bugun} required /></Alan>}
      {x.hesapId && <Alan etiket="Hesap"><Secim name="hesapId" defaultValue={String(x.hesapId)}>{hesaplar.map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}</Secim></Alan>}
      <Alan etiket="Açıklama"><Girdi name="aciklama" defaultValue={x.aciklama ?? ""} /></Alan>
      <p className="text-xs text-zinc-500">{x.hesapId ? "Kasa ya da banka hareketi de değişir. Makbuz verdiyseniz yeniden yazdırın. " : ""}{x.donemli ? "Ay yanlışsa iptal edip doğru aya yazın. Maaş, ödenmiş tutarın altına inerse fark personelde avans olarak kalır." : "İşlemin türü ya da kişi yanlışsa iptal edip yeniden girin."}</p>
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

export function IzinFormu({ kisiler, personelId, bugun, x }: { kisiler: { id: number; ad: string; kalan: number }[]; personelId?: number; bugun: string; x?: IzinKaydi }) {
  const [d, gonder, bekliyor] = useFormEylemi(izinKaydet.bind(null, x?.id ?? null));
  const h = d?.hatalar ?? {};
  const [kisi, setKisi] = useState(String(personelId ?? ""));
  const [tur, setTur] = useState(x?.tur ?? "YILLIK");
  const [bas, setBas] = useState(bugun);
  const [bit, setBit] = useState(x?.bitis ?? bugun);
  const [gun, setGun] = useState(x?.gun ?? "");
  const ayniGunler = bas === x?.baslangic && bit === x?.bitis; // düzeltmede elle yazılmış gün sayısı korunur
  useEffect(() => {
    if (ayniGunler) return;
    let gecerli = true;
    izinGunuOner(bas, bit).then((n) => { if (gecerli && n !== null) setGun(String(n)); }).catch(() => {});
    return () => { gecerli = false; };
  }, [bas, bit, ayniGunler]);
  const k = kisiler.find((x) => String(x.id) === kisi);
  const sonra = k ? k.kalan - (sayi(gun) ?? 0) : 0;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      {x && <input type="hidden" name="iz" value={x.iz} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Alan etiket="Personel" hata={h.personelId}>
          <Secim name="personelId" value={kisi} onChange={(e) => setKisi(e.target.value)} required><option value="">Seçin</option>{kisiler.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim>
        </Alan>
        <Alan etiket="İzin türü" hata={h.tur}><Secim name="tur" value={tur} onChange={(e) => setTur(e.target.value)}>{Object.entries(IZIN_AD).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim></Alan>
        <Alan etiket="İlk izinli gün" hata={h.baslangic}><Girdi type="date" name="baslangic" value={bas} onChange={(e) => { setBas(e.target.value); if (e.target.value > bit) setBit(e.target.value); }} required /></Alan>
        <Alan etiket="Son izinli gün" hata={h.bitis}><Girdi type="date" name="bitis" value={bit} min={bas} onChange={(e) => setBit(e.target.value)} required /></Alan>
        <Alan etiket="İzinden düşecek gün" hata={h.gun}><Girdi name="gun" inputMode="decimal" value={gun} onChange={(e) => setGun(e.target.value)} required /></Alan>
        <Alan etiket="Açıklama"><Girdi name="aciklama" defaultValue={x?.aciklama ?? ""} /></Alan>
      </div>
      <p className="text-xs text-zinc-500">Gün sayısı hafta tatili ve resmî tatiller düşülerek önerilir. Yarım gün için 0,5 yazın. Yıllık izin hakkını mali müşavirinize teyit ettirin; günler Ayarlar → Personel&apos;den değişir.</p>
      {k && tur === "YILLIK" && <p className={`rounded-md px-3 py-2 text-sm ${sonra < 0 ? "bg-amber-50 text-amber-800" : "bg-zinc-100 text-zinc-700"}`}>Kalan yıllık izin {k.kalan.toLocaleString("tr-TR")} gün, bu izinden sonra {sonra.toLocaleString("tr-TR")} gün.{sonra < 0 && " Hak edilenden fazla kullandırılıyor."}</p>}
      <FormAlt><Buton disabled={bekliyor}>{x ? "Kaydet" : "İzni kaydet"}</Buton></FormAlt>
    </form>
  );
}

export type MaasSatiri = { id: number; ad: string; maas: number | null; gun: number; oneri: number | null };

export function AylikMaasFormu({ ay, ayAd, satirlar, uyari }: { ay: string; ayAd: string; satirlar: MaasSatiri[]; uyari?: string | null }) {
  const [d, gonder, bekliyor] = useFormEylemi(tahakkukKaydet.bind(null, ay));
  const h = d?.hatalar ?? {};
  const [v, setV] = useState(() => Object.fromEntries(satirlar.map((s) => [s.id, { sec: s.oneri !== null, maas: s.oneri === null ? "" : virgul(s.oneri), ek: "", kesinti: "" }])));
  const yaz = (id: number, a: Partial<(typeof v)[number]>) => setV((x) => ({ ...x, [id]: { ...x[id], ...a } }));
  const net = (id: number) => para((sayi(v[id].maas) ?? 0) + (sayi(v[id].ek) ?? 0) - (sayi(v[id].kesinti) ?? 0));
  const secili = satirlar.filter((s) => v[s.id].sec);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      {uyari && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{uyari}</p>}
      <Tablo basliklar={["", "Personel", "Aylık maaş", "Gün", "Bu ayın maaşı", "Ek ödeme", "Kesinti", "Açıklama", "Net"]} sagaYasli={["Aylık maaş", "Gün", "Net"]}>
        {satirlar.map((s) => (
          <tr key={s.id} className={h[s.id] ? "bg-red-50" : v[s.id].sec ? "" : "text-zinc-400"}>
            <Hucre><input type="checkbox" name="sec" value={s.id} checked={v[s.id].sec} onChange={(e) => yaz(s.id, { sec: e.target.checked })} aria-label={`${s.ad} seç`} /></Hucre>
            <Hucre className="max-w-56 truncate font-medium" baslik={s.ad}>{s.ad}</Hucre>
            <Hucre className="text-right tabular-nums">{s.maas === null ? "Yazılmamış" : tl(s.maas)}</Hucre>
            <Hucre className="text-right tabular-nums">{s.gun}</Hucre>
            <Hucre><Girdi name={`maas_${s.id}`} inputMode="decimal" value={v[s.id].maas} onChange={(e) => yaz(s.id, { maas: e.target.value, sec: true })} className="!w-32 text-right" aria-label={`${s.ad} maaş`} /></Hucre>
            <Hucre><Girdi name={`ek_${s.id}`} inputMode="decimal" value={v[s.id].ek} onChange={(e) => yaz(s.id, { ek: e.target.value })} className="!w-28 text-right" aria-label={`${s.ad} ek ödeme`} /></Hucre>
            <Hucre><Girdi name={`kesinti_${s.id}`} inputMode="decimal" value={v[s.id].kesinti} onChange={(e) => yaz(s.id, { kesinti: e.target.value })} className="!w-28 text-right" aria-label={`${s.ad} kesinti`} /></Hucre>
            <Hucre><Girdi name={`aciklama_${s.id}`} className="!w-44" placeholder="Ör. prim" aria-label={`${s.ad} açıklama`} /></Hucre>
            <Hucre className="text-right font-medium tabular-nums">{tl(net(s.id))}</Hucre>
          </tr>
        ))}
      </Tablo>
      <p className="text-xs text-zinc-500">Tutarlar net ödenecek maaştır, mali müşavirinizin verdiği tutarı yazın. Program vergi ve SGK hesabı yapmaz. Ay ortasında girende ya da ayrılanda ve ücretsiz izinde tutar gün sayısına göre önerilir (aylık maaş / 30 x gün), değiştirebilirsiniz.</p>
      {(uyari || d?.onayGerek === "elle") && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="elleOnay" /> Kasa ve Banka&apos;dan girilen masraflar bu maaşlar değil, yine de yaz</label>}
      <FormAlt>
        <Buton disabled={bekliyor || !secili.length}>{ayAd} maaşlarını yaz</Buton>
        <span className="text-sm text-zinc-600">{secili.length} kişi · {tl(secili.reduce((t, s) => t + net(s.id), 0))}</span>
      </FormAlt>
    </form>
  );
}

export function TopluOdemeFormu({ satirlar, hesaplar, bugun }: { satirlar: { id: number; ad: string; bakiye: number; iban: string | null }[]; hesaplar: Hesap[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(topluOde);
  const h = d?.hatalar ?? {};
  const [v, setV] = useState(() => Object.fromEntries(satirlar.map((s) => [s.id, { sec: true, tutar: virgul(s.bakiye) }])));
  const yaz = (id: number, a: Partial<(typeof v)[number]>) => setV((x) => ({ ...x, [id]: { ...x[id], ...a } }));
  const secili = satirlar.filter((s) => v[s.id].sec);
  const ibanVar = satirlar.some((s) => s.iban);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <Kart>
        <div className="grid gap-3 sm:grid-cols-3">
          <HesapSecimi hesaplar={hesaplar} etiket="Paranın çıkacağı hesap" hata={h.hesapId} />
          <Alan etiket="Tarih" hata={h.tarih}><Girdi type="date" name="tarih" defaultValue={bugun} max={bugun} required /></Alan>
          <Alan etiket="Açıklama"><Girdi name="aciklama" /></Alan>
        </div>
      </Kart>
      <Tablo basliklar={["", "Personel", ...(ibanVar ? ["IBAN"] : []), "Ödenecek", "Şimdi ödenen"]} sagaYasli={["Ödenecek"]}>
        {satirlar.map((s) => (
          <tr key={s.id} className={v[s.id].sec ? "" : "text-zinc-400"}>
            <Hucre><input type="checkbox" name="sec" value={s.id} checked={v[s.id].sec} onChange={(e) => yaz(s.id, { sec: e.target.checked })} aria-label={`${s.ad} seç`} /></Hucre>
            <Hucre className="font-medium">{s.ad}</Hucre>
            {ibanVar && <Hucre className="font-mono text-xs">{s.iban ?? "-"}</Hucre>}
            <Hucre className="text-right tabular-nums">{tl(s.bakiye)}</Hucre>
            <Hucre><Girdi name={`tutar_${s.id}`} inputMode="decimal" value={v[s.id].tutar} onChange={(e) => yaz(s.id, { tutar: e.target.value })} className="!w-36 text-right" aria-label={`${s.ad} ödenen`} /></Hucre>
          </tr>
        ))}
      </Tablo>
      <p className="text-xs text-zinc-500">Program bankaya ödeme emri göndermez; yapılan ödemeyi kaydeder.</p>
      <FormAlt>
        <Buton disabled={bekliyor || !secili.length || !hesaplar.length}>Ödemeyi kaydet</Buton>
        <span className="text-sm text-zinc-600">{secili.length} kişi · {tl(secili.reduce((t, s) => t + (sayi(v[s.id].tutar) ?? 0), 0))}</span>
      </FormAlt>
    </form>
  );
}

export function HareketIptali({ id, tur, birlikte }: { id: number; tur: PersonelHareketTur; birlikte: boolean }) {
  return <NedenPenceresi baslik={`${HAREKET_AD[tur]} iptali`} aciklama={PARALI.includes(tur) ? "Kasa ya da banka hareketi de iptal edilir, kişinin bakiyesi geri döner." : birlikte ? "Birlikte yazılan ek ödeme ve kesinti de iptal edilir, gider düşer. Ay yeniden yazılabilir. Ödemesi yapıldıysa ödenen tutar avans olarak kalır." : "Kişinin bakiyesi geri döner."} eylem={(n) => personelHareketIptal(id, n)} bitti="Hareket iptal edildi." />;
}
export function IzinIptali({ id }: { id: number }) {
  return <NedenPenceresi baslik="İzin iptali" aciklama="Yıllık izinse gün, kalan izne geri eklenir." eylem={(n) => izinIptal(id, n)} bitti="İzin iptal edildi." />;
}

const BELGELER = ["İş sözleşmesi", "Kimlik fotokopisi", "Sürücü belgesi", "Sağlık raporu", "Diploma", "Mesleki yeterlilik belgesi", "Zimmet tutanağı", "İbraname"];
/** b: düzeltilen belge; yoksa yeni belge eklenir */
export function BelgeFormu({ personelId, b }: { personelId: number; b?: { id: number; ad: string; bitis: string } }) {
  const [d, gonder, bekliyor] = useFormEylemi(b ? personelBelgeDuzelt.bind(null, b.id) : personelBelgeEkle.bind(null, personelId));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Belge" hata={h.ad}><Girdi name="ad" list="personel-belgeleri" maxLength={100} defaultValue={b?.ad} required placeholder="Ör. İş sözleşmesi" /></Alan>
      <datalist id="personel-belgeleri">{BELGELER.map((x) => <option key={x} value={x} />)}</datalist>
      <Alan etiket="Geçerlilik sonu (varsa)" hata={h.bitis}><Girdi type="date" name="bitis" defaultValue={b?.bitis} /></Alan>
      {!b && <div><DosyaSec name="dosya" yazi="Dosya seç (PDF, JPEG, PNG)" accept="application/pdf,image/jpeg,image/png,image/webp" />{h.dosya && <p className="mt-1 text-xs text-red-600">{h.dosya}</p>}</div>}
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}
export const BelgeDuzelt = ({ b, personelId }: { b: { id: number; ad: string; bitis: string }; personelId: number }) => <AcilirPencere dugme="Düzelt" tur="yazi" dugmeSinif={DUZELT_SINIF} genislik="dar" baslik="Belgeyi düzelt"><BelgeFormu b={b} personelId={personelId} /></AcilirPencere>;

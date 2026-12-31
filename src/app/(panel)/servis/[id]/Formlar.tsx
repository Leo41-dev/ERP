"use client";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { OdemeSatirlari, yeniOdeme, type Odeme } from "@/components/OdemeSatirlari";
import { sifirlamadan } from "@/components/form";
import { SatisBelgesi } from "@/components/SatisBelgesi";
import { ServisImzasi } from "@/components/ServisImzasi";
import { SmsYazi } from "@/components/SmsYazi";
import { sablonDoldur, yaziHatasi, type SmsAlanlari } from "@/lib/sms/metin";
import { Alan, Buton, Girdi, HataKutusu, MetinAlani, Secim } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { DepoAlani } from "@/components/DepoAlani";
import type { DepoSecimi } from "@/lib/depo";
import { depodaki } from "@/lib/depoHesap";
import { yuzde } from "@/lib/bicim";
import { fisEngeli, fisOnerilir } from "@/lib/satis/belge";
import type { OdemeHesaplari } from "@/lib/finans";
import { NOT_SINIRI } from "@/lib/odemeOnayHesap";
import { para, sayi } from "@/lib/normalize";
import { KONTROL_AD, type KontrolSatiri, type KontrolSonucu } from "@/lib/servisHesap";
import { secenekli } from "@/lib/vergi";
import { servisDurumDegistir, servisIptal, servisIslemKaydet, servisKalemDuzelt, servisKalemEkle, servisKalemIstemedi, servisKalemSil, servisKalemSirala, servisKontrolKaydet, servisNotEkle, servisOnayKaydet, servisPaketEkle, servisSmsGonder, servisSmsVazgec, servisTeslimEt, type ServisDurumu } from "../eylem";

type Eylem = (d: ServisDurumu, f: FormData) => Promise<ServisDurumu>;
const Sonuc = ({ d }: { d: ServisDurumu }) => (
  <>
    <HataKutusu mesaj={d?.genel} />
    {d?.uyari && <p className="whitespace-pre-line rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{d.uyari}</p>}
    {d?.tamam && <p className="text-sm text-green-700">{d.tamam}</p>}
  </>
);
const virgul = (n: number) => String(n).replace(".", ",");
const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });

export function DurumFormu({ id, secenekler, oneri }: { id: number; oneri?: string; secenekler: { kod: string; ad: string }[] }) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<ServisDurumu>>(servisDurumDegistir.bind(null, id));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Secim name="durum" className="w-auto flex-1" required aria-label="Yeni durum" defaultValue={oneri ?? ""}>{!oneri && <option value="">Yeni durumu seçin</option>}{secenekler.map((s) => <option key={s.kod} value={s.kod}>{s.ad}</option>)}</Secim>
        <Buton disabled={bekliyor}>Durumu değiştir</Buton>
      </div>
      <Girdi name="aciklama" placeholder="Not (isteğe bağlı): ör. parça siparişi verildi" />
      <Sonuc d={d} />
    </form>
  );
}

/** Geçmişe not; en sık yazılan, müşteriyle yapılan görüşmedir */
export function NotFormu({ id }: { id: number }) {
  const [d, gonder, bekliyor] = useActionState(servisNotEkle.bind(null, id) as Eylem, undefined);
  const [metin, setMetin] = useState("");
  useEffect(() => { if (d?.tamam) setMetin(""); }, [d]);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="mb-3 space-y-1 border-b border-zinc-100 pb-3">
      <div className="flex flex-wrap gap-2">
        <Secim name="tur" className="!w-44" aria-label="Not türü"><option value="gorusme">Müşteriyle görüşme</option><option value="not">İç not</option></Secim>
        <Girdi name="not" value={metin} onChange={(e) => setMetin(e.target.value)} maxLength={1000} placeholder="Ör. Arandı, cuma günü alacak" aria-label="Not" className="!w-auto min-w-40 flex-1" />
        <Buton tur="ikincil" disabled={bekliyor || !metin.trim()}>Not ekle</Buton>
      </div>
      <HataKutusu mesaj={d?.genel} />
    </form>
  );
}

/** Bakım kontrol listesi: maddeler Ayarlar → Teknik servis'ten gelir, bu kayda özel madde de eklenir */
export function KontrolFormu({ id, iz, satirlar }: { id: number; iz: string; satirlar: KontrolSatiri[] }) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<ServisDurumu>>(servisKontrolKaydet.bind(null, id));
  const [l, setL] = useState(satirlar);
  const [yeni, setYeni] = useState("");
  const degis = (i: number, v: Partial<KontrolSatiri>) => setL((x) => x.map((s, j) => (j === i ? { ...s, ...v } : s)));
  const ekle = () => { const ad = yeni.trim(); if (ad && !l.some((x) => x.ad === ad)) setL([...l, { ad, sonuc: null, not: null }]); setYeni(""); };
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <input type="hidden" name="iz" value={iz} />
      <div className="flex justify-end"><button type="button" onClick={() => setL(l.map((x) => (x.sonuc ? x : { ...x, sonuc: "IYI" })))} className="text-sm text-zinc-700 underline-offset-2 hover:underline">Boş kalanları “İyi” işaretle</button></div>
      <ul className="divide-y divide-zinc-100">
        {l.map((x, i) => (
          <li key={x.ad} className="grid items-center gap-2 py-1.5 sm:grid-cols-[1fr_auto_14rem]">
            <span className="text-sm">{x.ad}<input type="hidden" name="ad" value={x.ad} /><input type="hidden" name="sonuc" value={x.sonuc ?? ""} /></span>
            <span className="flex gap-1" role="group" aria-label={x.ad}>
              {(Object.keys(KONTROL_AD) as KontrolSonucu[]).map((s) => (
                <button key={s} type="button" aria-pressed={x.sonuc === s} onClick={() => degis(i, { sonuc: x.sonuc === s ? null : s })} className={`rounded-md border px-2.5 py-1 text-sm ${x.sonuc === s ? "border-marka bg-marka text-white" : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>{KONTROL_AD[s]}</button>
              ))}
            </span>
            <Girdi name="not" defaultValue={x.not ?? ""} maxLength={200} placeholder="Açıklama" aria-label={`${x.ad}, açıklama`} />
          </li>
        ))}
      </ul>
      <div className="flex gap-2"><Girdi value={yeni} onChange={(e) => setYeni(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ekle(); } }} maxLength={200} placeholder="Bu kayda özel madde" aria-label="Yeni madde" /><Buton type="button" tur="ikincil" onClick={ekle}>Ekle</Buton></div>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

/** Satırı kim yaptı: boş seçim kaydın teknisyenidir. Tek teknisyen varsa sorulmaz. */
type Teknisyen = { id: number; adSoyad: string };
const Yapan = ({ teknisyenler, deger }: { teknisyenler: Teknisyen[]; deger?: number | null }) =>
  teknisyenler.length > 1 ? (
    <Secim name="yapanId" defaultValue={String(deger ?? "")} aria-label="Yapan" className="!w-48"><option value="">Kaydın teknisyeni</option>{teknisyenler.map((t) => <option key={t.id} value={t.id}>{t.adSoyad}</option>)}</Secim>
  ) : null;

export type IslemVerisi = { onTespit: string; yapilanIslem: string; teknisyenId: string; tahminiTutar: string; sozTarihi: string; garanti: boolean; sonrakiBakimTarihi: string; sonrakiBakimSayac: string; sayacBirim: string; bakimAy: number };

export function IslemFormu({ id, v, teknisyenler, ucret }: { ucret: boolean; id: number; v: IslemVerisi; teknisyenler: { id: number; adSoyad: string }[] }) {
  const [d, gonder, bekliyor] = useActionState(servisIslemKaydet.bind(null, id) as Eylem, undefined);
  const [bakim, setBakim] = useState(v.sonrakiBakimTarihi), [bakimSayac, setBakimSayac] = useState(v.sonrakiBakimSayac);
  // hazır iş eklenince sonraki bakım sunucuda dolar; form açıkken de görünsün, eski boş hali üstüne kaydedilmesin
  useEffect(() => { setBakim(v.sonrakiBakimTarihi); setBakimSayac(v.sonrakiBakimSayac); }, [v.sonrakiBakimTarihi, v.sonrakiBakimSayac]);
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-2">
      <Alan etiket="Teknisyen tespiti"><MetinAlani name="onTespit" rows={3} defaultValue={v.onTespit} placeholder="Arızanın nedeni, değişmesi gerekenler" /></Alan>
      <Alan etiket="Yapılan işlem (teslim fişine basılır)"><MetinAlani name="yapilanIslem" rows={3} defaultValue={v.yapilanIslem} /></Alan>
      <Alan etiket="Teknisyen">
        <Secim name="teknisyenId" defaultValue={v.teknisyenId}><option value="">Atanmadı</option>{teknisyenler.map((t) => <option key={t.id} value={t.id}>{t.adSoyad}</option>)}</Secim>
      </Alan>
      {ucret && <Alan etiket="Tahmini ücret (vergiler dahil)" hata={h.tahminiTutar}><Girdi name="tahminiTutar" inputMode="decimal" defaultValue={v.tahminiTutar} /></Alan>}
      <Alan etiket="Müşteriye söylenen teslim günü"><Girdi name="sozTarihi" type="date" defaultValue={v.sozTarihi} /></Alan>
      <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="garanti" defaultChecked={v.garanti} /> Garanti kapsamında</label>
      <Alan etiket="Sonraki bakım tarihi"><span className="flex gap-2"><Girdi name="sonrakiBakimTarihi" type="date" value={bakim} onChange={(e) => setBakim(e.target.value)} /><Buton type="button" tur="ikincil" className="shrink-0" onClick={() => { const g = new Date(); g.setMonth(g.getMonth() + v.bakimAy); setBakim(g.toLocaleDateString("sv-SE")); }}>{v.bakimAy} ay sonra</Buton></span></Alan>
      <Alan etiket={`Sonraki bakım (${v.sayacBirim})`} hata={h.sonrakiBakimSayac}><Girdi name="sonrakiBakimSayac" inputMode="numeric" value={bakimSayac} onChange={(e) => setBakimSayac(e.target.value)} /></Alan>
      <div className="flex items-center gap-3 md:col-span-2"><Buton disabled={bekliyor}>Kaydet</Buton><Sonuc d={d} /></div>
    </form>
  );
}

export function OnayFormu({ id }: { id: number }) {
  const [d, gonder, bekliyor] = useActionState(servisOnayKaydet.bind(null, id) as Eylem, undefined);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-2">
      <Alan etiket="Müşteri onayı nasıl alındı?" hata={d?.hatalar?.onayNotu}><Girdi name="onayNotu" placeholder="Ör. Telefonla aradım, 2.400 TL'ye onay verdi" /></Alan>
      <div className="flex items-center gap-3"><Buton tur="ikincil" disabled={bekliyor}>Onayı kaydet</Buton><Sonuc d={d} /></div>
    </form>
  );
}

/** Parça / işçilik ekleme: stok kartı seçilirse ad, fiyat ve KDV karttan gelir; garantili satır müşteriye yansımaz */
export function KalemFormu({ id, kdvOranlari, garantiVarsayilan, ucret, depolar, teknisyenler }: { teknisyenler: Teknisyen[]; depolar: DepoSecimi | null; ucret: boolean; id: number; kdvOranlari: string[]; garantiVarsayilan: boolean }) {
  const [d, gonder, bekliyor] = useActionState(servisKalemEkle.bind(null, id) as Eylem, undefined);
  const h = d?.hatalar ?? {};
  const [ad, setAd] = useState("");
  const [urun, setUrun] = useState<UrunBulunan | null>(null);
  const [depoId, setDepoId] = useState(depolar?.secili);
  const [fiyat, setFiyat] = useState("");
  const [miktar, setMiktar] = useState("1");
  const [kdv, setKdv] = useState("0.2");
  const [garanti, setGaranti] = useState(garantiVarsayilan);
  const [istemedi, setIstemedi] = useState(false);
  const tutar = (sayi(miktar) ?? 0) * (sayi(fiyat) ?? 0);
  // eklenen satırdan sonra form boşalır; hata ya da onay isteğinde yazılanlar kalır
  useEffect(() => {
    if (d?.tamam) { setAd(""); setUrun(null); setFiyat(""); setMiktar("1"); setKdv("0.2"); setGaranti(garantiVarsayilan); setIstemedi(false); }
  }, [d, garantiVarsayilan]);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-2">
      <input type="hidden" name="urunId" value={urun?.id ?? ""} />
      {d?.onayIste && <input type="hidden" name="eksiOnay" value="1" />}
      <DepoAlani secim={depolar} etiket="Parçanın çıkacağı depo" className="max-w-60" deger={depoId} onDegis={setDepoId} />
      <div className={`grid grid-cols-2 gap-2 ${ucret ? "md:grid-cols-[1fr_5rem_8rem_6rem_auto]" : "md:grid-cols-[1fr_5rem_auto]"}`}>
        <UrunSecici
          name="aciklama"
          className="col-span-2 md:col-span-1"
          deger={ad}
          secili={!!urun}
          depoId={depoId}
          placeholder="Parça, yağ, işçilik ya da barkod..."
          onYazi={(s) => { setAd(s); setUrun(null); }}
          onSec={(u) => { setUrun(u); setAd(u.ad); setFiyat(u.satisFiyati ? virgul(u.satisFiyati) : ""); setKdv(String(u.kdvOrani)); }}
        />
        <Girdi name="miktar" inputMode="decimal" value={miktar} onChange={(e) => setMiktar(e.target.value)} aria-label="Miktar" />
        {ucret && <><Girdi name="birimFiyat" inputMode="decimal" placeholder="Birim fiyat" value={fiyat} onChange={(e) => setFiyat(e.target.value)} aria-label="Birim fiyat (vergiler dahil)" />
        <Secim name="kdvOrani" value={kdv} onChange={(e) => setKdv(e.target.value)} aria-label="KDV">
          {secenekli(kdvOranlari, kdv).map((o) => <option key={o} value={o}>{yuzde(Number(o))}</option>)}
        </Secim></>}
        <Buton disabled={bekliyor}>{istemedi ? "Yaz" : d?.onayIste ? "Onayla ve ekle" : "Ekle"}</Buton>
      </div>
      <div className="flex flex-wrap items-center gap-4 text-sm">
        {!istemedi && <><label className="flex items-center gap-2"><input type="checkbox" name="garanti" checked={garanti} onChange={(e) => setGaranti(e.target.checked)} /> Garanti kapsamında (müşteriye ücret yansımaz)</label>
        <Yapan teknisyenler={teknisyenler} /></>}
        <label className="flex items-center gap-2"><input type="checkbox" name="istemedi" checked={istemedi} onChange={(e) => setIstemedi(e.target.checked)} /> Önerildi, müşteri istemedi</label>
        {istemedi && <><Girdi name="neden" maxLength={300} placeholder="Neden (isteğe bağlı)" aria-label="Müşteri neden istemedi" className="!w-56" /><span className="text-zinc-500">Ücrete ve stoğa yansımaz, araç yeniden gelince hatırlatılır.</span></>}
        {!istemedi && urun && urun.tur !== "HIZMET" && <span className={depodaki(urun, depoId) < (sayi(miktar) ?? 0) ? "text-red-600" : "text-zinc-500"}>{depolar ? "Bu depoda" : "Stokta"} {depodaki(urun, depoId).toLocaleString("tr-TR")} {urun.birim}{urun.ayrilan ? `, ${urun.ayrilan.toLocaleString("tr-TR")} tanesi bekleyen müşterilere ayrılmış` : ""} · eklenince stoktan düşer</span>}
        {!istemedi && ucret && tutar > 0 && <span className="text-zinc-600">Satır: {tl(tutar)}{garanti ? " (garanti)" : ""}</span>}
      </div>
      {(h.aciklama || h.miktar || h.birimFiyat || h.kdvOrani) && <p className="text-xs text-red-600">{h.aciklama ?? h.miktar ?? h.birimFiyat ?? h.kdvOrani}</p>}
      <Sonuc d={d} />
    </form>
  );
}

/** Hazır iş: parça ve işçilikleri birlikte ekler */
export function PaketFormu({ id, paketler, garantiVarsayilan, depolar }: { id: number; paketler: { id: number; ad: string; uygun: boolean }[]; garantiVarsayilan: boolean; depolar: DepoSecimi | null }) {
  const [d, gonder, bekliyor] = useActionState(servisPaketEkle.bind(null, id) as Eylem, undefined);
  const [paketId, setPaketId] = useState("");
  const uygun = paketler.filter((p) => p.uygun), secenek = (l: typeof paketler) => l.map((p) => <option key={p.id} value={p.id}>{p.ad}</option>);
  const [onaylanan, setOnaylanan] = useState("");
  const [depoId, setDepoId] = useState(depolar?.secili);
  const secim = `${paketId}-${depoId ?? ""}`, onay = d?.onayIste && onaylanan === secim;
  useEffect(() => { if (d?.tamam) setPaketId(""); }, [d]);
  return (
    <form onSubmit={(e) => { setOnaylanan(secim); sifirlamadan(gonder)(e); }} className="mb-3 space-y-2 border-b border-zinc-100 pb-3">
      {onay && <input type="hidden" name="eksiOnay" value="1" />}
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <Secim name="paketId" value={paketId} onChange={(e) => setPaketId(e.target.value)} aria-label="Hazır iş" className="!w-80"><option value="">Hazır iş seçin</option>{uygun.length ? <><optgroup label="Bu modele uygun">{secenek(uygun)}</optgroup>{uygun.length < paketler.length && <optgroup label="Diğer işler">{secenek(paketler.filter((p) => !p.uygun))}</optgroup>}</> : secenek(paketler)}</Secim>
        <DepoAlani secim={depolar} etiket="Parçanın çıkacağı depo" className="max-w-60" deger={depoId} onDegis={setDepoId} />
        <Buton tur="ikincil" disabled={bekliyor || !paketId}>{onay ? "Onayla ve ekle" : "Hazır iş ekle"}</Buton>
        <label className="flex min-h-[2.375rem] items-center gap-2"><input type="checkbox" name="garanti" defaultChecked={garantiVarsayilan} /> Garanti kapsamında</label>
      </div>
      <Sonuc d={d?.onayIste && !onay ? undefined : d} />
    </form>
  );
}

/** Eklenmiş satırın miktarı, fiyatı, KDV'si, adı ve garantisi; miktar farkı stoğa yansır */
export function KalemDuzelt({ id, x, kdvOranlari, ucret, stoklu, teknisyenler }: { teknisyenler: Teknisyen[]; id: number; x: { yapanId: number | null; id: number; iz: string; aciklama: string; miktar: string; birimFiyat: string; kdvOrani: string; garanti: boolean }; kdvOranlari: string[]; ucret: boolean; stoklu: boolean }) {
  return (
    <AcilirPencere dugme="Düzelt" tur="yazi" dugmeSinif="text-xs text-zinc-700 underline-offset-2 hover:underline" genislik="dar" baslik="Satırı düzelt">
      <KalemDuzeltFormu id={id} x={x} kdvOranlari={kdvOranlari} ucret={ucret} stoklu={stoklu} teknisyenler={teknisyenler} />
    </AcilirPencere>
  );
}

function KalemDuzeltFormu({ id, x, kdvOranlari, ucret, stoklu, teknisyenler }: Parameters<typeof KalemDuzelt>[0]) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<ServisDurumu>>(servisKalemDuzelt.bind(null, id, x.id));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      {d?.uyari && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{d.uyari}</p>}
      <input type="hidden" name="iz" value={x.iz} />
      {d?.onayIste && <input type="hidden" name="eksiOnay" value="1" />}
      <Alan etiket="Açıklama" hata={h.aciklama}><Girdi name="aciklama" defaultValue={x.aciklama} required /></Alan>
      <Alan etiket="Miktar" hata={h.miktar}><Girdi name="miktar" inputMode="decimal" defaultValue={x.miktar} required /></Alan>
      {ucret && <>
        <Alan etiket="Birim fiyat (vergiler dahil)" hata={h.birimFiyat}><Girdi name="birimFiyat" inputMode="decimal" defaultValue={x.birimFiyat} /></Alan>
        <Alan etiket="KDV" hata={h.kdvOrani}><Secim name="kdvOrani" defaultValue={x.kdvOrani}>{secenekli(kdvOranlari, x.kdvOrani).map((o) => <option key={o} value={o}>{yuzde(Number(o))}</option>)}</Secim></Alan>
      </>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="garanti" defaultChecked={x.garanti} /> Garanti kapsamında (müşteriye ücret yansımaz)</label>
      {teknisyenler.length > 1 && <Alan etiket="Yapan"><Yapan teknisyenler={teknisyenler} deger={x.yapanId} /></Alan>}
      <p className="text-xs text-zinc-500">{stoklu ? "Miktar değişirse fark stoktan düşer ya da stoğa döner. " : ""}Parçanın kendisi yanlışsa satırı silip doğrusunu ekleyin.</p>
      <FormAlt><Buton disabled={bekliyor}>{d?.onayIste ? "Onayla ve kaydet" : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

/** Satırların ekrandaki ve fişteki sırası; sürükleyerek ya da oklarla */
export function KalemSirasi({ id, kalemler }: { id: number; kalemler: { id: number; ad: string }[] }) {
  return <AcilirPencere dugme="Sırala" tur="yazi" dugmeSinif="text-sm text-zinc-600 hover:underline" genislik="dar" baslik="Satırların sırası"><SiraFormu id={id} kalemler={kalemler} /></AcilirPencere>;
}
function SiraFormu({ id, kalemler }: { id: number; kalemler: { id: number; ad: string }[] }) {
  const [l, setL] = useState(kalemler), [tutulan, setTutulan] = useState<number | null>(null);
  const tasi = (i: number, j: number) => setL((e) => { if (j < 0 || j >= e.length) return e; const y = [...e]; y.splice(j, 0, ...y.splice(i, 1)); return y; });
  const [d, gonder, bekliyor] = useFormEylemi<{ genel?: string; bitti?: { mesaj: string } }>(async () => {
    const y = await servisKalemSirala(id, l.map((x) => x.id));
    return y.hata ? { genel: y.hata } : { bitti: { mesaj: "Sıra kaydedildi." } };
  });
  const ok = "rounded border border-zinc-300 px-2 py-0.5 hover:bg-zinc-50 disabled:opacity-30";
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <ol className="space-y-1 text-sm">
        {l.map((x, i) => (
          <li key={x.id} draggable onDragStart={(e) => { e.dataTransfer.setData("text/plain", x.ad); setTutulan(i); }} onDragEnd={() => setTutulan(null)} onDragOver={(e) => { if (tutulan === null) return; e.preventDefault(); if (tutulan !== i) { tasi(tutulan, i); setTutulan(i); } }}
            className={`flex cursor-grab items-center gap-2 rounded-md border px-2 py-1.5 ${tutulan === i ? "border-marka bg-marka-acik" : "border-zinc-200 bg-white"}`}>
            <span className="w-5 text-right tabular-nums text-zinc-500">{i + 1}</span>
            <span className="min-w-0 flex-1 truncate" title={x.ad}>{x.ad}</span>
            <button type="button" className={ok} disabled={i === 0} onClick={() => tasi(i, i - 1)} aria-label={`${x.ad} yukarı`}>↑</button>
            <button type="button" className={ok} disabled={i === l.length - 1} onClick={() => tasi(i, i + 1)} aria-label={`${x.ad} aşağı`}>↓</button>
          </li>
        ))}
      </ol>
      <p className="text-xs text-zinc-500">Teklifte, teslim fişinde ve satışta aynı sırayla yazar.</p>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Sırayı kaydet"}</Buton></FormAlt>
    </form>
  );
}

/** Müşterinin istemediği satır: silinmez, istenmeyen işlere geçer */
export function KalemIstemedi({ id, kalemId, ad, stoklu }: { id: number; kalemId: number; ad: string; stoklu: boolean }) {
  return (
    <AcilirPencere dugme="İstemedi" tur="yazi" dugmeSinif="text-xs text-zinc-700 underline-offset-2 hover:underline" genislik="dar" baslik="Müşteri istemedi">
      <IstemediFormu id={id} kalemId={kalemId} ad={ad} stoklu={stoklu} />
    </AcilirPencere>
  );
}
function IstemediFormu({ id, kalemId, ad, stoklu }: Parameters<typeof KalemIstemedi>[0]) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<ServisDurumu>>(servisKalemIstemedi.bind(null, id, kalemId));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <p className="text-sm"><b>{ad}</b> ücretten düşer{stoklu ? ", parça stoğa döner" : ""}. Teslim fişinde istenmeyen iş olarak yazar, araç yeniden gelince hatırlatılır.</p>
      <Alan etiket="Neden (isteğe bağlı)"><Girdi name="neden" maxLength={300} placeholder="Ör. Pahalı buldu, gelecek bakımda yaptıracak" /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Müşteri istemedi"}</Buton></FormAlt>
    </form>
  );
}

/** İstenmeyen işi bu kayda satır olarak ekler; fiyatı bugünkü fiyattır */
export function IstenmeyenEkle({ id, istenmeyenId }: { id: number; istenmeyenId: number }) {
  const [d, gonder, bekliyor] = useActionState(servisKalemEkle.bind(null, id) as Eylem, undefined);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="inline-flex flex-wrap items-center justify-end gap-2">
      <input type="hidden" name="istenmeyenId" value={istenmeyenId} />
      {d?.onayIste && <input type="hidden" name="eksiOnay" value="1" />}
      {(d?.uyari || d?.genel) && <span role="alert" className="whitespace-normal text-xs text-red-700">{d.uyari?.replace("tekrar Ekle'ye basın", "yeniden basın") ?? d.genel}</span>}
      <button disabled={bekliyor} className="text-xs text-blue-700 hover:underline disabled:opacity-50">{d?.onayIste ? "Onayla ve ekle" : "Kayda ekle"}</button>
    </form>
  );
}

export function KalemSilButonu({ id, kalemId }: { id: number; kalemId: number }) {
  const [bekliyor, baslat] = useTransition();
  return (
    <button type="button" disabled={bekliyor} onClick={() => confirm("Satır silinsin mi? Parça stoğa geri girer.") && baslat(() => servisKalemSil(id, kalemId))} className="text-xs text-red-600 hover:underline disabled:opacity-50">
      Sil
    </button>
  );
}

/** Teslim: ödeme alınır (bölünebilir); tahsil edilmeyen kısım müşterinin hesabına yazılır */
/** kapora: bu servis için alınan para, ücretten kendiliğinden düşer. alacak: müşterinin satışa sayılmamış başka parası; ödeme onu düşerek önerilir, kasiyer tamamını alırsa kapora müşterinin hesabında kalır */
export function TeslimFormu({ kapora, kaporaYazarKasa, muhasebede, sorumluluk, id, tutar, alacak, vkn, fisSiniri, hesaplar, musteri }: { kapora: number; kaporaYazarKasa: boolean; muhasebede: boolean; sorumluluk: string | null; id: number; vkn: string | null; fisSiniri: number | null; tutar: number; alacak: number; hesaplar: OdemeHesaplari; musteri: string }) {
  const [d, gonder, bekliyor] = useActionState(servisTeslimEt.bind(null, id) as Eylem, undefined);
  const h = d?.hatalar ?? {}, borc = para(Math.max(0, tutar - kapora));
  const [odemeler, setOdemeler] = useState<Odeme[]>(() => (!muhasebede && borc - alacak >= 0.01 ? [yeniOdeme()] : []));
  const toplam = para(odemeler.reduce((t, o) => t + (sayi(o.tutar) ?? 0), 0));
  const dusulen = Math.max(0, Math.min(alacak, para(borc - toplam))), kalan = para(borc - toplam - dusulen);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      {d?.onayIste && <input type="hidden" name="acikOnay" value="1" />}
      {d?.limitOnay && <input type="hidden" name="limitOnay" value={d.limitOnay} />}
      <Alan etiket="Teslim alan" hata={h.teslimAlan} className="max-w-sm"><Girdi name="teslimAlan" defaultValue={musteri} /></Alan>
      {tutar > 0 ? (
        <>
          <p className="text-sm">Müşteriden alınacak: <b>{tl(Math.max(0, para(borc - alacak)))}</b>{(alacak > 0 || kapora > 0) && <span className="ml-2 text-zinc-600">(servis ücreti {tl(tutar)})</span>}{!muhasebede && Math.abs(kalan) >= 0.01 && <span className="ml-2 text-amber-700">Ödemeler: {tl(toplam)}</span>}</p>
          {!muhasebede && !toplam && kalan >= 0.01 && <p className="text-xs text-zinc-500">Ödemeyi aldıysanız yöntemini seçin, tutar kendiliğinden dolar. Alınmadıysa boş bırakın; tutar müşterinin borcuna yazılır.</p>}
          {kapora > 0 && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">Bu servis için alınan <b>{tl(Math.min(kapora, tutar))}</b> kapora ücretten düşüldü.{kapora - tutar >= 0.01 && ` Fazlası ${tl(para(kapora - tutar))}, müşterinin alacağı olarak kalır.`}</p>}
          {alacak > 0 && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">Müşterinin {tl(alacak)} alacağı var (önceki ödeme). {dusulen > 0 ? <b>{tl(dusulen)} bu servisten düşülecek.</b> : "Ücretin tamamı ayrıca alınıyor; bu para müşterinin hesabında kalır."}</p>}
          {!muhasebede && <><OdemeSatirlari hesaplar={hesaplar} odemeler={odemeler} kalan={kalan} guncelle={(a, v) => setOdemeler((l) => l.map((o) => (o.anahtar === a ? { ...o, ...v } : o)))} sil={(a) => setOdemeler((l) => l.filter((o) => o.anahtar !== a))} />
          <Buton type="button" tur="ikincil" onClick={() => setOdemeler((l) => [...l, yeniOdeme()])}>Ödeme satırı ekle</Buton></>}
          {h.odemeler && <p className="text-xs text-red-600">{h.odemeler}</p>}
          {!muhasebede && kalan >= 0.01 && <Alan etiket={`Borca kalan ${tl(kalan)} için vade`} hata={h.vade} className="max-w-60"><Girdi name="vade" type="date" /></Alan>}
          <Alan etiket={muhasebede ? "Ödeme notu (muhasebe görür)" : "Ödeme notu (muhasebe görür, isteğe bağlı)"}><Girdi name="odemeNotu" maxLength={NOT_SINIRI} placeholder={muhasebede ? "Ör. 3.300 TL nakit alındı, kasada" : "Ör. Kalanı cuma günü havale edecek"} /></Alan>
          {muhasebede && <p className="text-xs text-zinc-500">Parayı aldıysanız tutarını ve nasıl alındığını yazın, almadıysanız onu yazın. Kayıt muhasebenin Fatura kesilecekler listesine düşer; faturayı ve ödemeyi muhasebe işler.</p>}
          {!muhasebede && <SatisBelgesi engel={fisEngeli({ aracli: false, vkn, tutar, sinir: fisSiniri })} fisOner={fisOnerilir({ eskiler: kaporaYazarKasa && dusulen < 0.01, kalan: borc, odemeler: odemeler.map((o) => ({ tutar: sayi(o.tutar) ?? 0, yazarKasa: !!hesaplar.yontemler.find((y) => String(y.id) === o.yontem)?.yazarKasa })) })} />}
        </>
      ) : (
        <p className="text-sm text-zinc-600">Ücretli kalem yok; satış ve tahsilat oluşmaz.</p>
      )}
      {sorumluluk !== null && <details className="rounded-md border border-zinc-200 p-3" open={!!h.imza || undefined}>
        <summary className="cursor-pointer text-sm font-medium">Teslim alan ekranda imzalasın (isteğe bağlı)</summary>
        <div className="mt-3"><ServisImzasi metin={sorumluluk} etiket="Teslim alanın imzası" hatalar={h} /></div>
      </details>}
      {d?.uyari && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{d.uyari}</p>}
      <FormAlt><Buton disabled={bekliyor}>{d?.onayIste ? "Onaylıyorum, teslim et" : "Teslim et"}</Buton></FormAlt>
    </form>
  );
}

export function IptalFormu({ id }: { id: number }) {
  const [d, gonder, bekliyor] = useActionState(servisIptal.bind(null, id) as Eylem, undefined);
  const [acik, setAcik] = useState(false);
  if (!acik) return <button type="button" onClick={() => setAcik(true)} className="text-sm text-red-600 hover:underline">Kaydı iptal et</button>;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-2">
      <Alan etiket="İptal nedeni" hata={d?.hatalar?.neden}><Girdi name="neden" placeholder="Ör. Müşteri onarımı istemedi, cihazı geri aldı" /></Alan>
      <p className="text-xs text-zinc-500">Kullanılan parçalar stoğa geri girer. Kayıt silinmez.</p>
      <div className="flex gap-2"><Buton tur="tehlike" disabled={bekliyor}>İptal et</Buton><Buton type="button" tur="ikincil" onClick={() => setAcik(false)}>Vazgeç</Buton></div>
      <Sonuc d={d} />
    </form>
  );
}

/** Müşteri bildirimini elle gönderir; daha önce gittiyse sorar */
export function SmsGonderButonu({ id, olay, gitti }: { id: number; olay: string; gitti: boolean }) {
  const [d, gonder, bekliyor] = useActionState(servisSmsGonder.bind(null, id) as Eylem, undefined);
  return (
    <form onSubmit={(e) => { if (gitti && !confirm("Bu mesaj müşteriye gitmiş görünüyor. Bir kez daha gönderilsin mi?")) return e.preventDefault(); sifirlamadan(gonder)(e); }} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="olay" value={olay} />
      <Buton tur="ikincil" disabled={bekliyor}>{gitti ? "Yeniden gönder" : "SMS gönder"}</Buton>
      <Sonuc d={d} />
    </form>
  );
}

/** Taslak seçilir, kayıttaki bilgilerle dolar; gönderilmeden önce düzenlenebilir ya da baştan yazılabilir */
export function SmsYazFormu({ id, taslaklar, alanlar, turkce }: { id: number; taslaklar: { id: number; ad: string; metin: string }[]; alanlar: SmsAlanlari; turkce: boolean }) {
  const [d, gonder, bekliyor] = useActionState(servisSmsGonder.bind(null, id) as Eylem, undefined);
  const [secili, setSecili] = useState("");
  const [metin, setMetin] = useState("");
  useEffect(() => { if (d?.tamam) { setSecili(""); setMetin(""); } }, [d]);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="mt-2 space-y-2">
      <input type="hidden" name="taslak" value={secili} />
      <Secim value={secili} aria-label="Taslak" onChange={(e) => { const t = taslaklar.find((x) => x.ad === e.target.value); setSecili(e.target.value); setMetin(t ? sablonDoldur(t.metin, alanlar) : ""); }}>
        <option value="">Taslak seçin ya da aşağıya yazın</option>
        {taslaklar.map((t) => <option key={t.id} value={t.ad}>{t.ad}</option>)}
      </Secim>
      <SmsYazi name="metin" etiket="SMS metni" deger={metin} yaz={setMetin} alanlar={alanlar} turkce={turkce} hata={metin.trim() ? yaziHatasi(metin, alanlar) : null} />
      <div className="flex flex-wrap items-center gap-3"><Buton tur="ikincil" disabled={bekliyor || !metin.trim()}>Bu mesajı gönder</Buton><Sonuc d={d} /></div>
    </form>
  );
}

/** Sıradaki mesaj: vazgeçilebilir; sonucu görünsün diye sayfa ara sıra tazelenir */
export function SmsBekliyor({ id, mesajId, vazgec }: { id: number; mesajId: number; vazgec: boolean }) {
  const router = useRouter();
  const [bekliyor, baslat] = useTransition();
  useEffect(() => { const t = setInterval(() => router.refresh(), 20_000); return () => clearInterval(t); }, [router]);
  if (!vazgec) return null;
  return <button type="button" disabled={bekliyor} onClick={() => baslat(() => servisSmsVazgec(id, mesajId))} className="text-xs text-red-600 hover:underline disabled:opacity-50">Gönderme</button>;
}

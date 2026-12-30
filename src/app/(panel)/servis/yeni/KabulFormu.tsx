"use client";
import { IstenmeyenHatirlatma } from "@/components/IstenmeyenHatirlatma";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BenzerMusteriler } from "@/components/BenzerMusteriler";
import { CariUyarisi } from "@/components/CariUyarisi";
import { useOkTuslari } from "@/components/okTuslari";
import { cariYeri, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { MusteriAraclari, servisAra } from "@/components/MusteriAraclari";
import { FotoSecici } from "@/components/FotoSecici";
import { ServisImzasi } from "@/components/ServisImzasi";
import { Alan, Buton, Etiket, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { cihazAdi, type Cihaz } from "@/lib/cihazHesap";
import { servisKabulKaydet } from "../eylem";
import type { ServisArama } from "../ara/route";

/** Randevudan gelen araç: form dolu açılır, kaydedince randevu "geldi" olur */
export type KabulRandevusu = { id: number; cari: CariBulunan | null; musteriAd: string; telefon: string; cihaz: string; marka: string; model: string; seriNo: string; plaka: string; konu: string; teknisyenId: string };

const gun = (s: string) => s.slice(0, 10).split("-").reverse().join(".");
const SECENEK = "flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-zinc-50";
const alanlari = (c: Cihaz) => ({ marka: c.marka ?? "", model: c.model ?? "", seriNo: c.seriNo ?? "", plaka: c.plaka ?? "" });

/** sorumluluk: ekranda imzalatılacak metin; ekranda imza kapalıysa null.
 * Önce kim geldiği bulunur (ad, telefon, kimlik no, şase ya da plaka); kayıtlı müşterinin bilinen araçları tek dokunuşla forma gelir. */
export function KabulFormu({ randevu, ilkCari, ilkCihaz, kartGorur, fotoSinir, sorumluluk, ucret, cihazlar, teknisyenler, firmalar, sozOnerisi }: { randevu: KabulRandevusu | null; ilkCari: CariBulunan | null; ilkCihaz: Cihaz | null; kartGorur: boolean; fotoSinir: number; sorumluluk: string | null; ucret: boolean; cihazlar: string[]; teknisyenler: { id: number; adSoyad: string }[]; firmalar: { id: number; unvan: string }[]; sozOnerisi: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(servisKabulKaydet);
  const h = d?.hatalar ?? {};
  const [arama, setArama] = useState("");
  const [bulunan, setBulunan] = useState<ServisArama & { q: string }>({ musteriler: [], cihazlar: [], q: "" });
  const [arac, setArac] = useState<Cihaz | null>(ilkCihaz);
  const [cari, setCari] = useState<CariBulunan | null>(ilkCari);
  const [yeni, setYeni] = useState({ musteriAd: randevu?.musteriAd ?? "", musteriTelefon: randevu?.telefon ?? "" });
  const [alanlar, setAlanlar] = useState({
    cihaz: ilkCihaz?.cihaz && cihazlar.includes(ilkCihaz.cihaz) ? ilkCihaz.cihaz : randevu?.cihaz ?? cihazlar[0] ?? "",
    ...(ilkCihaz ? alanlari(ilkCihaz) : { marka: randevu?.marka ?? "", model: randevu?.model ?? "", seriNo: randevu?.seriNo ?? "", plaka: randevu?.plaka ?? "" }),
  });
  const [garanti, setGaranti] = useState(false);
  const [gizle, setGizle] = useState<unknown>(null); // müşterisi seçilmiş uyarı
  const sira = useRef(0);
  const q = arama.trim();

  useEffect(() => {
    if (q.length < 2) return;
    const no = ++sira.current;
    const t = setTimeout(async () => {
      const l = await servisAra(`q=${encodeURIComponent(q)}`);
      if (no === sira.current) setBulunan({ ...l, q });
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  const cihazSec = (a: Cihaz) => {
    setArac(a);
    setAlanlar((x) => ({ ...alanlari(a), cihaz: a.cihaz && cihazlar.includes(a.cihaz) ? a.cihaz : x.cihaz }));
    if (a.sahibi && !cari) setCari(a.sahibi);
    setArama("");
  };
  const baskaArac = () => { setArac(null); setAlanlar((x) => ({ ...x, marka: "", model: "", seriNo: "", plaka: "" })); };
  const cariSec = (c: CariBulunan | null) => {
    // önceki müşterinin aracı yeni seçilene kalmasın
    if (cari && arac && c?.id !== arac.sahibi?.id) baskaArac();
    setCari(c);
    setArama("");
  };
  const yeniMusteri = () => { setYeni(/^[\d\s()+-]+$/.test(q) ? { musteriAd: "", musteriTelefon: q } : { musteriAd: q, musteriTelefon: "" }); setArama(""); };
  const alan = (k: keyof typeof alanlar) => ({
    name: k, value: alanlar[k],
    onChange: (e: { target: { value: string } }) => { if (k === "seriNo") setArac(null); setAlanlar((x) => ({ ...x, [k]: e.target.value })); },
  });
  const yeniAlan = (k: keyof typeof yeni) => ({ name: k, value: yeni[k], onChange: (e: { target: { value: string } }) => setYeni((x) => ({ ...x, [k]: e.target.value })) });
  const acik = q.length >= 2 && bulunan.q === q, bos = !bulunan.musteriler.length && !bulunan.cihazlar.length;
  const benzer = d?.benzer && d.benzer !== gizle && !cari ? d.benzer : null;
  // ok tuşları müşteri, araç ve "yeni müşteri" satırlarında sırayla gezer
  const secimler = acik ? [...bulunan.musteriler.map((c) => () => cariSec(c)), ...bulunan.cihazlar.map((a) => () => cihazSec(a)), ...(cari ? [] : [yeniMusteri])] : [];
  const { imlec, tus } = useOkTuslari({ adet: secimler.length, anahtar: bulunan, sec: (i) => secimler[i](), kapat: () => setArama("") });
  const secenek = (i: number) => `${i === imlec ? "bg-zinc-100 " : ""}${SECENEK}`;

  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      {randevu && <><input type="hidden" name="randevuId" value={randevu.id} /><p className="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-800">{randevu.musteriAd} randevusundan dolduruldu. Kaydedince randevu &quot;Geldi&quot; olur.</p></>}
      <input type="hidden" name="cariId" value={cari?.id ?? ""} />
      <input type="hidden" name="aracId" value={arac?.aracId ?? ""} />
      <Kart baslik="Müşteri">
        <Alan etiket={cari ? "Başka müşteri ya da araç ara" : "Kayıtlı müşteriyi ya da aracını ara"} hata={h.musteri} className="relative max-w-3xl">
          <Girdi value={arama} onChange={(e) => setArama(e.target.value)} placeholder="Ad, telefon, TCKN / VKN, şase ya da plaka" autoComplete="off" autoFocus={!cari && !randevu}
            onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); tus(e); }} />
          {acik && (
            <div className="absolute z-10 mt-1 max-h-96 w-full overflow-y-auto rounded-md border border-zinc-200 bg-white text-sm shadow-lg">
              {bulunan.musteriler.length > 0 && <p className="bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-500">Müşteriler</p>}
              {bulunan.musteriler.map((c, i) => <button key={c.id} type="button" onClick={() => cariSec(c)} className={secenek(i)}><span className="font-medium">{c.unvan}</span><span className="text-xs text-zinc-500">{cariYeri(c)}</span></button>)}
              {bulunan.cihazlar.length > 0 && <p className="bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-500">Araç ve cihazlar</p>}
              {bulunan.cihazlar.map((a, i) => (
                <button key={a.anahtar} type="button" onClick={() => cihazSec(a)} className={secenek(bulunan.musteriler.length + i)}>
                  <span><span className="font-medium">{cihazAdi(a)}</span> <span className="font-mono text-xs text-zinc-500">{[a.seriNo, a.plaka].filter(Boolean).join(" · ")}</span></span>
                  <span className="text-xs text-zinc-500">{a.sahibi?.unvan ?? "stokta"}</span>
                </button>
              ))}
              {bos && <p className="px-3 py-2 text-zinc-500">Kayıt bulunamadı.</p>}
              {!cari && <button type="button" onClick={yeniMusteri} className={`${secenek(secimler.length - 1)} border-t border-zinc-200 font-medium`}>Yeni müşteri: {q}</button>}
            </div>
          )}
        </Alan>
        {cari ? (
          <div className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-zinc-50 px-3 py-2">
              <span className="font-semibold">{cari.unvan}</span>
              <span className="text-sm text-zinc-600">{cariYeri(cari)}</span>
              {kartGorur && <Link href={`/musteriler/${cari.id}`} target="_blank" className="text-sm text-zinc-600 underline">Müşteri kartı</Link>}
              <button type="button" onClick={() => cariSec(null)} className="text-sm text-zinc-600 underline">Müşteriyi kaldır</button>
            </div>
            <CariUyarisi metin={cari.uyari} />
            {arac?.sahibi && arac.sahibi.id !== cari.id && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Bu araç son olarak {arac.sahibi.unvan} adına kayıtlı. <button type="button" onClick={() => setCari(arac.sahibi)} className="font-medium underline">Müşteriyi {arac.sahibi.unvan} yap</button></p>
            )}
            <MusteriAraclari cariId={cari.id} secili={arac?.anahtar} onSec={cihazSec} onBaska={baskaArac} />
          </div>
        ) : (
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            <Alan etiket="Kayıtlı değilse adı soyadı"><Girdi {...yeniAlan("musteriAd")} /></Alan>
            <Alan etiket="Telefon" hata={h.musteriTelefon}><Girdi {...yeniAlan("musteriTelefon")} inputMode="tel" placeholder="5xx xxx xx xx" /></Alan>
            <Alan etiket="TCKN / VKN (isteğe bağlı)" hata={h.musteriKimlik}><Girdi name="musteriKimlik" inputMode="numeric" /></Alan>
          </div>
        )}
        {benzer && <div className="mt-3"><BenzerMusteriler b={benzer} onSec={(c) => { setGizle(benzer); cariSec(c); }} /></div>}
      </Kart>
      <div className="esit grid gap-4 xl:grid-cols-2">
      <div className="space-y-4">
      <Kart baslik="Araç / cihaz">
        <div className="grid gap-3 md:grid-cols-3">
          {arac && (
            <div className="flex flex-wrap items-center gap-2 text-sm md:col-span-3">
              {arac.garanti ? (arac.garanti.gecerli ? <Etiket renk="yesil">Garanti {gun(arac.garanti.bitis)} tarihine kadar</Etiket> : <Etiket renk="kirmizi">Garanti {gun(arac.garanti.bitis)} tarihinde bitti</Etiket>) : <Etiket>Garanti kaydı yok</Etiket>}
              {arac.servisSayisi > 0 && <Etiket renk="mavi">{arac.servisSayisi} önceki servis kaydı</Etiket>}
              {arac.garanti?.kapsam && <span className="text-xs text-zinc-500">Kapsam: {arac.garanti.kapsam}</span>}
            </div>
          )}
          <Alan etiket="Cihaz türü" hata={h.cihaz}>
            <Secim {...alan("cihaz")}>{cihazlar.map((c) => <option key={c}>{c}</option>)}</Secim>
          </Alan>
          <Alan etiket="Marka"><Girdi {...alan("marka")} /></Alan>
          <Alan etiket="Model"><Girdi {...alan("model")} /></Alan>
          <Alan etiket="Şase / seri no"><Girdi {...alan("seriNo")} className="font-mono" /></Alan>
          <Alan etiket="Plaka"><Girdi {...alan("plaka")} /></Alan>
          <div className="grid grid-cols-[1fr_6rem] gap-2">
            <Alan etiket="Km / saat" hata={h.sayac}><Girdi name="sayac" inputMode="numeric" /></Alan>
            <Alan etiket="Birim"><Secim name="sayacBirim"><option value="km">km</option><option value="saat">saat</option></Secim></Alan>
          </div>
        </div>
      </Kart>
      <Kart baslik="Fotoğraflar (isteğe bağlı)">
        <p className="mb-3 text-xs text-zinc-500">Aracın geldiği hali: çizik, hasar, kilometre göstergesi. Telefondan açıldığında doğrudan çekilebilir. Sonradan da eklenir.</p>
        <FotoSecici sinir={fotoSinir} hata={h.foto} />
      </Kart>
      </div>
      <div className="space-y-4">
      <Kart baslik="Arıza ve kabul">
        <div className="grid gap-3 md:grid-cols-2">
          <Alan etiket="Müşterinin bildirdiği arıza / istek" hata={h.sikayet} className="md:col-span-2"><MetinAlani name="sikayet" rows={3} defaultValue={randevu?.konu} placeholder="Ör. Soğukta geç çalışıyor, 4x4 devreye girmiyor. Periyodik bakım." /></Alan>
          <Alan etiket="Teslim alınanlar (anahtar, aksesuar, belge)"><MetinAlani name="teslimAlinanlar" rows={2} placeholder="Ör. 1 anahtar, ruhsat, ön çanta" /></Alan>
          <Alan etiket="Kabuldeki görünür durum (çizik, hasar)"><MetinAlani name="gorselDurum" rows={2} placeholder="Ör. Sağ ön çamurlukta çizik, yakıt yarım depo" /></Alan>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="garanti" checked={garanti} onChange={(e) => setGaranti(e.target.checked)} /> Garanti kapsamında</label>
          <p className="self-center text-xs text-zinc-500">İş ücretsiz yapılacaksa işaretleyin. Garantisi süren araçta da bakım ücretliyse boş bırakın.</p>
          {ucret && <Alan etiket="Tahmini ücret (vergiler dahil, isteğe bağlı)" hata={h.tahminiTutar}><Girdi name="tahminiTutar" inputMode="decimal" /></Alan>}
          <Alan etiket="Müşteriye söylenen teslim günü" hata={h.sozTarihi}><Girdi name="sozTarihi" type="date" defaultValue={sozOnerisi} /></Alan>
          {teknisyenler.length > 0 && (
            <Alan etiket="Teknisyen">
              <Secim name="teknisyenId" defaultValue={randevu?.teknisyenId ?? ""}><option value="">Atanmadı</option>{teknisyenler.map((t) => <option key={t.id} value={t.id}>{t.adSoyad}</option>)}</Secim>
            </Alan>
          )}
          {firmalar.length > 1 && (
            <Alan etiket="Firma">
              <Secim name="firmaId" defaultValue="">{firmalar.map((f) => <option key={f.id} value={f.id}>{f.unvan}</option>)}</Secim>
            </Alan>
          )}
        </div>
      </Kart>
      {sorumluluk !== null && <Kart baslik="Müşteri imzası (isteğe bağlı)"><ServisImzasi metin={sorumluluk} ad="" etiket="Müşterinin imzası" hatalar={h} /></Kart>}
      </div>
      </div>
      <IstenmeyenHatirlatma cariId={cari?.id} aracId={arac?.aracId} {...alanlar} />
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : benzer ? "Farklı kişi, yeni kart aç ve kaydet" : "Servis kaydını aç"}</Buton></FormAlt>
    </form>
  );
}

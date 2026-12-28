"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { useEffect, useRef, useState } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { FotoSecici } from "@/components/FotoSecici";
import { ServisImzasi } from "@/components/ServisImzasi";
import { Alan, Buton, Etiket, Girdi, HataKutusu, Kart, MetinAlani, Secim } from "@/components/ui";
import { servisKabulKaydet } from "../eylem";
import type { ServisAraci } from "../arac/route";

/** Randevudan gelen araç: form dolu açılır, kaydedince randevu "geldi" olur */
export type KabulRandevusu = { id: number; cari: CariBulunan | null; musteriAd: string; telefon: string; cihaz: string; marka: string; model: string; seriNo: string; plaka: string; konu: string; teknisyenId: string };

export function KabulFormu({ randevu, fotoSinir, sorumluluk, ucret, cihazlar, teknisyenler, firmalar, sozOnerisi }: { randevu: KabulRandevusu | null; fotoSinir: number; sorumluluk: string; ucret: boolean; cihazlar: string[]; teknisyenler: { id: number; adSoyad: string }[]; firmalar: { id: number; unvan: string }[]; sozOnerisi: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(servisKabulKaydet);
  const h = d?.hatalar ?? {};
  const [arama, setArama] = useState("");
  const [adaylar, setAdaylar] = useState<ServisAraci[]>([]);
  const [arac, setArac] = useState<ServisAraci | null>(null);
  const [cari, setCari] = useState<CariBulunan | null>(randevu?.cari ?? null);
  const [cariAnahtar, setCariAnahtar] = useState(0);
  const [musteriYazi, setMusteriYazi] = useState(randevu && !randevu.cari ? randevu.musteriAd : "");
  const [alanlar, setAlanlar] = useState(randevu ? { cihaz: randevu.cihaz, marka: randevu.marka, model: randevu.model, seriNo: randevu.seriNo, plaka: randevu.plaka } : { cihaz: cihazlar[0] ?? "", marka: "", model: "", seriNo: "", plaka: "" });
  const [garanti, setGaranti] = useState(false);
  const sira = useRef(0);

  useEffect(() => {
    if (arac || arama.trim().length < 4) return setAdaylar([]);
    const no = ++sira.current;
    const t = setTimeout(async () => {
      const r = await fetch(`/servis/arac?q=${encodeURIComponent(arama.trim())}`).catch(() => null);
      const l: ServisAraci[] = r?.ok ? await r.json() : [];
      if (no === sira.current) setAdaylar(l);
    }, 300);
    return () => clearTimeout(t);
  }, [arama, arac]);

  const aracSec = (a: ServisAraci) => {
    setArac(a);
    setAdaylar([]);
    setAlanlar((x) => ({ ...x, marka: a.marka ?? "", model: a.model ?? "", seriNo: a.sase, plaka: a.plaka ?? "" }));
    if (a.sahibi && !cari) { setCari(a.sahibi); setCariAnahtar((n) => n + 1); }
  };
  const alan = (k: keyof typeof alanlar) => ({ name: k, value: alanlar[k], onChange: (e: { target: { value: string } }) => setAlanlar((x) => ({ ...x, [k]: e.target.value })) });

  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      {randevu && <><input type="hidden" name="randevuId" value={randevu.id} /><p className="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-800">{randevu.musteriAd} randevusundan dolduruldu. Kaydedince randevu &quot;Geldi&quot; olur.</p></>}
      <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="space-y-4">
      <Kart baslik="Araç / cihaz">
        <div className="grid gap-3 md:grid-cols-3">
          <Alan etiket="Bizden alınan araç mı? Şase ya da plaka ile bul" className="relative md:col-span-3">
            <input type="hidden" name="aracId" value={arac?.id ?? ""} />
            <Girdi value={arac ? `${arac.sase}${arac.plaka ? ` · ${arac.plaka}` : ""}` : arama} onChange={(e) => { setArac(null); setArama(e.target.value); }} placeholder="En az 4 karakter; bulunamazsa aşağıya elle yazın" autoComplete="off" />
            {adaylar.length > 0 && (
              <ul className="absolute z-10 mt-1 w-full rounded-md border border-zinc-200 bg-white text-sm shadow">
                {adaylar.map((a) => (
                  <li key={a.id}>
                    <button type="button" onClick={() => aracSec(a)} className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left hover:bg-zinc-50">
                      <span><span className="font-mono">{a.sase}</span> · {[a.marka, a.model, a.yil].filter(Boolean).join(" ")}{a.plaka ? ` · ${a.plaka}` : ""}</span>
                      <span className="text-xs text-zinc-500">{a.sahibi?.unvan ?? "stokta"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Alan>
          {arac && (
            <div className="flex flex-wrap items-center gap-2 text-sm md:col-span-3">
              {arac.garanti ? (arac.garanti.gecerli ? <Etiket renk="yesil">Garanti {arac.garanti.bitis.split("-").reverse().join(".")} tarihine kadar</Etiket> : <Etiket renk="kirmizi">Garanti {arac.garanti.bitis.split("-").reverse().join(".")} tarihinde bitti</Etiket>) : <Etiket>Garanti kaydı yok</Etiket>}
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
            <Alan etiket="Kilometre / çalışma saati" hata={h.sayac}><Girdi name="sayac" inputMode="numeric" /></Alan>
            <Alan etiket="Birim"><Secim name="sayacBirim"><option value="km">km</option><option value="saat">saat</option></Secim></Alan>
          </div>
        </div>
      </Kart>

      <Kart baslik="Müşteri">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="md:col-span-3">
            <CariSecici key={cariAnahtar} etiket="Kayıtlı müşteri" ilk={cari} hata={h.musteri} onSec={setCari} onYazi={setMusteriYazi} />
          </div>
          {!cari && (
            <>
              <Alan etiket="Yeni müşteri adı soyadı"><Girdi name="musteriAd" defaultValue={musteriYazi} key={musteriYazi ? "y" : "b"} /></Alan>
              <Alan etiket="Telefon" hata={h.musteriTelefon}><Girdi name="musteriTelefon" defaultValue={randevu?.telefon} inputMode="tel" placeholder="5xx xxx xx xx" /></Alan>
              <Alan etiket="TCKN / VKN (isteğe bağlı)" hata={h.musteriKimlik}><Girdi name="musteriKimlik" inputMode="numeric" /></Alan>
              <p className="text-xs text-zinc-500 md:col-span-3">Aynı telefon ya da kimlik numarasıyla kayıtlı müşteri varsa yenisi açılmaz, o kullanılır.</p>
            </>
          )}
        </div>
      </Kart>

      </div>
      <Kart baslik="Arıza ve kabul">
        <div className="grid gap-3 md:grid-cols-2">
          <Alan etiket="Müşterinin bildirdiği arıza / istek" hata={h.sikayet} className="md:col-span-2"><MetinAlani name="sikayet" rows={3} defaultValue={randevu?.konu} placeholder="Ör. Soğukta geç çalışıyor, 4x4 devreye girmiyor. Periyodik bakım." /></Alan>
          <Alan etiket="Teslim alınanlar (anahtar, aksesuar, belge)"><MetinAlani name="teslimAlinanlar" rows={2} placeholder="Ör. 1 anahtar, ruhsat, ön çanta" /></Alan>
          <Alan etiket="Kabuldeki görünür durum (çizik, hasar)"><MetinAlani name="gorselDurum" rows={2} placeholder="Ör. Sağ ön çamurlukta çizik" /></Alan>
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
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Kart baslik="Fotoğraflar (isteğe bağlı)">
          <p className="mb-3 text-xs text-zinc-500">Aracın geldiği hali: çizik, hasar, kilometre göstergesi. Telefondan açıldığında doğrudan çekilebilir. Sonradan da eklenir.</p>
          <FotoSecici sinir={fotoSinir} hata={h.foto} />
        </Kart>
        <Kart baslik="Müşteri imzası (isteğe bağlı)"><ServisImzasi metin={sorumluluk} ad="" etiket="Müşterinin imzası" hatalar={h} /></Kart>
      </div>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Servis kaydını aç"}</Buton></FormAlt>
    </form>
  );
}

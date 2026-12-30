"use client";
import Link from "next/link";
import { DosyaSec } from "@/components/DosyaSec";
import { useState } from "react";
import type { IzinTur } from "@prisma/client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { kucult } from "@/components/resim";
import { Alan, Buton, Etiket, Girdi, HataKutusu, Kart } from "@/components/ui";
import { IZIN_TUR_AD, KANAL_AD, RET_YAZISI, istegeBagli } from "@/lib/akisHesap";
import { izinKaydet } from "../eylem";
import { ImzaAlani } from "@/components/ImzaAlani";

export type IzinMetniGorunum = { id: number; ad: string; tur: IzinTur; icerik: string; beyan: string; imzaGerekli: boolean; hukukOnayi: boolean; ozet: string; onceki: string | null; secili: boolean };

function BelgeSecici({ ad }: { ad: string }) {
  const [mesaj, setMesaj] = useState("");
  return (
    <Alan etiket="İmzalı kâğıdın fotoğrafı (önerilir)">
      <DosyaSec
        yazi="Fotoğraf seç" name={ad} accept="image/*"
        onChange={async (e) => {
          const el = e.currentTarget, f = el.files?.[0];
          if (!f) return setMesaj("");
          try {
            const d = new DataTransfer();
            d.items.add(await kucult(f));
            el.files = d.files;
            setMesaj("Fotoğraf hazır.");
          } catch { el.value = ""; setMesaj("Fotoğraf okunamadı; JPEG ya da PNG seçin."); }
        }}
      />
      {mesaj && <span className="mt-1 block text-xs text-zinc-500">{mesaj}</span>}
    </Alan>
  );
}

export function IzinFormu({ surecId, cariId, kisi, metinler }: { surecId: number | null; cariId: number | null; kisi: { ad: string; telefon: string; eposta: string; kurumsal: boolean }; metinler: IzinMetniGorunum[] }) {
  const [d, gonder, bekliyor] = useFormEylemi(izinKaydet.bind(null, { surecId, cariId }));
  const [yontem, setYontem] = useState<"EKRAN" | "KAGIT">("EKRAN");
  const [acik, setAcik] = useState<number[]>(() => metinler.filter((m) => m.secili).map((m) => m.id));
  const [cevap, setCevap] = useState<Record<number, "onay" | "ret">>({});
  const h = d?.hatalar ?? {};
  const taslak = metinler.filter((m) => acik.includes(m.id) && !m.hukukOnayi);
  const adres = `${surecId ? `surec=${surecId}` : `cari=${cariId}`}`;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.hata ?? h.genel} />
      <div className="esit grid gap-4 xl:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="space-y-4 self-start max-xl:self-auto xl:sticky xl:top-20">
          <Kart baslik="İzni veren kişi">
            <div className="space-y-3">
              <Alan etiket={kisi.kurumsal ? "Kurum adına imzalayanın adı soyadı" : "Ad soyad"} hata={h.adSoyad}><Girdi name="adSoyad" defaultValue={kisi.kurumsal ? "" : kisi.ad} required className="uppercase" /></Alan>
              <Alan etiket="Telefon" hata={h.telefon}><Girdi name="telefon" defaultValue={kisi.telefon} inputMode="tel" placeholder="5xx xxx xx xx" /></Alan>
              <Alan etiket="E-posta" hata={h.eposta}><Girdi name="eposta" type="email" defaultValue={kisi.eposta} /></Alan>
            </div>
          </Kart>
          <Kart baslik="Nasıl alınacak">
            <div className="grid grid-cols-2 gap-2 text-sm">
              {([["EKRAN", "Ekranda imza"], ["KAGIT", "Kâğıtta imza"]] as const).map(([kod, ad]) => (
                <label key={kod} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 ${yontem === kod ? "border-zinc-900 bg-zinc-50" : "border-zinc-300"}`}><input type="radio" name="yontem" value={kod} checked={yontem === kod} onChange={() => setYontem(kod)} />{ad}</label>
              ))}
            </div>
            {yontem === "KAGIT" && <p className="mt-2 text-xs text-zinc-500">Her metnin boş formunu yazdırıp imzalatın, sonra müşterinin cevabını burada işaretleyin. İmzalı kâğıdı saklayın.</p>}
          </Kart>
          <Kart baslik="Sunulacak metinler">
            <ul className="space-y-2 text-sm">
              {metinler.map((m) => (
                <li key={m.id}>
                  <label className="flex items-start gap-2">
                    <input type="checkbox" className="mt-1" checked={acik.includes(m.id)} onChange={(e) => setAcik((l) => (e.target.checked ? [...l, m.id] : l.filter((x) => x !== m.id)))} />
                    <span>{m.ad}{m.onceki && <span className="block text-xs text-zinc-500">{m.onceki}</span>}</span>
                  </label>
                </li>
              ))}
              {!metinler.length && <li className="text-zinc-500">Kullanımda metin yok. Ayarlar → İş akışı ve izinler&apos;den eklenir.</li>}
            </ul>
          </Kart>
        </div>

        <div className="min-w-0 space-y-4">
          {taslak.length > 0 && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Taslak metin: {taslak.map((m) => m.ad).join(", ")}. Hukukçu kontrolünden geçtiği Ayarlar&apos;da işaretlenmemiş; köşeli parantezli yerleri doldurup kontrol ettirmeden müşteriye imzalatmayın.</p>}
          {!acik.length && <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500">Soldan müşteriye sunulacak metni seçin.</p>}
          {metinler.filter((m) => acik.includes(m.id)).map((m) => (
            <Kart key={m.id} baslik={m.ad} sag={<Etiket>{IZIN_TUR_AD[m.tur]}{istegeBagli(m.tur) ? " · isteğe bağlı" : ""}</Etiket>}>
              <div tabIndex={0} className="max-h-64 overflow-y-auto whitespace-pre-line rounded-md bg-zinc-50 p-3 text-sm leading-relaxed">{m.icerik}</div>
              <input type="hidden" name={`ozet_${m.id}`} value={m.ozet} />
              <fieldset className="mt-3 space-y-2 text-sm">
                <legend className="sr-only">Müşterinin cevabı</legend>
                <label className="flex items-start gap-2"><input type="radio" className="mt-0.5" name={`cevap_${m.id}`} value="onay" checked={cevap[m.id] === "onay"} onChange={() => setCevap((c) => ({ ...c, [m.id]: "onay" }))} /><span className="font-medium">{m.beyan}</span></label>
                {m.tur === "TICARI_ILETI" && cevap[m.id] === "onay" && (
                  <div className="ml-6 flex flex-wrap gap-4">{Object.entries(KANAL_AD).map(([kod, ad]) => <label key={kod} className="flex items-center gap-1.5"><input type="checkbox" name={`kanal_${m.id}`} value={kod} />{ad}</label>)}</div>
                )}
                <label className="flex items-start gap-2"><input type="radio" className="mt-0.5" name={`cevap_${m.id}`} value="ret" checked={cevap[m.id] === "ret"} onChange={() => setCevap((c) => ({ ...c, [m.id]: "ret" }))} />{RET_YAZISI[m.tur]}</label>
              </fieldset>
              {cevap[m.id] === "onay" && yontem === "EKRAN" && m.imzaGerekli && <div className="mt-3"><ImzaAlani ad={`imza_${m.id}`} etiket="Müşterinin imzası" /></div>}
              {yontem === "KAGIT" && (
                <div className="mt-3 flex flex-wrap items-end gap-4">
                  <Link href={`/yazdir/izin/bos?metin=${m.id}&${adres}`} target="_blank" className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm hover:bg-zinc-50">Boş formu yazdır</Link>
                  <BelgeSecici ad={`belge_${m.id}`} />
                </div>
              )}
              {h[`metin_${m.id}`] && <p role="alert" className="mt-2 text-sm text-red-600">{h[`metin_${m.id}`]}</p>}
            </Kart>
          ))}
        </div>
      </div>
      <FormAlt><Buton disabled={bekliyor || !acik.length}>{bekliyor ? "Kaydediliyor..." : "Cevapları kaydet"}</Buton></FormAlt>
    </form>
  );
}

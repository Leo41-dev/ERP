"use client";
import { useRef, useState } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { EtiketSayfasi, UrunEtiketi } from "@/components/UrunEtiketi";
import { sablonFormdan } from "@/lib/dogrulama/etiket";
import { ETIKET_ALANLARI, aracEtiketi, sablonHatasi, sayfadaki, sayfaOlcusu, yerlestir, type EtiketAlani, type EtiketUrun, type Sablon } from "@/lib/etiketHesap";
import type { AyarDurum } from "../../eylem";

const YENI: Sablon = { id: 0, ad: "", kagit: "RULO", en: 50, boy: 30, sutun: 1, satir: 1, boslukX: 0, boslukY: 0, kenarSol: 0, kenarUst: 0, sayfaEn: 210, sayfaBoy: 297, dondur: false, kaymaX: 0, kaymaY: 0, dpi: 203, qr: false, yaziOlcek: 100, alanlar: ["AD", "KOD", "BARKODNO", "FIYAT"], serbestYazi: null, varsayilan: false, aracVarsayilan: false };
const ORNEK: EtiketUrun = { id: 0, kod: "UR-00012", ad: "ÖRNEK ÜRÜN YAĞ FİLTRESİ 500CC", barkod: "2000000000121", marka: "MARKA", raf: "A-3", fiyat: 1249.9, birim: "Adet", miktar: 1, hizmet: false };
const ORNEK_ARAC = aracEtiketi({ id: 0, ad: "ÖRNEK MARKA ATV 625", sase: "LCELDTZ30P6000123", adres: "http://192.168.1.100:3100/araclar/12345" });

export function SablonFormu({ eylem, s = YENI, firma }: { eylem: (d: AyarDurum, f: FormData) => Promise<AyarDurum>; s?: Sablon; firma: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(eylem);
  const [o, setO] = useState(s); // önizlenen
  const [hata, setHata] = useState<string | null>(null);
  const ref = useRef<HTMLFormElement>(null);
  const yenile = () => {
    if (!ref.current) return;
    const f = new FormData(ref.current);
    if (!f.get("ad")) f.set("ad", "-");
    const y = sablonFormdan(f);
    const h = "hata" in y ? y.hata : sablonHatasi({ ...y, id: 0 });
    setHata(h);
    if (!h) setO({ ...(y as Sablon), id: 0 });
  };
  const y = (n: number) => String(n).replace(".", ",");
  const sayiAlani = (ad: keyof Sablon, etiket: string) => <Alan etiket={etiket}><Girdi name={ad} defaultValue={y(s[ad] as number)} inputMode="decimal" /></Alan>;
  const kagit = o.kagit;
  const sayfa = sayfaOlcusu(o);
  const uyari = hata ?? yerlestir(o, ORNEK).uyari;
  return (
    <form ref={ref} onSubmit={sifirlamadan(gonder)} onChange={yenile} className="esit grid gap-4 lg:grid-cols-[1fr_26rem]">
      <div className="space-y-4">
        <HataKutusu mesaj={d?.hata} />
        <Kart baslik="Kağıt ve ölçü">
          <div className="grid gap-3 md:grid-cols-4">
            <Alan etiket="Şablon adı" className="md:col-span-2"><Girdi name="ad" defaultValue={s.ad} required placeholder="Ör. Rulo 50×30 mm" /></Alan>
            <Alan etiket="Kağıt" className="md:col-span-2">
              <Secim name="kagit" defaultValue={s.kagit}><option value="RULO">Rulo (etiket yazıcısı)</option><option value="TABAKA">Yapraklı etiket (A4 vb., normal yazıcı)</option></Secim>
            </Alan>
            {sayiAlani("en", "Etiket eni (mm)")}
            {sayiAlani("boy", "Etiket boyu (mm)")}
            {sayiAlani("sutun", "Yan yana etiket")}
            {sayiAlani("boslukX", "Yan yana arası boşluk (mm)")}
            {sayiAlani("kenarSol", "Sol kenar (mm)")}
            {sayiAlani("kenarUst", "Üst kenar (mm)")}
            <div className={kagit === "TABAKA" ? "contents" : "hidden"}>
              {sayiAlani("satir", "Alt alta etiket")}
              {sayiAlani("boslukY", "Alt alta arası boşluk (mm)")}
              {sayiAlani("sayfaEn", "Sayfa eni (mm)")}
              {sayiAlani("sayfaBoy", "Sayfa boyu (mm)")}
            </div>
          </div>
        </Kart>
        <Kart baslik="İçerik">
          <div className="grid gap-3 md:grid-cols-4">
            <Alan etiket="Barkod türü" className="md:col-span-2">
              <Secim name="qr" defaultValue={s.qr ? "1" : "0"}><option value="0">Çizgi barkod (EAN / Code 128)</option><option value="1">QR kod (küçük etikete sığar, 2D okuyucu ister)</option></Secim>
            </Alan>
            {sayiAlani("yaziOlcek", "Yazı büyüklüğü (%)")}
            <div className="flex flex-wrap gap-x-5 gap-y-2 md:col-span-4">
              {(Object.keys(ETIKET_ALANLARI) as EtiketAlani[]).map((a) => (
                <label key={a} className="flex items-center gap-1.5 text-sm"><input type="checkbox" name="alanlar" value={a} defaultChecked={s.alanlar.includes(a)} /> {ETIKET_ALANLARI[a]}</label>
              ))}
            </div>
            <Alan etiket="En alta sabit yazı (isteğe bağlı)" className="md:col-span-4"><Girdi name="serbestYazi" defaultValue={s.serbestYazi ?? ""} maxLength={120} placeholder="Ör. telefon ya da internet adresi" /></Alan>
          </div>
        </Kart>
        <Kart baslik="Yazıcı ayarı">
          <div className="grid items-end gap-3 md:grid-cols-4">
            {sayiAlani("dpi", "Çözünürlük (dpi)")}
            {sayiAlani("kaymaX", "Sağa kaydır (mm, sola eksi)")}
            {sayiAlani("kaymaY", "Aşağı kaydır (mm, yukarı eksi)")}
            <label className="flex items-center gap-1.5 pb-2 text-sm"><input type="checkbox" name="dondur" defaultChecked={s.dondur} /> 90° çevir</label>
          </div>
          <p className="mt-2 text-xs text-zinc-500">Etiket yazıcılarının çoğu 203 dpi&apos;dir; doğru değer çubukların net çıkmasını sağlar.</p>
        </Kart>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="varsayilan" defaultChecked={s.varsayilan} /> Ürün etiketinde varsayılan</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="aracVarsayilan" defaultChecked={s.aracVarsayilan} /> Araç QR etiketinde varsayılan</label>
        <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
      </div>
      <Kart baslik="Önizleme" className="lg:sticky lg:top-20 lg:self-start">
        <div className="flex justify-center overflow-hidden rounded-md bg-zinc-100 p-3">
          <div className="shadow" style={{ zoom: Math.min(2.6, 370 / (o.en * 3.78), 260 / (o.boy * 3.78)) }}><UrunEtiketi s={o} u={ORNEK} firma={firma} tarih="24.12.2026" /></div>
        </div>
        {uyari && <p className="mt-2 text-xs text-red-700">{uyari}</p>}
        <p className="mb-1 mt-4 text-xs text-zinc-500">Araç QR etiketi olarak</p>
        <div className="flex justify-center overflow-hidden rounded-md bg-zinc-100 p-3">
          <div className="shadow" style={{ zoom: Math.min(2, 260 / (o.en * 3.78), 180 / (o.boy * 3.78)) }}><UrunEtiketi s={o} u={ORNEK_ARAC} firma={firma} tarih="24.12.2026" /></div>
        </div>
        {!hata && yerlestir(o, ORNEK_ARAC).uyari && <p className="mt-2 text-xs text-red-700">{yerlestir(o, ORNEK_ARAC).uyari}</p>}
        {sayfadaki(o) > 1 && (
          <>
            <p className="mb-1 mt-4 text-xs text-zinc-500">Sayfa dizilimi: {sayfadaki(o)} etiket</p>
            <style>{`.etiket-hucre { outline: 1px dashed #a1a1aa; }`}</style>
            <div className="flex justify-center rounded-md bg-zinc-100 p-3">
              <div className="shadow" style={{ zoom: Math.min(1, 340 / ((o.dondur ? sayfa.boy : sayfa.en) * 3.78), 380 / ((o.dondur ? sayfa.en : sayfa.boy) * 3.78)) }}><EtiketSayfasi s={o} hucreler={Array(sayfadaki(o)).fill(ORNEK)} firma={firma} tarih="24.12.2026" cerceve /></div>
            </div>
          </>
        )}
      </Kart>
    </form>
  );
}

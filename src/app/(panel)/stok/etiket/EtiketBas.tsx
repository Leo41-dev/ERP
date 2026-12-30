"use client";
import Link from "next/link";
import { useEffect, useMemo, useState, useTransition } from "react";
import { UrunSecici } from "@/components/UrunSecici";
import { UrunEtiketi } from "@/components/UrunEtiketi";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { miktar } from "@/lib/bicim";
import { EN_COK_ADET, EN_COK_ETIKET, istekYaz, sablonAdi, sayfadaki, yerlestir, type EtiketUrun, type Sablon } from "@/lib/etiketHesap";
import { eksikBarkodlariVer, etiketUrunuGetir } from "./eylem";

type Satir = { u: EtiketUrun; adet: number };
const HATIRLA = "etiketSablonu"; // her bilgisayarın yazıcısı ayrı, son seçim o bilgisayarda kalır

export function EtiketBas({ sablonlar, ilk, firma, tarih, barkodVerebilir, ayarYetkisi }: { sablonlar: Sablon[]; ilk: Satir[]; firma: string; tarih: string; barkodVerebilir: boolean; ayarYetkisi: boolean }) {
  const [satirlar, setSatirlar] = useState(ilk);
  const [sablonId, setSablonId] = useState(sablonlar[0]?.id ?? 0);
  const [bos, setBos] = useState(0);
  const [yazi, setYazi] = useState("");
  const [bakilan, setBakilan] = useState<number | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [bekliyor, basla] = useTransition();

  useEffect(() => {
    const id = Number(localStorage.getItem(HATIRLA));
    if (sablonlar.some((s) => s.id === id)) setSablonId(id);
  }, [sablonlar]);

  const s = sablonlar.find((x) => x.id === sablonId) ?? sablonlar[0];
  const uyarilar = useMemo(() => new Map(s ? satirlar.map((x) => [x.u.id, yerlestir(s, x.u).uyari]) : []), [s, satirlar]);
  if (!s) return <p className="text-sm text-zinc-600">Etiket şablonu tanımlı değil. {ayarYetkisi ? <Link href="/ayarlar/stok/etiket/yeni" className="underline">Şablon ekleyin</Link> : "Yöneticinizden Ayarlar → Stok'ta şablon eklemesini isteyin."}</p>;

  const toplam = satirlar.reduce((t, x) => t + x.adet, 0);
  const barkodsuz = satirlar.filter((x) => !x.u.barkod);
  const fiyatsiz = s.alanlar.includes("FIYAT") ? satirlar.filter((x) => x.u.fiyat === null).length : 0;
  const sayfada = sayfadaki(s);
  const bosluk = s.kagit === "TABAKA" ? Math.min(bos, sayfada - 1) : 0;
  const onizlenen = satirlar.find((x) => x.u.id === bakilan) ?? satirlar[0];
  const adetYaz = (id: number, adet: number) => setSatirlar((l) => l.map((x) => (x.u.id === id ? { ...x, adet: Math.min(EN_COK_ADET, Math.max(0, Math.round(adet) || 0)) } : x)));
  const ekle = (id: number) => basla(async () => {
    setHata(null);
    const u = await etiketUrunuGetir(id).catch(() => null);
    if (!u) return setHata("Ürün bilgisi alınamadı, yeniden deneyin.");
    // aynı ürün yeniden okutulursa adedi artar
    setSatirlar((l) => (l.some((x) => x.u.id === id) ? l.map((x) => (x.u.id === id ? { ...x, adet: Math.min(EN_COK_ADET, x.adet + 1) } : x)) : [...l, { u, adet: 1 }]));
    setBakilan(id);
  });
  const barkodVer = () => basla(async () => {
    setHata(null);
    const r = await eksikBarkodlariVer(barkodsuz.map((x) => x.u.id)).catch(() => null);
    if (!r) return setHata("Barkod verilemedi, yeniden deneyin.");
    const m = new Map(r.urunler.map((u) => [u.id, u]));
    setSatirlar((l) => l.map((x) => ({ ...x, u: m.get(x.u.id) ?? x.u })));
    setBilgi(`${r.adet} ürüne barkod verildi ve kartına yazıldı.`);
  });
  const yazdirilamaz = toplam === 0 ? "Listede etiket yok." : toplam > EN_COK_ETIKET ? `Bir baskıda en çok ${EN_COK_ETIKET.toLocaleString("tr-TR")} etiket basılabilir.` : null;
  const olcek = Math.min(2.6, 400 / (s.en * 3.78), 260 / (s.boy * 3.78));

  return (
    // buradaki seçimler kayıt değildir; pencere kapanırken "kaydedilmedi" sorusu çıkmasın
    <div onInput={(e) => e.stopPropagation()} className="esit grid gap-4 lg:grid-cols-[1fr_27rem]">
      <div className="min-w-0 space-y-3">
        <UrunSecici mod="hepsi" deger={yazi} secili={false} autoFocus placeholder="Ürün ekle: ad, kod ya da barkod okut" onYazi={setYazi} onSec={(u) => { setYazi(""); ekle(u.id); }} />
        <HataKutusu mesaj={hata} />
        {bilgi && <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">{bilgi}</p>}
        {barkodsuz.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span>{barkodsuz.length} ürünün barkodu yok; etikete ürün kodu basılır.</span>
            {barkodVerebilir && <Buton type="button" tur="ikincil" disabled={bekliyor} onClick={barkodVer}>Barkod ver</Buton>}
          </div>
        )}
        {fiyatsiz > 0 && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{fiyatsiz} ürünün satış fiyatı yok; etiketi fiyatsız basılır.</p>}
        <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-600">
          <span>{satirlar.length} ürün, {toplam.toLocaleString("tr-TR")} etiket</span>
          {satirlar.length > 0 && (
            <>
              <button type="button" className="hover:underline" onClick={() => setSatirlar((l) => l.map((x) => ({ ...x, adet: 1 })))}>Hepsi 1 adet</button>
              <button type="button" className="hover:underline" onClick={() => setSatirlar((l) => l.map((x) => ({ ...x, adet: x.u.hizmet ? 1 : Math.min(EN_COK_ADET, Math.max(0, Math.ceil(x.u.miktar))) })))}>Stoktaki miktar kadar</button>
              <button type="button" className="hover:underline" onClick={() => { setSatirlar([]); setBilgi(null); }}>Listeyi temizle</button>
            </>
          )}
        </div>
        <div className="tablo max-h-[55vh] overflow-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-zinc-50 text-left text-xs text-zinc-500">
              <tr>{["Kod", "Ürün", "Barkod", "Stok", "Etiket adedi", ""].map((b, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{b}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {satirlar.map(({ u, adet }) => (
                <tr key={u.id} onClick={() => setBakilan(u.id)} className={`cursor-pointer ${onizlenen?.u.id === u.id ? "bg-blue-50/60" : "hover:bg-zinc-50"}`}>
                  <td className="whitespace-nowrap px-3 py-2 font-mono">{u.kod}</td>
                  <td className="px-3 py-2">{u.ad}{uyarilar.get(u.id) && <span className="block text-xs text-red-700">{uyarilar.get(u.id)}</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono">{u.barkod ?? <span className="font-sans text-amber-700">yok</span>}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{u.hizmet ? "-" : `${miktar(u.miktar)} ${u.birim}`}</td>
                  <td className="px-3 py-1.5"><Girdi type="number" min={0} max={EN_COK_ADET} value={adet} onFocus={(e) => e.target.select()} onChange={(e) => adetYaz(u.id, Number(e.target.value))} className="!w-24 text-right" aria-label={`${u.ad} etiket adedi`} /></td>
                  <td className="px-3 py-2"><button type="button" onClick={(e) => { e.stopPropagation(); setSatirlar((l) => l.filter((x) => x.u.id !== u.id)); }} className="text-xs text-zinc-500 hover:text-red-600">Çıkar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!satirlar.length && <p className="p-6 text-center text-sm text-zinc-500">Yukarıdan ürün ekleyin ya da stok listesinden seçerek gelin.</p>}
        </div>
      </div>
      <Kart baslik="Etiket" sag={ayarYetkisi && <span className="flex gap-3 text-xs text-zinc-600"><Link href={`/ayarlar/stok/etiket/${s.id}`} target="_blank" className="hover:underline">Şablonu düzenle</Link><Link href="/ayarlar/stok/etiket/yeni" target="_blank" className="hover:underline">Yeni ölçü ekle</Link></span>}>
        <div className="space-y-3">
          <Alan etiket="Şablon">
            <Secim value={s.id} onChange={(e) => { setSablonId(Number(e.target.value)); setBos(0); localStorage.setItem(HATIRLA, e.target.value); }}>
              {sablonlar.map((x) => <option key={x.id} value={x.id}>{sablonAdi(x)}</option>)}
            </Secim>
          </Alan>
          {s.kagit === "TABAKA" && (
            <Alan etiket={`İlk sayfada kullanılmış etiket sayısı (sayfada ${sayfada})`}>
              <Girdi type="number" min={0} max={sayfada - 1} value={bosluk} onChange={(e) => setBos(Math.max(0, Math.floor(Number(e.target.value)) || 0))} />
            </Alan>
          )}
          <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-md bg-zinc-100 p-3">
            {onizlenen ? <div className="shadow" style={{ zoom: olcek }}><UrunEtiketi s={s} u={onizlenen.u} firma={firma} tarih={tarih} /></div> : <span className="text-sm text-zinc-500">Önizleme için ürün ekleyin</span>}
          </div>
          {yazdirilamaz || bekliyor
            ? <Buton type="button" disabled className="w-full">{bekliyor ? "Bekleyin..." : "Yazdır"}</Buton>
            : <a href={`/yazdir/urun-etiketi?s=${s.id}${bosluk ? `&bos=${bosluk}` : ""}&${istekYaz(satirlar.filter((x) => x.adet > 0).map((x) => ({ id: x.u.id, adet: x.adet })))}`} target="_blank" className="flex w-full justify-center rounded-md bg-marka px-3.5 py-2 text-sm font-medium text-white hover:bg-marka-koyu">{toplam.toLocaleString("tr-TR")} etiketi yazdır</a>}
          {toplam > EN_COK_ETIKET && <p className="text-xs text-red-700">{yazdirilamaz}</p>}
        </div>
      </Kart>
    </div>
  );
}

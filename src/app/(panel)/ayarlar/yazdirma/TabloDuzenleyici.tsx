"use client";
import Link from "next/link";
import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { tasi, useSurukle, YukariAsagi } from "@/components/siralama";
import { EN_COK_TABLO, bankaGetir, kolonEkle, kolonSil, satirEkle, tabloYapistir, yeniTablo, type BankaHesabi, type OzelTablo, type TabloHizasi } from "@/lib/belgeDuzeni/tablo";

const HIZA: Record<string, string> = { "": "Sol", orta: "Orta", sag: "Sağ" };
const dugme = "rounded px-1 text-xs text-zinc-500 hover:bg-zinc-200 disabled:opacity-25";
const kutu = "w-full min-w-0 rounded border border-zinc-300 bg-white px-1.5 py-1 text-sm focus:border-zinc-500 focus:outline-none";
const ek = "rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-sm hover:bg-zinc-50 disabled:opacity-40";

/** Kendi bölümündeki tablonun düzenleyicisi. hesaplar null ise kişi banka hesaplarını göremez, düğme çıkmaz */
export function TabloDuzenleyici({ t, hesaplar, degis }: { t: OzelTablo; hesaplar: BankaHesabi[] | null; degis: (t: OzelTablo) => void }) {
  const kok = useRef<HTMLDivElement>(null);
  const { kolonlar, satirlar } = t;
  const surukle = useSurukle((x, y) => degis({ ...t, satirlar: tasi(satirlar, x, y) }));
  const hizala = (s: number, ref?: TabloHizasi) => ({ kolonlar: kolonlar.map(({ ad, h }, i) => { const y = i === s ? ref : h; return { ad, ...(y ? { h: y } : {}) }; }), satirlar });
  const kolonTasi = (i: number, y: number) => degis({ kolonlar: tasi(kolonlar, i, y), satirlar: satirlar.map((s) => tasi(s, i, y)) });
  const hucreYaz = (i: number, j: number, x: string) => degis({ ...t, satirlar: satirlar.map((s, m) => (m === i ? s.map((y, n) => (n === j ? x : y)) : s)) });
  const git = (i: number, j: number) => requestAnimationFrame(() => kok.current?.querySelector<HTMLInputElement>(`[data-hucre="${i}-${j}"]`)?.focus());

  // Enter alt satıra geçer, son satırdaysa yeni satır açar
  const tus = (e: KeyboardEvent, i: number, j: number) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (i === satirlar.length - 1) { if (satirlar.length >= EN_COK_TABLO.satir) return; degis(satirEkle(t)); }
    git(i + 1, j);
  };
  const yapistir = (e: ClipboardEvent, i: number, j: number) => {
    const x = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(x.replace(/\s+$/, ""))) return;
    e.preventDefault();
    degis(tabloYapistir(t, x, i, j));
  };

  return (
    <div ref={kok} className="space-y-2">
      {hesaplar && (hesaplar.length > 0
        ? <button type="button" className={ek} onClick={() => degis(bankaGetir(t, hesaplar))} title="Banka bölümünde tanımlı, IBAN'ı girilmiş hesaplar satır satır eklenir; yazdıklarınız silinmez">Banka hesaplarımı getir ({hesaplar.length})</button>
        : <p className="text-xs text-zinc-500">Hesapları tek düğmeyle getirmek için önce <Link href="/banka" className="text-blue-700 hover:underline">Banka</Link> bölümünde hesabın IBAN&apos;ını girin.</p>)}
      <div className="overflow-x-auto pb-1">
        <table className="w-full border-separate border-spacing-x-1 border-spacing-y-0.5">
          <thead>
            <tr>
              <th className="w-5"><span className="sr-only">Sıra</span></th>
              {kolonlar.map((k, j) => {
                const ad = k.ad || `${j + 1}. sütun`;
                return (
                  <th key={j} className="min-w-28 rounded bg-zinc-100 p-1 text-left align-top font-normal">
                    <input value={k.ad} maxLength={EN_COK_TABLO.ad} placeholder="Sütun adı" aria-label={`${j + 1}. sütunun adı`} className={`${kutu} font-semibold`} onChange={(e) => degis({ ...t, kolonlar: kolonlar.map((x, n) => (n === j ? { ...x, ad: e.target.value } : x)) })} />
                    <span className="mt-0.5 flex items-center whitespace-nowrap">
                      <select value={k.h ?? ""} aria-label={`${ad}: hizalama`} title="Sütundaki yazının hizası" className="mr-auto h-6 w-14 rounded border border-zinc-300 bg-white px-0.5 text-xs" onChange={(e) => degis(hizala(j, (e.target.value || undefined) as TabloHizasi | undefined))}>
                        {Object.entries(HIZA).map(([a, x]) => <option key={a} value={a}>{x}</option>)}
                      </select>
                      <button type="button" className={dugme} disabled={j === 0} onClick={() => kolonTasi(j, j - 1)} aria-label={`${ad}: sola taşı`} title="Sola taşı">◀</button>
                      <button type="button" className={dugme} disabled={j === kolonlar.length - 1} onClick={() => kolonTasi(j, j + 1)} aria-label={`${ad}: sağa taşı`} title="Sağa taşı">▶</button>
                      <button type="button" className={`${dugme} hover:text-red-700`} disabled={kolonlar.length === 1} onClick={() => degis(kolonSil(t, j))} aria-label={`${ad}: sütunu sil`} title="Sütunu sil">✕</button>
                    </span>
                  </th>
                );
              })}
              <th className="sticky right-0 w-16 bg-zinc-50"><span className="sr-only">Satır işlemleri</span></th>
            </tr>
          </thead>
          <tbody>
            {satirlar.map((s, i) => (
              <tr key={i} {...surukle.kap(i)} className={surukle.hedef(i) ? "bg-blue-50" : ""}>
                <td className="text-center"><span {...surukle.tutamac(i)}>⠿</span></td>
                {s.map((x, j) => <td key={j}><input data-hucre={`${i}-${j}`} value={x} title={x || undefined} maxLength={EN_COK_TABLO.hucre} aria-label={`${i + 1}. satır, ${kolonlar[j].ad || `${j + 1}. sütun`}`} placeholder={i === 0 ? "Buraya yazın" : ""} className={kutu} style={{ textAlign: kolonlar[j].h === "sag" ? "right" : kolonlar[j].h === "orta" ? "center" : "left" }} onChange={(e) => hucreYaz(i, j, e.target.value)} onKeyDown={(e) => tus(e, i, j)} onPaste={(e) => yapistir(e, i, j)} /></td>)}
                <td className="sticky right-0 whitespace-nowrap bg-zinc-50">
                  <YukariAsagi ad={`${i + 1}. satır`} ilk={i === 0} son={i === satirlar.length - 1} tasindi={(y) => degis({ ...t, satirlar: tasi(satirlar, i, i + y) })} />
                  <button type="button" className={`${dugme} hover:text-red-700`} onClick={() => degis({ ...t, satirlar: satirlar.filter((_, m) => m !== i) })} aria-label={`${i + 1}. satırı sil`} title="Satırı sil">✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={ek} disabled={satirlar.length >= EN_COK_TABLO.satir} onClick={() => { degis(satirEkle(t)); git(satirlar.length, 0); }}>+ Satır ekle</button>
        <button type="button" className={ek} disabled={kolonlar.length >= EN_COK_TABLO.kolon} onClick={() => degis(kolonEkle(t))}>+ Sütun ekle</button>
        {!kolonlar.length && <button type="button" className={ek} onClick={() => degis(yeniTablo())}>Tabloyu yeniden kur</button>}
      </div>
      <p className="text-xs text-zinc-500">Enter alt satıra geçer. Excel&apos;den kopyaladığınız hücreleri yapıştırabilirsiniz. Boş bırakılan satır, elle doldurulsun diye boş basılır (rulo fişte basılmaz).</p>
    </div>
  );
}

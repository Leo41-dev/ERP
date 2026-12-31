"use client";

import Form from "next/form";
import { useEffect, useRef, useState } from "react";
import { Buton, Girdi, Secim } from "@/components/ui";
import { RaporDuzenle, type RaporDuzenVerisi } from "./RaporDuzenle";

type Secenek = { a: string; ad: string };
export type RaporFormuVerisi = {
  yol: string;
  rapor: string;
  donem: { ad: string; secili: string; secenekler: Secenek[]; bas: string; bit: string } | null;
  q: string;
  suzgecler: { a: string; ad: string; secili: string[]; secenekler: { deger: string; adet: number }[]; ek: boolean }[]; // ek: sütunu kapalı, "Diğer süzgeçler" altında
  grupSecenekleri: Secenek[];
  gruplar: string[];
  ozet: boolean;
  sirala: string;
  gorunum: string;
  duzen: RaporDuzenVerisi;
};

const kutu = "flex w-full items-center justify-between gap-2 rounded-md border bg-white px-3 py-2 text-left text-sm";

/** Çoktan seçmeli süzgeç: düğmeye basınca liste açılır, dışarı tıklayınca ya da Esc ile kapanır */
function CokluSecim({ ad, isim, secenekler, bos }: { ad: string; isim: string; secenekler: { deger: string; ad: string; not?: string; secili: boolean }[]; bos: string }) {
  const [secili, setSecili] = useState(() => new Set(secenekler.filter((s) => s.secili).map((s) => s.deger)));
  const [acik, setAcik] = useState(false);
  const [ara, setAra] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!acik) return;
    const kapat = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAcik(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAcik(false); };
    document.addEventListener("mousedown", kapat);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", kapat); document.removeEventListener("keydown", esc); };
  }, [acik]);
  const degistir = (d: string) => setSecili((s) => { const y = new Set(s); if (!y.delete(d)) y.add(d); return y; });
  const gorunen = secenekler.filter((s) => s.ad.toLocaleLowerCase("tr-TR").includes(ara.toLocaleLowerCase("tr-TR")));
  const yazi = secili.size === 0 ? bos : secili.size === 1 ? secenekler.find((s) => secili.has(s.deger))?.ad : `${secili.size} seçili`;
  return (
    <div ref={ref} className="relative">
      <span className="mb-1 block text-xs font-medium text-zinc-600">{ad}</span>
      <button type="button" aria-expanded={acik} aria-label={`${ad}: ${yazi}`} onClick={() => setAcik(!acik)} className={`${kutu} ${secili.size && bos === "Hepsi" ? "border-blue-600 text-blue-800" : "border-zinc-300"}`}>
        <span className="truncate">{yazi}</span><span aria-hidden className="text-xs text-zinc-400">▾</span>
      </button>
      {[...secili].map((d) => <input key={d} type="hidden" name={isim} value={d} />)}
      {acik && (
        <div className="absolute left-0 top-full z-20 mt-1 max-h-80 w-64 overflow-y-auto rounded-md border border-zinc-200 bg-white p-2 shadow-lg">
          {secenekler.length > 10 && <input value={ara} onChange={(e) => setAra(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder="Listede ara" aria-label={`${ad} listesinde ara`} className="mb-1 w-full rounded border border-zinc-300 px-2 py-1 text-sm" />}
          <div className="mb-1 flex gap-3 px-1 text-xs">
            <button type="button" className="text-blue-700 hover:underline" onClick={() => setSecili((s) => new Set([...s, ...gorunen.map((x) => x.deger)]))}>Tümünü seç</button>
            <button type="button" className="text-blue-700 hover:underline" onClick={() => setSecili(new Set())}>Temizle</button>
          </div>
          {gorunen.map((s) => (
            <label key={s.deger} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 text-sm hover:bg-zinc-100">
              <input type="checkbox" checked={secili.has(s.deger)} onChange={() => degistir(s.deger)} />
              <span className="min-w-0 flex-1 truncate" title={s.ad}>{s.ad}</span>
              {s.not && <span className="text-xs tabular-nums text-zinc-400">{s.not}</span>}
            </label>
          ))}
          {!gorunen.length && <p className="px-1 py-2 text-xs text-zinc-500">Seçenek yok.</p>}
        </div>
      )}
    </div>
  );
}

export function RaporFormu({ v }: { v: RaporFormuVerisi }) {
  const [donem, setDonem] = useState(v.donem?.secili ?? "");
  const [g1, setG1] = useState(v.gruplar[0] ?? "");
  const suzgec = (s: RaporFormuVerisi["suzgecler"][number]) => <CokluSecim key={s.a} ad={s.ad} isim={`s_${s.a}`} bos="Hepsi" secenekler={s.secenekler.map((x) => ({ deger: x.deger, ad: x.deger, not: x.adet.toLocaleString("tr-TR"), secili: s.secili.includes(x.deger) }))} />;
  const ekler = v.suzgecler.filter((s) => s.ek);
  const etiket = "mb-1 block text-xs font-medium text-zinc-600";
  return (
    <Form action={v.yol} scroll={false} className="mb-4 rounded-lg border border-zinc-200 bg-white p-4">
      <input type="hidden" name="sirala" value={v.sirala} />
      {v.gorunum && <input type="hidden" name="gorunum" value={v.gorunum} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">
        {v.donem && (
          <label><span className={etiket}>{v.donem.ad}</span>
            <Secim name="donem" value={donem} onChange={(e) => { setDonem(e.target.value); if (e.target.value !== "ozel") e.target.form?.requestSubmit(); /* süzgeç seçenekleri dönemin kayıtlarından gelir */ }}>{v.donem.secenekler.map((d) => <option key={d.a} value={d.a}>{d.ad}</option>)}</Secim>
          </label>
        )}
        {donem === "ozel" && v.donem && (
          <>
            <label><span className={etiket}>Başlangıç</span><Girdi type="date" name="bas" defaultValue={v.donem.bas} required /></label>
            <label><span className={etiket}>Bitiş</span><Girdi type="date" name="bit" defaultValue={v.donem.bit} required /></label>
          </>
        )}
        {v.suzgecler.filter((s) => !s.ek).map(suzgec)}
        <label><span className={etiket}>Ara</span><Girdi name="q" defaultValue={v.q} placeholder="Ad, belge no, şase..." /></label>
      </div>
      {ekler.length > 0 && (
        <details className="mt-3" open={ekler.some((s) => s.secili.length > 0)}>
          <summary className="cursor-pointer select-none text-xs text-zinc-500 hover:text-zinc-800">Diğer süzgeçler ({ekler.map((s) => s.ad).join(", ")})</summary>
          <div className="mt-2 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">{ekler.map(suzgec)}</div>
        </details>
      )}
      <div className="mt-3 grid grid-cols-2 items-end gap-3 border-t border-zinc-100 pt-3 md:grid-cols-4 xl:grid-cols-6 2xl:grid-cols-8">
        <label><span className={etiket}>Grupla</span>
          <Secim name="g1" value={g1} onChange={(e) => setG1(e.target.value)}><option value="">Gruplama yok</option>{v.grupSecenekleri.map((g) => <option key={g.a} value={g.a}>{g.ad}</option>)}</Secim>
        </label>
        {g1 && (
          <>
            <label><span className={etiket}>Sonra</span>
              <Secim name="g2" defaultValue={v.gruplar[1] ?? ""}><option value="">-</option>{v.grupSecenekleri.filter((g) => g.a !== g1).map((g) => <option key={g.a} value={g.a}>{g.ad}</option>)}</Secim>
            </label>
            <label><span className={etiket}>Görünüm</span>
              <Secim name="gor" defaultValue={v.ozet || !v.gruplar.length ? "ozet" : ""}><option value="ozet">Yalnız toplamlar</option><option value="">Kayıtlarıyla birlikte</option></Secim>
            </label>
          </>
        )}
        <Buton type="submit">Raporu getir</Buton>
      </div>
      <RaporDuzenle rapor={v.rapor} v={v.duzen} />
    </Form>
  );
}

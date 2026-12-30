"use client";
import type { RandevuDurum } from "@prisma/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type DragEvent } from "react";
import { useBildir } from "@/components/Pencere";
import { HataKutusu } from "@/components/ui";
import { RANDEVU_DURUM_AD, TAKVIM_ADIMI, dakikaSaati, seritler, sureYazisi } from "@/lib/randevuHesap";
import { randevuTasi } from "./eylem";

/** gun ve teknisyenId: sütuna bırakılan ya da orada açılan randevunun değerleri; teknisyenId tanımsızsa teknisyen değişmez */
export type TakvimSutunu = { a: string; ad: string; alt?: string; gun: string; teknisyenId?: number | null; bugun: boolean; tatil: boolean; izinli: boolean; doluluk?: { dakika: number; yuzde: number }; atolye?: { adet: number; href: string }; href?: string };
export type TakvimRandevusu = { id: number; sutun: string; bas: number; sureDk: number; ad: string; arac: string; konu: string; teknisyen: string | null; durum: RandevuDurum };

const ADIM_PX = 28;
const px = (dk: number) => (dk / TAKVIM_ADIMI) * ADIM_PX;
const RENK: Record<RandevuDurum, string> = { BEKLIYOR: "border-blue-300 border-l-blue-600 bg-blue-50", GELDI: "border-green-300 border-l-green-600 bg-green-50", GELMEDI: "border-amber-300 border-l-amber-500 bg-amber-50", IPTAL: "border-zinc-200 bg-zinc-50" };

/** Doluluk çubuğu; mesaiyi aşan gün kırmızı yazılır */
export function Doluluk({ d, calisma }: { d: { dakika: number; yuzde: number }; calisma: number }) {
  return (
    <span className="block" title={`${sureYazisi(d.dakika)} randevu, günlük ${sureYazisi(calisma)}`}>
      <span className="flex justify-between gap-1 text-[11px] font-normal text-zinc-600"><span>{d.dakika ? sureYazisi(d.dakika) : "boş"}</span><span className={d.yuzde > 100 ? "font-semibold text-red-700" : ""}>%{d.yuzde}</span></span>
      <span className="mt-0.5 block h-1.5 overflow-hidden rounded-full bg-zinc-200"><span className={`block h-full ${d.yuzde > 100 ? "bg-red-600" : "bg-zinc-600"}`} style={{ width: `${Math.min(100, d.yuzde)}%` }} /></span>
    </span>
  );
}

export function Takvim({ sutunlar, randevular, aralik, mesai, calisma, simdi, bugun, verir }: { sutunlar: TakvimSutunu[]; randevular: TakvimRandevusu[]; aralik: { bas: number; bit: number }; mesai: { bas: number; bit: number }; calisma: number; simdi: number; bugun: string; verir: boolean }) {
  const router = useRouter(), bildir = useBildir();
  const [hata, setHata] = useState("");
  const [bekliyor, basla] = useTransition();
  const tutulan = useRef<{ r: TakvimRandevusu; kayma: number } | null>(null);
  const [hedef, setHedef] = useState<{ sutun: string; bas: number; sureDk: number } | null>(null);
  const adimlar = Array.from({ length: (aralik.bit - aralik.bas) / TAKVIM_ADIMI }, (_, i) => aralik.bas + i * TAKVIM_ADIMI);
  const yer = (e: DragEvent<HTMLElement>) => {
    const t = tutulan.current!, ust = e.clientY - e.currentTarget.getBoundingClientRect().top - t.kayma;
    return Math.max(aralik.bas, Math.min(aralik.bit - TAKVIM_ADIMI, aralik.bas + Math.round(ust / ADIM_PX) * TAKVIM_ADIMI));
  };
  const birak = (s: TakvimSutunu, bas: number) => {
    const r = tutulan.current?.r;
    tutulan.current = null;
    setHedef(null);
    if (!r || (r.sutun === s.a && r.bas === bas)) return;
    setHata("");
    // müşteriye söylenmiş saat yanlışlıkla değişmesin
    if (!confirm(`${r.ad} randevusu ${s.ad}${s.alt ? ` ${s.alt}` : ""}, saat ${dakikaSaati(bas)} olsun mu?`)) return;
    basla(async () => {
      const yeni = { gun: s.gun, saat: dakikaSaati(bas), ...(s.teknisyenId === undefined ? {} : { teknisyenId: s.teknisyenId }) };
      let y = await randevuTasi(r.id, yeni, false);
      if (y.uyari) {
        if (!confirm(`${y.uyari} Yine de taşınsın mı?`)) return;
        y = await randevuTasi(r.id, yeni, true);
      }
      if (y.mesaj) bildir({ mesaj: y.mesaj });
      else { setHata(y.hata ?? "Randevu taşınamadı."); router.refresh(); }
    });
  };
  return (
    <>
      {hata && <div className="mb-3"><HataKutusu mesaj={hata} /></div>}
      <div className={`overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-xs ${bekliyor ? "opacity-60" : ""}`}>
        <div className="grid" style={{ gridTemplateColumns: `3rem repeat(${sutunlar.length}, minmax(7.5rem, 1fr))` }}>
          <div className="sticky left-0 z-20 border-b border-zinc-200 bg-zinc-50" />
          {sutunlar.map((s) => (
            <div key={s.a} className={`border-b border-l border-zinc-200 px-2 py-1.5 text-xs ${s.bugun ? "bg-marka-acik" : "bg-zinc-50"}`}>
              <h2 className="flex justify-between gap-1 font-semibold"><span className="truncate" title={s.ad}>{s.href ? <Link href={s.href} className="hover:underline">{s.ad}</Link> : s.ad}</span>{s.alt && <span className="shrink-0 font-normal text-zinc-600">{s.alt}</span>}</h2>
              {s.izinli ? <p className="text-amber-700">izinli</p> : s.tatil ? <p className="text-red-600">tatil</p> : null}
              {s.doluluk && !s.izinli && <Doluluk d={s.doluluk} calisma={calisma} />}
              {s.atolye && <Link href={s.atolye.href} className="mt-0.5 block text-[11px] text-blue-700 hover:underline">{s.atolye.adet ? `atölyede ${s.atolye.adet} iş` : "atölyede iş yok"}</Link>}
            </div>
          ))}
          <div className="sticky left-0 z-20 bg-white">
            {adimlar.map((dk) => <div key={dk} style={{ height: ADIM_PX }} className="pr-1.5 text-right text-[11px] tabular-nums text-zinc-500">{dk % 60 === 0 && dakikaSaati(dk)}</div>)}
          </div>
          {sutunlar.map((s) => {
            const acik = verir && s.gun >= bugun;
            return (
              <div
                key={s.a} role="group" aria-label={`${s.ad}${s.alt ? ` ${s.alt}` : ""}`}
                className="relative border-l border-zinc-200"
                onDragOver={(e) => { if (!tutulan.current || !acik) return; e.preventDefault(); const bas = yer(e); setHedef((h) => (h?.sutun === s.a && h.bas === bas ? h : { sutun: s.a, bas, sureDk: tutulan.current!.r.sureDk })); }}
                onDrop={(e) => { if (!tutulan.current || !acik) return; e.preventDefault(); birak(s, yer(e)); }}
              >
                {adimlar.map((dk) => {
                  const sinif = `block border-t ${dk % 60 ? "border-dotted border-zinc-100" : "border-zinc-200"} ${dk < mesai.bas || dk >= mesai.bit || s.tatil || s.izinli ? "bg-zinc-100/70" : ""}`;
                  return acik
                    ? <Link key={dk} prefetch={false} draggable={false} href={`/servis/randevu/yeni?gun=${s.gun}&saat=${dakikaSaati(dk)}${s.teknisyenId ? `&teknisyen=${s.teknisyenId}` : ""}`} style={{ height: ADIM_PX }} tabIndex={dk % 60 ? -1 : 0} aria-label={`${s.ad}${s.alt ? ` ${s.alt}` : ""} ${dakikaSaati(dk)} için randevu ver`} className={`${sinif} px-2 text-xs leading-7 text-transparent hover:bg-zinc-100 hover:text-zinc-600 focus-visible:text-zinc-600`}>+ {dakikaSaati(dk)}</Link>
                    : <div key={dk} style={{ height: ADIM_PX }} className={sinif} />;
                })}
                {s.bugun && simdi >= aralik.bas && simdi < aralik.bit && <div aria-hidden className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-marka" style={{ top: px(simdi - aralik.bas) }} />}
                {hedef?.sutun === s.a && <div aria-hidden className="pointer-events-none absolute inset-x-0.5 z-20 rounded border-2 border-dashed border-marka bg-marka-acik/70 px-1 text-xs font-semibold" style={{ top: px(hedef.bas - aralik.bas), height: px(Math.min(hedef.sureDk, aralik.bit - hedef.bas)) }}>{dakikaSaati(hedef.bas)}</div>}
                {seritler(randevular.filter((r) => r.sutun === s.a)).map((r) => {
                  const boy = px(Math.min(r.sureDk, aralik.bit - r.bas)) - 2, tasinir = verir && r.durum === "BEKLIYOR";
                  return (
                    <Link
                      key={r.id} href={`/servis/randevu/${r.id}`} prefetch={false} draggable={tasinir}
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", r.ad); tutulan.current = { r, kayma: e.clientY - e.currentTarget.getBoundingClientRect().top }; }}
                      onDragEnd={() => { tutulan.current = null; setHedef(null); }}
                      title={[`${dakikaSaati(r.bas)}, ${sureYazisi(r.sureDk)}`, r.ad, r.arac, r.konu, r.teknisyen ?? "Teknisyen atanmadı", RANDEVU_DURUM_AD[r.durum]].join("\n")}
                      className={`absolute z-10 overflow-hidden rounded border border-l-4 px-1 py-0.5 text-[11px] leading-[1.15rem] shadow-xs hover:z-20 hover:border-zinc-500 ${RENK[r.durum]} ${tasinir ? "cursor-grab" : ""}`}
                      style={{ top: px(r.bas - aralik.bas) + 1, height: boy, left: `calc(${(r.serit / r.seritSayisi) * 100}% + 2px)`, width: `calc(${100 / r.seritSayisi}% - 4px)` }}
                    >
                      <span className="block truncate"><b className="tabular-nums">{dakikaSaati(r.bas)}</b> <span className="font-medium">{r.ad}</span></span>
                      {boy > 40 && <span className="block truncate text-zinc-700">{r.konu}</span>}
                      {boy > 60 && <span className="block truncate text-zinc-600">{r.arac}</span>}
                      {boy > 80 && s.teknisyenId === undefined && <span className="block truncate text-zinc-600">{r.teknisyen ?? "Teknisyen atanmadı"}</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useTus } from "@/components/Tus";
import { enterSonucu, type AramaGrubu } from "@/lib/genelAramaHesap";
import { GENEL_ARAMA } from "@/lib/kisayol";

/** Üst çubukta her ekrandan arama: cari, araç, ürün, belge no, barkod, ekran adı. Sonuç seçilince o kart açılır. */
export function GenelArama() {
  const tus = useTus(`#${GENEL_ARAMA}`);
  const router = useRouter();
  const kimlik = useId();
  const [q, setQ] = useState("");
  const [gruplar, setGruplar] = useState<AramaGrubu[] | null>(null); // null: henüz aranmadı
  const [hata, setHata] = useState(false);
  const [acik, setAcik] = useState(false);
  const [imlec, setImlec] = useState(-1);
  const sira = useRef(0);
  const kutu = useRef<HTMLDivElement>(null);
  const girdi = useRef<HTMLInputElement>(null);
  const aranan = useRef("");
  const sonuclar = (gruplar ?? []).flatMap((g) => g.sonuclar);

  const ara = async (metin: string) => {
    const no = ++sira.current;
    const r = await fetch(`/ara?q=${encodeURIComponent(metin)}`).catch(() => null);
    const l: AramaGrubu[] | null = r?.ok ? await r.json().catch(() => null) : null;
    if (no !== sira.current) return null; // bu sırada başka bir şey yazıldı
    aranan.current = metin;
    setHata(!l);
    setGruplar(l ?? []);
    setImlec(-1);
    return l;
  };

  useEffect(() => {
    const metin = q.trim();
    if (metin.length < 2) { sira.current++; setGruplar(null); setHata(false); return; }
    const t = setTimeout(() => { if (aranan.current !== metin) void ara(metin); }, 200);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const disari = (e: PointerEvent) => { if (!kutu.current?.contains(e.target as Node)) setAcik(false); };
    document.addEventListener("pointerdown", disari);
    return () => document.removeEventListener("pointerdown", disari);
  }, []);

  const kapat = () => { sira.current++; aranan.current = ""; setAcik(false); setQ(""); setGruplar(null); girdi.current?.blur(); };
  const goster = acik && q.trim().length >= 2;

  return (
    <div ref={kutu} className="relative w-full min-w-0 max-sm:order-last sm:w-64 xl:w-80" onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setAcik(false); }}>
      <form
        role="search"
        onSubmit={async (e) => {
          e.preventDefault();
          const metin = q.trim();
          if (metin.length < 2) return;
          setAcik(true);
          // barkod okuyucu yazıp hemen Enter'a basar: ekrandaki sonuç eski olabilir, önce yenisi beklenir
          const l = aranan.current === metin && gruplar ? gruplar : await ara(metin);
          const s = l && enterSonucu(l, aranan.current === metin ? imlec : -1);
          if (s) { kapat(); router.push(s.href); }
        }}
      >
        <input
          ref={girdi}
          id={GENEL_ARAMA}
          type="search"
          value={q}
          autoComplete="off"
          placeholder={`Ara${tus ? ` (${tus})` : ""}`}
          aria-label="Bütün programda ara"
          title="Müşteri, telefon, plaka, şase, ürün, barkod, belge no ya da ekran adı"
          role="combobox"
          aria-expanded={goster}
          aria-controls={`${kimlik}-liste`}
          aria-activedescendant={goster && imlec >= 0 ? `${kimlik}-${imlec}` : undefined}
          onChange={(e) => { setQ(e.target.value); setAcik(true); }}
          onFocus={() => setAcik(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setImlec((i) => Math.min(i + 1, sonuclar.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setImlec((i) => Math.max(i - 1, -1)); }
            else if (e.key === "Escape") { e.preventDefault(); if (goster) setAcik(false); else kapat(); }
          }}
          className="w-full rounded-md border border-white/20 bg-white/10 px-3 py-1.5 text-sm text-white outline-none placeholder:text-zinc-400 focus:border-white/60 focus:bg-white/15"
        />
      </form>
      {goster && (
        <div id={`${kimlik}-liste`} role="listbox" aria-label="Arama sonuçları" className="absolute right-0 top-full z-50 mt-1 max-h-[75vh] w-full min-w-72 overflow-y-auto rounded-lg border border-zinc-200 bg-white py-1 text-zinc-900 shadow-xl sm:w-[30rem]">
          {hata ? <p className="px-3 py-2 text-sm text-red-700">Arama yapılamadı. Bağlantınızı kontrol edip yeniden deneyin.</p>
            : !gruplar ? <p className="px-3 py-2 text-sm text-zinc-500">Aranıyor…</p>
            : !gruplar.length ? <p className="px-3 py-2 text-sm text-zinc-500">“{q.trim()}” bulunamadı. Adın bir bölümünü, telefonu, plakayı ya da belge numarasını yazın.</p>
            : gruplar.map((g) => (
              <div key={g.ad} role="group" aria-label={g.ad} className="border-b border-zinc-100 py-1 last:border-0">
                <p className="flex items-center justify-between px-3 py-0.5 text-xs text-zinc-500"><span>{g.ad}</span>{g.tumu && <Link href={g.tumu} onClick={kapat} className="hover:underline">Tümünü göster</Link>}</p>
                {g.sonuclar.map((s) => {
                  const n = sonuclar.indexOf(s);
                  return (
                    <Link key={s.href} id={`${kimlik}-${n}`} role="option" aria-selected={n === imlec} href={s.href} prefetch={false} tabIndex={-1} onClick={kapat} onMouseEnter={() => setImlec(n)} className={`block px-3 py-1.5 text-sm ${n === imlec ? "bg-zinc-100" : ""}`}>
                      <span className="block truncate font-medium">{s.ad}</span>
                      {s.not && <span className="block truncate text-xs text-zinc-500">{s.not}</span>}
                    </Link>
                  );
                })}
              </div>
            ))}
        </div>
      )}
    </div>
  );
}

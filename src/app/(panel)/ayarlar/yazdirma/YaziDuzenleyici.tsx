"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { EN_COK_METIN, PUNTOLAR, bicimliMi, duzYazi, duzdenParagraf, parcaBirlestir, type BaslikBicimi, type Hiza, type Paragraf, type Parca } from "@/lib/belgeDuzeni/bicim";

type Durum = { k: boolean; i: boolean; c: boolean; h: Hiza; b?: number };
const HIZA: { h: Hiza; ad: string; komut: string; cizgi: string }[] = [
  { h: "sol", ad: "Sola yasla", komut: "justifyLeft", cizgi: "M2 3h12M2 6.3h7M2 9.7h12M2 13h7" },
  { h: "orta", ad: "Ortala", komut: "justifyCenter", cizgi: "M2 3h12M4.5 6.3h7M2 9.7h12M4.5 13h7" },
  { h: "sag", ad: "Sağa yasla", komut: "justifyRight", cizgi: "M2 3h12M7 6.3h7M2 9.7h12M7 13h7" },
  { h: "iki", ad: "İki yana yasla", komut: "justifyFull", cizgi: "M2 3h12M2 6.3h12M2 9.7h12M2 13h12" },
];
const HARF = [
  { a: "k", harf: "K", ad: "Kalın", tus: " (Ctrl+B)", komut: "bold", sinif: "font-bold" },
  { a: "i", harf: "T", ad: "İtalik", tus: " (Ctrl+I)", komut: "italic", sinif: "italic font-serif" },
  { a: "c", harf: "A", ad: "Altı çizili", tus: " (Ctrl+U)", komut: "underline", sinif: "underline" },
] as const;

/** Word'deki gibi yazı araçları: boyut, kalın, italik, altı çizili, hizalama. Düğmeye basınca yazıdaki seçim bozulmaz */
function Araclar({ ad, tus, d, punto, harf, hiza, temizle }: { ad: string; tus?: boolean; d: Durum; punto: (b: number | undefined) => void; harf: (x: (typeof HARF)[number]) => void; hiza: (x: (typeof HIZA)[number]) => void; temizle: () => void }) {
  const dugme = (basili: boolean) => `flex h-7 w-7 items-center justify-center rounded text-sm ${basili ? "bg-zinc-800 text-white" : "text-zinc-700 hover:bg-zinc-200"}`;
  const tut = (e: React.MouseEvent) => e.preventDefault();
  const ayrac = <span aria-hidden className="mx-0.5 h-5 w-px bg-zinc-300" />;
  return (
    <div role="toolbar" aria-label={`${ad}: yazı ayarları`} className="flex flex-wrap items-center gap-0.5">
      <select value={d.b ?? ""} onChange={(e) => punto(Number(e.target.value) || undefined)} aria-label={`${ad}: yazı boyutu`} title="Yazı boyutu" className="h-7 rounded border border-zinc-300 bg-white px-1 text-xs">
        <option value="">Belge boyutu</option>
        {PUNTOLAR.map((x) => <option key={x} value={x}>{x} punto</option>)}
      </select>
      {ayrac}
      {HARF.map((x) => <button key={x.a} type="button" onMouseDown={tut} onClick={() => harf(x)} aria-pressed={d[x.a]} aria-label={`${ad}: ${x.ad}`} title={x.ad + (tus ? x.tus : "")} className={`${dugme(d[x.a])} ${x.sinif}`}>{x.harf}</button>)}
      {ayrac}
      {HIZA.map((x) => <button key={x.h} type="button" onMouseDown={tut} onClick={() => hiza(x)} aria-pressed={d.h === x.h} aria-label={`${ad}: ${x.ad}`} title={x.ad} className={dugme(d.h === x.h)}><svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.4"><path d={x.cizgi} /></svg></button>)}
      {ayrac}
      <button type="button" onMouseDown={tut} onClick={temizle} aria-label={`${ad}: biçimi temizle`} title="Biçimi temizle" className="h-7 rounded px-1.5 text-xs text-zinc-600 hover:bg-zinc-200">Temizle</button>
    </div>
  );
}

/** Başlık bütün olarak biçimlenir */
export function BaslikAraclari({ v, degis }: { v: BaslikBicimi | undefined; degis: (v: BaslikBicimi | undefined) => void }) {
  const yaz = (y: BaslikBicimi) => {
    // sıra ve boş alanlar sunucudaki kayıtla aynı kalsın ki geri alınan ayar "değişti" sayılmasın
    const s: BaslikBicimi = { ...(y.h ? { h: y.h } : {}), ...(y.k === false ? { k: false } : {}), ...(y.i ? { i: true } : {}), ...(y.c ? { c: true } : {}), ...(y.b ? { b: y.b } : {}) };
    degis(Object.keys(s).length ? s : undefined);
  };
  return (
    <Araclar ad="Başlık" d={{ k: v?.k !== false, i: !!v?.i, c: !!v?.c, h: v?.h ?? "sol", b: v?.b }}
      punto={(b) => yaz({ ...v, b })}
      harf={({ a }) => yaz(a === "k" ? { ...v, k: v?.k === false ? undefined : false } : { ...v, [a]: v?.[a] ? undefined : true })}
      hiza={({ h }) => yaz({ ...v, h: h === "sol" ? undefined : h })}
      temizle={() => degis(undefined)} />
  );
}

/* Yazı alanı contentEditable; biçimi tarayıcının kendi komutları uygular, böylece Ctrl+Z ve seçim Word'deki gibi çalışır.
   Punto için hazır komut yalnız 7 boy tanır; onun yerine yazı tipi komutuna "b14" gibi bir ad verilir, görünüşünü aşağıdaki stil belirler. */
const PUNTO_ADI = /^b(\d+)$/;
const HIZA_DOM: Record<string, Paragraf["h"]> = { center: "orta", right: "sag", end: "sag", justify: "iki" };
const BLOK = new Set(["DIV", "P", "LI", "H1", "H2", "H3"]);

function domYaz(kok: HTMLElement, l: readonly Paragraf[]) {
  kok.replaceChildren(...l.map((x) => {
    const div = document.createElement("div");
    if (x.h) div.setAttribute("align", { orta: "center", sag: "right", iki: "justify" }[x.h]);
    for (const y of x.p) {
      let n: Node = document.createTextNode(y.t);
      const sar = (ad: string) => { const e = document.createElement(ad); e.append(n); n = e; return e; };
      if (y.k) sar("b");
      if (y.i) sar("i");
      if (y.c) sar("u");
      if (y.b) sar("font").setAttribute("face", `b${y.b}`);
      div.append(n);
    }
    if (!x.p.length) div.append(document.createElement("br"));
    return div;
  }));
}

function domOku(kok: HTMLElement): Paragraf[] {
  const l: Paragraf[] = [];
  let p: Parca[] | null = null, h: Paragraf["h"], br = false;
  const bitir = () => { if (p) l.push({ ...(h ? { h } : {}), p: parcaBirlestir(p) }); p = null; br = false; };
  const gez = (n: Node, s: Omit<Parca, "t">, hiza: Paragraf["h"]) => {
    if (n instanceof Text) {
      const t = n.data.replace(/[\u200b\ufeff]/g, "").replace(/\s/g, " ");
      if (!t) return;
      if (br) bitir();
      if (!p) { p = []; h = hiza; }
      p.push({ t, ...s });
      return;
    }
    if (!(n instanceof HTMLElement)) return;
    if (n.tagName === "BR") {
      // satırın sonundaki <br> yer tutucudur; ardından yazı gelirse yeni satırdır
      if (br) bitir();
      if (!p) { p = []; h = hiza; }
      br = true;
      return;
    }
    const y = { ...s }, st = n.style;
    if (/^(B|STRONG)$/.test(n.tagName) || /^(bold|[6-9]00)$/.test(st.fontWeight)) y.k = true; else if (/^(normal|400)$/.test(st.fontWeight)) delete y.k;
    if (/^(I|EM)$/.test(n.tagName) || st.fontStyle === "italic") y.i = true; else if (st.fontStyle === "normal") delete y.i;
    if (n.tagName === "U" || st.textDecorationLine.includes("underline")) y.c = true;
    const b = PUNTO_ADI.exec(n.getAttribute("face") ?? "");
    if (b) { if (b[1] === "0") delete y.b; else y.b = Number(b[1]); }
    const yer = st.textAlign || n.getAttribute("align");
    const hz = yer ? HIZA_DOM[yer.toLowerCase()] : hiza;
    const blok = BLOK.has(n.tagName);
    if (blok) bitir();
    n.childNodes.forEach((c) => gez(c, y, hz));
    if (blok) bitir();
  };
  kok.childNodes.forEach((c) => gez(c, {}, undefined));
  bitir();
  return l;
}

/** Aynı içerik hep aynı yazılsın diye parça alanlarının sırası sabittir (kaydedilmemiş değişiklik karşılaştırması buna bakar) */
const duzenle = (l: Paragraf[]): Paragraf[] => l.map((x) => ({ ...(x.h ? { h: x.h } : {}), p: x.p.map((y) => ({ t: y.t, ...(y.k ? { k: true as const } : {}), ...(y.i ? { i: true as const } : {}), ...(y.c ? { c: true as const } : {}), ...(y.b ? { b: y.b } : {}) })) }));

const EKRAN_PX = 14;
/** Kullanıcının eklediği bölümün yazısı. belgePx: belgenin yazı boyu; puntolar ekranda ona oranla büyür */
export function YaziDuzenleyici({ metin, bicim, belgePx, degis }: { metin: string; bicim: Paragraf[] | undefined; belgePx: number; degis: (v: { metin: string; bicim: Paragraf[] | undefined }) => void }) {
  const alan = useRef<HTMLDivElement>(null);
  const son = useRef<string | null>(null);
  const secim = useRef<Range | null>(null);
  const [d, setD] = useState<Durum>({ k: false, i: false, c: false, h: "sol" });

  // dışarıdan gelen yazı (ilk açılış, Vazgeç, kayıttan dönen hal) alana yazılır; kendi yazdığımız geri yazılmaz ki imleç kaymasın
  useEffect(() => {
    const anahtar = JSON.stringify([metin, bicim]);
    if (!alan.current || son.current === anahtar) return;
    son.current = anahtar;
    domYaz(alan.current, bicim ?? duzdenParagraf(metin));
    secim.current = null;
  }, [metin, bicim]);

  const oku = () => {
    const l = duzenle(domOku(alan.current!)), v = { metin: duzYazi(l), bicim: bicimliMi(l) ? l : undefined };
    son.current = JSON.stringify([v.metin, v.bicim]);
    degis(v);
  };

  const durumOku = useCallback(() => {
    const e = alan.current, s = document.getSelection();
    if (!e || !s?.rangeCount || !e.contains(s.anchorNode) || !e.contains(s.focusNode)) return;
    secim.current = s.getRangeAt(0).cloneRange();
    // tümü seçiliyken aralık alanın kendisinden başlar; ilk yazıya inilir
    let n: Node | null = secim.current.startContainer;
    if (n instanceof Element) n = n.childNodes[secim.current.startOffset] ?? n;
    while (n?.firstChild) n = n.firstChild;
    let b: number | undefined;
    for (let y: Node | null = n; y && y !== e; y = y.parentNode) {
      const m = y instanceof Element && PUNTO_ADI.exec(y.getAttribute("face") ?? "");
      if (m) { b = Number(m[1]) || undefined; break; }
    }
    const var_ = (k: string) => document.queryCommandState(k);
    setD({ k: var_("bold"), i: var_("italic"), c: var_("underline"), h: HIZA.find((x) => x.h !== "sol" && var_(x.komut))?.h ?? "sol", b });
  }, []);
  useEffect(() => {
    document.addEventListener("selectionchange", durumOku);
    return () => document.removeEventListener("selectionchange", durumOku);
  }, [durumOku]);

  const komut = (ad: string, deger?: string) => {
    const e = alan.current!, s = document.getSelection()!;
    const yer = secim.current;
    if (document.activeElement !== e) {
      e.focus();
      s.removeAllRanges();
      // hiç tıklanmadan basılan düğme bütün yazıya uygulanır
      const r = yer ?? document.createRange();
      if (!yer) r.selectNodeContents(e);
      s.addRange(r);
    }
    document.execCommand("styleWithCSS", false, "false");
    document.execCommand(ad, false, deger);
  };
  const uygula = (ad: string, deger?: string) => { komut(ad, deger); oku(); durumOku(); };
  const yapistir = (veri: DataTransfer) => {
    const secili = document.getSelection()?.toString().length ?? 0;
    const yer = EN_COK_METIN - metin.length + secili;
    const t = veri.getData("text/plain").replace(/\r\n?/g, "\n").slice(0, Math.max(0, yer));
    if (t) document.execCommand("insertText", false, t);
  };

  const oran = (EKRAN_PX / belgePx) * (96 / 72);
  return (
    <div className="rounded-md border border-zinc-300 bg-white focus-within:border-zinc-500">
      <style>{`.yazi-alani font { font-family: inherit !important } .yazi-alani font[face="b0"] { font-size: ${EKRAN_PX}px } ${PUNTOLAR.map((x) => `.yazi-alani font[face="b${x}"] { font-size: ${(x * oran).toFixed(1)}px }`).join(" ")}`}</style>
      <div className="rounded-t-md border-b border-zinc-200 bg-zinc-50 px-1 py-1">
        <Araclar ad="Yazı" tus d={d}
          punto={(b) => { uygula("fontName", `b${b ?? 0}`); setD((x) => ({ ...x, b })); }}
          harf={(x) => uygula(x.komut)}
          hiza={(x) => uygula(x.komut)}
          temizle={() => { komut("removeFormat"); uygula("justifyLeft"); }} />
      </div>
      <div className="relative">
        {!metin && <p aria-hidden className="pointer-events-none absolute inset-x-0 top-0 px-3 py-2 text-sm text-zinc-400">ör. banka hesap numaralarınız, garanti koşullarınız, sosyal medya adresiniz</p>}
        <div ref={alan} contentEditable suppressContentEditableWarning role="textbox" aria-multiline aria-label="Bölümün yazısı" spellCheck={false}
          className="yazi-alani max-h-96 min-h-24 resize-y overflow-auto whitespace-pre-wrap px-3 py-2 leading-snug outline-none [overflow-wrap:anywhere]" style={{ fontSize: EKRAN_PX }}
          onInput={oku}
          onBeforeInput={(e) => { if (metin.length >= EN_COK_METIN && document.getSelection()?.isCollapsed && (e.nativeEvent as InputEvent).data) e.preventDefault(); }}
          onPaste={(e) => { e.preventDefault(); yapistir(e.clipboardData); }}
          onDrop={(e) => e.preventDefault()} />
      </div>
    </div>
  );
}

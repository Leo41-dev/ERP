import { Fragment, isValidElement, type ReactNode } from "react";
import { hizaStili, yaziStili, type BaslikBicimi, type Paragraf } from "../lib/belgeDuzeni/bicim";
import { satirDolu, tabloDolu, type OzelTablo, type TabloKolonu } from "../lib/belgeDuzeni/tablo";
import type { Duzen, DuzenAlani, DuzenBolumu } from "@/lib/belgeDuzeni/hesap";

/**
 * Düzene göre belge çizimi (lib/belgeDuzeni). Sayfa her bölümün değerlerini verir, hangisinin nerede ve hangi adla
 * basılacağına düzen karar verir. Değer verilmeyen (undefined) alan ve verisi olmayan bölüm basılmaz; boş kutu için null verilir.
 * Yazdırma sayfası da düzenleyicideki önizleme de bunu kullanır.
 */
type Nesne = { nesne: true; ad?: string; ek?: string; v?: ReactNode; ciftler?: [ReactNode, ReactNode][] };
export type BelgeDegeri = ReactNode | Nesne;
/** ek: adın sonuna (ör. oran) · ad: kullanıcı değiştirmediyse geçerli ad · ciftler: tek alandan çıkan çok satır */
export const deger = (d: Omit<Nesne, "nesne">): Nesne => ({ nesne: true, ...d });
export type BolumDegeri = {
  alanlar?: Record<string, BelgeDegeri> | Record<string, BelgeDegeri>[]; // dizi: aynı alanlar yinelenir (birden çok araç)
  satirlar?: { h: Record<string, ReactNode>; sinif?: string }[]; // tablo
  yok?: string[]; // bu belgede hiç gerekmeyen sütunlar
  alt?: { ad: ReactNode; h: Record<string, ReactNode>; kalin?: boolean }[]; // tablonun toplam satırları
  bos?: string; // satır yoksa
  metin?: ReactNode;
};
export type BelgeDegerleri = Record<string, BolumDegeri | undefined>;

const kenar = "border border-zinc-800 px-2 py-1";
const YAZI = { kucuk: "text-[9.5px]", normal: "text-[11px]", buyuk: "text-[12.5px]" };
/** Yukarıdaki sınıfların px karşılığı; düzenleyici puntoyu buna oranla gösterir */
export const BELGE_PX = { kucuk: 9.5, normal: 11, buyuk: 12.5 };
export const RULO_PX = { kucuk: 9.7, normal: 11, buyuk: 12.7 };
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
const ac = (d: BelgeDegeri): Omit<Nesne, "nesne"> => (d && typeof d === "object" && !isValidElement(d) && "nesne" in d ? d : { v: d as ReactNode });
const bosluk = (v: ReactNode) => (v === null || v === undefined || v === "" || v === false ? " " : v);

/** Bölümde basılacak alanlar: açık olan ve değeri verilenler; kullanıcının eklediği alan kendi yazısını basar */
function basilacak(b: DuzenBolumu, v: Record<string, BelgeDegeri>) {
  return b.alanlar.filter((x) => x.acik).flatMap((x): { x: DuzenAlani; ad: ReactNode; v: ReactNode }[] => {
    if (x.ek) return [{ x, ad: x.ad, v: x.metin }];
    if (v[x.a] === undefined) return [];
    const d = ac(v[x.a]);
    if (d.ciftler) return d.ciftler.map(([ad, y]) => ({ x, ad, v: y }));
    return [{ x, ad: (x.ad === x.asilAd ? d.ad : undefined) ?? `${x.ad}${d.ek ?? ""}`, v: d.v }];
  });
}
const sinif = (x: DuzenAlani) => cx(x.esit && "font-mono", x.kalin && "font-bold");
const tekli = (v: BolumDegeri["alanlar"]) => (Array.isArray(v) ? v[0] : v) ?? {};

const baslikStili = (x: BaslikBicimi | undefined) => (x ? { ...hizaStili(x.h), ...yaziStili(x) } : undefined);

/** Kullanıcının biçimlendirdiği yazı */
const Bicimli = ({ l }: { l: Paragraf[] }) => l.map((x, i) => (
  <div key={i} className="whitespace-pre-wrap [overflow-wrap:anywhere]" style={hizaStili(x.h)}>
    {x.p.length ? x.p.map((y, j) => <span key={j} style={yaziStili(y)}>{y.t}</span>) : "\u00a0"}
  </div>
));

function Baslik({ b, kolon }: { b: DuzenBolumu; kolon: number }) {
  return b.baslik ? <tr><th colSpan={kolon} className={`${kenar} bg-zinc-200 text-left font-bold tracking-wide`} style={baslikStili(b.baslikBicim)}>{b.baslik}</th></tr> : null;
}

function Alanlar({ b, v }: { b: DuzenBolumu; v: BolumDegeri }) {
  const kayitlar = Array.isArray(v.alanlar) ? v.alanlar : [v.alanlar ?? {}];
  const hepsiGenis = b.alanlar.every((x) => x.genis);
  const etiket = `${kenar} ${hepsiGenis ? "w-[28%]" : "w-[18%]"} bg-zinc-50 font-semibold`;
  type Oge = ReturnType<typeof basilacak>[number];
  const govde = kayitlar.map((kayit) => {
    // geniş olmayan alanlar sırayla ikişer dizilir; eşi kalmayan satırı kaplar
    const satirlar: Oge[][] = [];
    for (const o of basilacak(b, kayit)) {
      const son = satirlar.at(-1);
      if (!o.x.genis && son?.length === 1 && !son[0].x.genis) son.push(o); else satirlar.push([o]);
    }
    return satirlar;
  });
  if (!govde.some((g) => g.length)) return null;
  return (
    <table className="mb-2 w-full table-fixed border-collapse">
      {!hepsiGenis && <colgroup><col className="w-[18%]" /><col /><col className="w-[18%]" /><col /></colgroup>}
      {hepsiGenis && <colgroup><col className="w-[28%]" /><col /></colgroup>}
      <tbody><Baslik b={b} kolon={hepsiGenis ? 2 : 4} /></tbody>
      {govde.map((satirlar, i) => (
        <tbody key={i}>
          {satirlar.map((s, j) => (
            <tr key={j}>
              {s.map((o, m) => (
                <Fragment key={m}>
                  <td className={etiket}>{o.ad}</td>
                  <td colSpan={s.length === 1 && !hepsiGenis ? 3 : 1} className={cx(kenar, "whitespace-pre-line break-words", sinif(o.x), o.x.yuksek && "h-12 align-top")}>{bosluk(o.v)}</td>
                </Fragment>
              ))}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

function Tablo({ b, v }: { b: DuzenBolumu; v: BolumDegeri }) {
  const kolonlar = b.alanlar.filter((x) => x.acik && !v.yok?.includes(x.a));
  if (!kolonlar.length) return null;
  const hucre = (x: DuzenAlani) => cx(kenar, x.sag && "whitespace-nowrap text-right", sinif(x));
  return (
    <table className="mb-2 w-full border-collapse">
      <thead>
        <Baslik b={b} kolon={kolonlar.length} />
        <tr className={b.baslik ? "bg-zinc-50 text-left" : "bg-zinc-200 text-left"}>{kolonlar.map((x) => <th key={x.a} className={cx(kenar, "font-semibold", x.sag && "text-right", x.dar && "w-px whitespace-nowrap")}>{x.ad}</th>)}</tr>
      </thead>
      <tbody>
        {v.satirlar?.map((s, i) => <tr key={i} className={s.sinif}>{kolonlar.map((x) => <td key={x.a} className={hucre(x)}>{s.h[x.a]}</td>)}</tr>)}
        {!v.satirlar?.length && v.bos && <tr><td colSpan={kolonlar.length} className={`${kenar} text-zinc-500`}>{v.bos}</td></tr>}
        {v.alt?.map((s, i) => {
          const ilk = kolonlar.findIndex((x) => x.a in s.h);
          if (ilk < 0) return <tr key={i} className={s.kalin ? "font-bold" : ""}><td colSpan={kolonlar.length} className={kenar}>{s.ad}</td></tr>;
          return (
            <tr key={i} className={s.kalin ? "font-bold" : ""}>
              {ilk > 0 && <td colSpan={ilk} className={kenar}>{s.ad}</td>}
              {kolonlar.slice(ilk).map((x, j) => <td key={x.a} className={hucre(x)}>{ilk === 0 && j === 0 ? <>{s.ad} </> : null}{s.h[x.a]}</td>)}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const kolonHizasi = (k: TabloKolonu) => (k.h === "sag" ? "text-right" : k.h === "orta" ? "text-center" : "text-left");
/** Kullanıcının kurduğu tablo; görünüşü yukarıdaki program tablolarıyla aynıdır */
function KendiTablosu({ b, t }: { b: DuzenBolumu; t: OzelTablo }) {
  return (
    <table className="mb-2 w-full break-inside-avoid border-collapse">
      <thead>
        <Baslik b={b} kolon={t.kolonlar.length} />
        {t.kolonlar.some((k) => k.ad.trim()) && <tr className={b.baslik ? "bg-zinc-50" : "bg-zinc-200"}>{t.kolonlar.map((k, i) => <th key={i} className={cx(kenar, "font-semibold", kolonHizasi(k))}>{bosluk(k.ad)}</th>)}</tr>}
      </thead>
      <tbody>{t.satirlar.map((s, i) => <tr key={i}>{t.kolonlar.map((k, j) => <td key={j} className={cx(kenar, "[overflow-wrap:anywhere]", kolonHizasi(k))}>{bosluk(s[j])}</td>)}</tr>)}</tbody>
    </table>
  );
}

function Toplam({ b, v }: { b: DuzenBolumu; v: BolumDegeri }) {
  const l = basilacak(b, tekli(v.alanlar));
  if (!l.length) return null;
  return (
    <table className="mb-2 ml-auto w-1/2 border-collapse">
      <tbody>{l.map((o, i) => <tr key={i}><td className={cx(kenar, o.x.kalin ? "bg-zinc-200 font-bold" : "bg-zinc-50 font-semibold")}>{o.ad}</td><td className={cx(kenar, "text-right", o.x.kalin && "text-[1.18em] font-bold")}>{o.v}</td></tr>)}</tbody>
    </table>
  );
}

function Metin({ b, v }: { b: DuzenBolumu; v: BolumDegeri }) {
  if (b.gorunum === "tablo" && tabloDolu(b.tablo)) return <KendiTablosu b={b} t={b.tablo} />;
  // içi boş kendi bölümünün yalnız başlığı basılır, altına boş kutu çizilmez
  if (b.ek && (b.gorunum === "tablo" || !b.metin?.trim())) return b.baslik ? <table className="mb-2 w-full border-collapse"><tbody><Baslik b={b} kolon={1} /></tbody></table> : null;
  const metin = b.bicim ? <Bicimli l={b.bicim} /> : b.ek ? b.metin : v.metin;
  if (b.stil === "kutu") return <table className="mb-2 w-full break-inside-avoid border-collapse"><tbody><Baslik b={b} kolon={1} /><tr><td className={cx(kenar, "whitespace-pre-line align-top", !b.ek && "h-12")}>{bosluk(metin)}</td></tr></tbody></table>;
  if (!metin) return null;
  return <p className={cx("mb-2 whitespace-pre-line text-[0.91em]", b.stil === "italik" && "italic", b.stil === "kalin" && "font-bold italic", b.stil === "sag" && "text-right italic", b.stil === "orta" && "text-center")}>{metin}</p>;
}

function Imza({ b, v, kisa }: { b: DuzenBolumu; v: BolumDegeri; kisa: boolean }) {
  const l = basilacak(b, tekli(v.alanlar));
  if (!l.length) return null;
  return (
    <table className="mb-2 w-full break-inside-avoid table-fixed border-collapse">
      <tbody>
        <tr>{l.map((o, i) => <th key={i} className={`${kenar} bg-zinc-200`}>{o.ad}</th>)}</tr>
        <tr>{l.map((o, i) => <td key={i} className={cx(kenar, "text-center align-bottom", kisa ? "h-16" : "h-20")}>{bosluk(o.v)}</td>)}</tr>
      </tbody>
    </table>
  );
}

/** kimlik: firma logosu ve bilgisi (BelgeKimligi) · uyari: iptal gibi, düzenle kapatılamayan yazı · baslikEk: başlığın sonuna */
export function BelgeGovdesi({ duzen, degerler, kimlik, uyari, baslikEk }: { duzen: Duzen; degerler: BelgeDegerleri; kimlik: ReactNode; uyari?: ReactNode; baslikEk?: string }) {
  const kisa = duzen.kagit === "A5";
  return (
    <div className={`${YAZI[duzen.yazi]} leading-snug text-zinc-900`}>
      {duzen.bolumler.filter((b) => b.acik).map((b) => {
        const v = b.ek ? {} : degerler[b.a];
        if (!v) return null;
        if (b.tur === "ust") return (
          <Fragment key={b.a}>
            <table className="mb-2 w-full table-fixed border-collapse">
              <tbody>
                <tr>
                  <td className={`${kenar} py-2`}>{kimlik}</td>
                  <td className={`${kenar} w-[32%]`}>{basilacak(b, tekli(v.alanlar)).map((o, i) => <p key={i}><b>{o.ad}:</b> {o.v}</p>)}</td>
                </tr>
                <tr><th colSpan={2} className={`${kenar} bg-zinc-300 text-center text-[1.18em] tracking-wide`}>{duzen.baslik}{baslikEk}</th></tr>
              </tbody>
            </table>
            {uyari}
          </Fragment>
        );
        if (b.tur === "alanlar") return <Alanlar key={b.a} b={b} v={v} />;
        if (b.tur === "tablo") return <Tablo key={b.a} b={b} v={v} />;
        if (b.tur === "toplam") return <Toplam key={b.a} b={b} v={v} />;
        if (b.tur === "imza") return <Imza key={b.a} b={b} v={v} kisa={kisa} />;
        return <Metin key={b.a} b={b} v={v} />;
      })}
    </div>
  );
}

const RULO_YAZI = { kucuk: "text-[0.88em]", normal: "", buyuk: "text-[1.15em]" };
/** Ruloda sütunlar yan yana sığmaz: iki sütun karşılıklı, fazlası alt alta "ad: değer" yazılır; boş satır basılmaz */
const RuloTablosu = ({ t }: { t: OzelTablo }) => t.satirlar.filter(satirDolu).map((s, i) => (t.kolonlar.length === 2
  ? <div key={i} className="flex justify-between gap-2"><span>{s[0]}</span><span className="text-right [overflow-wrap:anywhere]">{s[1]}</span></div>
  : <div key={i} className="pb-1 [overflow-wrap:anywhere]">{s.map((x, j) => (x.trim() ? <div key={j}>{j > 0 && t.kolonlar[j].ad.trim() ? `${t.kolonlar[j].ad}: ` : ""}{x}</div> : null))}</div>));

/** Aynı düzenin rulo (termal fiş) çizimi: çizgilerle ayrılmış tek sütun. Tabloda ilk alan satırın adı, "tutar" sağdadır. */
export function RuloGovdesi({ duzen, degerler, kimlik, baslikEk }: { duzen: Duzen; degerler: BelgeDegerleri; kimlik: ReactNode; baslikEk?: string }) {
  const cizgi = <div className="my-1.5 border-t border-dashed border-zinc-500" />;
  const govde = (b: DuzenBolumu, v: BolumDegeri): ReactNode => {
    const l = basilacak(b, tekli(v.alanlar));
    if (b.tur === "tablo") {
      const kolonlar = b.alanlar.filter((x) => x.acik && x.a !== "tutar");
      if (!v.satirlar?.length) return null;
      return (
        <table className="w-full"><tbody>
          {v.satirlar.map((s, i) => (
            <tr key={i} className="align-top">
              <td className="pb-1">{kolonlar.map((x, j) => (s.h[x.a] ? <div key={x.a} className={x.a === "ayrinti" ? "text-zinc-600" : ""}>{j > 0 && x.a !== "ayrinti" && x.a !== "aciklama" ? `${x.ad}: ` : ""}{s.h[x.a]}</div> : null))}</td>
              <td className="whitespace-nowrap pb-1 pl-2 text-right">{s.h.tutar}</td>
            </tr>
          ))}
        </tbody></table>
      );
    }
    if (b.tur === "metin") {
      const metin = b.gorunum === "tablo" ? b.tablo?.satirlar.some(satirDolu) && <RuloTablosu t={b.tablo} /> : b.bicim ? <Bicimli l={b.bicim} /> : b.ek ? b.metin : v.metin;
      return metin || (b.ek && b.baslik) ? <div className={b.stil === "orta" ? "text-center text-[0.9em]" : ""}>{b.ek && b.baslik && <p className="font-bold" style={baslikStili(b.baslikBicim)}>{b.baslik}</p>}<div className="whitespace-pre-line">{metin}</div></div> : null;
    }
    if (!l.length) return null;
    if (b.tur === "imza") return <>{l.map((o, i) => <p key={i} className="mt-6 border-t border-zinc-500 pt-0.5 text-center">{o.ad}</p>)}</>;
    if (b.tur === "toplam") return <>{l.map((o, i) => <div key={i} className={cx("flex justify-between gap-2", o.x.kalin ? "mt-1 text-[1.2em] font-bold" : "text-zinc-700")}><span>{o.ad}</span><span className="whitespace-nowrap">{o.v}</span></div>)}</>;
    return <>{l.map((o, i) => <p key={i}>{o.ad}: {o.v}</p>)}</>;
  };
  const ust = duzen.bolumler.find((b) => b.tur === "ust")!;
  return (
    <div className={RULO_YAZI[duzen.yazi]}>
      <div className="text-center">{kimlik}</div>
      {cizgi}
      <p className="text-center font-bold">{duzen.baslik}{baslikEk}</p>
      {basilacak(ust, tekli(degerler.ust?.alanlar)).map((o, i) => <p key={i}>{o.ad}: {o.v}</p>)}
      {duzen.bolumler.filter((b) => b.acik && b.tur !== "ust").map((b) => {
        const v = b.ek ? {} : degerler[b.a];
        const g = v && govde(b, v);
        return g ? <Fragment key={b.a}>{b.tur !== "imza" && cizgi}{g}</Fragment> : null;
      })}
    </div>
  );
}

/** Önizlemenin örnek değerleri tanımdan gelir */
export function ornekDegerler(duzen: Duzen, metinler: Record<string, string>): BelgeDegerleri {
  return Object.fromEntries(duzen.bolumler.map((b): [string, BolumDegeri] => {
    const d = Object.fromEntries(b.alanlar.map((x) => [x.a, x.ornek]));
    if (b.tur === "tablo") return [b.a, { satirlar: [{ h: d }], yok: [] }];
    if (b.tur === "metin") return [b.a, { metin: metinler[b.a] ?? b.ornek }];
    return [b.a, { alanlar: d }];
  }));
}

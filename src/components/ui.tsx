import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { listeAdresi, siraSec, type Suzgecler } from "@/lib/liste";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** tehlike: silme ve iptal. Marka rengi kırmızı olabildiği için dolu değil çerçevelidir; ana düğmeyle karışmaz. */
export function Buton({ tur = "ana", className, ...p }: ComponentProps<"button"> & { tur?: "ana" | "ikincil" | "tehlike" }) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center rounded-md border px-3.5 py-2 text-sm font-medium transition-colors disabled:opacity-50",
        tur === "ana" && "border-transparent bg-marka text-white shadow-sm hover:bg-marka-koyu",
        tur === "ikincil" && "border-zinc-300 bg-white text-zinc-800 shadow-xs hover:border-zinc-400 hover:bg-zinc-50",
        tur === "tehlike" && "border-red-600 bg-white text-red-700 hover:bg-red-50",
        className,
      )}
    />
  );
}

export function BaglantiButon({ tur = "ana", className, ...p }: ComponentProps<typeof Link> & { tur?: "ana" | "ikincil" }) {
  return (
    <Link
      {...p}
      className={cx(
        "inline-flex items-center rounded-md border px-3.5 py-2 text-sm font-medium transition-colors",
        tur === "ana" ? "border-transparent bg-marka text-white shadow-sm hover:bg-marka-koyu" : "border-zinc-300 bg-white text-zinc-800 shadow-xs hover:border-zinc-400 hover:bg-zinc-50",
        className,
      )}
    />
  );
}

const girdiSinif = "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm transition-shadow focus:border-zinc-700 focus:outline-none focus:ring-3 focus:ring-zinc-900/10";

export function Girdi(p: ComponentProps<"input">) {
  return <input {...p} className={cx(girdiSinif, p.className)} />;
}

export function Secim(p: ComponentProps<"select">) {
  return <select {...p} className={cx(girdiSinif, p.className)} />;
}

export function MetinAlani(p: ComponentProps<"textarea">) {
  return <textarea rows={3} {...p} className={cx(girdiSinif, p.className)} />;
}

export function Alan({ etiket, children, hata, className }: { etiket: string; children: ReactNode; hata?: string; className?: string }) {
  return (
    <label data-hatali={hata ? "" : undefined} className={cx("block", className)}>
      <span className="mb-1 block text-xs font-medium text-zinc-600">{etiket}</span>
      {children}
      {hata && <span className="mt-1 block text-xs text-red-600">{hata}</span>}
    </label>
  );
}

export function Kart({ baslik, children, sag, className }: { baslik?: string; children: ReactNode; sag?: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-xl border border-zinc-200 bg-white shadow-xs", className)}>
      {(baslik || sag) && (
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
          <h2 className="text-sm font-semibold text-zinc-900">{baslik}</h2>
          {sag}
        </div>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function SayfaBaslik({ baslik, aciklama, sag }: { baslik: string; aciklama?: ReactNode; sag?: ReactNode }) {
  return (
    <div className="sayfa-baslik mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="yazi">
        <h1 className="text-xl font-semibold tracking-tight">{baslik}</h1>
        {aciklama && <p className="mt-0.5 text-sm text-zinc-500">{aciklama}</p>}
      </div>
      {sag}
    </div>
  );
}

/** Başlığa basınca sıralama. sutunlar: başlık → adresteki kod; secili: listenin o anki sırası (lib/liste.ts siraOku) */
export type TabloSirasi = { yol: string; p: Suzgecler; sutunlar: Record<string, string>; secili: string; ad?: string; sayfaAdi?: string; capa?: string };

function SiraBagi({ baslik, s }: { baslik: string; s: TabloSirasi }) {
  const kod = s.sutunlar[baslik], azalan = s.secili === `-${kod}`, artan = s.secili === kod;
  return (
    <Link href={`${listeAdresi(s.yol, s.p, { [s.ad ?? "sira"]: siraSec(s.secili, kod), [s.sayfaAdi ?? "sayfa"]: "" })}${s.capa ? `#${s.capa}` : ""}`} scroll={false} prefetch={false} title="Sırala" className={cx("hover:text-zinc-900 hover:underline", (azalan || artan) && "font-semibold text-zinc-900")}>
      {baslik}{azalan ? " ↓" : artan ? " ↑" : ""}
    </Link>
  );
}

/** bos: true "Kayıt yok." yazar; kayıt hiç açılmamışsa ne yapılacağını anlatan yazı verilir (bosListe). sagaYasli: başlığı sağa yaslanacak (tutar) sütunların adları. Son başlık boş ya da "İşlem" ise düğme sütunudur, tablo yana kaysa da görünür kalır. dip: listenin altındaki toplam satırının hücreleri (ToplamHucre) */
export function Tablo({ basliklar, sagaYasli, sirala, children, bos, dip }: { basliklar: string[]; sagaYasli?: string[]; sirala?: TabloSirasi; children: ReactNode; bos?: ReactNode; dip?: ReactNode }) {
  return (
    <div className={cx("tablo", (basliklar.at(-1) === "" || basliklar.at(-1) === "İşlem") && "dugmeli", "overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-xs")}>
      <table className="w-full text-sm">
        <thead className="border-b border-zinc-200 bg-zinc-100/70 text-left text-xs text-zinc-600">
          <tr>{basliklar.map((b, i) => <th key={`${i}-${b}`} aria-sort={sirala?.sutunlar[b] ? (sirala.secili === sirala.sutunlar[b] ? "ascending" : sirala.secili === `-${sirala.sutunlar[b]}` ? "descending" : "none") : undefined} className={cx("whitespace-nowrap px-3 py-2 dar:px-2 font-medium", sagaYasli?.includes(b) && "text-right")}>{sirala?.sutunlar[b] ? <SiraBagi baslik={b} s={sirala} /> : b}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">{children}</tbody>
        {dip && !bos && <tfoot className="border-t-2 border-zinc-300 bg-zinc-50 font-semibold"><tr>{dip}</tr></tfoot>}
      </table>
      {bos && <div className="p-6 text-center text-sm text-zinc-500">{bos === true ? "Kayıt yok." : bos}</div>}
    </div>
  );
}

/** Boş listede ilk adım: ne yapılacağı ve doğrudan açılan bağlantıları. suz: doluysa kayıt süzgeçten dolayı çıkmıyor olabilir, yalnız o söylenir. */
export function bosListe(p: Record<string, string | string[] | undefined>, suz: string[], yazi: string, ...baglar: (false | null | undefined | { ad: string; href: string })[]): ReactNode {
  if ([...suz, "bas", "bit"].some((a) => p[a])) return "Aradığınıza uyan kayıt yok. Süzgeci değiştirin ya da temizleyin.";
  const l = baglar.filter((x) => !!x);
  return <>{yazi}{l.map((x, i) => <span key={x.href}>{i ? " · " : " "}<Link href={x.href} className="whitespace-nowrap font-medium text-blue-700 hover:underline">{x.ad}</Link></span>)}</>;
}

/** baslik: kısaltılan yazının tamamı, üstüne gelince görünür */
export function Hucre({ children, className, baslik }: { children: ReactNode; className?: string; baslik?: string }) {
  return <td title={baslik} className={cx("whitespace-nowrap px-3 py-2 dar:px-2", className)}>{children}</td>;
}

/** Tablo dip satırının hücresi; yazı solda, tutar sağda */
export function ToplamHucre({ span, sag, children, className }: { span?: number; sag?: boolean; children?: ReactNode; className?: string }) {
  return <td colSpan={span} className={cx("whitespace-nowrap px-3 py-2 dar:px-2", sag && "text-right tabular-nums", className)}>{children}</td>;
}

const ETIKET_RENK: Record<string, string> = {
  yesil: "bg-green-50 text-green-700 ring-green-200",
  sari: "bg-amber-50 text-amber-700 ring-amber-200",
  kirmizi: "bg-red-50 text-red-700 ring-red-200",
  gri: "bg-zinc-100 text-zinc-700 ring-zinc-200",
  mavi: "bg-blue-50 text-blue-700 ring-blue-200",
};
export function Etiket({ renk = "gri", children }: { renk?: keyof typeof ETIKET_RENK; children: ReactNode }) {
  return <span className={cx("inline-flex rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", ETIKET_RENK[renk])}>{children}</span>;
}

export function HataKutusu({ mesaj }: { mesaj?: string | null }) {
  if (!mesaj) return null;
  return <p className="whitespace-pre-line rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{mesaj}</p>;
}

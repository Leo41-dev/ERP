import Link from "next/link";
import type { ReactNode } from "react";
import { SuzForm } from "@/components/SuzForm";
import { Buton, Girdi } from "@/components/ui";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { gunler, hazirTarihler, listeAdresi, type Dilim, type Suzgecler } from "@/lib/liste";
import { yetkiVar, type Yetkili } from "@/lib/yetki";

/** Uzun listelerin ortak parçaları: süzgeç satırı, kayıt sayısı ve sayfalar. Kurallar lib/liste.ts. */

const sayi = (n: number) => n.toLocaleString("tr-TR");

/**
 * Süzgeç formu. Seçim kutusu değişince kendiliğinden süzer; tarihin başındaki listeden hazır aralık seçilir. children: arama kutusu ve seçimler; tarih: tarih aralığının adı (yoksa tarih sorulmaz); tumu: adı başka seçimde yazıyorsa tarihsiz halin kısa adı.
 * suz: "Temizle"nin kaldıracağı süzgeçler; koru: formda görünmeyip süzünce de kalacaklar (seçili sekme);
 * ilk: tarih seçilmemişken gösterilen günler; capa: süzülünce inilecek bölümün id'si.
 */
export function SuzgecFormu({ yol, p, suz, koru = [], tarih, tumu, ilk, capa, className = "mb-4", children }: { yol: string; p: Suzgecler; suz: string[]; koru?: string[]; tarih?: string; tumu?: string; ilk?: { bas: string; bit: string }; capa?: string; className?: string; children?: ReactNode }) {
  const g = ilk ?? gunler(p);
  const inis = capa ? `#${capa}` : "";
  const kalan = Object.fromEntries(koru.map((a) => [a, p[a]]));
  const hazir = tarih ? hazirTarihler(bugunTr()) : [];
  const secili = !g.bas && !g.bit ? "" : (hazir.find((x) => x.bas === g.bas && x.bit === g.bit)?.ad ?? "ozel");
  return (
    <SuzForm action={yol + inis} className={`flex flex-wrap items-center gap-2 ${className}`}>
      {koru.map((a) => p[a] && <input key={a} type="hidden" name={a} value={p[a]} />)}
      {children}
      {tarih && (
        <span className="gun-secimi flex items-center gap-1.5">
          {/* adı yok, adrese yazılmaz: iki tarih kutusunu doldurur. Kutular yalnız "Gün seçin" seçiliyken görünür (globals.css) */}
          <select key={secili} data-hazir-tarih defaultValue={secili} aria-label={`${tarih}, hazır aralık`} className="rounded-md border border-zinc-300 bg-white px-2 py-2 text-sm focus:border-zinc-700 focus:outline-none">
            <option value="" data-bas="" data-bit="">{tumu ?? `${tarih}: tümü`}</option>
            {hazir.map((x) => <option key={x.ad} value={x.ad} data-bas={x.bas} data-bit={x.bit}>{x.ad}</option>)}
            <option value="ozel">{secili === "ozel" ? "Seçilen günler" : "Gün seçin..."}</option>
          </select>
          <span className="gunler flex items-center gap-1.5">
            <Girdi type="date" name="bas" defaultValue={g.bas} aria-label={`${tarih}, başlangıç`} className="!w-32 2xl:!w-36" />
            <span className="text-zinc-400">–</span>
            <Girdi type="date" name="bit" defaultValue={g.bit} aria-label={`${tarih}, bitiş`} className="!w-32 2xl:!w-36" />
          </span>
        </span>
      )}
      <Buton tur="ikincil">Süz</Buton>
      {[...suz, ...(tarih ? ["bas", "bit"] : [])].some((a) => p[a]) && <Link href={listeAdresi(yol, kalan) + inis} className="px-1 text-sm text-zinc-600 hover:underline">Temizle</Link>}
    </SuzForm>
  );
}

/** Tablonun üstünde kayıt sayısı ve süzülen bütün kayıtların toplamları; children sağdaki düğmeler */
export function ListeOzeti({ d, birim = "kayıt", toplamlar = [], children }: { d: Dilim; birim?: string; toplamlar?: (ReactNode | false | null | undefined)[]; children?: ReactNode }) {
  return (
    <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-zinc-500">
      <p>
        <span className="font-medium text-zinc-800">{sayi(d.toplam)} {birim}</span>
        {d.sayfaSayisi > 1 && ` · ${sayi(d.bas)}–${sayi(d.son)} gösteriliyor`}
        {toplamlar.filter(Boolean).map((x, i) => <span key={i}> · {x}</span>)}
      </p>
      {children}
    </div>
  );
}

/** Tablonun altındaki sayfa bağlantıları; tek sayfada görünmez. ad: aynı ekranda birden çok liste varsa her birinin adres anahtarı, capa: tablonun id'si */
export function Sayfalar({ yol, p, d, ad = "sayfa", capa }: { yol: string; p: Suzgecler; d: Dilim; ad?: string; capa?: string }) {
  if (d.sayfaSayisi < 2) return null;
  const dugme = (yazi: string, n: number, acik: boolean) => {
    const sinif = "rounded-md border px-3 py-1.5";
    return acik
      ? <Link href={`${listeAdresi(yol, p, { [ad]: n > 1 ? String(n) : "" })}${capa ? `#${capa}` : ""}`} prefetch={false} className={`${sinif} border-zinc-300 bg-white hover:bg-zinc-50`}>{yazi}</Link>
      : <span aria-disabled="true" className={`${sinif} border-zinc-200 text-zinc-400`}>{yazi}</span>;
  };
  return (
    <nav aria-label="Sayfalar" className="mt-3 flex flex-wrap items-center justify-end gap-2 text-sm">
      {dugme("İlk", 1, d.sayfa > 1)}
      {dugme("Önceki", d.sayfa - 1, d.sayfa > 1)}
      <span className="px-1 tabular-nums text-zinc-600">Sayfa {sayi(d.sayfa)} / {sayi(d.sayfaSayisi)}</span>
      {dugme("Sonraki", d.sayfa + 1, d.sayfa < d.sayfaSayisi)}
      {dugme("Son", d.sayfaSayisi, d.sayfa < d.sayfaSayisi)}
    </nav>
  );
}

/** Ekranın bölümleri arasında geçiş; sayi: bölümdeki kayıt. gorunum: aynı kayıtların iki görünüşü (liste, pano); kırmızı asıl düğmeyle karışmasın diye gri durur */
export function Sekmeler({ l, ad = "Bölümler", className = "mb-4", gorunum = false }: { gorunum?: boolean; l: { ad: string; href: string; secili: boolean; sayi?: number }[]; ad?: string; className?: string }) {
  return (
    <nav aria-label={ad} className={`flex flex-wrap gap-2 ${className}`}>
      {l.map((x) => <Link key={x.href} href={x.href} aria-current={x.secili ? "page" : undefined} className={`whitespace-nowrap rounded-md border px-3 py-2 text-sm ${x.secili ? (gorunum ? "border-zinc-300 bg-zinc-200 font-medium" : "border-marka bg-marka text-white") : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>{x.ad}{x.sayi !== undefined && ` (${sayi(x.sayi)})`}</Link>)}
    </nav>
  );
}

/** Listenin üstündeki sayı kutusu; href verilirse basınca liste ona göre süzülür */
export function SayiKutusu({ ad, deger, renk = "", href }: { ad: string; deger: ReactNode; renk?: string; href?: string }) {
  const ic = <><span className="block text-xs text-zinc-500">{ad}</span><span className={`mt-1 block text-xl font-semibold tabular-nums ${renk}`}>{deger}</span></>;
  const sinif = "block rounded-xl border border-zinc-200 bg-white p-4 shadow-xs";
  return href ? <Link href={href} className={`${sinif} hover:border-zinc-400`}>{ic}</Link> : <div className={sinif}>{ic}</div>;
}

/** Süzülen listenin tamamını (yalnız bu sayfayı değil) Excel olarak indirir; ad: lib/listeler/index.ts anahtarı */
export function ExcelBagi({ ad, k, p }: { ad: string; k: Yetkili; p: Suzgecler }) {
  if (!yetkiVar(k, "rapor.aktar")) return null;
  return <a href={listeAdresi(`/liste-excel/${ad}`, p, { sayfa: "" })} className="hover:text-zinc-900 hover:underline">Excel&apos;e aktar</a>;
}

import Link from "next/link";
import { degerYaz, istekYaz, ozetKolonlari, sagaYasli, tabloSatirlari, toplamli, type Grup, type TabloSatiri, type Toplamlar } from "@/lib/rapor/hesap";
import type { CalisanRapor } from "@/lib/rapor";
import type { Kolon } from "@/lib/rapor/tur";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Ekranın ve yazdırmanın ortak tablosu. dilim: ekranda gösterilen satır aralığı; toplamlar her zaman bütün kayıtlarındır. */
export function RaporTablosu({ v, dilim, yazdir }: { v: CalisanRapor; dilim: [bas: number, son: number]; yazdir?: boolean }) {
  const { sonuc: s, istek } = v;
  const ozet = istek.ozet;
  const satirlar = tabloSatirlari(s, ozet).slice(...dilim);
  const kolonlar = ozet ? ozetKolonlari(s) : s.gorunen;
  // toplam satırının başlığı ilk toplamlı sütuna kadar uzanır; ilk sütun toplamlıysa başlık için boş sütun açılır
  const ilkToplam = kolonlar.findIndex(toplamli);
  const etiketKolonu = !ozet && ilkToplam === 0;
  const uzunluk = etiketKolonu ? 1 : ilkToplam < 0 ? kolonlar.length : ilkToplam;
  // çok sütunlu rapor ekrana sığsın diye sık yazılır
  const sik = !yazdir && kolonlar.length > 9;
  const hucre = yazdir ? "border border-zinc-400 px-1.5 py-0.5 align-top" : sik ? "px-1.5 py-1.5" : "px-2 py-1.5 genis:px-3 panelli:px-1.5";
  const sayi = "text-right tabular-nums whitespace-nowrap";
  const eksi = (d: unknown) => typeof d === "number" && d < 0 && "text-red-700";

  const baslik = (k: Kolon) => {
    if (yazdir) return k.ad;
    const secili = istek.sirala.replace(/^-/, "") === k.a, azalan = istek.sirala.startsWith("-");
    const yeni = secili ? (azalan ? k.a : `-${k.a}`) : sagaYasli(k) ? `-${k.a}` : k.a;
    return <Link href={`/raporlar/${v.rapor.a}?${istekYaz({ ...istek, sirala: yeni })}`} scroll={false} className="hover:text-zinc-900" title="Sırala">{k.ad}{secili ? (azalan ? " ↓" : " ↑") : ""}</Link>;
  };
  const toplamHucreleri = (t: Toplamlar, l: readonly Kolon[]) => l.map((k) => <td key={k.a} className={cx(hucre, sayi, eksi(t[k.a]))}>{toplamli(k) ? degerYaz(t[k.a], k.tur) : ""}</td>);

  const grupAdi = (g: Grup, duzey: number) => {
    const a = istek.gruplar[duzey];
    // ayrıntıya in: süzülebilen sütunda grubun kayıtları açılır
    if (yazdir || !ozet || !s.secenekler[a]) return g.ad;
    const kalan = istek.gruplar.filter((x) => x !== a);
    return <Link href={`/raporlar/${v.rapor.a}?${istekYaz({ ...istek, suz: { ...istek.suz, [a]: [g.ad] }, gruplar: kalan, ozet: kalan.length > 0 })}`} className="hover:underline" title="Bu grubun ayrıntısı">{g.ad}</Link>;
  };

  const satir = (x: TabloSatiri, i: number) => {
    if (x.t === "grup") {
      const sinif = x.duzey === 0 && (!ozet || istek.gruplar.length > 1) ? "bg-zinc-100 font-semibold" : ozet ? "" : "bg-zinc-50 font-medium";
      const ad = <span className={x.duzey ? "pl-4" : ""}>{grupAdi(x.g, x.duzey)}</span>;
      return ozet ? (
        <tr key={i} className={sinif}>
          <td className={hucre}>{ad}</td>
          <td className={cx(hucre, sayi)}>{x.g.adet.toLocaleString("tr-TR")}</td>
          {toplamHucreleri(x.g.toplam, kolonlar)}
          <td className={cx(hucre, sayi, "text-zinc-600")}>{degerYaz(x.g.pay, "yuzde")}</td>
        </tr>
      ) : (
        <tr key={i} className={sinif}>
          <td colSpan={uzunluk} className={hucre}>{ad} <span className="font-normal text-zinc-500">({x.g.adet.toLocaleString("tr-TR")} kayıt)</span></td>
          {toplamHucreleri(x.g.toplam, kolonlar.slice(etiketKolonu ? 0 : uzunluk))}
        </tr>
      );
    }
    return (
      <tr key={i} className={yazdir ? "" : "hover:bg-zinc-50"}>
        {etiketKolonu && <td className={hucre} />}
        {kolonlar.map((k, j) => {
          const d = degerYaz(x.s[k.a], k.tur);
          // çok sütunda ya da iş takibi paneli açıkken yer dar: orta boy yazı da kısalır, tamamı üstüne gelince görünür
          const metin = !yazdir && k.tur === "metin", uzun = metin && d.length > 30, orta = metin && d.length > 18;
          return (
            <td key={k.a} title={orta ? d : undefined} className={cx(hucre, sagaYasli(k) ? sayi : !yazdir && "whitespace-nowrap", sik ? orta && "max-w-36 truncate" : uzun && "max-w-56 truncate genis:max-w-80", !sik && orta && "panelli:max-w-36 panelli:truncate", eksi(x.s[k.a]))}>
              {!yazdir && j === 0 && x.s._yol && d ? <Link href={x.s._yol} className="font-medium hover:underline">{d}</Link> : d}
            </td>
          );
        })}
      </tr>
    );
  };

  return (
    <table className={yazdir ? `w-full border-collapse leading-tight ${istek.boy === "kucuk" ? "text-[7.5px]" : istek.boy === "buyuk" ? "text-[11px]" : "text-[9px]"}` : cx("w-full", sik ? "text-[13px] panelli:text-xs" : "text-sm panelli:text-[13px]")}>
      <thead className={yazdir ? "bg-zinc-200 text-left" : "sticky top-0 z-10 bg-zinc-50 text-left text-xs text-zinc-500 shadow-[0_1px_0_var(--color-zinc-200)]"}>
        <tr>
          {ozet && <th className={cx(hucre, "font-medium")}>{v.grupAdlari.join(" / ")}</th>}
          {ozet && <th className={cx(hucre, sayi, "font-medium")}>Kayıt</th>}
          {etiketKolonu && <th className={hucre} />}
          {kolonlar.map((k) => <th key={k.a} className={cx(hucre, "font-medium", sagaYasli(k) ? "text-right" : "", !yazdir && !sik && "whitespace-nowrap panelli:whitespace-normal")}>{baslik(k)}{k.top === "ort" ? " (ort.)" : ""}</th>)}
          {ozet && <th className={cx(hucre, sayi, "font-medium")}>Pay{s.olcu ? ` (${s.olcu.ad.toLocaleLowerCase("tr-TR")})` : ""}</th>}
        </tr>
      </thead>
      <tbody className={yazdir ? "" : "divide-y divide-zinc-100"}>
        {satirlar.map(satir)}
        {s.satirlar.length > 0 && (ozet || kolonlar.some(toplamli)) && (
          <tr className={cx("font-semibold", yazdir ? "bg-zinc-200" : "border-t-2 border-zinc-300 bg-zinc-50")}>
            {ozet ? <><td className={hucre}>Genel toplam</td><td className={cx(hucre, sayi)}>{s.satirlar.length.toLocaleString("tr-TR")}</td></> : <td colSpan={uzunluk} className={cx(hucre, "whitespace-nowrap")}>Genel toplam ({s.satirlar.length.toLocaleString("tr-TR")} kayıt)</td>}
            {toplamHucreleri(s.toplam, ozet || etiketKolonu ? kolonlar : kolonlar.slice(uzunluk))}
            {ozet && <td className={hucre} />}
          </tr>
        )}
      </tbody>
    </table>
  );
}

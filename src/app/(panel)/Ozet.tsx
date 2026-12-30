import Link from "next/link";
import type { ReactNode } from "react";
import { Kart } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import type { BugunKutusu, depoOzeti, satisOzeti, servisOzetiBul } from "@/lib/ozet";
import { gunYazisi, YAKIN_GUN } from "@/lib/ozetHesap";
import { SERVIS_DURUM_AD } from "@/lib/servisHesap";
import { Yapilacaklar } from "./Yapilacaklar";

type Hedef = { id: number; ad: string; adet: number; hedefAdet: number; ciro: number; hedefCiro: number; kayitli: boolean };
type Satir = { id: number; ad: string; not: string; kalan: number; gun: Date; ek?: string };
const LISTE = 5;

const bag = "text-xs text-blue-700 hover:underline";
const kisa = (n: number) => (Math.abs(n) >= 1_000_000 ? `${(n / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} mn ₺` : tl(n));

function Bolum({ baslik, sag, children }: { baslik: string; sag?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={baslik} className="min-w-0">
      <div className="mb-2 flex items-baseline justify-between gap-3"><h3 className="text-sm font-semibold">{baslik}</h3>{sag}</div>
      {children}
    </section>
  );
}

function Ilerleme({ ad, deger, hedef, yazi }: { ad: string; deger: number; hedef: number; yazi: string }) {
  const oran = hedef > 0 ? deger / hedef : 0;
  return (
    <div>
      <p className="mb-1 truncate text-xs tabular-nums text-zinc-600">{yazi}</p>
      <div className="h-2 rounded-full bg-zinc-100" role="meter" aria-label={ad} aria-valuenow={Math.round(oran * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-2 rounded-full ${oran >= 1 ? "bg-green-600" : "bg-zinc-700"}`} style={{ width: `${Math.min(Math.max(oran, 0), 1) * 100}%` }} />
      </div>
    </div>
  );
}

function HedefSatiri({ h }: { h: Hedef }) {
  return (
    <div>
      <p className="text-sm font-medium">{h.ad}{!h.kayitli && <span className="ml-1 text-xs font-normal text-zinc-500" title="Kayıtlı hedef yoksa son 3 tam ayın ortalaması × 1,10">(öneri)</span>}</p>
      <div className="mt-1 grid grid-cols-2 gap-3">
        <Ilerleme ad={`${h.ad} araç hedefi`} deger={h.adet} hedef={h.hedefAdet} yazi={`${h.adet} / ${h.hedefAdet} araç`} />
        <Ilerleme ad={`${h.ad} ciro hedefi`} deger={h.ciro} hedef={h.hedefCiro} yazi={`${kisa(h.ciro)} / ${kisa(h.hedefCiro)}`} />
      </div>
    </div>
  );
}

/** Aşama başına adet: çubuk en kalabalık aşamaya göredir, satır süzülmüş listeyi açar */
function Asamalar({ satirlar }: { satirlar: { ad: string; adet: number; href?: string }[] }) {
  const en = Math.max(1, ...satirlar.map((x) => x.adet));
  return (
    <ul className="-mx-1 text-sm">
      {satirlar.map((x) => {
        const ic = <><span className="truncate">{x.ad}</span><span className="h-2 rounded-full bg-zinc-100"><span className="block h-2 rounded-full bg-zinc-700" style={{ width: `${(x.adet / en) * 100}%` }} /></span><span className="text-right font-medium tabular-nums">{x.adet}</span></>;
        const sinif = "grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_1.75rem] items-center gap-2 rounded px-1 py-1";
        return <li key={x.ad}>{x.href ? <Link href={x.href} className={`${sinif} hover:bg-zinc-50`}>{ic}</Link> : <div className={sinif}>{ic}</div>}</li>;
      })}
    </ul>
  );
}

/** adres: satırın açacağı sayfa; yol listenin kendisidir */
function GunListesi({ satirlar, yol, bos, adres = (id) => `${yol}/${id}` }: { satirlar: Satir[]; yol: string; bos: string; adres?: (id: number) => string }) {
  if (!satirlar.length) return <p className="text-sm text-zinc-500">{bos}</p>;
  return (
    <>
      <ul className="-mx-1 divide-y divide-zinc-100 text-sm">
        {satirlar.slice(0, LISTE).map((x) => (
          <li key={x.id}>
            <Link href={adres(x.id)} className="flex items-center justify-between gap-3 rounded px-1 py-1.5 hover:bg-zinc-50">
              <span className="min-w-0"><span className="block truncate font-medium">{x.ad}</span><span className="block truncate text-xs text-zinc-500">{x.not}</span></span>
              <span className="shrink-0 text-right">
                <span className={`block text-xs ${x.kalan < 0 ? "font-medium text-red-700" : x.kalan === 0 ? "font-medium text-amber-700" : "text-zinc-600"}`} title={tarih(x.gun)}>{gunYazisi(x.kalan)}</span>
                {x.ek && <span className="block text-xs text-zinc-500">{x.ek}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {satirlar.length > LISTE && <Link href={yol} className={bag}>{satirlar.length - LISTE} tane daha</Link>}
    </>
  );
}

const sayilar = (p: { geciken: number; bugunku: number }) => (
  <span className="text-xs text-zinc-500">{p.geciken > 0 && <span className="text-red-700">{p.geciken} geciken · </span>}bugün {p.bugunku}</span>
);

export function SatisOzeti({ v, hedefler, hedefDuzenler, gorusmeAcar }: { v: Awaited<ReturnType<typeof satisOzeti>>; hedefler: Hedef[] | null; hedefDuzenler: boolean; gorusmeAcar: boolean }) {
  const toplam = hedefler && hedefler.length > 1 ? hedefler.reduce((t, h) => ({ ...t, adet: t.adet + h.adet, hedefAdet: t.hedefAdet + h.hedefAdet, ciro: t.ciro + h.ciro, hedefCiro: t.hedefCiro + h.hedefCiro }), { id: 0, ad: "Toplam", kayitli: true, adet: 0, hedefAdet: 0, ciro: 0, hedefCiro: 0 }) : null;
  return (
    <Kart baslik="Satış" sag={gorusmeAcar && <Link href="/akis/yeni" className={bag}>Yeni görüşme</Link>}>
      <div className="ozet grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
        {hedefler && (
          <Bolum baslik="Bu ayın hedefleri" sag={hedefDuzenler && <Link href="/ayarlar/hedefler" className={bag}>Düzenle</Link>}>
            {hedefler.length ? <div className="space-y-3">{toplam && <HedefSatiri h={toplam} />}{hedefler.map((h) => <HedefSatiri key={h.id} h={h} />)}</div> : <p className="text-sm text-zinc-500">Satış rolünde kullanıcı yok; hedefler satış personeline verilir.</p>}
          </Bolum>
        )}
        {v && (
          <Bolum baslik="İş akışı" sag={<Link href="/akis" className={bag}>{v.acik} açık</Link>}>
            <Asamalar satirlar={v.asamalar.map((a) => ({ ad: a.ad, adet: a.adet, href: `/akis?asama=${a.id}` }))} />
            <p className="mt-1 text-xs text-zinc-500">Bu ay açılan: {v.yeni}</p>
          </Bolum>
        )}
        {v && (
          <div className="md:col-span-2">
            <Bolum baslik="Görüşmeler" sag={sayilar(v.gorusmeler)}>
              <GunListesi satirlar={v.gorusmeler.satirlar} yol="/akis" bos={`Önümüzdeki ${YAKIN_GUN} gün için planlanmış görüşme yok.`} />
            </Bolum>
          </div>
        )}
        <div className="son md:col-span-2"><Bolum baslik="Yapılacaklar"><Yapilacaklar moduller={["Görevler", "İş akışı", "Satış", "Teklif", "Tahsilat ve cari", "Araçlar"]} /></Bolum></div>
      </div>
    </Kart>
  );
}

/** tek: satış kutusu görünmüyor; araç hazırlama gibi işler de burada gösterilir */
export function ServisOzeti({ v, tek }: { v: NonNullable<Awaited<ReturnType<typeof servisOzetiBul>>>; tek: boolean }) {
  // teknisyenin kendi işleri üstte ayrı durur, altta yinelenmez
  const benim = tek ? v.benim : [], kendim = new Set(benim.map((x) => x.id));
  const satirlar = v.teslimler.satirlar.filter((x) => !kendim.has(x.id)).map((x) => ({ ...x, ek: x.durum === "HAZIR" ? "teslime hazır" : x.yasal ? "yasal süre" : undefined }));
  return (
    <Kart baslik="Teknik servis" sag={<Link href="/servis/yeni" className={bag}>Servis kabul</Link>}>
      <div className="ozet grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
        {benim.length > 0 && (
          <div className="md:col-span-2">
            <Bolum baslik="Bendeki işler" sag={<span className="text-xs text-zinc-500">{benim.length} iş</span>}>
              <GunListesi satirlar={benim.map((x) => ({ ...x, ek: SERVIS_DURUM_AD[x.durum].toLocaleLowerCase("tr-TR") }))} yol="/servis?durum=ACIK" adres={(id) => `/servis/${id}`} bos="" />
            </Bolum>
          </div>
        )}
        <Bolum baslik="Atölyedeki işler" sag={<Link href="/servis?durum=ACIK" className={bag}>{v.acik} açık</Link>}>
          <Asamalar satirlar={v.durumlar.map((d) => ({ ad: SERVIS_DURUM_AD[d.durum], adet: d.adet, href: `/servis?durum=${d.durum}` }))} />
        </Bolum>
        <div className="space-y-5">
          <Bolum baslik="Bu ay">
            <dl className="grid grid-cols-3 gap-2 text-xs text-zinc-500">
              <div><dt>Kabul</dt><dd className="text-xl font-semibold tabular-nums text-zinc-900">{v.kabul}</dd></div>
              <div><dt>Teslim</dt><dd className="text-xl font-semibold tabular-nums text-zinc-900">{v.teslim}</dd><dd>geçen ay {v.gecenTeslim}</dd></div>
              <div><dt>Ortalama süre</dt><dd className="text-xl font-semibold tabular-nums text-zinc-900">{v.ortGun === null ? "-" : `${v.ortGun} gün`}</dd></div>
            </dl>
          </Bolum>
          {v.teknisyenler.length > 0 && (
            <Bolum baslik="Teknisyenlerdeki iş">
              <Asamalar satirlar={v.teknisyenler.map((t) => ({ ad: t.ad, adet: t.adet, href: t.id ? `/servis?durum=ACIK&teknisyen=${t.id}` : undefined }))} />
            </Bolum>
          )}
        </div>
        <div className="md:col-span-2">
          <Bolum baslik={benim.length ? "Diğer teslim günleri" : "Teslim günleri"} sag={!benim.length && sayilar(v.teslimler)}>
            <GunListesi satirlar={satirlar} yol="/servis" bos={`Önümüzdeki ${YAKIN_GUN} günde teslim günü gelen iş yok.`} />
          </Bolum>
        </div>
        <div className="son md:col-span-2"><Bolum baslik="Yapılacaklar"><Yapilacaklar moduller={[...(tek ? ["Görevler"] : []), "Teknik servis", ...(tek ? ["Satış", "Araçlar"] : [])]} /></Bolum></div>
      </div>
    </Kart>
  );
}

/** İşletmenin bugünkü durumu; her kutu ilgili listeyi açar */
export function Bugun({ l }: { l: BugunKutusu[] }) {
  if (!l.length) return null;
  return (
    <section aria-label="Bugün" className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:flex">
      {l.map((x) => (
        <Link key={x.ad} href={x.href} className="min-w-0 rounded-lg border border-zinc-200 bg-white px-4 py-3 transition-colors hover:border-marka-cizgi hover:shadow-md xl:flex-1">
          <p className="truncate text-xs text-zinc-500">{x.ad}</p>
          <p className={`mt-0.5 truncate text-lg font-semibold tabular-nums ${x.uyar && x.deger < 0 ? "text-red-700" : ""}`} title={x.para ? tl(x.deger) : undefined}>{x.para ? kisa(x.deger) : x.deger}</p>
          {x.alt && <p className={`truncate text-xs ${x.uyar ? "text-red-700" : "text-zinc-500"}`}>{x.alt}</p>}
        </Link>
      ))}
    </section>
  );
}

/** Satış ve servisle işi olmayan depocunun ilk göreceği kutu: yapılacaklar ve kapıya gelecek mal. Satıra basınca o siparişten mal kabul açılır. */
export function DepoOzeti({ v }: { v: NonNullable<Awaited<ReturnType<typeof depoOzeti>>> }) {
  return (
    <Kart baslik="Depo" sag={v.beklenen && <Link href="/stok/kabul/yeni" className={bag}>Mal kabul</Link>}>
      <div className={`grid grid-cols-1 gap-x-8 gap-y-5 ${v.beklenen ? "md:grid-cols-2" : ""}`}>
        <Bolum baslik="Yapılacaklar"><Yapilacaklar moduller={["Görevler", "Stok", "Satış", "Araçlar"]} /></Bolum>
        {v.beklenen && (
          <Bolum baslik="Gelecek mal" sag={sayilar(v.beklenen)}>
            <GunListesi satirlar={v.beklenen.satirlar} yol="/stok/kabul/yeni" adres={(id) => `/stok/kabul/yeni?siparis=${id}`} bos={`Önümüzdeki ${YAKIN_GUN} günde beklenen mal yok.`} />
            {v.tarihsiz.length > 0 && <p className="mt-2 text-xs text-zinc-500">Günü yazılmamış {v.tarihsiz.length} sipariş daha: {v.tarihsiz.slice(0, LISTE).map((x, i) => <span key={x.id}>{i > 0 && ", "}<Link href={`/stok/kabul/yeni?siparis=${x.id}`} className="text-blue-700 hover:underline">{x.ad}</Link></span>)}</p>}
          </Bolum>
        )}
      </div>
    </Kart>
  );
}

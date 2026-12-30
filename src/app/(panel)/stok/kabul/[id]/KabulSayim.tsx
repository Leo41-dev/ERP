"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { sifirlamadan } from "@/components/form";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Etiket, Girdi, HataKutusu, Hucre, Kart, Secim, Tablo } from "@/components/ui";
import { UrunSecici, type UrunBulunan } from "@/components/UrunSecici";
import { miktar } from "@/lib/bicim";
import { BIRIMLER } from "@/lib/dogrulama/urun";
import { KABUL_SATIR_AD, type KabulSatirDurumu } from "@/lib/kabulHesap";
import type { KabulDurumu, OkutDurum } from "../eylem";

export type SayimSatiri = {
  id: number; urunId: number | null; kod: string | null; ad: string; belgeAdi: string | null; birim: string; raf: string | null; hizmet: boolean;
  beklenen: number | null; gelen: number; hasarli: number; not: string; fark: number; durum: KabulSatirDurumu; silinir: boolean;
};
type Eylem = (d: OkutDurum, f: FormData) => Promise<OkutDurum>;
type Sonuc = Promise<{ hata?: string }>;

type P = {
  satirlar: SayimSatiri[]; belgeli: boolean; kor: boolean; ozet: string[];
  okut: (f: FormData) => Promise<NonNullable<OkutDurum>>; tanit: Eylem;
  yaz: (satirId: number, v: { gelen: string; hasarli: string; not: string }) => Sonuc;
  bagla: (satirId: number, urunId: number) => Sonuc; sil: (satirId: number) => Sonuc; hepsiTam: () => Sonuc;
};

const form = (v: Record<string, string>) => { const f = new FormData(); for (const [a, d] of Object.entries(v)) f.set(a, d); return f; };

export function KabulSayim({ satirlar, belgeli, kor, ozet, okut, tanit, yaz, bagla, sil, hepsiTam }: P) {
  const [tDurum, tGonder, tBekliyor] = useActionState(tanit, undefined);
  const [yazi, setYazi] = useState("");
  const [adet, setAdet] = useState("1");
  const [sonuc, setSonuc] = useState<OkutDurum>();
  const [bekleyen, setBekleyen] = useState(0);
  const [tanimsizlar, setTanimsizlar] = useState<{ kod: string; miktar: string; no: number }[]>([]);
  const [hata, setHata] = useState<string | null>(null);
  const [islemde, basla] = useTransition();
  const kuyruk = useRef<Promise<void>>(Promise.resolve());
  const sayilmayan = satirlar.filter((x) => x.durum === "SAYILMADI").length;

  // Okutmalar sıraya girer: kutu hemen boşalır, önceki yazılırken sonraki okutulabilir ve hiçbiri kaybolmaz
  const yolla = (v: Record<string, string>) => {
    const m = adet;
    setYazi("");
    setAdet("1");
    setBekleyen((n) => n + 1);
    kuyruk.current = kuyruk.current.then(async () => {
      try {
        const r = await okut(form({ ...v, miktar: m }));
        setSonuc(r);
        if (r.tanimsiz) setTanimsizlar((l) => [...l, { kod: r.tanimsiz!, miktar: m, no: r.anahtar }]);
      } catch {
        setSonuc({ hata: `Son okutma kaydedilemedi${v.kod ? ` (${v.kod})` : ""}. Bağlantıyı kontrol edip yeniden okutun.`, anahtar: Date.now() });
      } finally {
        setBekleyen((n) => n - 1);
      }
    });
  };
  useEffect(() => { if (tDurum?.tamam) setTanimsizlar((l) => l.slice(1)); }, [tDurum]);
  const tanimsiz = tanimsizlar[0];
  const calistir = (is: () => Sonuc) => basla(async () => setHata((await is()).hata ?? null));
  const son = [sonuc, tDurum].filter((x) => !!x).sort((a, b) => b!.anahtar - a!.anahtar)[0];

  return (
    <>
      <Kart baslik="Say" className="mb-4">
        <div className="grid gap-2 md:grid-cols-[8rem_1fr]">
          <Alan etiket="Her okutmada"><Girdi inputMode="decimal" value={adet} onChange={(e) => setAdet(e.target.value)} aria-label="Eklenecek miktar" /></Alan>
          <div>
            <span className="mb-1 block text-xs font-medium text-zinc-600">Barkod okutun ya da ürün arayın</span>
            <UrunSecici mod="hepsi" key={tDurum?.anahtar ?? 0} deger={yazi} secili={false} autoFocus placeholder="Barkod, kod ya da ad" onYazi={setYazi} onSec={(u) => yolla({ urunId: String(u.id) })} onKod={(kod) => yolla({ kod })} />
          </div>
        </div>
        <p className="mt-2 text-xs text-zinc-500">Koli okuturken soldaki kutuya koli içi adedi yazın; okutmadan sonra 1&apos;e döner. Sayılan ve hasarlı miktarı tablodan da düzeltebilirsiniz.</p>
        {bekleyen > 1 && <p className="mt-2 text-sm text-zinc-500">{bekleyen} okutma yazılıyor...</p>}
        {son?.tamam && <p role="status" className="mt-2 text-sm font-medium text-green-700">Sayıldı · {son.tamam}</p>}
        <div className="mt-2"><HataKutusu mesaj={(son === tDurum && tanimsiz ? null : son?.hata) ?? hata} /></div>
        {tanimsiz && <TanimsizBarkod key={tanimsiz.no} kod={tanimsiz.kod} miktar={tanimsiz.miktar} satirlar={satirlar.filter((x) => !x.hizmet)} gonder={tGonder} bekliyor={tBekliyor} hata={tDurum?.tanimsiz === tanimsiz.kod ? tDurum.hata : undefined} vazgec={() => setTanimsizlar((l) => l.slice(1))} />}
      </Kart>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-600">
        <span>{ozet.join(" · ")}{kor && " · Belgedeki miktarlar sayım bitince görünür"}</span>
        {belgeli && sayilmayan > 0 && (
          <Buton type="button" tur="ikincil" disabled={islemde} onClick={() => { if (confirm(`Sayılmamış ${sayilmayan} kaleme belgedeki miktar yazılacak. Malı gördünüz mü?`)) calistir(hepsiTam); }}>Sayılmayan {sayilmayan} kalemi tam say</Buton>
        )}
      </div>
      <Tablo basliklar={["Ürün", "Raf", ...(belgeli ? ["Beklenen"] : []), "Gelen", "Hasarlı", "Birim", ...(belgeli ? ["Fark"] : []), "Durum", "Not", ""]} sagaYasli={["Beklenen", "Gelen", "Hasarlı", "Fark"]} bos={!satirlar.length}>
        {satirlar.map((x) => <Satir key={`${x.id}-${x.urunId}`} x={x} belgeli={belgeli} yaz={yaz} bagla={bagla} sil={() => calistir(() => sil(x.id))} hataVer={setHata} />)}
      </Tablo>
    </>
  );
}

function Satir({ x, belgeli, yaz, bagla, sil, hataVer }: { x: SayimSatiri; belgeli: boolean; yaz: P["yaz"]; bagla: P["bagla"]; sil: () => void; hataVer: (h: string | null) => void }) {
  const gelen = miktarYaz(x.gelen), hasarli = x.hasarli ? miktarYaz(x.hasarli) : "", not = x.not;
  const [v, setV] = useState({ gelen, hasarli, not });
  const [, basla] = useTransition();
  // Kayıt sürerken yandaki kutuya yazılan kaybolmasın: sunucudan gelen değer yalnız dokunulmamış kutuya yazılır
  const temel = useRef({ gelen, hasarli, not });
  useEffect(() => {
    const e = temel.current;
    temel.current = { gelen, hasarli, not };
    setV((y) => ({ gelen: y.gelen === e.gelen ? gelen : y.gelen, hasarli: y.hasarli === e.hasarli ? hasarli : y.hasarli, not: y.not === e.not ? not : y.not }));
  }, [gelen, hasarli, not]);
  const [renk, ad] = KABUL_SATIR_AD[x.durum];
  const kaydet = () => {
    if (v.gelen === gelen && v.hasarli === hasarli && v.not.trim() === not) return;
    basla(async () => hataVer((await yaz(x.id, v)).hata ?? null));
  };
  const kutu = (alan: keyof typeof v, etiket: string, genislik: string) => (
    <input
      value={v[alan]} aria-label={`${x.ad} ${etiket}`} inputMode={alan === "not" ? undefined : "decimal"}
      onChange={(e) => { const d = e.target.value; setV((y) => ({ ...y, [alan]: d })); }} onBlur={kaydet} onFocus={(e) => e.target.select()} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className={`${genislik} rounded border border-zinc-300 bg-white px-2 py-1 text-sm focus:border-zinc-500 focus:outline-none ${alan === "not" ? "" : "text-right tabular-nums"}`}
    />
  );
  return (
    <tr className={x.fark !== 0 || x.hasarli > 0 ? "bg-amber-50/40" : ""}>
      <Hucre className="max-w-96">
        <span className="block truncate">{x.kod && <span className="mr-1.5 font-mono text-xs text-zinc-500">{x.kod}</span>}{x.ad}</span>
        {!x.urunId && (
          <span className="flex items-center gap-2 text-xs text-amber-700">Stok kartı yok, yeni kart açılacak
            <AcilirPencere tur="yazi" dugme="Var olan ürüne bağla" dugmeSinif="underline" baslik="Ürüne bağla" genislik="dar"><BaglaFormu ad={x.ad} bagla={(id) => bagla(x.id, id)} /></AcilirPencere>
          </span>
        )}
        {x.urunId && x.belgeAdi && x.belgeAdi !== x.ad && <span className="block truncate text-xs text-zinc-500">Belgede: {x.belgeAdi}</span>}
      </Hucre>
      <Hucre>{x.raf ?? "-"}</Hucre>
      {belgeli && <Hucre className="text-right tabular-nums">{x.beklenen === null ? "-" : miktar(x.beklenen)}</Hucre>}
      <Hucre className="text-right">{x.hizmet ? "-" : kutu("gelen", "gelen", "w-20")}</Hucre>
      <Hucre className="text-right">{x.hizmet ? "-" : kutu("hasarli", "hasarlı", "w-16")}</Hucre>
      <Hucre className="text-zinc-500">{x.birim}</Hucre>
      {belgeli && <Hucre className={`text-right tabular-nums ${x.fark < 0 ? "text-red-700" : x.fark > 0 ? "text-amber-700" : "text-zinc-400"}`}>{x.fark > 0 ? "+" : ""}{miktar(x.fark)}</Hucre>}
      <Hucre><Etiket renk={renk}>{ad}</Etiket></Hucre>
      <Hucre>{x.hizmet ? "" : kutu("not", "not", "w-40")}</Hucre>
      <Hucre>{x.silinir && <button type="button" onClick={sil} className="text-xs text-zinc-500 hover:text-red-700">Sil</button>}</Hucre>
    </tr>
  );
}
const miktarYaz = (n: number) => n.toLocaleString("tr-TR", { maximumFractionDigits: 3, useGrouping: false });

function BaglaFormu({ ad, bagla }: { ad: string; bagla: (urunId: number) => Sonuc }) {
  const [yazi, setYazi] = useState("");
  const [hata, setHata] = useState<string>();
  const [, basla] = useTransition();
  return (
    <div className="min-h-72 space-y-3">
      <p className="text-sm text-zinc-600">Belgede: <b>{ad}</b>. Seçtiğiniz ürün bu tedarikçinin sonraki belgelerinde kendiliğinden gelir. Nakliye gibi kalemleri bir hizmet kartına bağlarsanız sayılmaz.</p>
      <HataKutusu mesaj={hata} />
      <UrunSecici mod="hepsi" deger={yazi} secili={false} autoFocus placeholder="Ürün ara" onYazi={setYazi} onSec={(u) => basla(async () => setHata((await bagla(u.id)).hata))} />
    </div>
  );
}

function TanimsizBarkod({ kod, miktar: m, satirlar, gonder, bekliyor, hata, vazgec }: { kod: string; miktar: string; satirlar: SayimSatiri[]; gonder: (f: FormData) => void; bekliyor: boolean; hata?: string; vazgec: () => void }) {
  const [urun, setUrun] = useState<UrunBulunan | null>(null);
  const [yazi, setYazi] = useState("");
  const [satirId, setSatirId] = useState("");
  return (
    <form onSubmit={sifirlamadan(gonder)} className="mt-3 space-y-3 rounded-md border border-amber-300 bg-amber-50 p-3">
      <p className="text-sm text-amber-900"><b className="font-mono">{kod}</b> hiçbir üründe kayıtlı değil. Hangi ürün?</p>
      <HataKutusu mesaj={hata} />
      <input type="hidden" name="kod" value={kod} />
      <input type="hidden" name="miktar" value={m} />
      <input type="hidden" name="urunId" value={urun?.id ?? ""} />
      <input type="hidden" name="yeniAd" value={urun ? "" : yazi} />
      <div className="grid gap-3 md:grid-cols-2">
        {satirlar.length > 0 && (
          <Alan etiket="Listedeki satır">
            <Secim name="satirId" value={satirId} onChange={(e) => setSatirId(e.target.value)}>
              <option value="">Listede yok</option>
              {satirlar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
            </Secim>
          </Alan>
        )}
        {!satirId && (
          <div>
            <span className="mb-1 block text-xs font-medium text-zinc-600">Stoktan ürün bul ya da yeni ürünün adını yaz</span>
            <UrunSecici mod="hepsi" deger={yazi} secili={!!urun} onYazi={(s) => { setYazi(s); setUrun(null); }} onSec={(u) => { setUrun(u); setYazi(`${u.kod} · ${u.ad}`); }} />
            {!urun && yazi.trim() && (
              <div className="mt-2 flex items-center gap-2 text-xs text-amber-800">Yeni kart:
                <select name="birim" className="rounded border border-zinc-300 bg-white px-1 py-0.5 text-zinc-800">{BIRIMLER.map((b) => <option key={b}>{b}</option>)}</select>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="flex gap-2"><Buton disabled={bekliyor}>Tanıt ve {m} say</Buton><Buton type="button" tur="ikincil" onClick={vazgec}>Vazgeç</Buton></div>
    </form>
  );
}

type Fark = { id: number; ad: string; beklenen: number | null; gelen: number; hasarli: number; kabul: number; birim: string };
type BitirP = { eylem: (d: KabulDurumu, f: FormData) => Promise<KabulDurumu>; ozet: string[]; farklar: Fark[] | null; yeniKart: number; fatura: { no: string; tutar: string | null } | null; bedelsiz: boolean };

export function KabulBitirPenceresi(p: BitirP) {
  return <AcilirPencere dugme="Kabulü tamamla" baslik="Kabulü tamamla" genislik="orta"><BitirFormu {...p} /></AcilirPencere>;
}

function BitirFormu({ eylem, ozet, farklar, yeniKart, fatura, bedelsiz }: BitirP) {
  const [durum, gonder, bekliyor] = useFormEylemi(eylem);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <p className="text-sm text-zinc-600">{ozet.join(" · ")}. Sağlam gelen miktar stoğa girer; tamamlanan sayım değiştirilemez.</p>
      <HataKutusu mesaj={durum?.genel} />
      {farklar && farklar.length > 0 && (
        <Tablo basliklar={["Fark olan ürün", "Beklenen", "Gelen", "Hasarlı", "Stoğa girecek"]} sagaYasli={["Beklenen", "Gelen", "Hasarlı", "Stoğa girecek"]}>
          {farklar.map((x) => (
            <tr key={x.id}>
              <Hucre className="max-w-80 truncate">{x.ad}</Hucre>
              <Hucre className="text-right tabular-nums">{x.beklenen === null ? "-" : miktar(x.beklenen)}</Hucre>
              <Hucre className="text-right tabular-nums">{miktar(x.gelen)}</Hucre>
              <Hucre className={`text-right tabular-nums ${x.hasarli ? "text-red-700" : ""}`}>{miktar(x.hasarli)}</Hucre>
              <Hucre className="text-right font-medium tabular-nums">{miktar(x.kabul)} {x.birim}</Hucre>
            </tr>
          ))}
        </Tablo>
      )}
      {yeniKart > 0 && <p className="text-sm text-amber-800">{yeniKart} ürün için yeni stok kartı açılacak. Satış fiyatını sonra karttan girin.</p>}
      {fatura ? (
        <label className="flex items-start gap-2 rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">
          <input type="checkbox" name="fatura" defaultChecked className="mt-1" />
          <span>{fatura.no} numaralı faturayı da işle{fatura.tutar ? ` (${fatura.tutar})` : ""}. Tedarikçi carisine fatura tutarının tamamı yazılır, eksik gelen mal dahil. İşareti kaldırırsanız kabul &quot;fatura bekliyor&quot; olarak kalır.</span>
        </label>
      ) : !bedelsiz && <p className="text-sm text-zinc-600">Faturası gelince bu kabulden &quot;Faturasını işle&quot; ile girilir. O zamana kadar maliyet son alış fiyatından hesaplanır.</p>}
      <Alan etiket="Not (isteğe bağlı)"><Girdi name="not" /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "İşleniyor..." : "Tamamla ve stoğa al"}</Buton></FormAlt>
    </form>
  );
}

export function EksikKabulButonu({ eylem }: { eylem: () => Sonuc }) {
  const [hata, setHata] = useState<string>();
  const [bekliyor, basla] = useTransition();
  return <span className="flex items-center gap-2">{hata && <span className="text-red-700">{hata}</span>}<Buton type="button" tur="ikincil" disabled={bekliyor} onClick={() => basla(async () => setHata((await eylem())?.hata))}>Eksikler geldi, ek kabul aç</Buton></span>;
}

"use client";
import { useRouter } from "next/navigation";
import { useActionState, useRef, useState, useTransition } from "react";
import { FormAlt, usePencere } from "@/components/Pencere";
import { Alan, Buton, Etiket, HataKutusu, Hucre, Kart, Secim, Tablo } from "@/components/ui";
import { yuzde } from "@/lib/bicim";
import { YUKLEME_AD, type Alan as YuklemeAlani, type Esleme, type YuklemeTuru } from "@/lib/yukleme/alanlar";
import type { Durum } from "@/lib/yukleme/sonuc";
import type { YuklemeSecenek } from "@/lib/yukleme/kaydet";
import { GirisTuru } from "../araclar/GirisTuru";
import { listeOnizle, listeYukle, yuklemeGeriAl, type GeriAlDurum, type Onizleme } from "./eylem";

type Gecmis = { id: number; dosyaAdi: string; adet: number; zaman: string; kaydeden: string; geriAlma: string | null; geriAlinabilir: boolean };
type AlanBilgi = Pick<YuklemeAlani, "a" | "ad" | "zorunlu">;

const DURUM: Record<Durum, { ad: string; renk: "yesil" | "sari" | "gri" | "kirmizi" }> = {
  yeni: { ad: "Yeni", renk: "yesil" },
  benzer: { ad: "Benzeri kayıtlı", renk: "sari" },
  kayitli: { ad: "Zaten kayıtlı", renk: "gri" },
  hata: { ad: "Hatalı", renk: "kirmizi" },
};
const sayi = (n: number) => n.toLocaleString("tr-TR");

export function YuklemeEkrani({ tur, alanlar, kdvOranlari, gecmis }: { tur: YuklemeTuru; alanlar: AlanBilgi[]; kdvOranlari: string[]; gecmis: Gecmis[] }) {
  const pencere = usePencere();
  const router = useRouter();
  const [dosya, setDosya] = useState<File | null>(null);
  const [o, setO] = useState<Onizleme | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [sekme, setSekme] = useState<Durum>("yeni");
  const [benzer, setBenzer] = useState(false);
  const [okunuyor, oku] = useTransition();
  const [yukleniyor, yukle] = useTransition();
  const girdi = useRef<HTMLInputElement>(null);
  const { ad: kayitAdi, yol } = YUKLEME_AD[tur];

  const paket = (f: File, istek?: { sayfa?: number; esleme?: Esleme; secenek?: Partial<YuklemeSecenek> }) => {
    const fd = new FormData();
    fd.set("tur", tur);
    fd.set("dosya", f);
    if (istek) fd.set("istek", JSON.stringify(istek));
    return fd;
  };
  const goster = (x: Onizleme) => {
    setO(x);
    setSekme((s) => (x.adet[s] ? s : ((["yeni", "hata", "benzer", "kayitli"] as const).find((d) => x.adet[d]) ?? "yeni")));
  };
  const onizle = (f: File, istek?: Parameters<typeof paket>[1]): void =>
    oku(async () => {
      setHata(null);
      try {
        const r = await listeOnizle(paket(f, istek));
        if ("hata" in r) { setHata(r.hata); setO(null); return; }
        // düzeltilip yeniden seçilen dosyada sütunlar aynıysa elle yapılan eşleme korunur
        if (!istek && o && o.basliklar.join("\n") === r.basliklar.join("\n") && o.sayfa === r.sayfa) { onizle(f, { sayfa: o.sayfa, esleme: o.esleme, secenek: o.secenek }); return; }
        goster(r);
      } catch {
        setHata("Dosya okunamadı. Dosya Excel'de değiştiyse yeniden seçin.");
      }
    });
  const degistir = (y: { sayfa?: number; esleme?: Esleme; secenek?: Partial<YuklemeSecenek> }) => {
    if (!dosya || !o) return;
    onizle(dosya, y.sayfa !== undefined ? { sayfa: y.sayfa } : { sayfa: o.sayfa, esleme: y.esleme ?? o.esleme, secenek: { ...o.secenek, ...y.secenek } });
  };
  const adet = o ? o.adet.yeni + (benzer ? o.adet.benzer : 0) : 0;

  const onayla = () => {
    if (!dosya || !o) return;
    yukle(async () => {
      setHata(null);
      const fd = paket(dosya, { sayfa: o.sayfa, esleme: o.esleme, secenek: o.secenek });
      fd.set("imza", o.imza);
      if (benzer) fd.set("benzer", "1");
      try {
        const r = await listeYukle(fd);
        if ("bitti" in r) { if (pencere) pencere.bitir(r.bitti); else router.push(yol); return; }
        setHata(r.hata);
        if (r.onizleme) goster(r.onizleme);
      } catch {
        setHata("Yükleme tamamlanamadı, hiçbir kayıt yazılmadı. Dosyayı yeniden seçip tekrar deneyin.");
      }
    });
  };
  const mesgul = okunuyor || yukleniyor;

  return (
    <div className="space-y-4">
      <HataKutusu mesaj={hata} />
      <Kart>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={girdi}
            type="file"
            accept=".xlsx,.xlsm,.csv,.txt,.xls"
            className="hidden"
            aria-label="Liste dosyası"
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setDosya(f); setBenzer(false); onizle(f); } }}
          />
          <Buton type="button" tur={o ? "ikincil" : "ana"} disabled={mesgul} onClick={() => girdi.current?.click()}>{okunuyor ? "Okunuyor..." : dosya ? "Başka dosya seç" : "Excel dosyası seç"}</Buton>
          {dosya && <span className="text-sm">{dosya.name}</span>}
          <a href={`${yol}/yukle/sablon`} className="ml-auto text-sm font-medium underline">Örnek şablonu indir</a>
        </div>
        {!o && (
          <p className="mt-3 text-sm text-zinc-500">
            Şablonu doldurabilir ya da başka programdan aldığınız listeyi olduğu gibi seçebilirsiniz. Önce ne yükleneceğini görürsünüz, siz onaylamadan hiçbir şey yazılmaz.
            {{ URUN: " Eldeki miktar açılış stoğu olur, tedarikçiye borç yazmaz.", CARI: " Borç ve alacak yüklenmez; onu sonra müşteri kartında “Açılış bakiyesi gir” ile yazarsınız.", ARAC: " Tedarikçiye borç yazılıp yazılmayacağını dosyayı seçtikten sonra siz belirlersiniz." }[tur]}
          </p>
        )}
      </Kart>

      {o && dosya && (
        <>
          <details className="rounded-lg border border-zinc-200 bg-white" open={o.eksik.length > 0 || undefined}>
            <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
              Sütunlar <span className="font-normal text-zinc-500">{o.eksik.length ? `· seçilmesi gereken: ${o.eksik.join(", ")}` : `· ${Object.keys(o.esleme).length} sütun eşleşti, değiştirmek için açın`}</span>
            </summary>
            <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2 lg:grid-cols-4">
              {o.sayfalar.length > 1 && (
                <Alan etiket="Excel sayfası">
                  <Secim value={o.sayfa} disabled={mesgul} onChange={(e) => degistir({ sayfa: Number(e.target.value) })}>{o.sayfalar.map((s, i) => <option key={i} value={i}>{s}</option>)}</Secim>
                </Alan>
              )}
              {alanlar.map((x) => (
                <Alan key={x.a} etiket={x.ad + (x.zorunlu ? " *" : "")}>
                  <Secim
                    value={o.esleme[x.a] ?? ""}
                    disabled={mesgul}
                    className={x.a in o.esleme ? "" : "text-zinc-400"}
                    onChange={(e) => { const y = { ...o.esleme }; if (e.target.value === "") delete y[x.a]; else y[x.a] = Number(e.target.value); degistir({ esleme: y }); }}
                  >
                    <option value="">Dosyada yok</option>
                    {o.basliklar.map((b, i) => (b || o.ornekler[i] ? <option key={i} value={i}>{b || `${i + 1}. sütun`}{o.ornekler[i] ? ` (${o.ornekler[i]})` : ""}</option> : null))}
                  </Secim>
                </Alan>
              ))}
            </div>
          </details>
          {tur === "ARAC" && !o.eksik.length && (
            <Kart>
              <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
                <GirisTuru deger={o.secenek.girisTuru ?? ""} degistir={(x) => { if (!mesgul) degistir({ secenek: { girisTuru: x as "YENI" | "ACILIS" } }); }} hata={o.secenek.girisTuru ? undefined : "Yüklemeden önce seçin. Program ilk kurulurken eldeki araçlar açılış stoğudur."} />
                <Kdv etiket={"kdv" in o.esleme ? "KDV'si boş olanlar" : "Bütün araçların KDV'si"} deger={o.secenek.kdvOrani} oranlar={kdvOranlari} kapali={mesgul} sec={(kdvOrani) => degistir({ secenek: { kdvOrani } })} />
              </div>
            </Kart>
          )}
          {tur === "URUN" && !o.eksik.length && (
            <div className="flex flex-wrap gap-3">
              {"satis" in o.esleme && <Yon etiket="Dosyadaki satış fiyatları" deger={o.secenek.satisKdv} kapali={mesgul} sec={(satisKdv) => degistir({ secenek: { satisKdv } })} />}
              {"alis" in o.esleme && <Yon etiket="Dosyadaki alış fiyatları" deger={o.secenek.alisKdv} kapali={mesgul} sec={(alisKdv) => degistir({ secenek: { alisKdv } })} />}
              <Kdv etiket={"kdv" in o.esleme ? "KDV'si boş olanlar" : "Bütün ürünlerin KDV'si"} deger={o.secenek.kdvOrani} oranlar={kdvOranlari} kapali={mesgul} sec={(kdvOrani) => degistir({ secenek: { kdvOrani } })} />
            </div>
          )}

          {!o.eksik.length && (
            <div className={okunuyor ? "opacity-50" : ""}>
              <div className="mb-3 flex flex-wrap gap-2">
                {(Object.keys(DURUM) as Durum[]).filter((d) => o.adet[d]).map((d) => (
                  <button key={d} type="button" onClick={() => setSekme(d)} className={`rounded-md border px-3 py-2 text-sm ${sekme === d ? "border-marka bg-marka text-white" : "border-zinc-300 bg-white"}`}>{DURUM[d].ad} ({sayi(o.adet[d])})</button>
                ))}
              </div>
              <p className="mb-2 text-sm text-zinc-600">
                {sekme === "yeni" && (o.adet.yeni ? `Bu satırlar yeni ${kayitAdi} olarak açılacak.${o.uyarili ? ` ${sayi(o.uyarili)} satırda uyarı var, en üstte duruyor.` : ""}` : `Dosyada yüklenecek yeni ${kayitAdi} yok.`)}
                {sekme === "kayitli" && "Programda zaten var, atlanacak. Kayıtlı bilgiler değişmez."}
                {sekme === "hata" && "Bu satırlar yüklenmeyecek. Dosyada düzeltip yeniden seçebilirsiniz; o zamana kadar yüklenenler atlanır, yalnız eksikler eklenir."}
                {sekme === "benzer" && `Aynı ${{ URUN: "adla ya da üretici koduyla", CARI: "adla ya da telefonla", ARAC: "plakayla ya da motor numarasıyla" }[tur]} kayıt var ama aynısı olduğu kesin değil. İşaretlemezseniz atlanır.`}
              </p>
              {sekme === "benzer" && (
                <label className="mb-3 flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={benzer} onChange={(e) => setBenzer(e.target.checked)} /> Bunları da ayrı {kayitAdi} olarak yükle</label>
              )}
              {sekme === "yeni" && o.acilacak.map(({ ad, liste: l }) => (
                <p key={ad} className="mb-2 text-sm text-zinc-600">Açılacak yeni {ad}: {l.slice(0, 15).join(", ")}{l.length > 15 ? ` ve ${l.length - 15} tane daha` : ""}</p>
              ))}
              <div className="max-h-[45vh] overflow-y-auto">
                <Tablo basliklar={["Satır", ...o.kolonlar.map((x) => x.ad), "Bilgi"]} sagaYasli={o.kolonlar.filter((x) => x.sag).map((x) => x.ad)}>
                  {o.satirlar.filter((x) => x.durum === sekme).map((x) => (
                    <tr key={x.no}>
                      <Hucre className="text-zinc-400">{x.no}</Hucre>
                      {x.hucreler.map((h, i) => <Hucre key={i} className={o.kolonlar[i].sag ? "text-right tabular-nums" : "max-w-72 truncate"}>{h}</Hucre>)}
                      <td className={`min-w-64 px-3 py-2 text-xs ${x.durum === "hata" ? "text-red-700" : "text-amber-700"}`}>{x.eslesen && <span className="block text-zinc-500">Kayıtlı: {x.eslesen}</span>}{x.notlar.map((n, i) => <span key={i} className="block">{n}</span>)}</td>
                    </tr>
                  ))}
                </Tablo>
              </div>
              {o.adet[sekme] > o.satirlar.filter((x) => x.durum === sekme).length && <p className="mt-2 text-xs text-zinc-500">{sayi(o.adet[sekme])} satırdan ilk 200 tanesi gösteriliyor.</p>}
            </div>
          )}
          <FormAlt>
            <Buton type="button" disabled={mesgul || !adet || o.eksik.length > 0 || (tur === "ARAC" && !o.secenek.girisTuru)} onClick={onayla}>{yukleniyor ? "Yükleniyor..." : `${sayi(adet)} ${kayitAdi} yükle`}</Buton>
          </FormAlt>
        </>
      )}

      {!o && gecmis.length > 0 && (
        <Kart baslik="Önceki yüklemeler">
          <ul className="divide-y divide-zinc-100 text-sm">{gecmis.map((y) => <GecmisSatiri key={y.id} y={y} kayitAdi={kayitAdi} />)}</ul>
        </Kart>
      )}
    </div>
  );
}

function Kdv({ etiket, deger, oranlar, kapali, sec }: { etiket: string; deger: number; oranlar: string[]; kapali: boolean; sec: (o: number) => void }) {
  return (
    <Alan etiket={etiket} className="w-48">
      <Secim value={String(deger)} disabled={kapali} onChange={(e) => sec(Number(e.target.value))}>{oranlar.map((x) => <option key={x} value={x}>{yuzde(Number(x))}</option>)}</Secim>
    </Alan>
  );
}

function Yon({ etiket, deger, kapali, sec }: { etiket: string; deger: "dahil" | "haric"; kapali: boolean; sec: (d: "dahil" | "haric") => void }) {
  return (
    <Alan etiket={etiket} className="w-48">
      <Secim value={deger} disabled={kapali} onChange={(e) => sec(e.target.value as "dahil" | "haric")}>
        <option value="dahil">KDV dahil</option>
        <option value="haric">KDV hariç</option>
      </Secim>
    </Alan>
  );
}

function GecmisSatiri({ y, kayitAdi }: { y: Gecmis; kayitAdi: string }) {
  const [d, gonder, bekliyor] = useActionState<GeriAlDurum>(yuklemeGeriAl.bind(null, y.id), undefined);
  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-3">
        <span className="font-medium">{y.dosyaAdi}</span>
        <span className="text-zinc-500">{sayi(y.adet)} {kayitAdi} · {y.zaman} · {y.kaydeden}</span>
        <span className="ml-auto">
          {y.geriAlma ? <Etiket>Geri alındı {y.geriAlma}</Etiket> : y.geriAlinabilir && (
            <form action={gonder} onSubmit={(e) => { if (!confirm(`"${y.dosyaAdi}" ile yüklenen ${kayitAdi} kayıtlarının hepsi silinsin mi? Sonradan bu kartlarda yaptığınız değişiklikler de silinir.${kayitAdi === "araç" ? " Tedarikçiye yazılan borç ters kayıtla geri alınır." : ""}`)) e.preventDefault(); }}>
              <button disabled={bekliyor} className="text-sm font-medium text-red-700 hover:underline disabled:opacity-50">{bekliyor ? "Geri alınıyor..." : "Geri al"}</button>
            </form>
          )}
        </span>
      </div>
      {d?.hata && <p role="alert" className="mt-2 whitespace-pre-line rounded-md bg-red-50 px-3 py-2 text-xs text-red-800">{d.hata}</p>}
    </li>
  );
}

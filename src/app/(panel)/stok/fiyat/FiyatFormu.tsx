"use client";
import { useMemo, useState, useTransition } from "react";
import { useBildir } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Hucre, Kart, Secim, Tablo } from "@/components/ui";
import { tl, yuzde } from "@/lib/bicim";
import { sayi } from "@/lib/normalize";
import type { FiyatSatiri } from "@/lib/topluFiyat";
import { fiyattanKarOrani } from "@/lib/stokHesap";
import { YUVARLAMA, yeniFiyat, type FiyatIslemi } from "@/lib/topluFiyatHesap";
import { fiyatDegistir, fiyatGeriAl } from "./eylem";

type Tip = "ARTIR" | "AZALT" | "EKLE" | "KAR" | "ELLE";
const GOSTER = 200;
/** Verilen satış fiyatının vergiler hariç halinin son alışa göre kârı */
const karOrani = (u: FiyatSatiri, fiyat: number | null | undefined) => (fiyat ? fiyattanKarOrani(fiyat, u.baz, u.kdv, u.otv, u.ekler) : null);
const KarHucresi = ({ oran }: { oran: number | null }) => <Hucre className={`text-right tabular-nums ${oran !== null && oran < 0 ? "font-medium text-red-700" : ""}`}>{oran === null ? "-" : yuzde(Math.round(oran * 1000) / 1000)}</Hucre>;

export function FiyatFormu({ urunler, maliyet }: { urunler: FiyatSatiri[]; maliyet: boolean }) {
  const [tip, setTip] = useState<Tip>("ARTIR");
  const [deger, setDeger] = useState("");
  const [yuvarla, setYuvarla] = useState(0);
  const [haric, setHaric] = useState<ReadonlySet<number>>(new Set());
  const [elle, setElle] = useState<Readonly<Record<number, string>>>({});
  const [goster, setGoster] = useState(GOSTER);
  const [onay, setOnay] = useState(false);
  const [sonuc, setSonuc] = useState<Awaited<ReturnType<typeof fiyatDegistir>>>();
  const [bekliyor, basla] = useTransition();
  const bildir = useBildir();
  const n = sayi(deger);
  const islem = useMemo((): FiyatIslemi | null => {
    if (tip === "ELLE") return { tip };
    if (n === null || n < 0) return null;
    if (tip === "KAR") return { tip, oran: n / 100 };
    return tip === "EKLE" ? { tip: "TUTAR", deger: n, yuvarla } : { tip: "YUZDE", deger: (tip === "ARTIR" ? n : -n) / 100, yuvarla };
  }, [tip, n, yuvarla]);
  // satıra yazılan fiyat, hesap henüz seçilmese de geçerlidir
  const yeniler = useMemo(() => new Map(urunler.map((u) => [u.id, haric.has(u.id) ? null : yeniFiyat(u, islem ?? { tip: "ELLE" }, elle[u.id] ? sayi(elle[u.id]) : null)] as const)), [urunler, islem, elle, haric]);
  const degisen = urunler.filter((u) => yeniler.get(u.id) != null);
  const marjli = tip === "KAR" ? 0 : urunler.filter((u) => u.marjli).length, bazsiz = tip === "KAR" ? urunler.filter((u) => !u.baz).length : 0;
  // yeni fiyatı olmayan ürün bugünkü fiyatıyla sayılır
  const zararina = urunler.filter((u) => (karOrani(u, yeniler.get(u.id) ?? u.fiyat) ?? 0) < 0).length;
  const degis = (is: () => void) => { is(); setOnay(false); setSonuc(undefined); };
  const ozet = tip === "ELLE" || !islem ? "Elle yazılan fiyatlar" : tip === "EKLE" ? `${tl(n!)} eklendi` : `%${String(n).replace(".", ",")} ${tip === "ARTIR" ? "artış" : "indirim"}`;
  const kaydet = () => basla(async () => {
    const r = await fiyatDegistir({ aciklama: ozet, karOrani: islem?.tip === "KAR" ? islem.oran : null, satirlar: degisen.map((u) => [u.id, u.fiyat, yeniler.get(u.id)!]) });
    setSonuc(r); setOnay(false);
    if (r.tamam) bildir({ mesaj: r.tamam, baglantilar: r.idler && r.idler.length <= 200 ? [{ ad: "Yeni etiket bas", href: `/stok/etiket?u=${r.idler.join(",")}` }] : undefined });
  });

  return (
    <div className="space-y-4">
      <Kart>
        <div className="flex flex-wrap items-end gap-3">
          <Alan etiket="Değişiklik" className="w-60">
            <Secim value={tip} onChange={(e) => degis(() => setTip(e.target.value as Tip))}>
              <option value="ARTIR">Yüzde artır</option>
              <option value="AZALT">Yüzde indir</option>
              <option value="EKLE">Tutar ekle</option>
              {maliyet && <option value="KAR">Kâr oranını ayarla</option>}
              <option value="ELLE">Listeye elle yaz</option>
            </Secim>
          </Alan>
          {tip !== "ELLE" && <Alan etiket={tip === "EKLE" ? "Tutar (₺)" : tip === "KAR" ? "Kâr oranı (%)" : "Oran (%)"} className="w-32"><Girdi value={deger} inputMode="decimal" autoFocus onChange={(e) => degis(() => setDeger(e.target.value))} /></Alan>}
          {tip !== "ELLE" && tip !== "KAR" && (
            <Alan etiket="Yuvarlama" className="w-48">
              <Secim value={yuvarla} onChange={(e) => degis(() => setYuvarla(Number(e.target.value)))}>
                {YUVARLAMA.map((y) => <option key={y} value={y}>{y ? `En yakın ${tl(y)}` : "Yuvarlama"}</option>)}
              </Secim>
            </Alan>
          )}
          {onay
            ? <><Buton type="button" disabled={bekliyor} onClick={kaydet}>{bekliyor ? "Kaydediliyor..." : `Evet, ${degisen.length} ürünün fiyatını değiştir`}</Buton><Buton type="button" tur="ikincil" onClick={() => setOnay(false)}>Vazgeç</Buton></>
            : <Buton type="button" disabled={!degisen.length || bekliyor} onClick={() => setOnay(true)}>{degisen.length ? `${degisen.length} ürünün fiyatını değiştir` : "Fiyatları değiştir"}</Buton>}
        </div>
        <div className="mt-3 space-y-1 text-sm text-zinc-600">
          {tip === "KAR" && <p>Satış fiyatı son alış fiyatına bu kâr ve vergiler eklenerek yazılır. Sonraki alışta kendiliğinden yenilenir.</p>}
          {marjli > 0 && <p>{marjli} ürünün fiyatı kâr oranından geliyor, bu değişiklik onlara uygulanmaz.{maliyet && " Onlar için “Kâr oranını ayarla”yı seçin."}</p>}
          {zararina > 0 && <p className="text-red-700">{zararina} ürünün satış fiyatı{degisen.length > 0 && ", bu değişiklikten sonra da"} vergiler çıkınca alış fiyatının altında.</p>}
          {bazsiz > 0 && <p>{bazsiz} ürünün alış fiyatı yok, atlanır.</p>}
        </div>
        <HataKutusu mesaj={sonuc?.hata} />
      </Kart>
      <Tablo basliklar={["", "Kod", "Ürün", ...(maliyet ? ["Alış (KDV hariç)", "Kâr oranı"] : []), "Şimdiki fiyat", "Yeni fiyat", "Fark", ...(maliyet ? ["Yeni kâr"] : [])]} sagaYasli={["Alış (KDV hariç)", "Kâr oranı", "Şimdiki fiyat", "Fark", "Yeni kâr"]} bos={!urunler.length}>
        {urunler.slice(0, goster).map((u) => {
          const y = yeniler.get(u.id);
          return (
            <tr key={u.id} className={haric.has(u.id) ? "text-zinc-400" : ""}>
              <Hucre className="w-6"><input type="checkbox" aria-label={`${u.ad} değişsin`} checked={!haric.has(u.id)} onChange={(e) => degis(() => setHaric((h) => { const s = new Set(h); if (e.target.checked) s.delete(u.id); else s.add(u.id); return s; }))} /></Hucre>
              <Hucre className="font-mono">{u.kod}</Hucre>
              <Hucre className="max-w-96 truncate" baslik={u.ad}>{u.ad}</Hucre>
              {maliyet && <Hucre className="text-right tabular-nums">{u.baz ? tl(u.baz) : "-"}</Hucre>}
              {maliyet && <KarHucresi oran={karOrani(u, u.fiyat)} />}
              <Hucre className="text-right tabular-nums">{tl(u.fiyat)}</Hucre>
              <Hucre>
                {tip === "KAR" || u.marjli
                  ? <span className="font-medium tabular-nums">{y ? tl(y) : "-"}</span>
                  : <Girdi className="!w-32 text-right tabular-nums" inputMode="decimal" aria-label={`${u.ad} yeni fiyatı`} value={elle[u.id] ?? (y ? String(y).replace(".", ",") : "")} placeholder={u.fiyat === null ? "" : String(u.fiyat).replace(".", ",")} disabled={haric.has(u.id)} onChange={(e) => degis(() => setElle((x) => ({ ...x, [u.id]: e.target.value })))} />}
              </Hucre>
              <Hucre className={`text-right tabular-nums ${y && u.fiyat && y < u.fiyat ? "text-red-700" : ""}`}>{y && u.fiyat ? `${y > u.fiyat ? "+" : ""}${yuzde((y - u.fiyat) / u.fiyat)}` : ""}</Hucre>
              {maliyet && <KarHucresi oran={karOrani(u, y)} />}
            </tr>
          );
        })}
      </Tablo>
      {urunler.length > goster && <Buton type="button" tur="ikincil" onClick={() => setGoster((g) => g + 1000)}>Kalan {urunler.length - goster} ürünü göster (değişiklik onlara da uygulanır)</Buton>}
    </div>
  );
}

export function GeriAl({ id }: { id: number }) {
  const [hata, setHata] = useState("");
  const [sor, setSor] = useState(false);
  const [bekliyor, basla] = useTransition();
  const bildir = useBildir();
  if (hata) return <span className="text-xs text-red-700">{hata}</span>;
  if (!sor) return <button type="button" className="text-xs underline" onClick={() => setSor(true)}>Geri al</button>;
  return (
    <span className="flex gap-3 text-xs">
      <button type="button" disabled={bekliyor} className="font-medium text-red-700 underline" onClick={() => basla(async () => { const r = await fiyatGeriAl(id); if (r.hata) setHata(r.hata); else bildir({ mesaj: r.tamam! }); })}>{bekliyor ? "Geri alınıyor..." : "Evet, eski fiyatlara dön"}</button>
      <button type="button" className="underline" onClick={() => setSor(false)}>Vazgeç</button>
    </span>
  );
}

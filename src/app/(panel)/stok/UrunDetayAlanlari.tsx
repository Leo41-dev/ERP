"use client";
import { useEffect, useRef, useState } from "react";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { buyukHarfler, type Tanim } from "@/lib/stokTanim";
import { RESIM_BOYUT, RESIM_SINIR } from "@/lib/urunDetay";

/** Grup / marka seçimi; yönetici listede olmayanı formdan çıkmadan ekler */
export function TanimSecimi({ etiket, ad, yeniAd, liste, secili, hata, eklenebilir }: { etiket: string; ad: string; yeniAd: string; liste: Tanim[]; secili?: string; hata?: string; eklenebilir: boolean }) {
  const [deger, setDeger] = useState(secili ?? "");
  return (
    <div>
      <Alan etiket={etiket} hata={hata}>
        <Secim name={ad} value={deger} onChange={(e) => setDeger(e.target.value)}>
          <option value="">Seçilmedi</option>
          {eklenebilir && <option value="yeni">+ Yeni {etiket.toLocaleLowerCase("tr-TR")} ekle</option>}
          {liste.map((x) => <option key={x.id} value={x.id}>{x.ad}{x.aktif ? "" : " (pasif)"}</option>)}
        </Secim>
      </Alan>
      {deger === "yeni" && <Girdi name={yeniAd} autoFocus aria-label={`Yeni ${etiket.toLocaleLowerCase("tr-TR")} adı`} placeholder={`Yeni ${etiket.toLocaleLowerCase("tr-TR")} adı`} className="mt-2 uppercase placeholder:normal-case" />}
    </div>
  );
}

/** Serbest özellik satırları (Beden: L). Daha önce kullanılan adlar yazarken önerilir. */
export function OzellikSatirlari({ ilk, adlar, hata }: { ilk: { ad: string; deger: string }[]; adlar: string[]; hata?: string }) {
  const sira = useRef(ilk.length);
  const [satirlar, setSatirlar] = useState(() => ilk.map((x, i) => ({ ...x, no: i })));
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-zinc-600">Özellikler</p>
      <datalist id="ozellik-adlari">{adlar.map((x) => <option key={x} value={x} />)}</datalist>
      <div className="space-y-2">
        {satirlar.map((x, i) => (
          <div key={x.no} className="grid grid-cols-[2fr_3fr_auto] gap-2">
            <Girdi name="ozellik_ad" defaultValue={x.ad} list="ozellik-adlari" aria-label={`${i + 1}. özellik adı`} placeholder="ör. Beden" autoFocus={x.no >= ilk.length} />
            <Girdi name="ozellik_deger" defaultValue={x.deger} aria-label={`${i + 1}. özellik değeri`} placeholder="ör. L" />
            <Buton type="button" tur="ikincil" aria-label={`${i + 1}. özelliği sil`} onClick={() => setSatirlar((l) => l.filter((y) => y.no !== x.no))}>Sil</Buton>
          </div>
        ))}
        <Buton type="button" tur="ikincil" onClick={() => setSatirlar((l) => [...l, { ad: "", deger: "", no: sira.current++ }])}>Özellik ekle</Buton>
      </div>
      {hata && <p className="mt-1 text-xs text-red-600">{hata}</p>}
    </div>
  );
}

export function AcilisStogu({ hatalar, alisVar }: { hatalar: Partial<Record<string, string>>; alisVar: boolean }) {
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <Alan etiket="Eldeki miktar" hata={hatalar.acilisMiktar}><Girdi name="acilisMiktar" inputMode="decimal" placeholder="Yoksa boş bırakın" /></Alan>
        <Alan etiket="Birim maliyet (KDV hariç)" hata={hatalar.acilisMaliyet}><Girdi name="acilisMaliyet" inputMode="decimal" placeholder={alisVar ? "Boşsa son alış fiyatı" : ""} /></Alan>
      </div>
      <p className="mt-2 text-xs text-zinc-500">Şu an rafta olan ürün için. Faturayla gelen mal burada değil, stok girişinde yazılır.</p>
    </>
  );
}

/** Parçanın uyduğu araç modelleri: yazarak süz, tıklayarak ekle */
export function UyumluModeller({ modeller, ilk, hata }: { modeller: { id: number; ad: string }[]; ilk: number[]; hata?: string }) {
  const [secili, setSecili] = useState<number[]>(ilk);
  const [ara, setAra] = useState("");
  const kelimeler = ara.split(/\s+/).filter(Boolean).map(buyukHarfler);
  const uyan = modeller.filter((m) => !secili.includes(m.id) && kelimeler.every((k) => k.some((w) => m.ad.toUpperCase().includes(w) || m.ad.includes(w))));
  if (!modeller.length) return <p className="text-sm text-zinc-500">Henüz araç modeli yok. Modeller Ayarlar → Araçlar&apos;da tanımlanır.</p>;
  return (
    <div>
      {secili.map((id) => <input key={id} type="hidden" name="uyum" value={id} />)}
      {secili.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {secili.map((id) => (
            <button key={id} type="button" onClick={() => setSecili((l) => l.filter((x) => x !== id))} title="Çıkar" className="inline-flex items-center gap-1.5 rounded bg-zinc-900 px-2 py-1 text-xs text-white hover:bg-zinc-700">
              {modeller.find((m) => m.id === id)?.ad ?? id}<span aria-hidden>×</span>
            </button>
          ))}
        </div>
      )}
      <Girdi value={ara} onChange={(e) => setAra(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (ara.trim() && uyan[0]) { setSecili((l) => [...l, uyan[0].id]); setAra(""); } } }} placeholder="Marka ya da model yazıp süzün" aria-label="Araç modeli ara" />
      {ara.trim() !== "" && (
        <div className="mt-2 flex max-h-40 flex-wrap items-center gap-1.5 overflow-y-auto">
          {uyan.map((m) => <button key={m.id} type="button" onClick={() => setSecili((l) => [...l, m.id])} className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs hover:border-zinc-500">{m.ad}</button>)}
          {uyan.length > 1 && <button type="button" onClick={() => { setSecili((l) => [...l, ...uyan.map((m) => m.id)]); setAra(""); }} className="px-1 text-xs text-zinc-600 underline">Hepsini ekle ({uyan.length})</button>}
          {!uyan.length && <span className="text-xs text-zinc-500">Eşleşen model yok.</span>}
        </div>
      )}
      <p className="mt-2 text-xs text-zinc-500">Her araca uyuyorsa boş bırakın. Stok listesi araca göre süzülebilir.</p>
      {hata && <p className="mt-1 text-xs text-red-600">{hata}</p>}
    </div>
  );
}

/** Fotoğrafı en uzun kenarı 1400 piksel olacak biçimde küçültüp JPEG'e çevirir */
async function kucult(f: File): Promise<File> {
  const b = await createImageBitmap(f);
  const oran = Math.min(1, 1400 / Math.max(b.width, b.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(b.width * oran));
  c.height = Math.max(1, Math.round(b.height * oran));
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; // saydam PNG siyah çıkmasın
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(b, 0, 0, c.width, c.height);
  b.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.85));
  if (!blob || blob.size > RESIM_BOYUT) throw new Error("küçültülemedi");
  return new File([blob], "foto.jpg", { type: "image/jpeg" });
}

type Foto = { no: string; src: string; id?: number; dosya?: File };

export function Fotograflar({ ilk, hata }: { ilk: number[]; hata?: string }) {
  const [liste, setListe] = useState<Foto[]>(() => ilk.map((id) => ({ no: `e${id}`, src: `/stok/resim/${id}`, id })));
  const [uyari, setUyari] = useState<string | null>(null);
  const [isleniyor, setIsleniyor] = useState(false);
  const gonderilen = useRef<HTMLInputElement>(null);
  const sayac = useRef(0);
  const yeniler = liste.filter((x) => x.dosya);

  // küçültülmüş dosyalar formla birlikte gitsin diye gizli dosya alanına konur
  useEffect(() => {
    const d = new DataTransfer();
    for (const x of liste) if (x.dosya) d.items.add(x.dosya);
    if (gonderilen.current) gonderilen.current.files = d.files;
  }, [liste]);
  const adresler = useRef<string[]>([]);
  useEffect(() => () => adresler.current.forEach((x) => URL.revokeObjectURL(x)), []);

  const ekle = async (dosyalar: File[]) => {
    setUyari(null);
    setIsleniyor(true);
    const yer = RESIM_SINIR - liste.length;
    const eklenen: Foto[] = [];
    let okunamayan = 0;
    for (const f of dosyalar.slice(0, yer)) {
      try {
        const k = await kucult(f);
        const src = URL.createObjectURL(k);
        adresler.current.push(src);
        eklenen.push({ no: `y${sayac.current++}`, src, dosya: k });
      } catch {
        okunamayan++;
      }
    }
    setListe((l) => [...l, ...eklenen]);
    setIsleniyor(false);
    if (okunamayan) setUyari(`${okunamayan} dosya fotoğraf olarak açılamadı. JPEG ya da PNG seçin.`);
    else if (dosyalar.length > yer) setUyari(`En fazla ${RESIM_SINIR} fotoğraf eklenebilir, kalanlar alınmadı.`);
  };

  return (
    <div>
      <input ref={gonderilen} type="file" name="resim" multiple hidden tabIndex={-1} aria-hidden />
      <div className="flex flex-wrap gap-3">
        {liste.map((x, i) => (
          <div key={x.no} className="w-28">
            <input type="hidden" name="resim_sira" value={x.id ? `e:${x.id}` : `y:${yeniler.indexOf(x)}`} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={x.src} alt={`${i + 1}. fotoğraf`} className="h-24 w-28 rounded border border-zinc-200 bg-white object-contain" />
            <div className="mt-1 flex justify-between text-xs text-zinc-600">
              {i === 0 ? <span>Kapak</span> : <button type="button" className="underline" onClick={() => setListe((l) => [x, ...l.filter((y) => y !== x)])}>Kapak yap</button>}
              <button type="button" className="underline" aria-label={`${i + 1}. fotoğrafı sil`} onClick={() => setListe((l) => l.filter((y) => y !== x))}>Sil</button>
            </div>
          </div>
        ))}
        {liste.length < RESIM_SINIR && (
          <label className="flex h-24 w-28 cursor-pointer items-center justify-center rounded border border-dashed border-zinc-300 text-center text-xs text-zinc-600 focus-within:border-zinc-600 hover:border-zinc-500">
            {isleniyor ? "Hazırlanıyor..." : "Fotoğraf ekle"}
            <input type="file" accept="image/*" multiple className="sr-only" disabled={isleniyor} onChange={(e) => { const d = [...(e.target.files ?? [])]; e.target.value = ""; if (d.length) void ekle(d); }} />
          </label>
        )}
      </div>
      <HataKutusu mesaj={uyari ?? hata} />
    </div>
  );
}

"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { tasi, useSurukle, YukariAsagi } from "@/components/siralama";
import { Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { gorunumKaydet, gorunumSil, type GorunumSonucu } from "./eylem";

type Kol = { a: string; ad: string; asil: string; acik: boolean; hesap?: string };
export type RaporDuzenVerisi = {
  kolonlar: Kol[]; // görünenler sırasıyla başta
  hesaplanabilir: { a: string; ad: string }[];
  islemler: { a: string; ad: string; isaret: string }[];
  enCokHesap: number;
  baslik: string; varsayilanBaslik: string; altyazi: string; yon: string; boy: string; logo: boolean;
  acik: { id: number; ad: string; ortak: boolean; varsayilan: boolean; degistirir: boolean } | null; // açık olan kayıtlı görünüm
  paylasir: boolean;
  aktarir: boolean;
};

/** Rapor formunun içindeki düzenleme paneli: seçimler gizli alanlarla formla birlikte gider, "Kaydet" onları görünüm olarak saklar */
export function RaporDuzenle({ rapor, v }: { rapor: string; v: RaporDuzenVerisi }) {
  const router = useRouter();
  const [acik, setAcik] = useState(false);
  const [kolonlar, setKolonlar] = useState(v.kolonlar);
  const [h, setH] = useState({ sol: v.hesaplanabilir[0]?.a ?? "", islem: "eksi", sag: v.hesaplanabilir[1]?.a ?? "", ad: "" });
  const [ad, setAd] = useState(v.acik?.ad ?? "");
  const [varsayilan, setVarsayilan] = useState(v.acik?.varsayilan ?? false);
  const [ortak, setOrtak] = useState(v.acik?.ortak ?? false);
  const [hata, setHata] = useState<string | null>(null);
  const [bekliyor, basla] = useTransition();

  const gorunen = kolonlar.filter((k) => k.acik), kapali = kolonlar.filter((k) => !k.acik);
  const yaz = (g: Kol[]) => setKolonlar([...g, ...kapali]);
  const surukle = useSurukle((x, y) => yaz(tasi(gorunen, x, y)));
  const degis = (a: string, d: Partial<Kol>) => setKolonlar((l) => l.map((k) => (k.a === a ? { ...k, ...d } : k)));
  const ekle = (k: Kol) => setKolonlar([...gorunen, { ...k, acik: true }, ...kapali.filter((x) => x.a !== k.a)]);

  // hs1..hs5: sıra numarası adrestedir; silinen sütunun numarası yeni eklenene geçmesin diye hepsi yeniden numaralanır
  const hesaplar = kolonlar.filter((k) => k.hesap);
  const no = new Map(hesaplar.map((k, i) => [k.a, `hs${i + 1}`]));
  const adres = (k: Kol) => no.get(k.a) ?? k.a;
  const isaret = (a: string) => v.islemler.find((x) => x.a === a)?.isaret ?? "";
  const kolAd = (a: string) => v.hesaplanabilir.find((x) => x.a === a)?.ad ?? "";
  const hesapEkle = () => {
    if (!h.sol || !h.sag || hesaplar.length >= v.enCokHesap) return;
    const adi = h.ad.trim() || `${kolAd(h.sol)} ${isaret(h.islem)} ${kolAd(h.sag)}`;
    ekle({ a: `yeni${Date.now()}`, ad: adi, asil: adi, acik: true, hesap: `${h.sol}~${h.islem}~${h.sag}` });
    setH({ ...h, ad: "" });
  };

  const sonuc = (r: GorunumSonucu) => { if ("hata" in r) setHata(r.hata); else router.push(r.adres); };
  const kaydet = (id: number | null, form: HTMLFormElement | null) => {
    if (!form) return;
    const p = new URLSearchParams();
    for (const [a, d] of new FormData(form)) if (typeof d === "string") p.append(a, d);
    setHata(null);
    basla(async () => sonuc(await gorunumKaydet({ rapor, id, ad, sorgu: p.toString(), ortak, varsayilan })));
  };

  const etiket = "mb-1 block text-xs font-medium text-zinc-600", kucuk = "!px-2 !py-1";
  const baslik = "mb-1.5 text-xs font-semibold text-zinc-800";
  return (
    <div className="mt-3 border-t border-zinc-100 pt-3">
      <input type="hidden" name="kol" value={gorunen.map(adres).join(",")} />
      {kolonlar.filter((k) => !k.hesap && k.ad.trim() && k.ad.trim() !== k.asil).map((k) => <input key={k.a} type="hidden" name={`ad_${k.a}`} value={k.ad} />)}
      {hesaplar.map((k) => <input key={k.a} type="hidden" name="hesap" value={`${k.hesap}~${k.ad}`} />)}
      <button type="button" aria-expanded={acik} onClick={() => setAcik(!acik)} className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-zinc-50">✎ Raporu düzenle {acik ? "▴" : "▾"}</button>
      <span className="ml-3 text-xs text-zinc-500">Sütun ekleyin, çıkarın, sırasını ve adını değiştirin; kendi raporunuz olarak saklayın.</span>
      <div className={acik ? "mt-3 grid gap-5 lg:grid-cols-2 2xl:grid-cols-4" : "hidden"}>
        <section>
          <h3 className={baslik}>Rapordaki sütunlar ({gorunen.length})</h3>
          <ol className="max-h-96 space-y-1 overflow-y-auto pr-1">
            {gorunen.map((k, i) => (
              <li key={k.a} {...surukle.kap(i)} className={`flex items-center gap-1.5 rounded border bg-white px-1.5 py-1 ${surukle.hedef(i) ? "border-blue-500 bg-blue-50" : "border-zinc-200"}`}>
                <span {...surukle.tutamac(i)}>⠿</span>
                <input value={k.ad} maxLength={60} onChange={(e) => degis(k.a, { ad: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} aria-label={`${k.asil} sütununun adı`} title={k.ad !== k.asil ? `Asıl adı: ${k.asil}` : "Adını değiştirebilirsiniz"} className="min-w-0 flex-1 rounded border border-transparent px-1 text-sm hover:border-zinc-300 focus:border-zinc-500 focus:outline-none" />
                {k.hesap && <span className="text-[10px] text-zinc-400" title="Hesaplanan sütun">ƒ</span>}
                <YukariAsagi ad={k.ad} ilk={i === 0} son={i === gorunen.length - 1} tasindi={(y) => yaz(tasi(gorunen, i, i + y))} />
                <button type="button" onClick={() => (k.hesap ? setKolonlar((l) => l.filter((x) => x.a !== k.a)) : degis(k.a, { acik: false }))} disabled={gorunen.length === 1} aria-label={`${k.ad} sütununu çıkar`} title="Çıkar" className="px-1 text-zinc-400 hover:text-red-700 disabled:opacity-25">✕</button>
              </li>
            ))}
          </ol>
        </section>
        <section>
          <h3 className={baslik}>Eklenebilecek sütunlar</h3>
          <div className="flex flex-wrap gap-1.5">
            {kapali.map((k) => <button key={k.a} type="button" onClick={() => ekle(k)} className="rounded-full border border-dashed border-zinc-400 px-2.5 py-1 text-xs hover:border-zinc-700 hover:bg-zinc-50">+ {k.ad}</button>)}
            {!kapali.length && <p className="text-xs text-zinc-500">Bütün sütunlar raporda.</p>}
          </div>
          {v.hesaplanabilir.length > 0 && (
            <>
              <h3 className={`${baslik} mt-5`}>Hesaplanan sütun ekle</h3>
              <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5">
                <Secim className={kucuk} aria-label="İlk sütun" value={h.sol} onChange={(e) => setH({ ...h, sol: e.target.value })}>{v.hesaplanabilir.map((k) => <option key={k.a} value={k.a}>{k.ad}</option>)}</Secim>
                <Secim className={kucuk} aria-label="İşlem" value={h.islem} onChange={(e) => setH({ ...h, islem: e.target.value })}>{v.islemler.map((k) => <option key={k.a} value={k.a}>{k.ad}</option>)}</Secim>
                <Secim className={kucuk} aria-label="İkinci sütun" value={h.sag} onChange={(e) => setH({ ...h, sag: e.target.value })}>{v.hesaplanabilir.map((k) => <option key={k.a} value={k.a}>{k.ad}</option>)}</Secim>
              </div>
              <div className="mt-1.5 flex gap-1.5">
                <Girdi className={kucuk} value={h.ad} maxLength={60} onChange={(e) => setH({ ...h, ad: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); hesapEkle(); } }} placeholder="Sütunun adı (boş bırakılabilir)" aria-label="Hesaplanan sütunun adı" />
                <Buton type="button" tur="ikincil" className={kucuk} onClick={hesapEkle} disabled={hesaplar.length >= v.enCokHesap || !h.sol || !h.sag}>Ekle</Buton>
              </div>
              {h.islem === "yuzde" && h.sol && h.sag && <p className="mt-1 text-xs text-zinc-500">{kolAd(h.sol)}, {kolAd(h.sag)} sütununun yüzde kaçı</p>}
            </>
          )}
        </section>
        <section className="space-y-2">
          <h3 className={baslik}>Başlık{v.aktarir ? " ve yazdırma" : ""}</h3>
          <label className="block"><span className={etiket}>Rapor başlığı</span><Girdi className={kucuk} name="baslik" maxLength={120} defaultValue={v.baslik} placeholder={v.varsayilanBaslik} /></label>
          {v.aktarir ? (
            <>
              <label className="block"><span className={etiket}>Başlığın altındaki not</span><Girdi className={kucuk} name="altyazi" maxLength={300} defaultValue={v.altyazi} placeholder="ör. Yönetim toplantısı için" /></label>
              <div className="grid grid-cols-2 gap-2">
                <label><span className={etiket}>Kâğıt</span><Secim className={kucuk} name="yon" defaultValue={v.yon}><option value="">Kendisi seçsin</option><option value="dikey">Dikey</option><option value="yatay">Yatay</option></Secim></label>
                <label><span className={etiket}>Yazı boyu</span><Secim className={kucuk} name="boy" defaultValue={v.boy}><option value="kucuk">Küçük</option><option value="">Normal</option><option value="buyuk">Büyük</option></Secim></label>
              </div>
              <label className="flex items-center gap-2 text-sm">Logo<Secim className={`${kucuk} !w-auto`} name="logo" defaultValue={v.logo ? "" : "0"}><option value="">Basılsın</option><option value="0">Basılmasın</option></Secim></label>
            </>
          ) : <><input type="hidden" name="altyazi" value={v.altyazi} /><input type="hidden" name="yon" value={v.yon} /><input type="hidden" name="boy" value={v.boy} /></>}
          <Buton type="submit" tur="ikincil">Değişiklikleri göster</Buton>
        </section>
        <section className="space-y-2 rounded-md bg-zinc-50 p-3">
          <h3 className={baslik}>Kendi raporum olarak sakla</h3>
          <label className="block"><span className={etiket}>Adı</span><Girdi className={kucuk} value={ad} maxLength={80} onChange={(e) => setAd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} placeholder="ör. Aylık satış özetim" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={varsayilan} onChange={(e) => setVarsayilan(e.target.checked)} /> Bu rapor açılınca hep böyle gelsin</label>
          {v.paylasir && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={ortak} onChange={(e) => setOrtak(e.target.checked)} /> Bütün kullanıcılar görsün</label>}
          {ortak && <p className="text-xs text-zinc-500">Herkes yalnız kendi yetkisindeki sütunları görür.</p>}
          <HataKutusu mesaj={hata} />
          <div className="flex flex-wrap gap-2 pt-1">
            {v.acik?.degistirir && <Buton type="button" disabled={bekliyor} onClick={(e) => kaydet(v.acik!.id, e.currentTarget.form)}>Kaydet</Buton>}
            <Buton type="button" tur={v.acik?.degistirir ? "ikincil" : "ana"} disabled={bekliyor || !ad.trim() || (!!v.acik?.degistirir && ad.trim() === v.acik.ad)} title={v.acik?.degistirir && ad.trim() === v.acik.ad ? "Ayrı bir rapor için adını değiştirin" : undefined} onClick={(e) => kaydet(null, e.currentTarget.form)}>{v.acik?.degistirir ? "Yeni adla kaydet" : "Kaydet"}</Buton>
            {v.acik?.degistirir && <Buton type="button" tur="ikincil" className="text-red-700" disabled={bekliyor} onClick={() => basla(async () => sonuc(await gorunumSil(v.acik!.id)))}>Sil</Buton>}
          </div>
        </section>
      </div>
    </div>
  );
}

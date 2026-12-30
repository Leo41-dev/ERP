"use client";
import { useState, useTransition } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useBildir, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { ARALIKLAR } from "@/lib/tekrarHesap";
import { donemAtla, tekrarKaydet } from "./eylem";

type Secenek = { id: number; ad: string };
export type TekrarVerisi = { ad: string; kategoriId: string; cari: CariBulunan | null; hesapId: string; tutar: string; kdvOrani: string; ilkTarih: string; ayAraligi: number; bitis: string; hatirlatGun: number; not: string; aktif: boolean };

export function TekrarFormu({ id = null, iz, v, kategoriler, hesaplar, kdvOranlari }: { id?: number | null; iz?: string; v: TekrarVerisi; kategoriler: Secenek[]; hesaplar: Secenek[]; kdvOranlari: { deger: string; ad: string }[] }) {
  const [d, gonder, bekliyor] = useFormEylemi(tekrarKaydet.bind(null, id));
  const h = d?.hatalar ?? {};
  const [kategori, setKategori] = useState(v.kategoriId);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-3">
      <div className="empty:hidden md:col-span-3"><HataKutusu mesaj={d?.genel} /></div>
      {iz && <input type="hidden" name="iz" value={iz} />}
      <Alan etiket="Gider" hata={h.ad}><Girdi name="ad" defaultValue={v.ad} placeholder="Ör. Dükkân kirası" autoFocus={!id} required /></Alan>
      <Alan etiket="Gider türü" hata={h.kategoriId}>
        <Secim name="kategoriId" value={kategori} onChange={(e) => setKategori(e.target.value)}><option value="">Seçilmedi (cariye ödeme)</option>{kategoriler.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim>
      </Alan>
      <Alan etiket="Tutar" hata={h.tutar}><Girdi name="tutar" inputMode="decimal" defaultValue={v.tutar} placeholder="Her seferinde değişiyorsa boş" /></Alan>
      <Alan etiket="İlk ödeme günü" hata={h.ilkTarih}><Girdi name="ilkTarih" type="date" defaultValue={v.ilkTarih} required /></Alan>
      <Alan etiket="Sıklık" hata={h.ayAraligi}><Secim name="ayAraligi" defaultValue={v.ayAraligi}>{Object.entries(ARALIKLAR).map(([n, ad]) => <option key={n} value={n}>{ad}</option>)}</Secim></Alan>
      <Alan etiket="Son gün (isteğe bağlı)" hata={h.bitis}><Girdi name="bitis" type="date" defaultValue={v.bitis} /></Alan>
      <Alan etiket="Kaç gün önce hatırlatılsın" hata={h.hatirlatGun}><Girdi name="hatirlatGun" type="number" min={0} max={60} defaultValue={v.hatirlatGun} required /></Alan>
      <Alan etiket="Ödendiği hesap (isteğe bağlı)" hata={h.hesapId}><Secim name="hesapId" defaultValue={v.hesapId}><option value="">Öderken seçilir</option>{hesaplar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim></Alan>
      {kategori && <Alan etiket="Tutarın içindeki KDV" hata={h.kdvOrani}><Secim name="kdvOrani" defaultValue={v.kdvOrani}><option value="">KDV girilmeyecek</option>{kdvOranlari.map((x) => <option key={x.deger} value={x.deger}>{x.ad}</option>)}</Secim></Alan>}
      <div className="md:col-span-2"><CariSecici etiket="Cari (ödeme bir carinin hesabına da işlenecekse)" placeholder="Mal sahibi, sigorta acentesi..." ilk={v.cari} hata={h.cariId} /></div>
      {id && <Alan etiket="Durum"><Secim name="aktif" defaultValue={v.aktif ? "1" : "0"}><option value="1">Aktif</option><option value="0">Pasif (hatırlatılmaz)</option></Secim></Alan>}
      <Alan etiket="Not" className="md:col-span-3"><Girdi name="not" defaultValue={v.not} /></Alan>
      <p className="text-xs text-zinc-500 md:col-span-3">Ödeme kendiliğinden yazılmaz: günü gelince İş takibinde görünür, siz ödeyince kasadan ya da bankadan düşer. İlk ödeme günü geçmişse o günden bugüne kadarki dönemler de ödenmemiş görünür.</p>
      <div className="md:col-span-3"><FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt></div>
    </form>
  );
}

export function DonemAtla({ id, donem, ad, geri = false }: { id: number; donem: string; ad: string; geri?: boolean }) {
  const bildir = useBildir();
  const [hata, setHata] = useState("");
  const [bekliyor, basla] = useTransition();
  return (
    <>
      <button type="button" disabled={bekliyor} title={geri ? undefined : "Bu dönem ödenmeyecek ya da program dışında ödendi"} className="whitespace-nowrap text-xs text-zinc-600 hover:underline disabled:opacity-50" onClick={() => basla(async () => {
        const r = await donemAtla(id, donem, !geri);
        setHata(r.hata ?? "");
        if (!r.hata) bildir({ mesaj: geri ? `${ad} yeniden ödenecekler arasında.` : `${ad} atlandı. Giderin sayfasından geri alabilirsiniz.` });
      })}>{geri ? "Geri al" : "Bu dönemi atla"}</button>
      {hata && <span role="alert" className="text-xs text-red-600">{hata}</span>}
    </>
  );
}

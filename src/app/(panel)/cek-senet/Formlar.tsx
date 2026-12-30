"use client";
import { DovizSecimi } from "@/components/DovizSecimi";
import { useState, useTransition } from "react";
import { KapanacakFaturalar } from "@/components/KapanacakFaturalar";
import { sifirlamadan } from "@/components/form";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { AcilirPencere, FormAlt, useFormEylemi, usePencere } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Hucre, Kart, Secim, Tablo } from "@/components/ui";
import { ayEkle, sonrakiNo } from "@/lib/cekSenetHesap";
import { para, sayi } from "@/lib/normalize";
import { evrakIptalEt, evrakKaydet, evrakOde, evrakOdemeGeriAl, type EvrakDurum } from "./eylem";

const tl = (n: number) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
type Hesap = { id: number; ad: string };
type Satir = { anahtar: number; vade: string; tutar: string; no: string };

/** Seçilen toplam ve carinin kalan borcu; borcu aşan ödeme engellenmez, yalnız söylenir */
function Toplam({ toplam, borc }: { toplam: number; borc: number | null }) {
  const asan = borc !== null && toplam - Math.max(borc, 0) >= 0.01;
  return <span className={`text-sm ${asan && toplam ? "text-amber-600" : "text-zinc-600"}`}>{tl(toplam)}{borc !== null && ` / borcumuz ${tl(Math.max(borc, 0))}`}</span>;
}

/** Kendi çekimiz ya da senedimiz; taksitli ödemede yeni satır öncekinin bir ay sonrası ve sıradaki numarasıyla gelir */
export function KendiEvrakFormu({ cariId, tanimlar, hesaplar, borc, tutar, bugun }: { cariId: number; tanimlar: (Hesap & { hesapId: number | null })[]; hesaplar: Hesap[]; borc: number | null; tutar?: string; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(evrakKaydet);
  const h = d?.hatalar ?? {};
  const [tanim, setTanim] = useState(tanimlar.length === 1 ? String(tanimlar[0].id) : "");
  const [hesap, setHesap] = useState<string | null>(null);
  const [satirlar, setSatirlar] = useState<Satir[]>([{ anahtar: 0, vade: "", tutar: tutar?.replace(".", ",") ?? "", no: "" }]);
  const toplam = para(satirlar.reduce((t, s) => t + (sayi(s.tutar) ?? 0), 0));
  const guncelle = (a: number, alan: Exclude<keyof Satir, "anahtar">, v: string) => setSatirlar((l) => l.map((s) => (s.anahtar === a ? { ...s, [alan]: v } : s)));
  const ekle = () => setSatirlar((l) => { const s = l[l.length - 1]; return [...l, { anahtar: s.anahtar + 1, vade: ayEkle(s.vade), tutar: s.tutar, no: sonrakiNo(s.no) }]; });
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <input type="hidden" name="cariId" value={cariId} />
      <input type="hidden" name="kaynak" value="kendi" />
      <HataKutusu mesaj={d?.genel} />
      <Kart>
        <div className="grid gap-3 md:grid-cols-3">
          <Alan etiket="Tür" hata={h.tanimId}>
            <Secim name="tanimId" value={tanim} onChange={(e) => setTanim(e.target.value)}>{tanimlar.length !== 1 && <option value="">Seçin</option>}{tanimlar.map((t) => <option key={t.id} value={t.id}>{t.ad}</option>)}</Secim>
          </Alan>
          <Alan etiket="Ödeneceği hesap" hata={h.hesapId}>
            <Secim name="hesapId" value={hesap ?? String(tanimlar.find((t) => String(t.id) === tanim)?.hesapId ?? "")} onChange={(e) => setHesap(e.target.value)}>
              <option value="">Ödenirken seçilecek</option>
              {hesaplar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
            </Secim>
          </Alan>
          <Alan etiket="Verildiği tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} /></Alan>
          <DovizSecimi cariId={cariId} tutar={toplam || null} className="col-span-full" not="Çek ve senet tutarı TL girilir; dövizle yazılmış evrak desteklenmiyor." />
        </div>
      </Kart>
      <Kart baslik="Çek / senetler" sag={<Toplam toplam={toplam} borc={borc} />}>
        <div className="space-y-2">
          {satirlar.map((s) => (
            <div key={s.anahtar} className="grid grid-cols-2 items-end gap-2 md:grid-cols-[10rem_10rem_1fr_auto]">
              <Alan etiket="Vade"><Girdi name="evrak_vade" type="date" value={s.vade} onChange={(e) => guncelle(s.anahtar, "vade", e.target.value)} /></Alan>
              <Alan etiket="Tutar"><Girdi name="evrak_tutar" inputMode="decimal" value={s.tutar} onChange={(e) => guncelle(s.anahtar, "tutar", e.target.value)} /></Alan>
              <Alan etiket="Çek / senet no"><Girdi name="evrak_no" value={s.no} onChange={(e) => guncelle(s.anahtar, "no", e.target.value)} /></Alan>
              <Buton type="button" tur="ikincil" disabled={satirlar.length === 1} onClick={() => setSatirlar((l) => l.filter((x) => x.anahtar !== s.anahtar))}>Sil</Buton>
            </div>
          ))}
        </div>
        {h.evraklar && <p className="mt-2 text-xs text-red-600">{h.evraklar}</p>}
        <Buton type="button" tur="ikincil" className="mt-3" onClick={ekle}>Satır ekle</Buton>
        <KapanacakFaturalar cariId={cariId} tutar={toplam ? String(toplam).replace(".", ",") : ""} onTutar={satirlar.length === 1 ? (s) => guncelle(satirlar[0].anahtar, "tutar", s) : undefined} className="mt-4" />
        <Alan etiket="Açıklama" className="mt-4"><Girdi name="aciklama" /></Alan>
      </Kart>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : `Kaydet · ${tl(toplam)}`}</Buton></FormAlt>
    </form>
  );
}

export type PortfoyEvraki = { id: number; vade: string; gecti: boolean; tur: string; musteri: string; aciklama: string | null; tutar: number };

/** Müşteriden alınan çek ve senetlerden seçilenler tedarikçiye verilir */
export function CiroFormu({ cariId, portfoy, borc, bugun }: { cariId: number; portfoy: PortfoyEvraki[]; borc: number | null; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(evrakKaydet);
  const h = d?.hatalar ?? {};
  const [secili, setSecili] = useState<number[]>([]);
  const toplam = para(portfoy.filter((x) => secili.includes(x.id)).reduce((t, x) => t + x.tutar, 0));
  if (!portfoy.length) return <Kart><p className="text-sm text-zinc-600">Elinizde ciro edilebilecek müşteri çeki ya da senedi yok.</p></Kart>;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <input type="hidden" name="cariId" value={cariId} />
      <input type="hidden" name="kaynak" value="ciro" />
      <HataKutusu mesaj={d?.genel} />
      <Kart baslik="Müşteriden alınan çek ve senetler" sag={<Toplam toplam={toplam} borc={borc} />}>
        <Tablo basliklar={["", "Vade", "Tür", "Müşteri", "Açıklama", "Tutar"]} sagaYasli={["Tutar"]}>
          {portfoy.map((x) => (
            <tr key={x.id} className="hover:bg-zinc-50">
              <Hucre><input type="checkbox" id={`t${x.id}`} name="tahsilat" value={x.id} checked={secili.includes(x.id)} onChange={(e) => setSecili((l) => (e.target.checked ? [...l, x.id] : l.filter((y) => y !== x.id)))} aria-label={`${x.musteri} ${tl(x.tutar)}`} /></Hucre>
              <Hucre className={x.gecti ? "text-red-600" : ""}>{x.vade}</Hucre>
              <Hucre>{x.tur}</Hucre>
              <Hucre><label htmlFor={`t${x.id}`} className="cursor-pointer">{x.musteri}</label></Hucre>
              <Hucre className="max-w-48 truncate">{x.aciklama ?? "-"}</Hucre>
              <Hucre className="text-right tabular-nums">{tl(x.tutar)}</Hucre>
            </tr>
          ))}
        </Tablo>
        {h.evraklar && <p className="mt-2 text-xs text-red-600">{h.evraklar}</p>}
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <Alan etiket="Verildiği tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={bugun} max={bugun} /></Alan>
          <KapanacakFaturalar cariId={cariId} tutar={toplam ? String(toplam).replace(".", ",") : ""} className="col-span-full" />
          <DovizSecimi cariId={cariId} tutar={toplam || null} className="col-span-full" />
          <Alan etiket="Açıklama" className="md:col-span-2"><Girdi name="aciklama" /></Alan>
        </div>
      </Kart>
      <FormAlt><Buton disabled={bekliyor || !secili.length}>{bekliyor ? "Kaydediliyor..." : `Ciro et · ${tl(toplam)}`}</Buton></FormAlt>
    </form>
  );
}

export function EvrakOdeButonu(p: { id: number; ad: string; hesapId: number | null; hesaplar: Hesap[]; gun: string; bugun: string }) {
  return <AcilirPencere tur="yazi" dugme="Ödendi" dugmeSinif="rounded border border-zinc-300 px-2 py-0.5 text-xs hover:bg-zinc-50" baslik="Ödendi olarak işle" genislik="dar"><OdeFormu {...p} /></AcilirPencere>;
}

function OdeFormu({ id, ad, hesapId, hesaplar, gun, bugun }: { id: number; ad: string; hesapId: number | null; hesaplar: Hesap[]; gun: string; bugun: string }) {
  const p = usePencere();
  const [d, setD] = useState<EvrakDurum>();
  const [bekliyor, basla] = useTransition();
  // kayıttan sonra satır "Ödenecekler"den kalktığı için bu bileşen de kalkar; bilgi, işlem döner dönmez pencereye verilir
  const gonder = (f: FormData) => { f.set("pencere", "1"); basla(async () => { const r = await evrakOde(id, undefined, f); if (r?.bitti) p?.bitir(r.bitti); else setD(r); }); };
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <p className="text-sm">{ad}</p>
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Paranın çıktığı hesap" hata={h.hesapId}>
        <Secim name="hesapId" defaultValue={hesaplar.some((x) => x.id === hesapId) ? String(hesapId) : ""} required>
          <option value="" disabled>Seçin</option>
          {hesaplar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}
        </Secim>
      </Alan>
      <Alan etiket="Ödeme tarihi" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={gun} max={bugun} /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Ödendi"}</Buton></FormAlt>
    </form>
  );
}

export function EvrakIptalButonu({ id, ciro }: { id: number; ciro: boolean }) {
  return <NedenPenceresi baslik={ciro ? "Ciroyu iptal et" : "Çek / senedi iptal et"} aciklama={ciro ? "Evrak size döner ve yeniden müşteriden tahsil edilecekler arasına girer; tedarikçiye borcunuz geri gelir. Karşılıksız çıkan çek için de bunu kullanın." : "Kayıt silinmez; iptal işaretlenir ve tedarikçiye borcunuz geri gelir."} eylem={(n) => evrakIptalEt(id, n)} bitti={ciro ? "Ciro iptal edildi." : "Çek / senet iptal edildi."} />;
}

export function OdemeGeriAlButonu({ id }: { id: number }) {
  return <NedenPenceresi dugme="Ödemeyi geri al" baslik="Ödemeyi geri al" aciklama="Hesaptan çıkış iptal edilir, çek ya da senet yeniden ödenecekler arasına girer." eylem={(n) => evrakOdemeGeriAl(id, n)} bitti="Ödeme geri alındı." />;
}

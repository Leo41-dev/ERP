"use client";
import type { HesapTur, OdemeYontem } from "@prisma/client";
import { useState } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { KapanacakFaturalar } from "@/components/KapanacakFaturalar";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { uygunHesaplar } from "@/lib/hesapBolum";
import { icindekiKdv } from "@/lib/masrafKdv";
import { sayi } from "@/lib/normalize";
import { evrakDuzeltKaydet, hareketDuzeltKaydet, tahsilatDuzeltKaydet } from "./duzeltEylem";

type Secenek = { id: number; ad: string };
type HesapSecenegi = Secenek & { tur: HesapTur };
type Hesap = HesapSecenegi & { paraBirimi: string };
type Yontem = Secenek & { tur: OdemeYontem };
const virgul = (n: number) => n.toFixed(2).replace(".", ",");
const Kaydet = ({ bekliyor }: { bekliyor: boolean }) => <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Düzeltmeyi kaydet"}</Buton></FormAlt>;
/** Dövizle de yazılmış kayıtta tutar, tarih, hesap ve cari kura bağlıdır */
const DovizNotu = () => <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 md:col-span-3">Bu kayıt cariye dövizle de işlenmiş. Tutar, tarih, hesap ya da cari yanlışsa kaydı iptal edip yeniden girin; diğer bilgileri burada düzeltebilirsiniz.</p>;

export type HareketKaydi = {
  id: number; iz: string; tur: "GIRIS" | "CIKIS" | "VIRMAN"; hesapId: number; hedefId: number | null; tutar: number; hedefTutar: number | null; gun: string; dovizli: boolean;
  kategoriId: number | null; tanimId: number | null; kdvOrani: number | null; kdvTutar: number | null; belgeNo: string | null; aciklama: string | null; cari: CariBulunan | null; kapat: string[];
};

export function HareketDuzeltFormu({ x, hesaplar, kategoriler, yontemler, kdvOranlari, bugun }: { x: HareketKaydi; hesaplar: Hesap[]; kategoriler: (Secenek & { tur: "GELIR" | "GIDER" })[]; yontemler: Yontem[]; kdvOranlari: number[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(hareketDuzeltKaydet.bind(null, x.id));
  const h = d?.hatalar ?? {};
  const virman = x.tur === "VIRMAN";
  const [tur, setTur] = useState(x.tur), [hesap, setHesap] = useState(String(x.hesapId)), [hedef, setHedef] = useState(String(x.hedefId ?? ""));
  const [kategori, setKategori] = useState(String(x.kategoriId ?? "")), [tutar, setTutar] = useState(virgul(x.tutar));
  const [oran, setOran] = useState(x.kdvOrani ? String(x.kdvOrani) : ""), [kdv, setKdv] = useState<string | null>(x.kdvTutar ? virgul(x.kdvTutar) : null);
  const [cariId, setCariId] = useState(x.cari?.id ?? null);
  const [tanim, setTanim] = useState(String(x.tanimId ?? ""));
  // kaydın yöntemi değişmedikçe kendi hesabı, yönteme uymasa da listede kalır
  const yontemHesaplari = (id: string) => (virman ? hesaplar : uygunHesaplar(hesaplar, yontemler.find((y) => String(y.id) === id)?.tur, { elle: true, koru: id === String(x.tanimId ?? "") ? x.hesapId : null }));
  const yontemSec = (id: string) => { setTanim(id); if (!yontemHesaplari(id).some((y) => String(y.id) === hesap)) setHesap(""); };
  const birim = (id: string) => hesaplar.find((y) => String(y.id) === id)?.paraBirimi;
  const isaret = (id: string) => (birim(id) === "USD" ? " ($)" : birim(id) === "EUR" ? " (€)" : "");
  const cevirme = virman && birim(hesap) !== birim(hedef);
  const secenek = (y: Hesap) => <option key={y.id} value={y.id}>{y.ad}</option>;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-3">
      <HataKutusu mesaj={d?.genel} />
      <input type="hidden" name="iz" value={x.iz} />
      {x.dovizli && <DovizNotu />}
      {virman ? <input type="hidden" name="tur" value="VIRMAN" /> : (
        <Alan etiket="İşlem"><Secim name="tur" value={tur} onChange={(e) => { setTur(e.target.value as "GIRIS" | "CIKIS"); setKategori(""); }}><option value="CIKIS">Çıkış (masraf, ödeme)</option><option value="GIRIS">Giriş (gelir)</option></Secim></Alan>
      )}
      <Alan etiket={virman ? "Çıkan hesap" : "Hesap"} hata={h.hesapId}><Secim name="hesapId" value={hesap} onChange={(e) => setHesap(e.target.value)} required><option value="" disabled>Seçin</option>{yontemHesaplari(tanim).map(secenek)}</Secim></Alan>
      {virman && <Alan etiket="Giren hesap" hata={h.hedefId}><Secim name="hedefId" value={hedef} onChange={(e) => setHedef(e.target.value)}>{hesaplar.map(secenek)}</Secim></Alan>}
      <Alan etiket={`${cevirme ? "Çıkan tutar" : "Tutar"}${isaret(hesap)}`} hata={h.tutar}><Girdi name="tutar" inputMode="decimal" value={tutar} onChange={(e) => { setTutar(e.target.value); setKdv(null); }} required /></Alan>
      {cevirme && <Alan etiket={`Giren tutar${isaret(hedef)}`}><Girdi name="hedefTutar" inputMode="decimal" defaultValue={x.hedefTutar ? virgul(x.hedefTutar) : ""} required /></Alan>}
      <Alan etiket="Tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={x.gun} max={bugun} required /></Alan>
      {!virman && (
        <>
          <Alan etiket="Kategori" hata={h.kategoriId}>
            <Secim name="kategoriId" value={kategori} onChange={(e) => setKategori(e.target.value)}>
              <option value="">Seçin (müşteri ya da tedarikçi ödemesinde boş kalır)</option>
              {kategoriler.filter((y) => y.tur === (tur === "GIRIS" ? "GELIR" : "GIDER")).map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}
            </Secim>
          </Alan>
          <Alan etiket="Ödeme yöntemi"><Secim name="tanimId" value={tanim} onChange={(e) => yontemSec(e.target.value)}><option value="">Belirtilmedi</option>{yontemler.map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}</Secim></Alan>
          {tur === "CIKIS" && kategori && (
            <Alan etiket="KDV oranı (isteğe bağlı)">
              <Secim name="kdvOrani" value={oran} onChange={(e) => { setOran(e.target.value); setKdv(null); }}>
                <option value="">KDV girilmeyecek</option>
                {kdvOranlari.map((y) => <option key={y} value={y}>%{(y * 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</option>)}
              </Secim>
            </Alan>
          )}
          {tur === "CIKIS" && kategori && oran && <Alan etiket="Tutarın içindeki KDV" hata={h.kdvTutar}><Girdi name="kdvTutar" inputMode="decimal" value={kdv ?? (sayi(tutar) ? virgul(icindekiKdv(sayi(tutar)!, Number(oran))) : "")} onChange={(e) => setKdv(e.target.value)} /></Alan>}
        </>
      )}
      <Alan etiket="Belge no (dekont, fatura)"><Girdi name="belgeNo" defaultValue={x.belgeNo ?? ""} /></Alan>
      {!virman && <CariSecici ilk={x.cari} placeholder="Tedarikçi, müşteri..." hata={h.cariId} onSec={(c) => setCariId(c?.id ?? null)} />}
      {tur === "CIKIS" && !x.dovizli && <KapanacakFaturalar cariId={cariId} tutar={tutar} hareketId={x.id} ilk={x.kapat} className="md:col-span-3" />}
      <Alan etiket="Açıklama" className="md:col-span-3"><Girdi name="aciklama" defaultValue={x.aciklama ?? ""} /></Alan>
      <p className="text-xs text-zinc-500 md:col-span-3">{virman ? "İki hesap birlikte değişir." : "Hesabın bakiyesi ve cariye bağlıysa cari hesap birlikte değişir."} Eski ve yeni bilgi geçmişte kalır. Yazdırılmış makbuz ya da fiş varsa yeniden yazdırın.</p>
      <div className="md:col-span-3"><Kaydet bekliyor={bekliyor} /></div>
    </form>
  );
}

export type TahsilatKaydi = { id: number; iz: string; cari: CariBulunan; satisli: boolean; dovizli: boolean; tahsilEdildi: boolean; tanimId: number; tutar: number; taksit: number | null; vade: string; hesapId: number | null; gun: string; aciklama: string | null; evrakNo: string | null; evrakBanka: string | null; kesideci: string | null };

export function TahsilatDuzeltFormu({ x, yontemler, hesaplar, bugun }: { x: TahsilatKaydi; yontemler: (Yontem & { hesapId: number | null })[]; hesaplar: HesapSecenegi[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(tahsilatDuzeltKaydet.bind(null, x.id));
  const h = d?.hatalar ?? {};
  const [tanim, setTanim] = useState(String(x.tanimId)), [hesap, setHesap] = useState(String(x.hesapId ?? ""));
  const y = yontemler.find((o) => String(o.id) === tanim);
  const vadeli = y?.tur === "SENET" || y?.tur === "CEK";
  // kaydın yöntemi değişmedikçe kendi hesabı, yönteme uymasa da listede kalır
  const yontemHesaplari = (id: string) => uygunHesaplar(hesaplar, yontemler.find((o) => String(o.id) === id)?.tur, { koru: id === String(x.tanimId) ? x.hesapId : null });
  // yöntem değişince paranın gireceği hesap da o yöntemin hesabına geçer; varsayılanı yoksa uymayan seçim temizlenir
  const yontemSec = (id: string) => { setTanim(id); if (x.tahsilEdildi) return; const l = yontemHesaplari(id).map((o) => String(o.id)), v = String(yontemler.find((o) => String(o.id) === id)?.hesapId ?? ""); if (l.includes(v)) setHesap(v); else if (!l.includes(hesap)) setHesap(""); };
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-2">
      <HataKutusu mesaj={d?.genel ?? h.odemeler} />
      <input type="hidden" name="iz" value={x.iz} />
      {x.dovizli && <DovizNotu />}
      {x.satisli
        ? <Alan etiket="Müşteri"><input type="hidden" name="cariId" value={x.cari.id} /><Girdi value={x.cari.unvan} readOnly className="bg-zinc-50" title="Satışa bağlı tahsilatın müşterisi değişmez" /></Alan>
        : <CariSecici etiket="Müşteri" ilk={x.cari} hata={h.cariId} />}
      <Alan etiket="Tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={x.gun} max={bugun} required /></Alan>
      <Alan etiket="Tutar"><Girdi name="odeme_tutar" inputMode="decimal" defaultValue={virgul(x.tutar)} required /></Alan>
      <Alan etiket="Ödeme yöntemi"><Secim name="odeme_yontem" value={tanim} onChange={(e) => yontemSec(e.target.value)}>{yontemler.map((o) => <option key={o.id} value={o.id}>{o.ad}</option>)}</Secim></Alan>
      {y?.tur === "KART" ? <Alan etiket="Taksit"><Girdi name="odeme_taksit" inputMode="numeric" defaultValue={x.taksit ?? ""} /></Alan> : <input type="hidden" name="odeme_taksit" value="" />}
      {vadeli ? <Alan etiket="Vade"><Girdi name="odeme_vade" type="date" defaultValue={x.vade} required /></Alan> : <input type="hidden" name="odeme_vade" value="" />}
      {vadeli && !x.tahsilEdildi
        ? <p className="self-end pb-2 text-sm text-zinc-500"><input type="hidden" name="odeme_hesap" value="" />Tahsil edilene kadar portföyde bekler, hesaba girmez.</p>
        : <Alan etiket="Paranın girdiği hesap"><Secim name="odeme_hesap" value={hesap} onChange={(e) => setHesap(e.target.value)}><option value="">Hesap seçilmedi</option>{yontemHesaplari(tanim).map((o) => <option key={o.id} value={o.id}>{o.ad}</option>)}</Secim>{!hesap && <span className="mt-1 block text-xs text-amber-700">Bu ödeme hiçbir kasa ya da banka hesabında görünmüyor; hesabı seçin.</span>}</Alan>}
      {vadeli && (
        <>
          <Alan etiket="Çek / senet no"><Girdi name="odeme_evrakno" defaultValue={x.evrakNo ?? ""} maxLength={100} /></Alan>
          <Alan etiket="Bankası ve şubesi"><Girdi name="odeme_banka" defaultValue={x.evrakBanka ?? ""} maxLength={100} /></Alan>
          <Alan etiket="Asıl borçlu (müşteriden farklıysa)" className="md:col-span-2"><Girdi name="odeme_kesideci" defaultValue={x.kesideci ?? ""} maxLength={100} /></Alan>
        </>
      )}
      <Alan etiket="Açıklama" className="md:col-span-2"><Girdi name="odeme_aciklama" defaultValue={x.aciklama ?? ""} /></Alan>
      <p className="text-xs text-zinc-500 md:col-span-2">Müşteri hesabı, kasa ya da banka ve satışın kalanı birlikte değişir. Makbuz numarası aynı kalır; müşteriye makbuz verdiyseniz yeniden yazdırın.</p>
      <div className="md:col-span-2"><Kaydet bekliyor={bekliyor} /></div>
    </form>
  );
}

export type EvrakKaydi = { id: number; iz: string; cari: CariBulunan; dovizli: boolean; tanimId: number; hesapId: number | null; tutar: number; vade: string; gun: string; evrakNo: string | null; aciklama: string | null };

export function EvrakDuzeltFormu({ x, tanimlar, hesaplar, bugun }: { x: EvrakKaydi; tanimlar: Secenek[]; hesaplar: Secenek[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(evrakDuzeltKaydet.bind(null, x.id));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-2">
      <HataKutusu mesaj={d?.genel} />
      <input type="hidden" name="iz" value={x.iz} />
      {x.dovizli && <DovizNotu />}
      <CariSecici etiket="Verilen" ilk={x.cari} hata={h.cariId} />
      <Alan etiket="Tür" hata={h.tanimId}><Secim name="tanimId" defaultValue={String(x.tanimId)}>{tanimlar.map((o) => <option key={o.id} value={o.id}>{o.ad}</option>)}</Secim></Alan>
      <Alan etiket="Tutar" hata={h.tutar}><Girdi name="tutar" inputMode="decimal" defaultValue={virgul(x.tutar)} required /></Alan>
      <Alan etiket="Vade" hata={h.vade}><Girdi name="vade" type="date" defaultValue={x.vade} required /></Alan>
      <Alan etiket="Çek / senet no"><Girdi name="evrakNo" defaultValue={x.evrakNo ?? ""} /></Alan>
      <Alan etiket="Ödeneceği hesap"><Secim name="hesapId" defaultValue={String(x.hesapId ?? "")}><option value="">Ödenirken seçilecek</option>{hesaplar.map((o) => <option key={o.id} value={o.id}>{o.ad}</option>)}</Secim></Alan>
      <Alan etiket="Verildiği tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={x.gun} max={bugun} required /></Alan>
      <Alan etiket="Açıklama"><Girdi name="aciklama" defaultValue={x.aciklama ?? ""} /></Alan>
      <p className="text-xs text-zinc-500 md:col-span-2">Tedarikçiye borcunuz birlikte değişir. Eski ve yeni bilgi geçmişte kalır.</p>
      <div className="md:col-span-2"><Kaydet bekliyor={bekliyor} /></div>
    </form>
  );
}

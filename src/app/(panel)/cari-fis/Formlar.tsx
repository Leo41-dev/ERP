"use client";
import type { CariFisTur } from "@prisma/client";
import { useState } from "react";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { FIS_AD, fisKategorisi, fisSonucu } from "@/lib/cariFisHesap";
import { icindekiKdv } from "@/lib/masrafKdv";
import { sayi } from "@/lib/normalize";
import { fisDuzeltKaydet, fisIptalEt, fisKaydet } from "./eylem";

type Kategori = { id: number; ad: string; tur: "GELIR" | "GIDER" };
export type FisKaydi = { id: number; iz: string; tur: CariFisTur; gun: string; cari: CariBulunan; karsiCari: CariBulunan | null; tutar: number; kategoriId: number | null; kdvOrani: number | null; kdvTutar: number | null; faturaNo: string | null; vade: string; aciklama: string | null };
const virgul = (n: number) => n.toFixed(2).replace(".", ",");

/** x: düzeltilen fiş; türü değişmez. alacakYaz: virman, borcu kapanacak carinin kartından açıldı */
export function FisFormu({ x, tur: ilkTur = "BORC", cari = null, alacakYaz, kategoriler, kdvOranlari, bugun }: { x?: FisKaydi; tur?: CariFisTur; cari?: CariBulunan | null; alacakYaz?: boolean; kategoriler: Kategori[]; kdvOranlari: number[]; bugun: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(x ? fisDuzeltKaydet.bind(null, x.id) : fisKaydet);
  const h = d?.hatalar ?? {};
  const [tur, setTur] = useState<CariFisTur>(x?.tur ?? ilkTur);
  const [kategori, setKategori] = useState(String(x?.kategoriId ?? "")), [tutar, setTutar] = useState(x ? virgul(x.tutar) : "");
  const [oran, setOran] = useState(x?.kdvOrani ? String(x.kdvOrani) : ""), [elleKdv, setElleKdv] = useState<string | null>(x?.kdvTutar ? virgul(x.kdvTutar) : null);
  const virman = tur === "VIRMAN", masraf = tur === "MASRAF", ters = virman && !!alacakYaz && !x;
  const [secilen, setSecilen] = useState<CariBulunan | null>(x?.cari ?? cari), [karsi, setKarsi] = useState<CariBulunan | null>(x?.karsiCari ?? null);
  const n = sayi(tutar), kdv = elleKdv ?? (oran && n ? virgul(icindekiKdv(n, Number(oran))) : "");
  const kats = kategoriler.filter((y) => y.tur === fisKategorisi(tur));
  // virman kartından açılan carinin borcunu kapatacaksa o cari alacak yazılan taraftadır
  const [borclu, alacakli] = ters ? [karsi, secilen] : [secilen, karsi];
  return (
    <form onSubmit={sifirlamadan(gonder)} className="grid gap-3 md:grid-cols-3">
      <HataKutusu mesaj={d?.genel ?? h.tur} />
      {x ? <><input type="hidden" name="iz" value={x.iz} /><input type="hidden" name="tur" value={tur} /></> : (
        <div className="flex flex-wrap gap-2 md:col-span-3" role="radiogroup" aria-label="Fiş türü">
          {(Object.keys(FIS_AD) as CariFisTur[]).map((y) => (
            <label key={y} className={`cursor-pointer rounded-md border px-3 py-2 text-sm ${tur === y ? "border-marka bg-marka text-white" : "border-zinc-300 bg-white"}`}>
              <input type="radio" name="tur" value={y} checked={tur === y} onChange={() => { setTur(y); setKategori(""); }} className="sr-only" /> {FIS_AD[y]}
            </label>
          ))}
        </div>
      )}
      <CariSecici key={ters ? "ters" : "duz"} ad={ters ? "karsiCariId" : "cariId"} etiket={virman ? (ters ? "Alacak yazılacak cari" : "Borç yazılacak cari") : masraf ? "Faturayı kesen" : "Cari"} ilk={secilen} hata={ters ? h.karsiCariId : h.cariId} onSec={setSecilen} />
      {virman && <CariSecici key={ters ? "k-ters" : "k-duz"} ad={ters ? "cariId" : "karsiCariId"} etiket={ters ? "Borç yazılacak cari" : "Alacak yazılacak cari"} ilk={karsi} hata={ters ? h.cariId : h.karsiCariId} onSec={setKarsi} />}
      <Alan etiket={masraf ? "Tutar (KDV dahil)" : "Tutar"} hata={h.tutar}><Girdi name="tutar" inputMode="decimal" value={tutar} onChange={(e) => { setTutar(e.target.value); setElleKdv(null); }} required /></Alan>
      <Alan etiket={masraf ? "Fatura tarihi" : "Tarih"} hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={x?.gun ?? bugun} max={bugun} required /></Alan>
      {!virman && (
        <Alan etiket={masraf ? "Masraf kategorisi" : "Kategori (isteğe bağlı)"} hata={h.kategoriId}>
          <Secim name="kategoriId" value={kategori} onChange={(e) => setKategori(e.target.value)} required={masraf}>
            <option value="" disabled={masraf}>{masraf ? "Seçin" : tur === "BORC" ? "Gelir yazılmasın" : "Gider yazılmasın"}</option>
            {kats.map((y) => <option key={y.id} value={y.id}>{y.ad}</option>)}
          </Secim>
        </Alan>
      )}
      {masraf && (
        <>
          <Alan etiket="Fatura no"><Girdi name="faturaNo" defaultValue={x?.faturaNo ?? ""} maxLength={100} /></Alan>
          <Alan etiket="Ödeme vadesi" hata={h.vade}><Girdi name="vade" type="date" defaultValue={x?.vade ?? ""} /></Alan>
          <Alan etiket="KDV oranı">
            <Secim name="kdvOrani" value={oran} onChange={(e) => { setOran(e.target.value); setElleKdv(null); }}>
              <option value="">KDV girilmeyecek</option>
              {kdvOranlari.map((y) => <option key={y} value={y}>%{(y * 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}</option>)}
            </Secim>
          </Alan>
          {oran && <Alan etiket="Tutarın içindeki KDV" hata={h.kdvTutar}><Girdi name="kdvTutar" inputMode="decimal" value={kdv} onChange={(e) => setElleKdv(e.target.value)} /></Alan>}
        </>
      )}
      <Alan etiket="Açıklama" className="md:col-span-3"><Girdi name="aciklama" defaultValue={x?.aciklama ?? ""} placeholder={tur === "BORC" ? "Ör. vade farkı" : tur === "ALACAK" ? "Ör. iskonto, fiyat farkı" : ""} /></Alan>
      {!x && (tur === "ALACAK" || virman) && <label className="flex items-center gap-2 text-sm md:col-span-3"><input type="checkbox" name="dus" value="1" defaultChecked /> Alacak yazılan carinin ödemesi kalan satışlarından da düş</label>}
      <p className="text-xs text-zinc-500 md:col-span-3">{fisSonucu(tur, n, borclu?.unvan ?? (virman ? null : alacakli?.unvan ?? null), alacakli?.unvan ?? null)}{x && " Eski ve yeni bilgi geçmişte kalır."}</p>
      <div className="md:col-span-3"><FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : x ? "Düzeltmeyi kaydet" : "Kaydet"}</Buton></FormAlt></div>
    </form>
  );
}

export function FisIptalButonu({ id }: { id: number }) {
  return <NedenPenceresi baslik="Fişi iptal et" aciklama="Fiş silinmez; cari hesaplara ters kayıt atılır, gelir gider ve KDV raporlarından çıkar." eylem={(n) => fisIptalEt(id, n)} bitti="Fiş iptal edildi." />;
}

"use client";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { DovizSecimi, simge } from "@/components/DovizSecimi";
import { sifirlamadan } from "@/components/form";
import type { Birim } from "@/lib/doviz/hesap";
import { useState } from "react";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { acilisBakiyesiKaydet } from "../eylem";

type Kayit = { yon: "BORC" | "ALACAK"; tutar: string; tarih: string; dovizle?: boolean };

/** Eski defterden gelen borç / alacak; cari ekstrenin başlığındaki bağlantıdan açılır */
export function AcilisBakiyesi({ cariId, kayit, tedarikci, bugun, doviz = null }: { doviz?: Birim | null; cariId: number; kayit: Kayit | null; tedarikci: boolean; bugun: string }) {
  return (
    <AcilirPencere tur="yazi" dugme={kayit ? "Açılış bakiyesini düzelt" : "Açılış bakiyesi gir"} dugmeSinif="text-sm font-medium text-blue-700 hover:underline" baslik="Açılış bakiyesi" genislik="dar">
      <Form cariId={cariId} kayit={kayit ?? { yon: tedarikci ? "ALACAK" : "BORC", tutar: "", tarih: bugun, dovizle: !!doviz }} bugun={bugun} doviz={doviz} />
    </AcilirPencere>
  );
}

function Form({ cariId, kayit, bugun, doviz }: { cariId: number; kayit: Kayit; bugun: string; doviz: Birim | null }) {
  const [dovizle, setDovizle] = useState(!!doviz && !!kayit.dovizle);
  const [d, gonder, bekliyor] = useFormEylemi(acilisBakiyesiKaydet.bind(null, cariId));
  const h = d?.hatalar ?? {};
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Bakiye" hata={h.yon}>
        <Secim name="yon" defaultValue={kayit.yon}>
          <option value="BORC">Bize borcu var (alacağımız)</option>
          <option value="ALACAK">Bizim ona borcumuz var</option>
        </Secim>
      </Alan>
      {doviz && (
        <Alan etiket="Para birimi">
          <Secim name="birim" value={dovizle ? "DOVIZ" : "TL"} onChange={(e) => setDovizle(e.target.value === "DOVIZ")}>
            <option value="DOVIZ">{doviz}, TL karşılığı kurla</option>
            <option value="TL">Yalnız TL</option>
          </Secim>
        </Alan>
      )}
      <Alan etiket={`Tutar (${dovizle && doviz ? simge(doviz) : "₺"})`} hata={h.tutar}><Girdi name="tutar" inputMode="decimal" defaultValue={kayit.tutar} required /></Alan>
      <Alan etiket="Tarih" hata={h.tarih}><Girdi name="tarih" type="date" defaultValue={kayit.tarih} max={bugun} required /></Alan>
      {dovizle && <DovizSecimi cariId={cariId} yalnizKur />}
      <p className="text-xs text-zinc-500">Elinizde senedi ya da çeki varsa tutarını da buraya katın, sonra Tahsilat al → Senet / Çek ile vadesini girin.</p>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

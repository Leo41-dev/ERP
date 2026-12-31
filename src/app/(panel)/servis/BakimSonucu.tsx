"use client";
import { useState } from "react";
import { sifirlamadan } from "@/components/form";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { servisBakimSonucu, type ServisDurumu } from "./eylem";

/** Bakımı gelen müşteri aranınca sonucu: başka gün aransın ya da gelmeyecek */
export function BakimSonucu({ id, musteri, oneri, className = "text-blue-700 hover:underline" }: { id: number; musteri: string; oneri: string; className?: string }) {
  return <AcilirPencere tur="yazi" dugme="Arandı" dugmeSinif={className} genislik="dar" baslik={`Bakım araması · ${musteri}`}><Form id={id} oneri={oneri} /></AcilirPencere>;
}

function Form({ id, oneri }: { id: number; oneri: string }) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<ServisDurumu>>(servisBakimSonucu.bind(null, id));
  const [sonuc, setSonuc] = useState("ara");
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="Sonuç"><Secim name="sonuc" value={sonuc} onChange={(e) => setSonuc(e.target.value)}><option value="ara">Başka gün yeniden aranacak</option><option value="gelmeyecek">Bakıma gelmeyecek</option></Secim></Alan>
      {sonuc === "ara" && <Alan etiket="Aranacak gün" hata={d?.hatalar?.araTarihi}><Girdi name="araTarihi" type="date" defaultValue={oneri} required /></Alan>}
      <Alan etiket="Not (isteğe bağlı)"><Girdi name="not" maxLength={500} placeholder={sonuc === "ara" ? "Ör. Açmadı" : "Ör. Aracı satmış"} /></Alan>
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

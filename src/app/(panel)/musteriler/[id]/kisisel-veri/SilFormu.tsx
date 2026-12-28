"use client";
import { useState } from "react";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { onayTutuyor } from "@/lib/kisiselVeriHesap";
import { kisiselVeriSil } from "./eylem";

export function SilFormu({ acik, id, unvan, imza, nedenler, bugun }: { acik: boolean; id: number; unvan: string; imza: string; nedenler: Record<string, string>; bugun: string }) {
  const [durum, gonder, bekliyor] = useFormEylemi(kisiselVeriSil.bind(null, id));
  const [yazilan, setYazilan] = useState("");
  const h = durum?.hatalar ?? {};
  if (!acik) return null;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="mt-4 space-y-3 border-t border-zinc-200 pt-4">
      <input type="hidden" name="imza" value={imza} />
      <HataKutusu mesaj={durum?.genel} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Alan etiket="Neden siliniyor" hata={h.neden}>
          <Secim name="neden" defaultValue="" required><option value="" disabled>Seçin</option>{Object.entries(nedenler).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
        </Alan>
        <Alan etiket="Müşterinin istediği gün (kendisi istediyse)" hata={h.basvuru}><Girdi type="date" name="basvuru" max={bugun} /></Alan>
      </div>
      <Alan etiket={`Onaylamak için müşterinin adını yazın: ${unvan}`} hata={h.onay}>
        <Girdi name="onay" value={yazilan} onChange={(e) => setYazilan(e.target.value)} autoComplete="off" required />
      </Alan>
      <FormAlt><Buton tur="tehlike" disabled={bekliyor || !onayTutuyor(yazilan, unvan)}>{bekliyor ? "Siliniyor..." : "Kalıcı olarak sil"}</Buton></FormAlt>
    </form>
  );
}

"use client";
import { useState } from "react";
import type { IzinTur } from "@prisma/client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, MetinAlani, Secim } from "@/components/ui";
import { IZIN_TUR_AD } from "@/lib/akisHesap";
import { izinMetniKaydet } from "./eylem";

export type MetinSatiri = { id: number; ad: string; tur: IzinTur; metin: string; beyan: string; imzaGerekli: boolean; hukukOnayi: boolean; sira: number };

export function MetinFormu({ m }: { m?: MetinSatiri }) {
  const [d, gonder, bekliyor] = useFormEylemi(izinMetniKaydet.bind(null, m?.id ?? null));
  const [onay, setOnay] = useState(m?.hukukOnayi ?? false);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.hata} />
      <div className="grid gap-3 md:grid-cols-[1fr_14rem_6rem]">
        <Alan etiket="Ad"><Girdi name="ad" defaultValue={m?.ad} required /></Alan>
        <Alan etiket="Tür"><Secim name="tur" defaultValue={m?.tur ?? ""} required><option value="">Seçin</option>{Object.entries(IZIN_TUR_AD).map(([a, b]) => <option key={a} value={a}>{b}</option>)}</Secim></Alan>
        <Alan etiket="Sıra"><Girdi name="sira" type="number" min={1} defaultValue={m?.sira} /></Alan>
      </div>
      <Alan etiket="Metin. {FIRMA}, {FIRMA_BILGI} ve {MUSTERI} yazan yerlere bilgiler kendiliğinden gelir."><MetinAlani name="metin" rows={16} defaultValue={m?.metin} required onChange={() => setOnay(false)} /></Alan>
      <Alan etiket="Onay cümlesi (müşterinin işaretlediği)"><Girdi name="beyan" defaultValue={m?.beyan} required onChange={() => setOnay(false)} /></Alan>
      <p className="text-xs text-zinc-500">Aydınlatmada &quot;okudum ve anladım&quot; denir, &quot;kabul ediyorum&quot; denmez. Aydınlatma ile açık rıza ayrı metin olmalıdır.</p>
      <div className="flex flex-wrap gap-6 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" name="imzaGerekli" defaultChecked={m?.imzaGerekli ?? true} /> Ekranda imza gerekli</label>
        <label className="flex items-center gap-2"><input type="checkbox" name="hukukOnayi" checked={onay} onChange={(e) => setOnay(e.target.checked)} /> Hukukçu kontrolünden geçti</label>
      </div>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Metni kaydet"}</Buton></FormAlt>
    </form>
  );
}

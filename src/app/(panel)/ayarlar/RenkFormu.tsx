"use client";
import { startTransition, useActionState, useState } from "react";
import { Buton, Etiket, HataKutusu } from "@/components/ui";
import { HAZIR_RENKLER, okunurRenk, temaDegiskenleri, VARSAYILAN_RENK } from "@/lib/tema";
import type { AyarDurum } from "./eylem";

/** Programın rengi: seçilen renk önce örnekte görünür, Kaydet'e basınca herkeste değişir */
export function RenkFormu({ eylem, kayitli }: { eylem: (d: AyarDurum, f: FormData) => Promise<AyarDurum>; kayitli: string }) {
  const [renk, setRenk] = useState(kayitli);
  const [d, gonder, bekliyor] = useActionState(eylem, undefined);
  const kaydet = () => { const f = new FormData(); f.set("renk", renk); startTransition(() => gonder(f)); };
  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600">Düğmelerin, seçili menünün ve vurguların rengi. Bütün kullanıcılarda değişir; hata ve borç uyarıları her zaman kırmızı yazılır. Yazdırılan belgeler etkilenmez.</p>
      <div role="group" aria-label="Renkler" className="flex flex-wrap gap-2">
        {HAZIR_RENKLER.map((x) => (
          <button key={x.renk} type="button" aria-pressed={renk === x.renk} onClick={() => setRenk(x.renk)} className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${renk === x.renk ? "border-zinc-900 ring-1 ring-zinc-900" : "border-zinc-300 hover:border-zinc-500"}`}>
            <span aria-hidden className="h-4 w-4 rounded-full" style={{ background: x.renk }} />{x.ad}
          </button>
        ))}
        <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${HAZIR_RENKLER.some((x) => x.renk === renk) ? "border-zinc-300 hover:border-zinc-500" : "border-zinc-900 ring-1 ring-zinc-900"}`}>
          <input type="color" value={renk} onChange={(e) => setRenk(e.target.value.toLowerCase())} className="h-5 w-6 cursor-pointer border-0 bg-transparent p-0" />Başka renk
        </label>
      </div>
      <div aria-label="Örnek" className="overflow-hidden rounded-lg border border-zinc-200" style={temaDegiskenleri(renk)}>
        <div aria-hidden className="flex items-center gap-1 border-b-2 border-marka bg-zinc-950 px-3 py-2 text-sm text-zinc-300">
          <span className="rounded-md bg-marka px-2.5 py-1 text-white">Satış</span><span className="px-2.5 py-1">Servis</span><span className="px-2.5 py-1">Stok</span>
        </div>
        <div aria-hidden className="flex flex-wrap items-center gap-3 bg-white p-3 text-sm">
          <span className="rounded-md bg-marka px-3.5 py-2 font-medium text-white">Kaydet</span>
          <Etiket renk="yesil">Faturalandı</Etiket><Etiket renk="kirmizi">Gecikti</Etiket>
          <span className="font-medium text-red-700">Borç ₺1.250,00</span>
        </div>
      </div>
      {okunurRenk(renk) !== renk && <p className="text-xs text-zinc-600">Bu renk açık olduğu için üstündeki beyaz yazı okunsun diye biraz koyulaştırılır.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Buton type="button" onClick={kaydet} disabled={bekliyor || renk === kayitli}>{bekliyor ? "Kaydediliyor..." : "Rengi kaydet"}</Buton>
        {renk !== VARSAYILAN_RENK && <button type="button" onClick={() => setRenk(VARSAYILAN_RENK)} className="text-sm text-zinc-600 hover:underline">Varsayılana dön</button>}
        {d?.tamam && renk === kayitli && <span role="status" className="text-xs text-green-700">{d.tamam}</span>}
      </div>
      <HataKutusu mesaj={d?.hata} />
    </div>
  );
}

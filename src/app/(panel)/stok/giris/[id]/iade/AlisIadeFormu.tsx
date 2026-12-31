"use client";
import { useState } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Hucre, Kart, Tablo } from "@/components/ui";
import { miktar, tl } from "@/lib/bicim";
import { girisToplam } from "@/lib/dogrulama/stokGiris";
import { DepoAlani } from "@/components/DepoAlani";
import type { DepoSecimi } from "@/lib/depo";
import { depodaki } from "@/lib/depoHesap";
import { sayi } from "@/lib/normalize";
import type { IadeDurum } from "../../../alis-iade/eylem";

type Satir = { id: number; kod: string; ad: string; birim: string; hizmet: boolean; stok: number; depolar?: Record<number, number>; faturada: number; fiyat: number; kdv: number; stoktanSinir: number; alinmayanSinir: number; alinmayan: number };
const yaz = (n: number) => (n ? n.toLocaleString("tr-TR", { maximumFractionDigits: 3, useGrouping: false }) : "");

export function AlisIadeFormu({ eylem, satirlar, bugun, depolar }: { depolar: DepoSecimi | null; eylem: (d: IadeDurum, f: FormData) => Promise<IadeDurum>; satirlar: Satir[]; bugun: string }) {
  const [durum, gonder, bekliyor] = useFormEylemi(eylem);
  const [v, setV] = useState(satirlar.map((x) => ({ stoktan: "", alinmayan: yaz(x.alinmayan) })));
  const [depoId, setDepoId] = useState(depolar?.secili);
  const guncelle = (i: number, d: Partial<(typeof v)[number]>) => setV((l) => l.map((x, j) => (j === i ? { ...x, ...d } : x)));
  const t = girisToplam(satirlar.map((x, i) => ({ miktar: (sayi(v[i].stoktan) ?? 0) + (sayi(v[i].alinmayan) ?? 0), birimFiyat: x.fiyat, kdvOrani: x.kdv })));
  const kutu = (i: number, ad: "stoktan" | "alinmayan", sinir: number, etiket: string) => (
    <span className="flex items-center justify-end gap-2">
      <input name={ad} value={v[i][ad]} onChange={(e) => guncelle(i, { [ad]: e.target.value })} readOnly={sinir <= 0} inputMode="decimal" aria-label={`${satirlar[i].ad} ${etiket}`} className={`w-20 rounded border border-zinc-300 px-2 py-1 text-right text-sm tabular-nums ${sinir <= 0 ? "bg-zinc-100" : "bg-white"}`} />
      <button type="button" disabled={sinir <= 0} onClick={() => guncelle(i, { [ad]: yaz(sinir) })} className="w-14 text-left text-xs text-zinc-500 hover:underline disabled:no-underline">/ {miktar(sinir)}</button>
    </span>
  );
  return (
    <form onSubmit={sifirlamadan(gonder)} className="min-w-0 space-y-4">
      <HataKutusu mesaj={durum?.genel} />
      <DepoAlani secim={depolar} etiket="Malın çıkacağı depo" className="max-w-60" deger={depoId} onDegis={setDepoId} />
      <Tablo basliklar={["Ürün", "Faturada", "Stoktan geri gönderilen", "Hiç alınmayan (eksik, hasarlı)", "Birim fiyat", "Tutar"]} sagaYasli={["Faturada", "Birim fiyat", "Tutar"]}>
        {satirlar.map((x, i) => (
          <tr key={x.id}>
            <Hucre className="max-w-72"><input type="hidden" name="kalemId" value={x.id} /><span className="block truncate">{x.ad}</span><span className="text-xs text-zinc-500">{x.hizmet ? "Hizmet" : `${x.kod} · ${depolar ? "depoda" : "stokta"} ${miktar(depodaki({ miktar: x.stok, depolar: x.depolar }, depoId))} ${x.birim}`}</span></Hucre>
            <Hucre className="text-right tabular-nums">{miktar(x.faturada)}</Hucre>
            <Hucre>{kutu(i, "stoktan", x.stoktanSinir, "stoktan")}</Hucre>
            <Hucre>{kutu(i, "alinmayan", x.alinmayanSinir, "alınmayan")}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(x.fiyat)}</Hucre>
            <Hucre className="text-right tabular-nums">{t.satirlar[i].tutar ? tl(t.satirlar[i].tutar) : "-"}</Hucre>
          </tr>
        ))}
      </Tablo>
      <Kart>
        <div className="grid gap-4 md:grid-cols-4">
          <Alan etiket="Neden" className="md:col-span-2"><Girdi name="neden" required placeholder="Eksik geldi, hasarlı, yanlış ürün" /></Alan>
          <Alan etiket="Tarih"><Girdi type="date" name="tarih" defaultValue={bugun} max={bugun} /></Alan>
          <Alan etiket="İade faturası no (varsa)"><Girdi name="faturaNo" className="uppercase" /></Alan>
        </div>
        <p className="mt-3 text-sm">KDV hariç {tl(t.araToplam)} · KDV {tl(t.kdvToplam)} · <b>Tedarikçiye borcumuzdan düşecek {tl(t.genelToplam)}</b></p>
        <p className="mt-1 text-xs text-zinc-500">Yalnızca stoktan geri gönderilen miktar stoktan düşer. Bu kayıt e-fatura göndermez; iade faturasını ayrıca kesin.</p>
      </Kart>
      <FormAlt><Buton disabled={bekliyor || t.genelToplam <= 0}>{bekliyor ? "Kaydediliyor..." : "İadeyi kaydet"}</Buton></FormAlt>
    </form>
  );
}

"use client";
import { useState } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Hucre, Kart, Tablo } from "@/components/ui";
import { aracVergiToplami } from "@/lib/aracAlisIadeHesap";
import { tl, yuzde } from "@/lib/bicim";
import { sayi } from "@/lib/normalize";
import { aracIadeKaydet } from "../eylem";

type Satir = { id: number; sase: string; model: string | null; konsinye: boolean; tutar: number | null; kdvOrani: number; otvOrani: number; engel: string | null };

export function AracIadeFormu({ araclar, secili, bugun }: { araclar: Satir[]; secili: number[]; bugun: string }) {
  const [durum, gonder, bekliyor] = useFormEylemi(aracIadeKaydet);
  const [secim, setSecim] = useState(secili);
  const [yazilan, setYazilan] = useState("");
  const elle = araclar.some((x) => x.tutar === null && !x.konsinye);
  const l = araclar.filter((x) => secim.includes(x.id)).map((x) => ({ ...x, tutar: x.tutar ?? (x.konsinye ? 0 : Math.max(sayi(yazilan) ?? 0, 0)) }));
  const t = aracVergiToplami(l);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="min-w-0 space-y-4">
      <HataKutusu mesaj={durum?.genel} />
      <Tablo basliklar={["", "Şase", "Marka / model", "KDV / ÖTV", "Alış tutarı (vergiler dahil)"]} sagaYasli={["Alış tutarı (vergiler dahil)"]}>
        {araclar.map((x) => (
          <tr key={x.id} className={x.engel ? "text-zinc-400" : ""}>
            <Hucre><input type="checkbox" name="aracId" value={x.id} disabled={!!x.engel} checked={secim.includes(x.id)} onChange={(e) => setSecim((s) => (e.target.checked ? [...s, x.id] : s.filter((y) => y !== x.id)))} aria-label={x.sase} /></Hucre>
            <Hucre><span className="font-mono text-xs">{x.sase}</span>{x.engel && <span className="block text-xs text-red-700">İade edilemez: {x.engel}</span>}</Hucre>
            <Hucre className="max-w-64 truncate" baslik={x.model ?? undefined}>{x.model ?? "-"}</Hucre>
            <Hucre>{yuzde(x.kdvOrani)} / {yuzde(x.otvOrani)}</Hucre>
            <Hucre className="text-right tabular-nums">{x.tutar !== null ? tl(x.tutar) : x.konsinye ? "Konsinye, borç yok" : "Yazılmamış"}</Hucre>
          </tr>
        ))}
      </Tablo>
      <Kart>
        <div className="grid gap-4 md:grid-cols-4">
          <Alan etiket="Neden" className="md:col-span-2"><Girdi name="neden" required placeholder="Hasarlı geldi, yanlış model" /></Alan>
          <Alan etiket="Tarih"><Girdi type="date" name="tarih" defaultValue={bugun} max={bugun} /></Alan>
          <Alan etiket="İade faturası no (varsa)"><Girdi name="faturaNo" className="uppercase" /></Alan>
          {elle && <Alan etiket="İade tutarı (vergiler dahil ₺)"><Girdi name="tutar" inputMode="decimal" required value={yazilan} onChange={(e) => setYazilan(e.target.value)} /></Alan>}
          {elle && <p className="self-end text-xs text-zinc-500 md:col-span-3">Bu aracın alışı programda tedarikçi borcuna yazılmamış (açılış stoğu ya da eski kayıt). Alış faturasındaki vergiler dahil tutarı yazın.</p>}
        </div>
        <p className="mt-3 text-sm">Vergisiz {tl(t.matrah)}{t.otv > 0 && ` · ÖTV ${tl(t.otv)}`} · KDV {tl(t.kdv)} · <b>Tedarikçiye borcumuzdan düşecek {tl(t.toplam)}</b></p>
        <p className="mt-1 text-xs text-zinc-500">Araç stoktan çıkar, kartı ve geçmişi kalır. Bu kayıt e-fatura göndermez; iade faturasını ayrıca kesip numarasını yazın.</p>
      </Kart>
      <FormAlt><Buton disabled={bekliyor || !l.length}>{bekliyor ? "Kaydediliyor..." : "İadeyi kaydet"}</Buton></FormAlt>
    </form>
  );
}

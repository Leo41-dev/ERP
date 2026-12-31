"use client";
import { CariSecici, type CariBulunan } from "@/components/CariSecici";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { VadeAlani } from "@/components/VadeAlani";
import { Alan, Buton, Girdi, HataKutusu, Hucre, Secim, Tablo } from "@/components/ui";
import { yuzde } from "@/lib/bicim";
import { secenekli } from "@/lib/vergi";
import { aracAlisDuzeltKaydet, girisDuzeltKaydet } from "./duzeltEylem";

type Belge = { id: number; iz: string; tedarikci: CariBulunan | null; faturaNo: string | null; tarih: string; vade: string };
export type AlisKaydi = Belge &
  ({ tur: "urun"; not: string | null; satirlar: { id: number; ad: string; miktar: string; fiyat: string; kdv: string }[] } | { tur: "arac"; satirlar: { id: number; sase: string; tutar: string; maliyet: string }[] });

/** kilit: miktar, fiyat ve tedarikçinin değişmeme nedeni (mal kabulden gelen ya da dövizle işlenmiş fatura) */
export function AlisDuzeltFormu({ x, kdvOranlari, bugun, kilit }: { x: AlisKaydi; kdvOranlari: string[]; bugun: string; kilit: string | null }) {
  const [d, gonder, bekliyor] = useFormEylemi((x.tur === "urun" ? girisDuzeltKaydet : aracAlisDuzeltKaydet).bind(null, x.id));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <input type="hidden" name="iz" value={x.iz} />
      {kilit && <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{kilit}</p>}
      <div className="grid gap-3 md:grid-cols-3">
        {kilit
          ? <Alan etiket="Tedarikçi"><input type="hidden" name="cariId" value={x.tedarikci?.id ?? ""} /><Girdi value={x.tedarikci?.unvan ?? "-"} readOnly className="bg-zinc-50" /></Alan>
          : <CariSecici etiket="Tedarikçi" ilk={x.tedarikci} />}
        <Alan etiket="Fatura / irsaliye no"><Girdi name="faturaNo" defaultValue={x.faturaNo ?? ""} className="uppercase" /></Alan>
        <Alan etiket="Tarih"><Girdi type="date" name="tarih" defaultValue={x.tarih} max={bugun} required /></Alan>
        <VadeAlani tarih="" ilk={x.vade} />
        {x.tur === "urun" && <Alan etiket="Not" className="md:col-span-2"><Girdi name="not" defaultValue={x.not ?? ""} /></Alan>}
      </div>
      {!kilit && x.tur === "urun" && (
        <Tablo basliklar={["Ürün", "Miktar", "Birim fiyat (KDV hariç)", "KDV"]}>
          {x.satirlar.map((s) => (
            <tr key={s.id}>
              <Hucre className="max-w-64 truncate" baslik={s.ad}><input type="hidden" name="kalemId" value={s.id} />{s.ad}</Hucre>
              <Hucre><Girdi name="miktar" inputMode="decimal" defaultValue={s.miktar} className="!w-24" aria-label={`${s.ad} miktar`} required /></Hucre>
              <Hucre><Girdi name="fiyat" inputMode="decimal" defaultValue={s.fiyat} className="!w-32" aria-label={`${s.ad} birim fiyat`} required /></Hucre>
              <Hucre><Secim name="kdv" defaultValue={s.kdv} className="!w-24" aria-label={`${s.ad} KDV`}>{secenekli(kdvOranlari, s.kdv).map((o) => <option key={o} value={o}>{yuzde(Number(o))}</option>)}</Secim></Hucre>
            </tr>
          ))}
        </Tablo>
      )}
      {!kilit && x.tur === "arac" && (
        <Tablo basliklar={["Şase", "Tutar (vergiler dahil)", "Alış maliyeti (vergisiz)"]}>
          {x.satirlar.map((s) => (
            <tr key={s.id}>
              <Hucre className="font-mono text-xs"><input type="hidden" name="kalemId" value={s.id} />{s.sase}</Hucre>
              <Hucre><Girdi name="tutar" inputMode="decimal" defaultValue={s.tutar} className="!w-40" aria-label={`${s.sase} tutar`} required /></Hucre>
              <Hucre><Girdi name="maliyet" inputMode="decimal" defaultValue={s.maliyet} className="!w-40" aria-label={`${s.sase} maliyet`} /></Hucre>
            </tr>
          ))}
        </Tablo>
      )}
      {!kilit && <p className="text-xs text-zinc-500">
        {x.tur === "urun" ? "Stok, ortalama maliyet ve tedarikçiye borcunuz birlikte değişir. Satılmış malın kârı satıldığı günkü maliyetle kalır. Ürünün kendisi yanlışsa ya da satır eksikse faturayı iptal edip yeniden girin." : "Tedarikçiye borcunuz, araç kartındaki tedarikçi ve fatura numarası birlikte değişir. Maliyet, araç kârının hesabında kullanılır."}
      </p>}
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Düzeltmeyi kaydet"}</Buton></FormAlt>
    </form>
  );
}

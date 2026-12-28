"use client";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu } from "@/components/ui";
import { limitKaydet } from "../eylem";

/** Müşteri kartında bakiyenin altındaki limit satırından açılır */
export function RiskLimiti({ cariId, limit }: { cariId: number; limit: number | null }) {
  return (
    <AcilirPencere tur="yazi" dugme={limit === null ? "Limit koy" : "Değiştir"} dugmeSinif="text-xs text-zinc-600 hover:underline" baslik="Risk limiti" genislik="dar">
      <Form cariId={cariId} limit={limit} />
    </AcilirPencere>
  );
}

function Form({ cariId, limit }: { cariId: number; limit: number | null }) {
  const [d, gonder, bekliyor] = useFormEylemi(limitKaydet.bind(null, cariId));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.genel} />
      <Alan etiket="En çok açık hesap (₺)" hata={d?.hatalar?.limit}><Girdi name="limit" inputMode="decimal" defaultValue={limit === null ? "" : limit.toLocaleString("tr-TR", { useGrouping: false })} placeholder="sınır yok" /></Alan>
      <p className="text-xs text-zinc-500">Müşterinin borcu ile bekleyen senet ve çekleri bu tutarı aşacaksa satış onaysız kaydedilmez. Peşin satışı etkilemez. Boş bırakırsanız sınır olmaz, 0 yazarsanız açık hesap verilmez.</p>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Kaydet"}</Buton></FormAlt>
    </form>
  );
}

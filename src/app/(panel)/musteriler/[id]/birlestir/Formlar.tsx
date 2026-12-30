"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CariSecici } from "@/components/CariSecici";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Buton, HataKutusu } from "@/components/ui";
import { kartBirlestir } from "./eylem";

/** Seçilen kartla önizleme açılır; arama kutusuna yazmak formu değiştirmiş sayılmaz */
export function KartSec({ id }: { id: number }) {
  const router = useRouter();
  const [hata, setHata] = useState("");
  return (
    <div role="search" onInput={(e) => e.stopPropagation()}>
      <CariSecici etiket="Bu müşterinin öbür kartı" odakla hata={hata} onSec={(c) => { if (c?.id === id) setHata("Aynı kartı seçtiniz, öbür kartı seçin."); else if (c) router.replace(`/musteriler/${id}/birlestir?diger=${c.id}`); else setHata(""); }} />
    </div>
  );
}

export function BirlestirFormu({ acik, kaynakId, hedefId, imza }: { acik: boolean; kaynakId: number; hedefId: number; imza: string }) {
  const [durum, gonder, bekliyor] = useFormEylemi(kartBirlestir.bind(null, kaynakId, hedefId));
  const [onay, setOnay] = useState(false);
  if (!acik) return null;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="mt-4 space-y-4">
      <input type="hidden" name="imza" value={imza} />
      <HataKutusu mesaj={durum?.genel} />
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="onay" value="1" checked={onay} onChange={(e) => setOnay(e.target.checked)} className="mt-0.5 h-4 w-4 accent-marka" />
        <span>İki kartın aynı müşteriye ait olduğunu kontrol ettim.</span>
      </label>
      <FormAlt><Buton disabled={bekliyor || !onay}>{bekliyor ? "Birleştiriliyor..." : "Kartları birleştir"}</Buton></FormAlt>
    </form>
  );
}

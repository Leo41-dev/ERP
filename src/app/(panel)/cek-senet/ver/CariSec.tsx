"use client";
import { useRouter } from "next/navigation";
import { CariSecici } from "@/components/CariSecici";

/** Tedarikçi seçilince aynı pencerede ödeme formu açılır */
export function CariSec({ kaynak }: { kaynak: string }) {
  const router = useRouter();
  return (
    <div onInput={(e) => e.stopPropagation()}>
      <CariSecici etiket="Kime verilecek" odakla onSec={(c) => c && router.replace(`/cek-senet/ver?kaynak=${kaynak}&cari=${c.id}`, { scroll: false })} />
    </div>
  );
}

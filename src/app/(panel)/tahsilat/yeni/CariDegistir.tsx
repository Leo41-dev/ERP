"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { CariSecici } from "@/components/CariSecici";

/** Müşteri seçilince aynı ekranda (pencerede) o müşterinin tahsilat formu açılır */
export function CariDegistir({ odakla }: { odakla?: boolean }) {
  const router = useRouter();
  const [bekliyor, basla] = useTransition();
  return (
    <div onInput={(e) => e.stopPropagation()}>
      <CariSecici etiket="Müşteri" odakla={odakla} onSec={(c) => c && basla(() => router.replace(`/tahsilat/yeni?cari=${c.id}`, { scroll: false }))} />
      {bekliyor && <p className="mt-1 text-xs text-zinc-500">Yükleniyor...</p>}
    </div>
  );
}

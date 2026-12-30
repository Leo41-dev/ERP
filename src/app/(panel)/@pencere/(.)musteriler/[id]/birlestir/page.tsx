import { Suspense } from "react";
import { RotaPenceresi } from "@/components/Pencere";
import Sayfa from "@/app/(panel)/musteriler/[id]/birlestir/page";

// pencereli() yerine: seçilen kart değişince içerik yeni sınırla kurulur, yoksa geçiş ara sıra yarıda kalıp önizleme açılmıyor
export default async function KartBirlestirPenceresi(p: { params: Promise<{ id: string }>; searchParams: Promise<{ diger?: string }> }) {
  const { diger } = await p.searchParams;
  return (
    <RotaPenceresi genislik="islem">
      <Suspense key={diger ?? ""} fallback={<p className="py-16 text-center text-sm text-zinc-500">Yükleniyor...</p>}><Sayfa {...p} /></Suspense>
    </RotaPenceresi>
  );
}

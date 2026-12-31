import { Etiket } from "@/components/ui";

export function KabulEtiketi({ durum, faturaBekliyor, bedelsiz }: { durum: "SAYILIYOR" | "TAMAMLANDI" | "IPTAL"; faturaBekliyor: boolean; bedelsiz: boolean }) {
  if (durum === "SAYILIYOR") return <Etiket renk="mavi">Sayılıyor</Etiket>;
  if (durum === "IPTAL") return <Etiket renk="kirmizi">İptal</Etiket>;
  if (faturaBekliyor) return <Etiket renk="sari">Stokta, fatura bekliyor</Etiket>;
  return <Etiket renk="yesil">{bedelsiz ? "Tamamlandı, bedelsiz" : "Tamamlandı"}</Etiket>;
}

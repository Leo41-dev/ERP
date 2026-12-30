import type { OdemeOnay } from "@prisma/client";

/** Muhasebe onayının adları ve saf kuralları (istemcide de kullanılır). Kayıtları okuyan ve yazan taraf: lib/odemeOnay.ts */
export const ONAY_AD: Record<OdemeOnay, { ad: string; renk: "sari" | "kirmizi" | "yesil" }> = {
  BEKLIYOR: { ad: "Onay bekliyor", renk: "sari" },
  SORU: { ad: "Muhasebe sordu", renk: "kirmizi" },
  ONAYLANDI: { ad: "Onaylandı", renk: "yesil" },
};

export const ONAY_KAPSAMLARI = {
  HEPSI: "Alınan bütün ödemeler onaya düşsün",
  YETKISIZ: "Yalnız onay yetkisi olmayanların aldığı ödemeler",
  KAPALI: "Onay istenmesin",
} as const;
export type OnayKapsami = keyof typeof ONAY_KAPSAMLARI;
export const kapsamOku = (v: string | null | undefined): OnayKapsami => (v && v in ONAY_KAPSAMLARI ? (v as OnayKapsami) : "HEPSI");

export const onayGerekir = (kapsam: OnayKapsami, onaylayabilir: boolean) => kapsam === "HEPSI" || (kapsam === "YETKISIZ" && !onaylayabilir);

type Onaylanan = { onay: OdemeOnay | null; tutar: unknown; tanimId: number; hesapId: number | null; cariId: number; tarih: Date };
/** Onaylayanın ekranda gördüğü hal. Sonradan tutar, yöntem, hesap değişir ya da not yazılırsa iz de değişir; görülmeyen bilgi onaylanmaz. */
export const onayIzi = (t: Onaylanan, notlar: { id: number }[]) => [t.onay ?? "-", Number(t.tutar).toFixed(2), t.tanimId, t.hesapId ?? 0, t.cariId, t.tarih.getTime(), Math.max(0, ...notlar.map((n) => n.id))].join("_");

export const NOT_SINIRI = 500;
export const notOku = (v: unknown) => String(v ?? "").trim().slice(0, NOT_SINIRI);

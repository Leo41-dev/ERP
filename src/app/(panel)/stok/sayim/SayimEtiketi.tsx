import { Etiket } from "@/components/ui";

const DURUM = { ACIK: ["Açık", "sari"], KAPALI: ["Kapandı", "gri"], IPTAL: ["İptal", "kirmizi"] } as const;
export const SayimEtiketi = ({ durum }: { durum: keyof typeof DURUM }) => <Etiket renk={DURUM[durum][1]}>{DURUM[durum][0]}</Etiket>;

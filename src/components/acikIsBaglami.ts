"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { AcikIsler } from "@/lib/acikIsler";

export const AcikIslerBaglami = createContext<AcikIsler<ReactNode> | null>(null);
/** Panel düzenindeki açık işler; yalnız panel içindeki bileşenlerde kullanılır */
export const useAcikIsler = () => useContext(AcikIslerBaglami)!;

/** İçinde bulunulan işin (pencere ya da korunan tam sayfa) numarası */
export const IsBaglami = createContext<number | null>(null);
/** İşlem bittiği halde ekranda kalan formlar çağırır; iş artık yarım sayılmaz */
export function useIsKaydedildi() {
  const depo = useContext(AcikIslerBaglami), id = useContext(IsBaglami);
  return useMemo(() => () => { if (depo && id !== null) depo.kaydedildi(id); }, [depo, id]);
}

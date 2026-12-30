"use client";
import { useState } from "react";
import { vadeOner } from "@/lib/alisVade";
import { Alan, Girdi } from "./ui";

/**
 * Alış faturasının ödeme vadesi. Elle değiştirilene kadar tedarikçi kartındaki süreyi (gun) ya da belgede yazan vadeyi izler.
 * degisti: form dışında tutulan alanlar için (birden çok fatura)
 */
export function VadeAlani({ name = "vade", tarih, gun, belgede, ilk, hata, className, degisti }: { name?: string; tarih: string; gun?: number | null; belgede?: string; ilk?: string; hata?: string; className?: string; degisti?: (v: string) => void }) {
  const [elle, setElle] = useState<string | null>(ilk ?? null);
  const oneri = belgede || vadeOner(tarih, gun);
  return (
    <Alan etiket="Ödeme vadesi (isteğe bağlı)" hata={hata} className={className}>
      <Girdi type="date" name={name} min={tarih || undefined} value={elle ?? oneri} onChange={(e) => { setElle(e.target.value); degisti?.(e.target.value); }} title={elle === null && oneri ? (belgede ? "Faturada yazan vade" : `Tedarikçi kartındaki süre: ${gun} gün`) : undefined} />
    </Alan>
  );
}

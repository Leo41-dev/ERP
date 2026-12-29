"use client";
import type { ReactNode } from "react";
import { sifirlamadan } from "@/components/form";
import { AcilirPencere, FormAlt, useFormEylemi } from "@/components/Pencere";
import { Buton, HataKutusu } from "@/components/ui";
import type { AyarDurum } from "./eylem";
import { tanimDuzelt, type TanimTablo } from "./tanimEylem";

/** Tanım satırındaki Düzelt düğmesi ve penceresi. children: alanlar, iz: kayitIzi */
export function TanimDuzelt({ tablo, id, iz, ad, not, children }: { tablo: TanimTablo; id: number; iz: string; ad: string; not?: string; children: ReactNode }) {
  return (
    <AcilirPencere dugme="Düzelt" tur="yazi" dugmeSinif="text-xs text-zinc-700 underline-offset-2 hover:underline" genislik="dar" baslik={`${ad} düzelt`}>
      <Form tablo={tablo} id={id} iz={iz} not={not}>{children}</Form>
    </AcilirPencere>
  );
}

function Form({ tablo, id, iz, not, children }: { tablo: TanimTablo; id: number; iz: string; not?: string; children: ReactNode }) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<AyarDurum>>(tanimDuzelt.bind(null, tablo, id));
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.hata} />
      <input type="hidden" name="iz" value={iz} />
      {children}
      <p className="text-xs text-zinc-500">{not ?? "Bu tanımın kullanıldığı bütün kayıtlarda yeni ad görünür."}</p>
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

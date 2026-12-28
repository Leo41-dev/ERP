"use client";
import { ImzaAlani } from "@/components/ImzaAlani";
import { Alan, Girdi } from "@/components/ui";

/** Servis fişinin ekranda imzalanması: müşteri imzaladığı metni görür. ad verilirse imzalayanın adı da sorulur. */
export function ServisImzasi({ metin, ad, etiket, hatalar }: { metin: string; ad?: string; etiket: string; hatalar: Partial<Record<string, string>> }) {
  return (
    <div className="space-y-3">
      <div tabIndex={0} className="max-h-28 overflow-y-auto whitespace-pre-line rounded-md bg-zinc-50 p-3 text-xs leading-relaxed text-zinc-700">{metin}</div>
      {ad !== undefined && <Alan etiket="İmzalayanın adı soyadı" hata={hatalar.imzalayan} className="max-w-xl"><Girdi name="imzalayan" defaultValue={ad} placeholder="Boşsa müşterinin adı yazılır" className="uppercase placeholder:normal-case" /></Alan>}
      <ImzaAlani ad="imza" etiket={etiket} />
      {hatalar.imza && <p role="alert" className="text-xs text-red-600">{hatalar.imza}</p>}
    </div>
  );
}

import Link from "next/link";
import type { BenzerCari } from "@/lib/cariAra";
import { cariYeri, type CariBulunan } from "./CariSecici";

/**
 * Yeni müşteri kartı açılmadan önce, aynı telefon ya da adla kayıtlı olanlar. onSec verilirse kart doğrudan seçilir, yoksa
 * kartına bağlantı verilir. Gizli "yeniKart" alanı, formun yeniden gönderilmesini "farklı kişi" onayı yapar.
 */
export function BenzerMusteriler({ b, onSec }: { b: BenzerCari; onSec?: (c: CariBulunan) => void }) {
  return (
    <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      <input type="hidden" name="yeniKart" value={b.onay} />
      <p className="font-medium">{b.neden === "TELEFON" ? "Bu telefonla kayıtlı müşteri var." : "Aynı adla kayıtlı müşteri var."} Aynı kişiyse yeni kart açmayın, kayıtlı kartını kullanın.</p>
      <ul className="mt-2 space-y-1.5">
        {b.liste.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span><span className="font-medium">{c.unvan}</span> <span className="text-xs">{cariYeri(c) || "telefonu yazılmamış"}</span></span>
            {onSec
              ? <button type="button" onClick={() => onSec(c)} className="rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-medium hover:bg-amber-100">Bu müşteri, kartını kullan</button>
              : <Link href={`/musteriler/${c.id}`} className="text-xs font-medium underline">Kartını aç</Link>}
          </li>
        ))}
      </ul>
    </div>
  );
}

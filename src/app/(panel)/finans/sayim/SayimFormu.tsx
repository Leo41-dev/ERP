"use client";
import type { ParaBirimi } from "@prisma/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sifirlamadan } from "@/components/form";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { Alan, Buton, Girdi, HataKutusu, Kart, Secim } from "@/components/ui";
import { paraYaz } from "@/lib/bicim";
import { KUPURLER, kupurToplami } from "@/lib/kasaSayimHesap";
import { para, sayi } from "@/lib/normalize";
import { kasaSay } from "./eylem";

export function KasaSecimi({ kasalar, secili }: { kasalar: { id: number; ad: string }[]; secili: number }) {
  const router = useRouter();
  return <Secim aria-label="Kasa" className="!w-56" value={secili} onChange={(e) => router.replace(`/finans/sayim?hesap=${e.target.value}`)}>{kasalar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim>;
}

export function SayimFormu({ hesapId, birim, beklenen }: { hesapId: number; birim: ParaBirimi; beklenen: number }) {
  const [d, gonder, bekliyor] = useFormEylemi(kasaSay.bind(null, hesapId));
  const [adet, setAdet] = useState<Record<string, string>>({});
  const [elle, setElle] = useState("");
  const kupurlu = Object.values(adet).some((x) => x.trim());
  const sayilan = kupurlu ? kupurToplami(adet) : elle.trim() ? sayi(elle) : null;
  const fark = sayilan === null ? null : para(sayilan - beklenen);
  return (
    <Kart>
      <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
        <HataKutusu mesaj={d?.genel} />
        <input type="hidden" name="beklenen" value={beklenen.toFixed(2)} />
        {birim === "TRY" && (
          <div>
            <p className="mb-2 text-sm text-zinc-600">Banknotların kaç tane olduğunu yazın ya da toplamı doğrudan girin.</p>
            <div className="grid grid-cols-3 gap-3 md:grid-cols-7">
              {KUPURLER.map((x) => <Alan key={x} etiket={x === 1 ? "Bozuk para (₺)" : `₺${x} (adet)`}><Girdi name={`k_${x}`} inputMode={x === 1 ? "decimal" : "numeric"} value={adet[x] ?? ""} onChange={(e) => setAdet((a) => ({ ...a, [x]: e.target.value }))} /></Alan>)}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-end gap-4">
          <Alan etiket="Kasada sayılan toplam" hata={d?.hatalar?.sayilan} className="w-56"><Girdi name="sayilan" inputMode="decimal" value={kupurlu ? (sayilan === null ? "" : String(sayilan).replace(".", ",")) : elle} readOnly={kupurlu} onChange={(e) => setElle(e.target.value)} /></Alan>
          {fark !== null && <p role="status" className={`pb-2 text-lg font-semibold ${fark < 0 ? "text-red-700" : fark > 0 ? "text-amber-700" : "text-green-700"}`}>{fark ? `${paraYaz(Math.abs(fark), birim)} ${fark > 0 ? "fazla" : "eksik"}` : "Fark yok"}</p>}
        </div>
        <Alan etiket="Not (isteğe bağlı)"><Girdi name="aciklama" placeholder="Ör. para üstü yanlış verilmiş" /></Alan>
        {!!fark && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isle" defaultChecked /> Farkı kasaya işle ({fark > 0 ? "kasa sayım fazlası" : "kasa sayım eksiği"}); programdaki tutar sayılana eşitlenir</label>}
        <FormAlt><Buton disabled={bekliyor || sayilan === null}>{bekliyor ? "Kaydediliyor..." : "Sayımı kaydet"}</Buton></FormAlt>
      </form>
    </Kart>
  );
}

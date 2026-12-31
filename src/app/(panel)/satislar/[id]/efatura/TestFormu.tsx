"use client";
import { useActionState } from "react";
import { Buton, HataKutusu } from "@/components/ui";
import type { TestSonucu } from "./eylem";

export function TestFormu({ satisId, eylem }: { satisId: number; eylem: () => Promise<TestSonucu> }) {
  const [d, gonder, bekliyor] = useActionState<TestSonucu>(eylem, undefined);
  return (
    <form action={gonder} className="space-y-3">
      <p className="text-sm text-zinc-600">Belge Uyumsoft&apos;un test sunucusuna gider, gerçek fatura oluşmaz. Tutarlar bu satıştan alınır; müşteri, firma ve şase bilgileri yerine uydurma bilgiler gönderilir.</p>
      <Buton disabled={bekliyor}>{bekliyor ? "Gönderiliyor…" : "Test faturası gönder"}</Buton>
      <HataKutusu mesaj={d?.hata} />
      {d?.denetim && <ul className="list-disc pl-5 text-sm text-red-700">{d.denetim.map((x) => <li key={x}>{x}</li>)}</ul>}
      {d?.uuid && (
        <p className="text-sm text-green-700">
          GİB denetiminden geçti ve test sunucusuna gönderildi: {d.belgeNo} · <a href={`/satislar/${satisId}/efatura/pdf?uuid=${d.uuid}`} target="_blank" className="underline">Fatura görüntüsü (PDF)</a>
        </p>
      )}
    </form>
  );
}

"use client";
import { useActionState } from "react";
import { Buton } from "@/components/ui";
import { topluFisIsle } from "./eylem";
import { TOPLU_FIS_FORMU } from "./topluFisFormu";

/** Listede işaretlenen satışları fişli yapar; kutular bu forma form özelliğiyle bağlıdır */
export function TopluFis({ uygun }: { uygun: number }) {
  const [d, gonder, bekliyor] = useActionState(topluFisIsle, undefined);
  const kutular = () => [...document.querySelectorAll<HTMLInputElement>(`input[form=${TOPLU_FIS_FORMU}][name=satis]`)];
  return (
    <form id={TOPLU_FIS_FORMU} action={gonder} className="mb-3 space-y-2 rounded-md border border-zinc-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-zinc-600">Kartı KDV&apos;li çekilmiş eski satışları işaretleyin; listeden çıkarlar, kayıtları ve KDV&apos;leri raporlarda kalır.</span>
        {uygun > 0 && <Buton type="button" tur="ikincil" onClick={() => { const l = kutular(); const hepsi = l.every((x) => x.checked); l.forEach((x) => { x.checked = !hepsi; }); }}>Hepsini seç / bırak</Buton>}
        <Buton disabled={bekliyor || !uygun} onClick={(e) => {
          const n = kutular().filter((x) => x.checked).length;
          if (n && !confirm(`${n} satışa KDV'li fiş verildiği işaretlensin mi? Bu satışlara fatura kesilmez.`)) e.preventDefault();
        }}>{bekliyor ? "İşleniyor..." : "Seçilenlerin fişi verildi"}</Buton>
      </div>
      {!uygun && <p className="text-xs text-zinc-500">Bu listede fişle kapatılabilecek satış yok; araçlı, VKN&apos;li, sınırı aşan ya da tamamı kartla ödenmemiş satışlara fatura kesilir.</p>}
      {d && <p className={`whitespace-pre-line text-xs ${d.genel ? "text-red-600" : "text-green-800"}`}>{d.genel ?? d.uyari}</p>}
    </form>
  );
}

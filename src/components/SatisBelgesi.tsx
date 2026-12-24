/** Satışın belgesini ve kartın nasıl çekileceğini yazar; seçim yoktur, türü fisEngeli belirler. engel: fatura kesilecekse nedeni. */
export function SatisBelgesi({ engel, kartli }: { engel: string | null; kartli: boolean }) {
  return (
    <div className={`rounded-md p-3 text-sm ${engel ? "bg-amber-50 text-amber-900" : "bg-green-50 text-green-900"}`}>
      <input type="hidden" name="belge" value={engel ? "FATURA" : "FIS"} />
      {(kartli || !engel) && <p className="text-base font-semibold">{engel ? "Kartı KDV'siz çekin" : "Kartı KDV'li çekin"}</p>}
      <p className="font-medium">{engel ? "Resmî fatura kesilecek" : "Fişi yeterli, fatura kesilmez"}</p>
      {engel && <p className="mt-0.5 text-xs">{engel}</p>}
    </div>
  );
}

/** Müşteri kartındaki uyarı: müşteri seçilen her yerde görünür, okunmadan işlem yapılmasın */
export function CariUyarisi({ metin, className = "" }: { metin: string | null | undefined; className?: string }) {
  if (!metin) return null;
  return <p role="note" className={`whitespace-pre-line rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800 ${className}`}>{metin}</p>;
}

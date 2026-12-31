import Link from "next/link";

/** Liste satırındaki düzeltme bağlantısı ve daha önce düzeltildiyse işareti */
export function DuzeltBagi({ href, duzeltildi = false }: { href?: string | null; duzeltildi?: boolean }) {
  return (
    <>
      {duzeltildi && <span className="text-xs text-amber-700" title="Kayıt sonradan düzeltildi; eskisi düzeltme penceresindeki geçmişte">düzeltildi</span>}
      {href && <Link href={href} className="text-xs text-zinc-700 underline-offset-2 hover:underline">Düzelt</Link>}
    </>
  );
}

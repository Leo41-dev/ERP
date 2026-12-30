import Link from "next/link";
import { mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

/** Müşteri ya da tedarikçi adı; cari kartını görebilen kullanıcıda karta götürür */
export async function CariBagi({ id, unvan, className = "" }: { id: number | null | undefined; unvan: string; className?: string }) {
  const k = await mevcutKullanici();
  return id && k && yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${id}`} className={`hover:underline ${className}`}>{unvan}</Link> : <span className={className}>{unvan}</span>;
}

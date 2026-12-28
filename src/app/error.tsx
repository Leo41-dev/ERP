"use client";
import { HataEkrani } from "@/components/HataEkrani";

/** Panel dışındaki ekranlar (giriş, yazdırma) ve panel düzeninin kendisindeki hatalar */
export default function Hata({ error }: { error: Error & { digest?: string } }) {
  return <main className="min-h-screen bg-zinc-50 p-6 pt-24"><HataEkrani error={error} /></main>;
}

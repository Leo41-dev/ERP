"use client";
import "./globals.css";
import { HataEkrani } from "@/components/HataEkrani";

/** Kök düzen de açılamadıysa; kendi html etiketini taşımak zorundadır */
export default function KokHata({ error }: { error: Error & { digest?: string } }) {
  return (
    <html lang="tr">
      <body className="min-h-screen bg-zinc-50 p-6 pt-24 antialiased"><title>Hata</title><HataEkrani error={error} /></body>
    </html>
  );
}

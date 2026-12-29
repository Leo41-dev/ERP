"use client";
import { useSearchParams } from "next/navigation";

/** Kart sayfasından silinip listeye dönülünce (?silindi=1) ya da yetkisiz ekrandan ana ekrana dönülünce (?yetkisiz=1) kısa bilgi */
export function SilindiBildirimi() {
  const p = useSearchParams();
  if (p.get("lisans") === "1") return <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">İşlem yapılmadı: lisans ya da deneme süresi dolduğu için yeni kayıt ve değişiklik yapılamıyor.</p>;
  if (p.get("yetkisiz") === "1") return <p role="alert" className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">O ekran ya da işlem için yetkiniz yok. Gerekiyorsa yöneticinizden isteyin.</p>;
  if (p.get("silindi") !== "1") return null;
  return <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Kayıt silindi.</p>;
}

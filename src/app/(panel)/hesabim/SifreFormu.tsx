"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu } from "@/components/ui";
import { sifreDegistir } from "./eylem";

export function SifreFormu({ kullaniciAdi }: { kullaniciAdi: string }) {
  const [d, gonder, bekliyor] = useFormEylemi(sifreDegistir);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-4">
      <HataKutusu mesaj={d?.hata} />
      {/* tarayıcı şifreyi doğru hesaba kaydetsin */}
      <input type="text" name="kullaniciAdi" autoComplete="username" value={kullaniciAdi} readOnly hidden />
      <Alan etiket="Şu anki şifre"><Girdi name="eski" type="password" autoComplete="current-password" required /></Alan>
      <Alan etiket="Yeni şifre"><Girdi name="yeni" type="password" autoComplete="new-password" minLength={8} maxLength={128} required placeholder="En az 8 karakter, harf ve rakam" /></Alan>
      <Alan etiket="Yeni şifre (tekrar)"><Girdi name="tekrar" type="password" autoComplete="new-password" required /></Alan>
      <FormAlt><Buton disabled={bekliyor}>{bekliyor ? "Kaydediliyor..." : "Şifreyi değiştir"}</Buton></FormAlt>
    </form>
  );
}

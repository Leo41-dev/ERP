"use client";
import { useActionState } from "react";
import { Alan, Buton, Girdi, HataKutusu } from "@/components/ui";
import { girisEylemi } from "./eylem";

export function GirisFormu({ ad, deneme }: { ad: string; deneme: boolean }) {
  const [durum, eylem, bekliyor] = useActionState(girisEylemi, undefined);
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
      <form action={eylem} className="w-full max-w-sm space-y-4 rounded-lg border border-zinc-200 bg-white p-6">
        <div>
          <h1 className="text-lg font-semibold">{ad}</h1>
          <p className="text-sm text-zinc-500">Hesabınızla giriş yapın.</p>
        </div>
        {deneme && (
          <div className="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-950">
            <p className="font-semibold">Deneme programı, örnek veriler</p>
            <p>Yönetici olarak hazır dolu, <b>Giriş yap</b>&apos;a basın. Başkalarının ne gördüğüne bakmak için:</p>
            <p>ali / satis12345 (satış)<br />mehmet / servis12345 (servis)<br />zeynep / muhasebe12345 (muhasebe)<br />deniz / depo12345 (depo)</p>
          </div>
        )}
        <HataKutusu mesaj={durum?.hata} />
        <Alan etiket="Kullanıcı adı">
          <Girdi name="kullaniciAdi" autoComplete="username" defaultValue={deneme ? "leo" : undefined} required autoFocus />
        </Alan>
        <Alan etiket="Şifre">
          <Girdi name="sifre" type="password" autoComplete="current-password" defaultValue={deneme ? "deneme1234" : undefined} required />
        </Alan>
        <Buton type="submit" disabled={bekliyor} className="w-full">
          {bekliyor ? "Giriş yapılıyor..." : "Giriş yap"}
        </Buton>
      </form>
    </main>
  );
}

"use client";
import { useActionState, useSyncExternalStore } from "react";
import { Alan, Buton, Girdi, HataKutusu } from "@/components/ui";
import { girisEylemi } from "./eylem";

/** Yalnız ana bilgisayardaki masaüstü penceresinde bulunur (masaustu/onay.cjs) */
type Masaustu = { sifremiUnuttum?: () => void };
const masaustu = () => (window as unknown as { masaustu?: Masaustu }).masaustu;
const izleme = () => () => {};

function SifremiUnuttum() {
  const acilir = useSyncExternalStore(izleme, () => !!masaustu()?.sifremiUnuttum, () => false);
  if (acilir) return <button type="button" onClick={() => masaustu()?.sifremiUnuttum?.()} className="text-sm text-zinc-600 underline hover:text-zinc-900">Şifremi unuttum</button>;
  return <p className="text-xs text-zinc-500">Şifrenizi unuttuysanız yöneticiniz size yeni şifre verir. Yönetici kendi şifresini ana bilgisayardaki programdan yeniler.</p>;
}

export function GirisFormu({ ad, deneme }: { ad: string; deneme: boolean }) {
  const [durum, eylem, bekliyor] = useActionState(girisEylemi, undefined);
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-950 p-4">
      <form action={eylem} className="w-full max-w-sm space-y-4 rounded-xl border-t-4 border-marka bg-white p-7 shadow-2xl">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-marka text-xl font-bold text-white">{ad.trim().charAt(0).toLocaleUpperCase("tr-TR")}</span>
          <div>
          <h1 className="text-lg font-semibold">{ad}</h1>
          <p className="text-sm text-zinc-500">Hesabınızla giriş yapın.</p>
          </div>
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
        {!deneme && <SifremiUnuttum />}
      </form>
    </main>
  );
}

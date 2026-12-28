import { redirect } from "next/navigation";
import { SifreFormu } from "@/app/(panel)/hesabim/SifreFormu";
import { cikisEylemi } from "@/app/(panel)/eylem";
import { mevcutKullanici } from "@/lib/oturum";

export const dynamic = "force-dynamic";

/** Şifreyi yönetici verdiyse girişten sonra bir kez gelir; kişi kendi şifresini belirleyince programa geçer */
export default async function SifreBelirle() {
  const k = await mevcutKullanici();
  if (!k) redirect("/giris");
  if (!k.sifreDegismeli) redirect("/");
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-lg border border-zinc-200 bg-white p-6">
        <div>
          <h1 className="text-lg font-semibold">Merhaba {k.adSoyad}</h1>
          <p className="text-sm text-zinc-500">Size verilen şifreyi yazın ve yalnız sizin bileceğiniz yeni bir şifre belirleyin.</p>
        </div>
        <SifreFormu kullaniciAdi={k.kullaniciAdi} />
        <form action={cikisEylemi}><button className="text-sm text-zinc-500 hover:text-zinc-900">Çıkış yap</button></form>
      </div>
    </main>
  );
}

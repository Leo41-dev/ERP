import { Kart, SayfaBaslik } from "@/components/ui";
import { ROL_AD } from "@/lib/bicim";
import { digerOturumSayisi, yetkiIste } from "@/lib/oturum";
import { DigerOturumlar } from "./DigerOturumlar";
import { SifreFormu } from "./SifreFormu";

export const metadata = { title: "Hesabım" };

export default async function Hesabim({ searchParams }: { searchParams?: Promise<{ sifre?: string }> }) {
  const k = await yetkiIste();
  const degisti = (await searchParams)?.sifre === "1";
  const diger = await digerOturumSayisi(k);
  return (
    <>
      <SayfaBaslik baslik="Hesabım" aciklama={<>{k.adSoyad} · {ROL_AD[k.rol]} · kullanıcı adı: <span className="font-mono">{k.kullaniciAdi}</span></>} />
      <div className="max-w-xl space-y-4">
        {degisti && <p role="status" className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Şifreniz değişti.</p>}
        <Kart baslik="Şifremi değiştir"><SifreFormu kullaniciAdi={k.kullaniciAdi} /></Kart>
        <Kart baslik="Açık oturumlar"><DigerOturumlar sayi={diger} /></Kart>
      </div>
    </>
  );
}

import type { ReactNode } from "react";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { AyarSekmeleri } from "./Sekmeler";

export default async function AyarlarDuzeni({ children }: { children: ReactNode }) {
  const k = await yetkiIste("ayarlar", "kullanici.yonet");
  return (
    <>
      <div className="sayfa-baslik mb-3"><h1 className="text-xl font-semibold tracking-tight">Ayarlar</h1></div>
      <AyarSekmeleri ayarlar={yetkiVar(k, "ayarlar")} kullanicilar={yetkiVar(k, "kullanici.yonet")} />
      {children}
    </>
  );
}

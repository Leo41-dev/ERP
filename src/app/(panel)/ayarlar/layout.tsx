import type { ReactNode } from "react";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { AyarSekmeleri } from "./Sekmeler";

export default async function AyarlarDuzeni({ children }: { children: ReactNode }) {
  const k = await yetkiIste("ayarlar", "kullanici.yonet");
  return (
    <>
      <h1 className="mb-3 text-xl font-semibold">Ayarlar</h1>
      <AyarSekmeleri ayarlar={yetkiVar(k, "ayarlar")} kullanicilar={yetkiVar(k, "kullanici.yonet")} />
      {children}
    </>
  );
}

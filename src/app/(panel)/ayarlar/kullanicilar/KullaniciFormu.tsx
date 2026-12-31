"use client";
import Link from "next/link";
import { useState } from "react";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import type { Rol } from "@prisma/client";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { sifirlamadan } from "@/components/form";
import { ROL_AD } from "@/lib/bicim";
import { ROL_YETKILERI, yetkiTemizle, type Yetki } from "@/lib/yetki";
import type { AyarDurum } from "../eylem";
import { YetkiSecimi } from "./YetkiSecimi";

type Kullanici = { kullaniciAdi: string; adSoyad: string; eposta: string | null; rol: Rol; aktif: boolean; yetkiler: Yetki[]; depoId?: number | null };

/** verebilir: düzenleyenin verebileceği yetkiler; yonetici değilse yönetici rolü seçilemez */
export function KullaniciFormu({ eylem, k, verebilir, yonetici, kendisi, depolar }: { /** Birden fazla depo açıksa aktif depolar, kapalıysa null */ depolar: { id: number; ad: string }[] | null; eylem: (d: AyarDurum, f: FormData) => Promise<AyarDurum>; k?: Kullanici; verebilir: Yetki[]; yonetici: boolean; kendisi?: boolean }) {
  const [d, gonder, bekliyor] = useFormEylemi(eylem);
  const varsayilan = (r: Rol) => (r === "YONETICI" ? [] : yetkiTemizle(ROL_YETKILERI[r].filter((y) => verebilir.includes(y))));
  const [rol, setRol] = useState<Rol>(k?.rol ?? "SATIS");
  const [yetkiler, setYetkiler] = useState<Yetki[]>(k && k.rol !== "YONETICI" ? k.yetkiler : varsayilan(rol));
  const yetkiSecimi = <YetkiSecimi rol={rol} secili={yetkiler} degistir={setYetkiler} verebilir={verebilir} cokluDepo={!!depolar} />;
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-5">
      <HataKutusu mesaj={d?.hata} />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <Alan etiket="Ad soyad"><Girdi name="adSoyad" defaultValue={k?.adSoyad} required /></Alan>
        <Alan etiket="Kullanıcı adı"><Girdi name="kullaniciAdi" defaultValue={k?.kullaniciAdi} autoComplete="off" required className="lowercase" /></Alan>
        <Alan etiket="E-posta"><Girdi name="eposta" type="email" defaultValue={k?.eposta ?? ""} /></Alan>
        <Alan etiket="Rol (görev)">
          {/* rol değişince yetkiler o rolün varsayılanına döner; sonra tek tek değiştirilebilir */}
          <Secim name="rol" value={rol} onChange={(e) => { const r = e.target.value as Rol; setRol(r); setYetkiler(varsayilan(r)); }}>
            {Object.entries(ROL_AD).filter(([v]) => yonetici || v !== "YONETICI").map(([v, ad]) => <option key={v} value={v}>{ad}</option>)}
          </Secim>
        </Alan>
        {kendisi ? (
          <p className="self-end pb-2 text-sm"><Link href="/hesabim" className="font-medium underline">Şifremi değiştir</Link></p>
        ) : (
          <div>
            <Alan etiket={k ? "Yeni şifre (değişmeyecekse boş bırakın)" : "Şifre"}>
              <Girdi name="sifre" type="password" autoComplete="new-password" required={!k} placeholder="En az 8 karakter, harf ve rakam" />
            </Alan>
            <label className="mt-1.5 flex items-center gap-2 text-xs text-zinc-600">
              <input type="checkbox" name="sifreDegismeli" defaultChecked /> Bu şifreyle ilk girişte kendi şifresini belirlesin
            </label>
          </div>
        )}
        {depolar && (
          <Alan etiket="Çalıştığı depo (formlarda seçili gelir)">
            <Secim name="depoId" defaultValue={String(k?.depoId ?? "")}><option value="">Varsayılan depo</option>{depolar.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}</Secim>
          </Alan>
        )}
        {k ? (
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="aktif" defaultChecked={k.aktif} /> Aktif (pasif kullanıcı giriş yapamaz)
          </label>
        ) : <input type="hidden" name="aktif" value="on" />}
      </div>
      {k || rol === "YONETICI" ? yetkiSecimi : (
        // yeni kişide yetkiler rolden hazır gelir; seksen kutu ancak istenince açılır
        <details className="rounded-lg border border-zinc-200 bg-zinc-50/60 px-4 py-3">
          <summary className="cursor-pointer text-sm"><span className="font-semibold">Yetkiler</span> <span className="text-zinc-600">{ROL_AD[rol]} görevine göre hazır. Değiştirmek için açın.</span></summary>
          <div className="mt-4">{yetkiSecimi}</div>
        </details>
      )}
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

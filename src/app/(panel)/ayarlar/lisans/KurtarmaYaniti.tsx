"use client";
import { useActionState } from "react";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, MetinAlani } from "@/components/ui";
import { kurtarmaYaniti } from "./eylem";

export function KurtarmaYaniti() {
  const [d, gonder, bekliyor] = useActionState(kurtarmaYaniti, undefined);
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-700">Yanıtı alan kişi o firmanın programına yönetici olarak girebilir. Talep size nasıl geldiyse gelsin, firmayı sizde kayıtlı telefonundan arayıp doğrulayın.</p>
      <form onSubmit={sifirlamadan(gonder)} className="flex flex-wrap items-end gap-3">
        <Alan etiket="Talep kodu"><Girdi name="talep" required autoComplete="off" placeholder="XXXX-XXXX-XXXX" className="font-mono" /></Alan>
        <Alan etiket="Firmanın VKN / TCKN'si"><Girdi name="vkn" required inputMode="numeric" /></Alan>
        <label className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" name="dogrulandi" required />Firmayı arayıp doğruladım</label>
        <Buton disabled={bekliyor}>Yanıt oluştur</Buton>
      </form>
      <HataKutusu mesaj={d?.hata} />
      {d?.yanit && <Alan etiket="Müşteriye gönderin (bir kez, yalnız bu talepte geçer)"><MetinAlani readOnly rows={2} value={d.yanit} onClick={(e) => e.currentTarget.select()} className="break-all font-mono text-xs" /></Alan>}
    </div>
  );
}

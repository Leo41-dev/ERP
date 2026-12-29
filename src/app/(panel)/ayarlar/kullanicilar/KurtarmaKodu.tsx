"use client";
import { useActionState } from "react";
import { Alan, Buton, Girdi, HataKutusu } from "@/components/ui";
import { kurtarmaKoduYaz } from "./eylem";

export function KurtarmaKodu({ var: varMi }: { var: boolean }) {
  const [d, gonder, bekliyor] = useActionState(kurtarmaKoduYaz, undefined);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-zinc-700">
        {varMi
          ? "Ana bilgisayarda \"Şifremi unuttum\" ile yönetici şifresi yenilenirken bu kod sorulur."
          : "Şu an ana bilgisayarın başındaki kişi, Windows izin verirse \"Şifremi unuttum\" ile yönetici şifresini yenileyebilir. Ana bilgisayarı başkaları da kullanıyorsa kod oluşturun; o zaman kod sorulur."}
      </p>
      {d?.kod && (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-amber-950">
          <p className="select-all font-mono text-lg font-semibold tracking-wider">{d.kod}</p>
          <p className="mt-1">Kâğıda yazıp işletmenin önemli evraklarıyla saklayın. Bir daha gösterilmez. Kaybolursa buradan yenisini oluşturun.</p>
        </div>
      )}
      <form action={gonder} className="flex flex-wrap items-end gap-3">
        <Alan etiket="Şu anki şifreniz"><Girdi name="sifre" type="password" autoComplete="current-password" required /></Alan>
        <Buton name="is" value="olustur" disabled={bekliyor}>{varMi ? "Yeni kod oluştur" : "Kod oluştur"}</Buton>
        {varMi && <Buton name="is" value="kaldir" tur="ikincil" disabled={bekliyor}>Kodu kaldır</Buton>}
      </form>
      {varMi && <p className="text-xs text-zinc-500">Yeni kod oluşturunca eskisi geçersiz olur.</p>}
      <HataKutusu mesaj={d?.hata} />
      {d?.tamam && <p role="status" className="text-green-700">{d.tamam}</p>}
    </div>
  );
}

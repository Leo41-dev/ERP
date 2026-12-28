"use client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import type { AyarDurum } from "../eylem";

const TURLER = { NAKIT: "Nakit", KART: "Kart (taksit girilebilir)", HAVALE: "Havale / EFT", CEK: "Çek (vadeli, portföyde bekler)", SENET: "Senet (vadeli, portföyde bekler)", DIGER: "Diğer" };

export function OdemeTanimiFormu({ eylem, hesaplar, tanim, kullanilmis }: { eylem: (d: AyarDurum, f: FormData) => Promise<AyarDurum>; hesaplar: { id: number; ad: string }[]; tanim?: { ad: string; tur: string; hesapId: number | null; sira: number; aktif: boolean }; kullanilmis?: boolean }) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<AyarDurum>>(eylem);
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.hata} />
      <Alan etiket="Ad"><Girdi name="ad" defaultValue={tanim?.ad} placeholder="Ör. Garanti POS" required /></Alan>
      <Alan etiket={kullanilmis ? "Tür (kullanılmış yöntemde değişmez)" : "Tür"}>
        <Secim name="tur" defaultValue={tanim?.tur ?? "KART"} disabled={kullanilmis}>{Object.entries(TURLER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Secim>
      </Alan>
      <Alan etiket="Paranın işleneceği hesap">
        <Secim name="hesapId" defaultValue={String(tanim?.hesapId ?? "")}>
          <option value="">Hesaba işlenmesin</option>
          {hesaplar.map((h) => <option key={h.id} value={h.id}>{h.ad}</option>)}
        </Secim>
      </Alan>
      <Alan etiket="Listedeki sırası"><Girdi name="sira" inputMode="numeric" defaultValue={tanim?.sira} placeholder="Boşsa sona eklenir" /></Alan>
      {tanim && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="aktif" defaultChecked={tanim.aktif} /> Aktif (pasif yöntem ödeme ekranlarında görünmez)</label>}
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

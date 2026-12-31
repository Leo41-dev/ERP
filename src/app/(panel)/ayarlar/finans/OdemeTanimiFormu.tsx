"use client";
import { useState } from "react";
import type { HesapTur, OdemeYontem } from "@prisma/client";
import { FormAlt, useFormEylemi } from "@/components/Pencere";
import { sifirlamadan } from "@/components/form";
import { Alan, Buton, Girdi, HataKutusu, Secim } from "@/components/ui";
import { uygunHesaplar } from "@/lib/hesapBolum";
import { YAZAR_KASA_TURLERI } from "@/lib/satis/belge";
import type { AyarDurum } from "../eylem";

const TURLER = { NAKIT: "Nakit", KART: "Kart (taksit girilebilir)", HAVALE: "Havale / EFT", CEK: "Çek (vadeli, portföyde bekler)", SENET: "Senet (vadeli, portföyde bekler)", DIGER: "Diğer" };

export function OdemeTanimiFormu({ eylem, hesaplar, tanim, kullanilmis }: { eylem: (d: AyarDurum, f: FormData) => Promise<AyarDurum>; hesaplar: { id: number; ad: string; tur: HesapTur }[]; tanim?: { ad: string; tur: OdemeYontem; hesapId: number | null; sira: number; aktif: boolean; yazarKasa: boolean }; kullanilmis?: boolean }) {
  const [d, gonder, bekliyor] = useFormEylemi<NonNullable<AyarDurum>>(eylem);
  const [tur, setTur] = useState<OdemeYontem>(tanim?.tur ?? "KART"), [hesap, setHesap] = useState(String(tanim?.hesapId ?? ""));
  const uygunlar = (t: OdemeYontem) => uygunHesaplar(hesaplar, t, { elle: true, koru: t === tanim?.tur ? tanim.hesapId : null });
  const turSec = (t: OdemeYontem) => { setTur(t); if (!uygunlar(t).some((h) => String(h.id) === hesap)) setHesap(""); };
  return (
    <form onSubmit={sifirlamadan(gonder)} className="space-y-3">
      <HataKutusu mesaj={d?.hata} />
      <Alan etiket="Ad"><Girdi name="ad" defaultValue={tanim?.ad} placeholder="Ör. Garanti POS" required /></Alan>
      <Alan etiket={kullanilmis ? "Tür (kullanılmış yöntemde değişmez)" : "Tür"}>
        <Secim name="tur" value={tur} onChange={(e) => turSec(e.target.value as OdemeYontem)} disabled={kullanilmis}>{Object.entries(TURLER).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Secim>
      </Alan>
      <Alan etiket="Paranın işleneceği hesap">
        <Secim name="hesapId" value={hesap} onChange={(e) => setHesap(e.target.value)}>
          <option value="">Hesaba işlenmesin</option>
          {uygunlar(tur).map((h) => <option key={h.id} value={h.id}>{h.ad}</option>)}
        </Secim>
      </Alan>
      {YAZAR_KASA_TURLERI.includes(tur) && (
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="yazarKasa" defaultChecked={tanim?.yazarKasa} className="mt-0.5" /><span>Yazar kasadan geçer (yazar kasa POS)<span className="block text-xs text-zinc-500">KDV&apos;li fişi cihaz keser. Servis satışının ödemesi ya da sonradan alınan ödeme bununla tamamlanınca “E-arşiv / e-fatura kesilecek” tiki kapalı gelir.</span></span></label>
      )}
      <Alan etiket="Listedeki sırası"><Girdi name="sira" inputMode="numeric" defaultValue={tanim?.sira} placeholder="Boşsa sona eklenir" /></Alan>
      {tanim && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="aktif" defaultChecked={tanim.aktif} /> Aktif (pasif yöntem ödeme ekranlarında görünmez)</label>}
      <FormAlt><Buton disabled={bekliyor}>Kaydet</Buton></FormAlt>
    </form>
  );
}

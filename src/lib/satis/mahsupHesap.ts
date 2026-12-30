import { para } from "../normalize";

/** Müşterinin alacağını açık satışlara paylaştırma ve geri alma kuralları; kayıt lib/satis/mahsup.ts */

/** Satışlardan düşülebilecek alacak: açık satışların kalanı, cari borcundan ne kadar fazlaysa o kadarı zaten ödenmiştir. */
export const kullanilabilir = (acikToplam: number, bakiye: number) => para(Math.max(0, acikToplam - bakiye));

type Acik = { id: number; kalan: number; tarih: Date; vade: Date | null };
/** En eski satıştan başlar: vadesi olan satışta vade, olmayanda satış günü */
export function dagit(satislar: Acik[], tutar: number) {
  let elde = para(tutar);
  const gun = (s: Acik) => (s.vade ?? s.tarih).getTime();
  return [...satislar].sort((a, b) => gun(a) - gun(b) || a.id - b.id).flatMap((s) => {
    const d = para(Math.min(elde, s.kalan));
    if (d < 0.01) return [];
    elde = para(elde - d);
    return [{ satisId: s.id, tutar: d }];
  });
}

/** Alacak azalınca (tahsilat iptali, geri ödeme) en son düşülenden başlayarak geri açılacaklar. kalan > 0 ise kaydın o kadarı durur. */
export function geriAcilacak(mahsuplar: { id: number; tutar: number }[], fazla: number) {
  let f = para(fazla);
  return [...mahsuplar].sort((a, b) => b.id - a.id).flatMap((m) => {
    if (f < 0.01) return [];
    const d = Math.min(f, m.tutar);
    f = para(f - d);
    return [{ id: m.id, kalan: para(m.tutar - d) }];
  });
}

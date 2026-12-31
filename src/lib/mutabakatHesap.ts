import { tl } from "./bicim";

/** Ayarlardaki mektup metnine cari bilgilerini yazar. bakiye artı ise cari bize borçlu; mektup karşı tarafa yazıldığı için onun yönünden söylenir. */
export function mektupMetni(sablon: string, o: { cari: string; tarih: string; bakiye: number }) {
  const kapali = Math.abs(o.bakiye) < 0.005;
  const degerler: Record<string, string> = { CARI: o.cari, TARIH: o.tarih, TUTAR: tl(kapali ? 0 : Math.abs(o.bakiye)), DURUM: kapali ? "bakiye" : o.bakiye > 0 ? "borç bakiyesi" : "alacak bakiyesi" };
  return sablon.replace(/\{(CARI|TARIH|TUTAR|DURUM)\}/g, (_, a: string) => degerler[a]);
}

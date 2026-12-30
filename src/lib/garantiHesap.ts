import type { GarantiTalepDurum } from "@prisma/client";
import { icindekiKdv } from "./masrafKdv";
import { para } from "./normalize";

/** Garanti bedeli talebi: ortak adlar ve hesap (istemcide de kullanılır) */
export const GARANTI_TALEP_DURUM: Record<GarantiTalepDurum, { ad: string; renk: "gri" | "sari" | "yesil" | "kirmizi" }> = {
  GONDERILDI: { ad: "Yanıt bekleniyor", renk: "sari" },
  KABUL: { ad: "Kabul edildi", renk: "yesil" },
  RET: { ad: "Reddedildi", renk: "kirmizi" },
  EDILMEYECEK: { ad: "Talep edilmeyecek", renk: "gri" },
};

/** Yanıtı bu kadar gündür gelmeyen talep sorulacaklar listesine girer */
export const YANIT_GUNU = 15;

/** Etkin kayıtta hangi işlem yapılabilir; cariye yazılmış bedel önce sonuç geri alınarak silinir */
export const talepIslemleri = (t: { durum: GarantiTalepDurum; iptalZamani: Date | null }) => {
  const etkin = !t.iptalZamani;
  return { duzelt: etkin && t.durum === "GONDERILDI", sonuc: etkin && t.durum === "GONDERILDI", geriAl: etkin && (t.durum === "KABUL" || t.durum === "RET"), iptal: etkin && t.durum !== "KABUL" };
};

export const bedelAyir = (tutar: number, kdvOrani: number) => { const kdv = icindekiKdv(tutar, kdvOrani); return { kdv, matrah: para(tutar - kdv) }; };
/** Cariye yazılıp geri alınmamış bedel */
export const cariyeYazilan = (l: { borc: unknown; alacak: unknown }[]) => para(l.reduce((t, h) => t + Number(h.borc) - Number(h.alacak), 0));

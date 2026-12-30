import { eposta, metin, telefon } from "../normalize";
import type { Hatalar } from "./cari";

export const YETKILI_ALANLARI = { ad: "Yetkilinin adı", gorev: "Yetkilinin görevi", telefon: "Yetkilinin telefonu", eposta: "Yetkilinin e-postası" } as const;

/** Firma müşterisindeki yetkili kişi. Görev yazıldığı gibi kalır, ad kartlardaki gibi büyük harfe çevrilir. */
export function yetkiliDogrula(f: FormData) {
  const s = (a: string) => String(f.get(a) ?? "").replace(/\s+/g, " ").trim(), h: Hatalar = {};
  const veri = { ad: metin(s("ad")), gorev: s("gorev") || null, telefon: telefon(s("telefon")), eposta: eposta(s("eposta")) };
  if (!veri.ad) h.ad = "Adını yazın.";
  if (s("telefon") && !veri.telefon) h.telefon = "Telefon 10 haneli olmalı (5xx xxx xx xx).";
  if (s("eposta") && !veri.eposta) h.eposta = "E-posta adresi geçersiz.";
  return { veri, hatalar: h };
}

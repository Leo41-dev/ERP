"use server";
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { denemeMi } from "@/lib/deneme";
import { ACIK_ANAHTARLAR } from "@/lib/lisans/acikAnahtar";
import { gunMetni, gunMu } from "@/lib/lisans/hesap";
import { acikKismi, anahtarTemizle, lisansImzala, lisansOku, ozelAnahtar } from "@/lib/lisans/imza";
import { kodDuzelt, yanitImzala } from "@/lib/kurtarma";
import { lisanssizYetkiIste } from "@/lib/oturum";
import type { AyarDurum } from "../eylem";

const yazi = (f: FormData, ad: string) => String(f.get(ad) ?? "").replace(/\s+/g, " ").trim();

/** Müşterinin satın aldığı anahtarı kaydeder; süresi dolmuşken de çalışır */
export async function lisansGir(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await lisanssizYetkiIste("ayarlar");
  const anahtar = anahtarTemizle(String(f.get("anahtar") ?? "")).slice(0, 5000);
  if (!anahtar) return { hata: "Lisans anahtarını yapıştırın." };
  const l = lisansOku(anahtar, ACIK_ANAHTARLAR);
  if (!l) return { hata: "Bu anahtar geçerli değil. Baştan sona eksiksiz kopyalandığından emin olun." };
  if (l.bitis && l.bitis < gunMetni(new Date())) return { hata: `Bu lisansın süresi ${l.bitis.split("-").reverse().join(".")} tarihinde bitmiş. Yeni anahtar isteyin.` };
  if (!(await db.firma.count({ where: { aktif: true, vkn: l.vkn } }))) return { hata: `Bu lisans ${l.unvan} (${l.vkn}) için verilmiş; programda bu vergi numaralı firma yok. Numarayı Ayarlar → Genel'den kontrol edin.` };
  await db.$transaction([
    db.lisansDurumu.upsert({ where: { id: 1 }, create: { id: 1, anahtar, girisZamani: new Date() }, update: { anahtar, girisZamani: new Date() } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "LISANS_GIR", tablo: "LisansDurumu", kayitId: l.no } }),
  ]);
  revalidatePath("/", "layout");
  return { tamam: "Lisans kaydedildi." };
}

/** Satıcının lisans vermesi: yalnız özel imza anahtarının durduğu bilgisayarda ve yönetici için çalışır */
export async function lisansVer(_: AyarDurum, f: FormData): Promise<AyarDurum> {
  const k = await lisanssizYetkiIste("ayarlar");
  if (k.rol !== "YONETICI" || denemeMi()) return { hata: "Lisansı yalnız yönetici, gerçek programda verebilir." };
  const unvan = yazi(f, "unvan"), vkn = yazi(f, "vkn").replace(/\D/g, ""), bugun = gunMetni(new Date());
  const bitis = f.get("tur") === "SURESIZ" ? null : yazi(f, "bitis");
  if (!unvan || unvan.length > 200) return { hata: "Müşterinin unvanını yazın." };
  if (!/^\d{10,11}$/.test(vkn)) return { hata: "VKN 10, TCKN 11 haneli olmalı." };
  if (bitis !== null && (!gunMu(bitis) || bitis <= bugun)) return { hata: "Son gün bugünden sonra olmalı." };
  const ozel = ozelAnahtar();
  if (!ozel) return { hata: "Bu bilgisayarda lisans imza anahtarı yok." };
  if (!ACIK_ANAHTARLAR.includes(acikKismi(ozel))) return { hata: "Bu bilgisayardaki imza anahtarı programın tanıdığı anahtar değil; verilecek lisans çalışmazdı." };
  const no = `L${bugun.replaceAll("-", "")}-${randomInt(100_000, 1_000_000)}`;
  const anahtar = lisansImzala({ no, unvan, vkn, verilis: bugun, bitis }, ozel);
  await db.$transaction([
    db.verilenLisans.create({ data: { no, unvan, vkn, bitis: bitis ? new Date(bitis) : null, anahtar, veren: k.kullaniciAdi } }),
    db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "LISANS_VER", tablo: "VerilenLisans", kayitId: no } }),
  ]);
  revalidatePath("/ayarlar/lisans");
  return { tamam: `${no} hazır. Aşağıdaki listeden kopyalayıp müşteriye gönderin.` };
}

export type YanitDurum = { hata?: string; yanit?: string } | undefined;

/** Yönetici şifresini de kurtarma kodunu da unutan müşteriye, programının verdiği talep için tek kullanımlık yanıt (lib/kurtarma.ts) */
export async function kurtarmaYaniti(_: YanitDurum, f: FormData): Promise<YanitDurum> {
  const k = await lisanssizYetkiIste("ayarlar");
  if (k.rol !== "YONETICI" || denemeMi()) return { hata: "Yanıtı yalnız yönetici, gerçek programda verebilir." };
  const talep = kodDuzelt(yazi(f, "talep")), vkn = yazi(f, "vkn").replace(/\D/g, "");
  if (talep.length !== 12) return { hata: "Talep kodu 12 harf ve rakamdan oluşur, müşteriden yeniden isteyin." };
  if (!/^\d{10,11}$/.test(vkn)) return { hata: "VKN 10, TCKN 11 haneli olmalı." };
  if (f.get("dogrulandi") !== "on") return { hata: "Önce müşteriyi kayıtlı telefonundan arayıp doğrulayın." };
  const ozel = ozelAnahtar();
  if (!ozel || !ACIK_ANAHTARLAR.includes(acikKismi(ozel))) return { hata: "Bu bilgisayarda programın tanıdığı imza anahtarı yok." };
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "KURTARMA_YANIT", tablo: "VerilenLisans", kayitId: vkn } });
  return { yanit: yanitImzala(talep, vkn, ozel) };
}

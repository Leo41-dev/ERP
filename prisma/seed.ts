/**
 * Boş veritabanına başlangıç tanımlarını yazar: konum, ÖTV oranları, teslim kontrol listesi, firma
 * ve ilk yönetici. Masaüstü program her sürüm geçişinde yeniden çalıştırır: yöneticisi olan, yani
 * kullanılmaya başlanmış veritabanında hiçbir şey yazmaz; işletmenin sildiği tanım geri gelmez.
 *
 * İlk yönetici için: ILK_YONETICI_KULLANICI, ILK_YONETICI_AD, ILK_YONETICI_SIFRE
 * Firma için (isteğe bağlı): ILK_FIRMA, JSON: { unvan, vkn, vergiDairesi, telefon, adres }
 */
import { PrismaClient } from "@prisma/client";
import { sifreKurali, sifreOzetle } from "../src/lib/sifre";

const db = new PrismaClient();

const KONUM = "Merkez"; // araç girişinde konum seçilir; işletme adını değiştirir, yenisini ekler
const OTV_ORANLARI = [0, 0.03, 0.04, 0.08, 0.25, 0.37, 0.7, 0.8];
// eski satış panelindeki liste
const KONTROL_MADDELERI = [
  "Sıvı kontrolleri",
  "Araç çalıştırma ve fonksiyon kontrolleri",
  "Dış görsellik ve kozmetik kontrolleri",
  "Test sürüşü kontrolleri",
  "Debriyaj, gaz ve rot ayarı kontrolleri",
  "Akü ve elektrik aksam kontrolleri",
  "Akü şase kablosu demonte kontrolü",
  "Lastik basınç kontrolleri",
  "Avadanlık, kitapçık, yedek anahtar kontrolleri",
  "Yakıt ikmali",
  "Yıkama ve temizlik",
];

async function main() {
  if ((await db.kullanici.count({ where: { rol: "YONETICI" } })) > 0) return console.log("Veritabanı kullanımda, başlangıç verisi yazılmadı.");

  if ((await db.konum.count()) === 0) await db.konum.create({ data: { ad: KONUM } });
  for (const oran of OTV_ORANLARI) await db.otvOrani.upsert({ where: { oran }, update: {}, create: { oran } });
  if ((await db.kontrolMaddesi.count()) === 0) {
    await db.kontrolMaddesi.createMany({ data: KONTROL_MADDELERI.map((ad, i) => ({ ad, sira: i + 1 })) });
  }

  const firma = JSON.parse(process.env.ILK_FIRMA || "null");
  if (firma?.unvan && (await db.firma.count()) === 0) {
    const vkn = String(firma.vkn ?? "").replace(/\D/g, "");
    if (!/^\d{10,11}$/.test(vkn)) throw new Error("ILK_FIRMA: VKN 10, TCKN 11 haneli olmalı.");
    await db.firma.create({ data: { unvan: firma.unvan, vkn, vergiDairesi: firma.vergiDairesi || null, telefon: firma.telefon || null, adres: firma.adres || null, varsayilan: true } });
  }

  // yönetici en son yazılır: önceki adımlardan biri yarıda kalırsa kurulum baştan denenebilsin
  const kullaniciAdi = process.env.ILK_YONETICI_KULLANICI?.trim().toLowerCase();
  const adSoyad = process.env.ILK_YONETICI_AD?.trim() || "Yönetici";
  const sifre = process.env.ILK_YONETICI_SIFRE ?? "";
  if (!kullaniciAdi) {
    console.log("Yönetici yok. ILK_YONETICI_KULLANICI ve ILK_YONETICI_SIFRE verip tekrar çalıştırın.");
  } else {
    const hata = sifreKurali(sifre);
    if (hata) throw new Error(`ILK_YONETICI_SIFRE: ${hata}`);
    await db.kullanici.create({ data: { kullaniciAdi, adSoyad, rol: "YONETICI", sifreOzet: await sifreOzetle(sifre) } });
    console.log(`İlk yönetici oluşturuldu: ${kullaniciAdi}`);
  }
  console.log("Başlangıç verisi hazır.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());

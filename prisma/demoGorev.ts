// Örnek görevler (`npm run demo:gorev`, demoServis'ten sonra). Yalnız hiç görev yokken çalışır; deneme ve demo veritabanı içindir.
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const GUN = 86_400_000;
const bugun = new Date(`${new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" })}T00:00:00Z`);
const gun = (g: number) => new Date(bugun.getTime() + g * GUN);

async function main() {
  if (await db.gorev.count()) return console.log("Görev var, örnek görev eklenmedi.");
  const l = await db.kullanici.findMany({ select: { id: true, kullaniciAdi: true, adSoyad: true } });
  const kisi = (ad: string) => l.find((x) => x.kullaniciAdi === ad);
  const leo = kisi("leo"), ali = kisi("ali"), mehmet = kisi("mehmet"), zeynep = kisi("zeynep"), deniz = kisi("deniz");
  if (!leo || !ali || !mehmet || !zeynep || !deniz) return console.log("Örnek kullanıcılar yok, görev eklenmedi.");
  const servis = await db.servisKaydi.findFirst({ where: { durum: { notIn: ["TESLIM", "IPTAL"] } }, orderBy: { id: "asc" }, select: { id: true, cariId: true } });
  await db.gorev.createMany({
    data: [
      { konu: "Lift bakımını yaptır", aciklama: "Yetkili servis aranacak, yıllık bakım belgesi istenecek.", kisiId: mehmet.id, verenId: leo.id, sonGun: gun(2) },
      { konu: "Müşteriye onarımın durumunu bildir", kisiId: mehmet.id, verenId: ali.id, sonGun: gun(0), servisId: servis?.id, cariId: servis?.cariId },
      { konu: "Vitrindeki araçların fiyat etiketlerini yenile", kisiId: ali.id, verenId: leo.id, sonGun: gun(-1) },
      { konu: "Tedarikçi mutabakatlarını gönder", kisiId: zeynep.id, verenId: leo.id, sonGun: gun(4) },
      { konu: "Eski lastikleri depodan çıkar", kisiId: deniz.id, verenId: leo.id, sonGun: gun(-3), bitis: new Date(gun(-3).getTime() + GUN / 2), bitiren: deniz.adSoyad, sonuc: "Geri dönüşüm firmasına verildi", olusturma: gun(-8) },
      { konu: "Sigorta tekliflerini karşılaştır", kisiId: leo.id, verenId: leo.id, sonGun: gun(6) },
    ],
  });
  console.log("Örnek görevler eklendi: 6.");
}
main().finally(() => db.$disconnect());

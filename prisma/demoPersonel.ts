// Örnek personel verisi (`npm run demo:personel`, demoFinans'tan sonra): bölüm açılır, dört uydurma personelin son üç ayı yazılır.
// Yalnız hiç personel kartı yokken çalışır; deneme ve demo veritabanı içindir.
import { PrismaClient, type Prisma, type PersonelHareketTur } from "@prisma/client";
import { personelCarisi } from "../src/lib/personelCari";
import { ayBasi, ayKaydir, ayYaz, aySonu, izinGunu } from "../src/lib/personelHesap";

const db = new PrismaClient();
const GUN = 86_400_000;
const bugun = new Date(`${new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" })}T00:00:00Z`);
const once = (g: number) => new Date(bugun.getTime() - g * GUN);

async function main() {
  if (await db.personel.count()) return console.log("Personel kartı var, örnek personel eklenmedi.");
  await db.ayar.upsert({ where: { anahtar: "personel.acik" }, update: { deger: "evet" }, create: { anahtar: "personel.acik", deger: "evet" } });
  const hesap = await db.finansHesabi.findFirst({ where: { tur: "BANKA", paraBirimi: "TRY", aktif: true } }), kasa = await db.finansHesabi.findFirst({ where: { tur: "KASA", paraBirimi: "TRY", aktif: true } });
  const kullanici = async (kullaniciAdi: string) => (await db.kullanici.findFirst({ where: { kullaniciAdi, personel: null } }))?.id ?? null;
  const kisiler: (Omit<Prisma.PersonelUncheckedCreateInput, "kaydeden"> & { maas: number })[] = [
    { adSoyad: "Mehmet Usta", gorev: "Baş teknisyen", bolum: "Servis", iseGiris: once(365 * 7 + 40), izinDevir: 12, izinDevirTarihi: once(200), telefon: "5550000001", acilKisi: "Eşi", acilTelefon: "5550000011", kullaniciId: await kullanici("mehmet"), maas: 48_000 },
    { adSoyad: "Ali Satıcı", gorev: "Satış danışmanı", bolum: "Satış", iseGiris: once(365 * 2 + 90), izinDevir: 9, izinDevirTarihi: once(200), telefon: "5550000002", kullaniciId: await kullanici("ali"), maas: 38_000 },
    { adSoyad: "Deniz Depocu", gorev: "Depo sorumlusu", bolum: "Depo", iseGiris: once(400), telefon: "5550000003", kullaniciId: await kullanici("deniz"), maas: 34_000 },
    { adSoyad: "Ece Yılmaz", gorev: "Servis kabul", bolum: "Servis", iseGiris: once(150), telefon: "5550000004", maas: 32_000 },
  ];
  let sira = 0;
  const paraHareketi = async (personelId: number, tur: PersonelHareketTur, tarih: Date, tutar: number, h: { id: number }) => {
    const belgeNo = `PRS${bugun.getUTCFullYear()}${String(++sira).padStart(6, "0")}`;
    const x = await db.hesapHareketi.create({ data: { hesapId: h.id, tarih: new Date(tarih.getTime() + GUN / 2), cikis: tutar, aciklama: tur === "AVANS" ? "Personel avansı" : "Personel ödemesi", belgeNo, kaynak: "PERSONEL", kaydeden: "Demo" } });
    await db.personelHareket.create({ data: { personelId, tur, tarih, borc: tutar, belgeNo, hesapHareketiId: x.id, kaydeden: "Demo" } });
  };
  const gecenAy = ayKaydir(ayYaz(bugun), -1);
  for (const [i, { maas, ...veri }] of kisiler.entries()) {
    const p = await db.personel.create({ data: { ...veri, kaydeden: "Demo", ucretler: { create: { gecerli: ayBasi(ayYaz(veri.iseGiris as Date)), tutar: maas, kaydeden: "Demo" } } } });
    const cari = await personelCarisi(db, p);
    if ("cariId" in cari) await db.personel.update({ where: { id: p.id }, data: { cariId: cari.cariId } });
    // son üç ayın maaşı yazılmış, geçen ayınki yalnız ilk iki kişiye ödenmiş
    for (const ay of [ayKaydir(gecenAy, -2), ayKaydir(gecenAy, -1), gecenAy]) {
      const ortak = { personelId: p.id, tarih: aySonu(ay), donem: ayBasi(ay), grup: `demo-${p.id}-${ay}`, kaydeden: "Demo" };
      await db.personelHareket.create({ data: { ...ortak, tur: "MAAS", alacak: maas, kilit: `maas:${p.id}:${ay}` } });
      const ek = i === 1 && ay === gecenAy ? 4_500 : 0;
      if (ek) await db.personelHareket.create({ data: { ...ortak, tur: "EK_ODEME", alacak: ek, aciklama: "Satış primi" } });
      if (hesap && (ay !== gecenAy || i < 2)) await paraHareketi(p.id, "ODEME", new Date(Math.min(bugun.getTime(), aySonu(ay).getTime() + 3 * GUN)), maas + ek, hesap);
    }
    if (i === 3 && kasa) await paraHareketi(p.id, "AVANS", once(1), 5_000, kasa);
  }
  const l = await db.personel.findMany({ orderBy: { id: "asc" } });
  const izin = (k: number, tur: "YILLIK" | "RAPOR", bas: number, bit: number, aciklama?: string) => db.personelIzin.create({ data: { personelId: l[k].id, tur, baslangic: once(bas), bitis: once(bit), gun: izinGunu(once(bas), once(bit), new Set(), new Set([0])), aciklama, kaydeden: "Demo" } });
  await izin(0, "YILLIK", 120, 114);
  await izin(1, "YILLIK", 60, 58);
  await izin(2, "YILLIK", 1, -2);
  await izin(3, "RAPOR", 25, 24);
  // makbuz sayacı örneklerin sonundan devam eder
  await db.belgeSerisi.upsert({ where: { tur: "PERSONEL_ODEME" }, update: { sonNo: sira, yil: bugun.getUTCFullYear() }, create: { tur: "PERSONEL_ODEME", onEk: "PRS", sonNo: sira, yil: bugun.getUTCFullYear() } });
  console.log(`Örnek personel eklendi: ${l.length} kart.`);
}
main().finally(() => db.$disconnect());

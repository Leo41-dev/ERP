// Örnek satış süreçleri (`npm run demo:akis`): yalnızca hiç süreç yokken çalışır.
// Farklı aşamalarda görüşmeler açar, son araç satışlarını iş akışına bağlar, birkaç izin kaydı ekler.
import { PrismaClient, type IzinTur } from "@prisma/client";
import { metniDoldur } from "../src/lib/akisHesap";

const db = new PrismaClient();
const GUN = 86_400_000;
const once = (g: number) => new Date(Date.now() - g * GUN);
const gun = (g: number) => new Date(new Date(Date.now() + 3 * 3_600_000 + g * GUN).toISOString().slice(0, 10));

type Ornek = { ad: string; tel: string; eposta?: string; kaynak: string; ilgi: number; not?: string; gun: number; asama?: string; is?: [number, string]; izin?: ("onay" | "ret" | null)[]; kayip?: string };
// izin sırası: aydınlatma, ticari ileti, test sürüşü beyanı
const ORNEKLER: Ornek[] = [
  { ad: "TOLGA ARSLAN", tel: "5321110001", eposta: "tolga@ornek.com", kaynak: "Mağaza ziyareti", ilgi: 0, not: "Eşiyle birlikte kullanacak, takas düşünüyor.", gun: 1, is: [0, "Takas fiyatı için ara"], izin: ["onay", "onay"] },
  { ad: "NERMİN SEZER", tel: "5321110002", kaynak: "Instagram", ilgi: 1, gun: 0 },
  { ad: "YUSUF KARTAL", tel: "5321110003", kaynak: "Telefon", ilgi: 2, gun: 12 },
  { ad: "HAKAN ERDEM", tel: "5321110004", eposta: "hakan@ornek.com", kaynak: "Tavsiye", ilgi: 3, gun: 6, asama: "Teklif", is: [-2, "Test sürüşü sonrası karar"], izin: ["onay", "ret", "onay"] },
  { ad: "SELİN AKÇAY", tel: "5321110005", kaynak: "İnternet sitesi", ilgi: 1, gun: 4, asama: "Teklif", is: [3, "Kredi sonucu sorulacak"], izin: ["ret"] },
  { ad: "MURAT ÖZKAN", tel: "5321110006", kaynak: "WhatsApp", ilgi: 0, gun: 20, izin: ["onay"], kayip: "Fiyat yüksek" },
];

async function main() {
  if (await db.surec.count()) return console.log("Süreç var, örnek iş akışı verisi eklenmedi.");
  const [satici, asamalar, metinler, modeller, firma] = await Promise.all([
    db.kullanici.findFirst({ where: { rol: "SATIS", aktif: true }, orderBy: { id: "asc" } }),
    db.akisAsama.findMany({ orderBy: { sira: "asc" } }),
    db.izinMetni.findMany(),
    db.aracModeli.findMany({ include: { marka: true }, orderBy: { id: "asc" }, take: 4 }),
    db.firma.findFirst({ where: { varsayilan: true } }),
  ]);
  if (!satici || !asamalar.length) return console.log("Önce npm run demo çalıştırın.");
  const model = (i: number) => { const m = modeller[i % Math.max(1, modeller.length)]; return m ? [m.marka.ad, m.model, m.altModel].filter(Boolean).join(" ") : null; };
  const izinYaz = async (tur: IzinTur, onay: boolean, k: { surecId?: number; cariId?: number; ad: string; tel: string | null; eposta?: string | null; zaman: Date }) => {
    const m = metinler.find((x) => x.tur === tur);
    if (!m) return;
    await db.izinKaydi.create({ data: {
      metinId: m.id, tur, baslik: m.ad, icerik: metniDoldur(m.metin, { FIRMA: firma?.unvan ?? "", FIRMA_BILGI: firma?.adres ?? "", MUSTERI: k.ad }), beyan: m.beyan, surum: m.surum, surecId: k.surecId, cariId: k.cariId,
      adSoyad: k.ad, telefon: k.tel, eposta: k.eposta, onay, kanallar: tur === "TICARI_ILETI" && onay ? ["SMS", ...(k.eposta ? ["EPOSTA"] : [])] : [], yontem: "KAGIT", alan: satici.adSoyad, zaman: k.zaman,
    } });
  };
  for (const o of ORNEKLER) {
    const s = await db.surec.create({ data: {
      musteriAd: o.ad, telefon: o.tel, eposta: o.eposta, kaynak: o.kaynak, ilgi: model(o.ilgi), not: o.not, saticiId: satici.id, asamaId: (asamalar.find((a) => a.ad === o.asama) ?? asamalar[0]).id, olusturma: once(o.gun),
      ...(o.is ? { sonrakiTarih: gun(o.is[0]), sonrakiNot: o.is[1] } : {}), ...(o.kayip ? { durum: "KAYBEDILDI" as const, kapanisNedeni: o.kayip, kapanisZamani: once(o.gun - 5) } : {}),
      gecmis: { create: { kullanici: satici.adSoyad, aciklama: "Görüşme açıldı", zaman: once(o.gun) } },
    } });
    for (const [i, tur] of (["AYDINLATMA", "TICARI_ILETI", "BEYAN"] as const).entries()) {
      const c = o.izin?.[i];
      if (c) await izinYaz(tur, c === "onay", { surecId: s.id, ad: o.ad, tel: o.tel, eposta: o.eposta, zaman: once(o.gun) });
    }
    await db.$executeRaw`UPDATE "Surec" SET guncelleme = ${once(o.gun)} WHERE id = ${s.id}`;
  }
  // son araç satışları: faturası bekleyen ve teslim aşamasındakiler
  const satislar = [
    ...(await db.satis.findMany({ where: { tur: "ARAC", durum: "KAYITLI", surecId: null }, include: { cari: true, kalemler: true }, orderBy: { id: "desc" }, take: 2 })),
    ...(await db.satis.findMany({ where: { tur: "ARAC", durum: "FATURALANDI", surecId: null }, include: { cari: true, kalemler: true }, orderBy: { id: "desc" }, take: 2 })),
  ];
  for (const [i, x] of satislar.entries()) {
    const s = await db.surec.create({ data: { musteriAd: x.cari.unvan, telefon: x.cari.telefon, eposta: x.cari.eposta, cariId: x.cariId, saticiId: x.saticiId, kaynak: "Mağaza ziyareti", ilgi: x.kalemler[0]?.aciklama, asamaId: asamalar[0].id, olusturma: x.tarih, gecmis: { create: { kullanici: satici.adSoyad, aciklama: `Satış ${x.belgeNo ?? x.formNo} kaydedildi`, zaman: x.tarih } } } });
    await db.satis.update({ where: { id: x.id }, data: { surecId: s.id } });
    if (i !== 1) await izinYaz("AYDINLATMA", true, { surecId: s.id, cariId: x.cariId, ad: x.cari.unvan, tel: x.cari.telefon, eposta: x.cari.eposta, zaman: x.tarih });
  }
  console.log(`${ORNEKLER.length + satislar.length} örnek süreç eklendi.`);
}

main().finally(() => db.$disconnect());

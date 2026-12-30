import "server-only";
import { Prisma } from "@prisma/client";
import { alisFiyatiYaz, tedarikciKilitle } from "./alisFaturasi";
import { duzeltilenOrtalama } from "./alisDuzeltHesap";
import { faturaAdi } from "./aracAlis";
import { miktar as miktarYaz, tarih as tarihYaz, tl, yuzde } from "./bicim";
import { db } from "./db";
import { yaziliFark } from "./denetim";
import { depoStokEkle } from "./depo";
import { girisToplam } from "./dogrulama/stokGiris";
import { DuzeltmeHatasi, degismisUyarisi, kayitIzi } from "./duzeltme";
import { DOVIZLI_ENGEL, alisEngeli } from "./duzeltmeKural";
import { cariSec, duzeltmeDenetimi } from "./finansDuzelt";
import { miktarYuvarla } from "./stokHesap";
import { alisTedarikcisiYaz } from "./urunTedarikci";

/**
 * Alış faturasını yerinde düzeltme: belge, satırlar, stok hareketi, ortalama maliyet, son alış fiyatı ve tedarikçi borcu
 * birlikte değişir. Stok hareketinin kendisi düzeltilir (ters hareket yazılmaz) ki iade ve iptal doğru miktarla çalışsın.
 */
type Tx = Prisma.TransactionClient;
type Kim = { adSoyad: string; kullaniciAdi: string };
type Belge = { tedarikciId: number | null; faturaNo: string | null; tarih: Date; vade: Date | null };
const dec = (n: number) => new Prisma.Decimal(n);
const dur = (m: string): never => { throw new DuzeltmeHatasi(m); };
const ayni = (a: Date, b: Date) => a.getTime() === b.getTime();
/** Belge ile satırlarının ortak izi */
const izle = (belge: object, kalemler: { id: number }[]) => ({ belge: kayitIzi(belge), ...Object.fromEntries(kalemler.map((x) => [`k${x.id}`, kayitIzi(x)])) });

async function tedarikciSec(tx: Tx, yeni: number | null, eski: { id: number; unvan: string } | null) {
  if (yeni === (eski?.id ?? null)) return eski;
  if (!yeni) return dur("Tedarikçi seçilmeli; borç yazılmış faturadan tedarikçi kaldırılamaz.");
  const c = (await cariSec(tx, yeni))!;
  await tx.cari.updateMany({ where: { id: yeni, rol: "MUSTERI" }, data: { rol: "MUSTERI_TEDARIKCI" } });
  return c;
}

/* ---------- ürün alışı ---------- */

export async function girisOku(tx: Tx | typeof db, id: number) {
  const g = await tx.stokGiris.findUnique({
    where: { id },
    include: {
      tedarikci: { select: { id: true, unvan: true } }, kalemler: { orderBy: { sira: "asc" }, include: { urun: { select: { ad: true, kod: true, birim: true } } } }, malKabuller: { select: { belgeNo: true } },
      iadeler: { where: { iptalZamani: null }, select: { belgeNo: true } }, cariHareketler: { orderBy: { id: "asc" } },
    },
  });
  if (!g) return null;
  const kayit = izle(g, g.kalemler);
  return { g, kayit, iz: kayitIzi(kayit), kabulden: g.malKabuller.length > 0, dovizli: !!g.cariHareketler[0]?.doviz };
}

export type GirisDuzeltme = Belge & { not: string | null; satirlar: { id: number; miktar: number; birimFiyat: number; kdvOrani: number }[] };

export function girisDuzelt(k: Kim, id: number, f: FormData, y: GirisDuzeltme) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "StokGiris" WHERE "id" = ${id} FOR UPDATE`; // iade ve iptal aynı satırı kilitler
    const { g, kayit, kabulden, dovizli } = (await girisOku(tx, id)) ?? dur("Alış faturası bulunamadı.");
    const engel = alisEngeli(g);
    if (engel) dur(engel.neden);
    const uyari = await degismisUyarisi(tx, f, kayit, "StokGiris", id);
    if (uyari) dur(uyari);

    // satır alanları gösterilmediyse (kabulden ya da dövizli) eskisi kalır
    const satirlar = g.kalemler.map((x) => {
      const v = y.satirlar.find((s) => s.id === x.id), e = { miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), kdvOrani: Number(x.kdvOrani) };
      const n = v ? { miktar: miktarYuvarla(v.miktar), birimFiyat: v.birimFiyat, kdvOrani: v.kdvOrani } : e;
      return { x, e, n, degisti: n.miktar !== e.miktar || n.birimFiyat !== e.birimFiyat || n.kdvOrani !== e.kdvOrani };
    });
    const satirDegisti = satirlar.some((s) => s.degisti);
    if (kabulden && (satirDegisti || y.tedarikciId !== g.tedarikciId)) dur("Bu fatura mal kabulden geldi. Miktar, fiyat ya da tedarikçi yanlışsa faturayı iptal edin (mal stokta kalır) ve doğrusunu kabulden yeniden işleyin.");
    if (dovizli && (satirDegisti || y.tedarikciId !== g.tedarikciId || !ayni(y.tarih, g.tarih))) dur(DOVIZLI_ENGEL);
    if (g.tedarikciId) await tedarikciKilitle(tx, g.tedarikciId);
    const ted = await tedarikciSec(tx, y.tedarikciId, g.tedarikci);
    if (ted && y.faturaNo && (y.faturaNo !== g.faturaNo || ted.id !== g.tedarikciId)) {
      const once = await tx.stokGiris.findFirst({ where: { tedarikciId: ted.id, faturaNo: y.faturaNo, iptalZamani: null, NOT: { id } }, select: { girisNo: true } });
      if (once) dur(`Bu tedarikçinin ${y.faturaNo} numaralı faturası ${once.girisNo} numaralı girişle zaten kayıtlı.`);
    }

    const t = girisToplam(satirlar.map((s) => s.n));
    if (satirDegisti) {
      const birlesen = await tx.urun.findFirst({ where: { id: { in: satirlar.filter((s) => s.degisti).map((s) => s.x.urunId) }, birlestigiUrunId: { not: null } }, select: { kod: true, birlestigiUrun: { select: { kod: true } } } });
      if (birlesen) dur(`${birlesen.kod} kartı ${birlesen.birlestigiUrun?.kod} ile birleştirilmiş; bu satır düzeltilemez. Yanlışsa faturayı iptal edip yeniden girin.`);
      // doğrudan girişte her satıra bir stok hareketi, satır sırasıyla yazılır
      const hareketler = await tx.stokHareketi.findMany({ where: { stokGirisId: id, tur: "ALIS" }, orderBy: { id: "asc" } });
      if (hareketler.length !== satirlar.length || hareketler.some((h, i) => h.urunId !== satirlar[i].x.urunId || Number(h.miktar) !== satirlar[i].e.miktar)) dur("Bu faturanın stok hareketleri satırlarla bire bir eşleşmiyor; düzeltmek için faturayı iptal edip yeniden girin.");
      for (const [i, s] of satirlar.entries()) {
        if (!s.degisti) continue;
        const h = hareketler[i], fark = miktarYuvarla(s.n.miktar - s.e.miktar);
        if (fark || s.n.birimFiyat !== s.e.birimFiyat) {
          const [u] = await tx.$queryRaw<{ miktar: Prisma.Decimal; ortMaliyet: Prisma.Decimal | null; alisFiyati: Prisma.Decimal | null }[]>`SELECT "miktar", "ortMaliyet", "alisFiyati" FROM "Urun" WHERE "id" = ${s.x.urunId} FOR NO KEY UPDATE`;
          const stok = Number(u.miktar), yeniStok = miktarYuvarla(stok + fark);
          if (fark < 0 && yeniStok < 0) dur(`${s.x.urun.ad}: miktar ${miktarYaz(s.n.miktar)} olursa stok eksiye düşer; bu malın bir kısmı satılmış ya da kullanılmış (stokta ${miktarYaz(stok)}).`);
          const ort = duzeltilenOrtalama(stok, u.ortMaliyet === null ? null : Number(u.ortMaliyet), { miktar: s.e.miktar, fiyat: s.e.birimFiyat }, { miktar: s.n.miktar, fiyat: s.n.birimFiyat });
          await tx.urun.update({ where: { id: s.x.urunId }, data: { miktar: dec(yeniStok), ortMaliyet: ort === null ? null : dec(Math.round(ort * 10000) / 10000) } });
          if (fark) {
            if ((await depoStokEkle(tx, s.x.urunId, h.depoId, fark)) < 0 && fark < 0) dur(`${s.x.urun.ad}: malın kalanı başka depoda; önce girdiği depoya transfer edin.`);
            // sonraki hareketlerin yanında yazan bakiye de baştan doğru girilmiş gibi olur
            await tx.$executeRaw`UPDATE "StokHareketi" SET "bakiye" = "bakiye" + ${dec(fark)}, "depoBakiye" = CASE WHEN "depoId" = ${h.depoId} THEN "depoBakiye" + ${dec(fark)} ELSE "depoBakiye" END WHERE "urunId" = ${s.x.urunId} AND "id" >= ${h.id}`;
          }
          await tx.stokHareketi.update({ where: { id: h.id }, data: { miktar: dec(s.n.miktar), birimMaliyet: dec(s.n.birimFiyat) } });
          // son alış fiyatı bu faturadan geldiyse o da düzelir
          const son = await tx.stokGirisKalemi.findFirst({ where: { urunId: s.x.urunId, giris: { iptalZamani: null } }, orderBy: { id: "desc" }, select: { id: true } });
          if (son?.id === s.x.id && s.n.birimFiyat !== s.e.birimFiyat && u.alisFiyati !== null && Number(u.alisFiyati) === Math.round(s.e.birimFiyat * 100) / 100) await alisFiyatiYaz(tx, s.x.urunId, s.n.birimFiyat);
        }
        await tx.stokGirisKalemi.update({ where: { id: s.x.id }, data: { miktar: dec(s.n.miktar), birimFiyat: dec(s.n.birimFiyat), kdvOrani: dec(s.n.kdvOrani), tutar: dec(t.satirlar[i].tutar) } });
      }
    }
    const toplam = satirDegisti ? { araToplam: dec(t.araToplam), kdvToplam: dec(t.kdvToplam), genelToplam: dec(t.genelToplam) } : {};
    const yeni = await tx.stokGiris.update({ where: { id }, data: { tedarikciId: ted?.id ?? null, faturaNo: y.faturaNo, tarih: y.tarih, vade: y.vade, not: y.not, ...toplam } });
    if (ted && ted.id !== g.tedarikciId) for (const urunId of new Set(g.kalemler.map((x) => x.urunId))) await alisTedarikcisiYaz(tx, urunId, ted.id, null);
    const ch = g.cariHareketler[0];
    if (ted && (ch || Number(yeni.genelToplam) > 0)) {
      const veri = { cariId: ted.id, tarih: y.tarih, aciklama: `Alış faturası ${y.faturaNo ?? `giriş ${g.girisNo}`}`, ...(dovizli ? {} : { alacak: yeni.genelToplam }) };
      if (ch) await tx.cariHareket.update({ where: { id: ch.id }, data: veri });
      else await tx.cariHareket.create({ data: { ...veri, stokGirisId: id } });
    }
    const yazi = (z: typeof yeni, hangi: "e" | "n") => ({
      "Tedarikçi no": z.tedarikciId ? String(z.tedarikciId) : "", "Fatura no": z.faturaNo ?? "", Tarih: tarihYaz(z.tarih), Vade: z.vade ? tarihYaz(z.vade) : "", Not: z.not ?? "", Toplam: tl(z.genelToplam),
      ...Object.fromEntries(satirlar.filter((s) => s.degisti).map((s) => [`${s.x.sira}. ${s.x.urun.ad}`, `${miktarYaz(s[hangi].miktar)} × ${tl(s[hangi].birimFiyat)}, KDV ${yuzde(s[hangi].kdvOrani)}`])),
    });
    await duzeltmeDenetimi(tx, k, "StokGiris", id, yaziliFark(yazi(g, "e"), yazi(yeni, "n"), ["Not"]));
    return { girisNo: g.girisNo, cariler: [g.tedarikciId, ted?.id].filter((n): n is number => !!n) };
  }, { timeout: 60_000 });
}

/* ---------- araç alışı ---------- */

export async function aracAlisOku(tx: Tx | typeof db, id: number) {
  const f = await tx.aracAlisFaturasi.findUnique({
    where: { id },
    include: {
      tedarikci: { select: { id: true, unvan: true } }, kalemler: { where: { silinme: null }, orderBy: { id: "asc" }, include: { arac: { select: { maliyetler: { where: { tur: "ALIS" }, orderBy: { id: "asc" } } } } } },
      iadeler: { where: { iptalZamani: null }, select: { belgeNo: true } }, cariHareketler: { orderBy: { id: "asc" } },
    },
  });
  if (!f) return null;
  const kayit = { ...izle(f, f.kalemler), ...Object.fromEntries(f.kalemler.map((x) => [`m${x.id}`, x.arac?.maliyetler[0] ? Number(x.arac.maliyetler[0].tutar) : null])) };
  return { f, kayit, iz: kayitIzi(kayit), dovizli: f.cariHareketler.some((x) => x.doviz) };
}

/** satirlar: tutar vergiler dahil borç, maliyet kâr hesabındaki vergisiz alış (boşsa değişmez) */
export function aracAlisDuzelt(k: Kim, id: number, form: FormData, y: Belge & { tedarikciId: number; satirlar: { id: number; tutar: number; maliyet: number | null }[] }) {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "AracAlisFaturasi" WHERE "id" = ${id} FOR UPDATE`;
    const { f, kayit, dovizli } = (await aracAlisOku(tx, id)) ?? dur("Araç alış faturası bulunamadı.");
    const engel = alisEngeli(f);
    if (engel) dur(engel.neden);
    const uyari = await degismisUyarisi(tx, form, kayit, "AracAlisFaturasi", id);
    if (uyari) dur(uyari);
    const satirlar = f.kalemler.map((x) => {
      const v = y.satirlar.find((s) => s.id === x.id), m = x.arac?.maliyetler[0];
      return { x, m, e: { tutar: Number(x.tutar), maliyet: m ? Number(m.tutar) : null }, n: { tutar: v?.tutar ?? Number(x.tutar), maliyet: v?.maliyet ?? (m ? Number(m.tutar) : null) } };
    });
    const fark = satirlar.reduce((t, s) => t.add(dec(s.n.tutar)).sub(s.x.tutar), dec(0));
    if (dovizli && (satirlar.some((s) => s.n.tutar !== s.e.tutar) || y.tedarikciId !== f.tedarikciId || !ayni(y.tarih, f.tarih))) dur(DOVIZLI_ENGEL);
    await tedarikciKilitle(tx, f.tedarikciId);
    const ted = (await tedarikciSec(tx, y.tedarikciId, f.tedarikci))!;
    if (y.faturaNo && (y.faturaNo !== f.faturaNo || ted.id !== f.tedarikciId) && (await tx.aracAlisFaturasi.count({ where: { tedarikciId: ted.id, faturaNo: y.faturaNo, iptalZamani: null, NOT: { id } } }))) dur(`Bu tedarikçinin ${y.faturaNo} numaralı araç alış faturası zaten kayıtlı.`);

    const yeni = await tx.aracAlisFaturasi.update({ where: { id }, data: { tedarikciId: ted.id, faturaNo: y.faturaNo, tarih: y.tarih, vade: y.vade } });
    for (const s of satirlar) {
      if (s.n.tutar !== s.e.tutar) await tx.aracAlisKalemi.update({ where: { id: s.x.id }, data: { tutar: dec(s.n.tutar) } });
      if (s.x.aracId && s.n.maliyet !== null && s.n.maliyet !== s.e.maliyet) {
        if (s.m) await tx.aracMaliyet.update({ where: { id: s.m.id }, data: { tutar: dec(s.n.maliyet) } });
        else await tx.aracMaliyet.create({ data: { aracId: s.x.aracId, tur: "ALIS", tutar: dec(s.n.maliyet) } });
      }
    }
    await tx.arac.updateMany({ where: { id: { in: f.kalemler.flatMap((x) => (x.aracId ? [x.aracId] : [])) } }, data: { tedarikciId: ted.id, alisFaturaNo: y.faturaNo } });
    // aynı faturaya sonradan eklenen araçların ayrı borç satırı olabilir: hepsi yeni tedarikçiye ve güne geçer, tutar farkı ilk satıra yazılır
    const [once, sonra] = [faturaAdi(f), faturaAdi(yeni)];
    for (const [i, c] of f.cariHareketler.entries()) {
      const alacak = i === 0 && !dovizli ? c.alacak.add(fark) : c.alacak;
      if (alacak.lt(0)) dur("Tutar farkı bu faturanın borcundan büyük; faturayı iptal edip yeniden girin.");
      await tx.cariHareket.update({ where: { id: c.id }, data: { cariId: ted.id, alacak, aciklama: c.aciklama?.replace(once, () => sonra), ...(ayni(c.tarih, f.tarih) ? { tarih: y.tarih } : {}) } });
    }
    const yazi = (z: typeof yeni, h: "e" | "n") => ({
      "Tedarikçi no": String(z.tedarikciId), "Fatura no": z.faturaNo ?? "", Tarih: tarihYaz(z.tarih), Vade: z.vade ? tarihYaz(z.vade) : "", Toplam: tl(satirlar.reduce((t, s) => t + s[h].tutar, 0)),
      ...Object.fromEntries(satirlar.flatMap((s) => { const m = s[h].maliyet; return [[`${s.x.sase} tutarı`, tl(s[h].tutar)], [`${s.x.sase} maliyeti`, m === null ? "" : tl(m)]]; })),
    });
    await duzeltmeDenetimi(tx, k, "AracAlisFaturasi", id, yaziliFark(yazi(f, "e"), yazi(yeni, "n")));
    return { cariler: [f.tedarikciId, ted.id] };
  }, { timeout: 60_000 });
}

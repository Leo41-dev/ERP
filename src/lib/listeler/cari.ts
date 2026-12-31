import "server-only";
import { Prisma } from "@prisma/client";
import { BIRLESMEMIS, acikSatislar, cariBakiyeleri } from "../cari";
import { cariAra } from "../cariAra";
import { db } from "../db";
import { siraOku, sirala, type Suzgecler } from "../liste";
import { cariBakiyeGorur, type OturumKullanici } from "../oturum";
import { vadeDurumu } from "../satis/vade";
import { buyukHarfler } from "../stokTanim";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

const ROL_AD = { MUSTERI: "Müşteri", TEDARIKCI: "Tedarikçi", MUSTERI_TEDARIKCI: "Müşteri ve tedarikçi" } as const;
const ROLLER = { musteri: ["MUSTERI", "MUSTERI_TEDARIKCI"], tedarikci: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] } as const;

/** Müşteri listesinin süzgeci, bakiyeleri ve sırası; ekran ve Excel aynısını kullanır */
export async function cariListesi(k: OturumKullanici, p: Suzgecler) {
  const bakiyeGorur = cariBakiyeGorur(k);
  const q = (p.q ?? "").trim();
  const durum = bakiyeGorur && (p.durum === "borclu" || p.durum === "alacakli") ? p.durum : "";
  const personelGorur = yetkiVar(k, "personel.gor"), yalnizPersonel = personelGorur && p.durum === "personel";
  const rol = p.rol === "musteri" || p.rol === "tedarikci" ? p.rol : "";
  const aranan: Prisma.CariWhereInput = {
    ...BIRLESMEMIS,
    ...(q ? { id: { in: (await cariAra(q, { sinir: 20_000, kapali: true })).map((c) => c.id) } } : {}),
    ...(rol ? { rol: { in: [...ROLLER[rol]] } } : {}),
  };
  const [hepsi, bakiyeler] = await Promise.all([
    db.cari.findMany({ where: aranan, orderBy: { id: "desc" }, select: { id: true, unvan: true, personel: personelGorur ? { select: { id: true } } : false } }),
    bakiyeGorur ? cariBakiyeleri(aranan) : null,
  ]);
  const bak = (id: number) => bakiyeler?.get(id) ?? { borc: 0, alacak: 0, bakiye: 0, son: null };
  const gruplar = { "": hepsi, borclu: hepsi.filter((c) => bak(c.id).bakiye > 0.004), alacakli: hepsi.filter((c) => bak(c.id).bakiye < -0.004), personel: hepsi.filter((c) => c.personel) };
  const secili = yalnizPersonel ? "personel" : durum;
  // süzülünce en yüksek bakiye üstte, sıralama seçilmemişse en son açılan kart üstte
  const sira = siraOku(p.sira, bakiyeGorur ? (["yeni", "ad", "son", "borc", "alacak", "bakiye"] as const) : (["yeni", "ad"] as const), durum === "borclu" ? "-bakiye" : durum === "alacakli" ? "bakiye" : "-yeni");
  const secilen = sirala(gruplar[secili], (c) => (sira.kod === "yeni" ? c.id : sira.kod === "ad" ? c.unvan : bak(c.id)[sira.kod as "son" | "borc"]), sira.yon);
  return { bakiyeGorur, personelGorur, q, rol, durum, yalnizPersonel, bak, gruplar, secili: secili as keyof typeof gruplar, sira, secilen };
}

export async function cariExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "cari.gor")) return null;
  const { secilen, bak, bakiyeGorur } = await cariListesi(k, p);
  const kart = new Map((await db.cari.findMany({ where: { id: { in: secilen.map((c) => c.id) } }, select: { id: true, unvan: true, rol: true, tckn: true, vkn: true, telefon: true, eposta: true, il: true, ilce: true } })).map((c) => [c.id, c]));
  return {
    baslik: "Müşteriler ve cariler",
    kolonlar: [
      { a: "unvan", ad: "Ad soyad / ünvan", tur: "metin" }, { a: "rol", ad: "Tür", tur: "metin" }, { a: "kimlik", ad: "TCKN / VKN", tur: "metin" }, { a: "telefon", ad: "Telefon", tur: "metin" }, { a: "eposta", ad: "E-posta", tur: "metin" }, { a: "il", ad: "İl", tur: "metin" }, { a: "ilce", ad: "İlçe", tur: "metin" },
      ...(bakiyeGorur ? ([{ a: "son", ad: "Son hareket", tur: "tarih" }, { a: "alacak", ad: "Alacak", tur: "tl", top: "toplam" }, { a: "borc", ad: "Borç", tur: "tl", top: "toplam" }, { a: "bakiye", ad: "Bakiye (artı: borçlu)", tur: "tl", top: "toplam" }] as const) : []),
    ],
    satirlar: secilen.flatMap(({ id }) => { const c = kart.get(id), b = bak(id); return c ? [{ unvan: c.unvan, rol: ROL_AD[c.rol], kimlik: c.tckn ?? c.vkn, telefon: c.telefon, eposta: c.eposta, il: c.il, ilce: c.ilce, ...(bakiyeGorur ? { son: b.son, alacak: b.alacak, borc: b.borc, bakiye: b.bakiye } : {}) }] : []; }),
  };
}

type Satir = { id: number; unvan: string; telefon: string | null; bakiye: Prisma.Decimal; son: Date; odeme: Date | null };

/**
 * Bakiyesi kapanmamış cariler: alacaklar (cari bize ödeyecek) ve borçlar (biz ödeyeceğiz).
 * Geciken: vadesi geçmiş ya da vadesiz satışların kalanı, bakiyeyi aşmaz (satışa bağlanmamış ödeme düşülmüş olur). Gün, en eskisinden sayılır.
 */
export async function bakiyeListesi(p: Suzgecler) {
  const q = (p.q ?? "").trim();
  const yon = p.yon === "borcumuz" ? "borcumuz" : "alacagimiz", alacakta = yon === "alacagimiz";
  // son ödeme: alacakta carinin bize, borçta bizim cariye son ödememiz
  const [satirlar, acik] = await Promise.all([
    db.$queryRaw<Satir[]>`
      SELECT c.id, c.unvan, c.telefon, SUM(h.borc - h.alacak) AS bakiye, MAX(h.tarih) AS son,
        CASE WHEN SUM(h.borc - h.alacak) > 0 THEN (SELECT MAX(t.tarih) FROM "Tahsilat" t WHERE t."cariId" = c.id AND t."iptalZamani" IS NULL)
          ELSE GREATEST((SELECT MAX(x.tarih) FROM "HesapHareketi" x WHERE x."cariId" = c.id AND x.cikis > 0 AND x."iptalZamani" IS NULL AND x."verilenEvrakId" IS NULL), (SELECT MAX(e.tarih) FROM "VerilenEvrak" e WHERE e."cariId" = c.id AND e."iptalZamani" IS NULL)) END AS odeme
      FROM "CariHareket" h JOIN "Cari" c ON c.id = h."cariId"
      GROUP BY c.id HAVING ABS(SUM(h.borc - h.alacak)) >= 0.01`,
    acikSatislar(),
  ]);
  const gec = new Map<number, { tutar: number; gun: number }>();
  for (const s of acik) {
    const { gun } = vadeDurumu(s), o = gec.get(s.cariId);
    if (gun) gec.set(s.cariId, { tutar: (o?.tutar ?? 0) + s.kalan, gun: Math.max(o?.gun ?? 0, gun) });
  }
  const liste = satirlar.map((s) => { const bakiye = Number(s.bakiye), g = gec.get(s.id), geciken = g ? Math.min(g.tutar, Math.max(0, bakiye)) : 0; return { ...s, bakiye, geciken, gun: geciken ? g!.gun : null }; });
  const alacak = liste.filter((s) => s.bakiye > 0);
  const borc = liste.filter((s) => s.bakiye < 0);
  const gecikenler = alacak.filter((s) => s.geciken);
  const yalnizGeciken = alacakta && p.durum === "gecti";
  const uyar = (s: { unvan: string }) => !q || buyukHarfler(q).some((b) => s.unvan.includes(b));
  const sira = siraOku(p.sira, ["cari", "odeme", "son", "geciken", "gun", "bakiye"] as const, "-bakiye");
  const suzulen = sirala((yalnizGeciken ? gecikenler : alacakta ? alacak : borc).filter(uyar), (s) => (sira.kod === "cari" ? s.unvan : sira.kod === "bakiye" ? Math.abs(s.bakiye) : s[sira.kod]), sira.yon);
  return { q, yon, alacakta, yalnizGeciken, liste, alacak, borc, gecikenler, sira, suzulen };
}

export async function bakiyeExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "cari.bakiye")) return null;
  const { suzulen, alacakta } = await bakiyeListesi(p);
  return {
    baslik: alacakta ? "Cari alacaklar" : "Cari borçlar",
    kolonlar: [
      { a: "cari", ad: "Cari", tur: "metin" }, { a: "telefon", ad: "Telefon", tur: "metin" }, { a: "son", ad: "Son hareket", tur: "tarih" }, { a: "odeme", ad: "Son ödeme", tur: "tarih" },
      ...(alacakta ? ([{ a: "gun", ad: "Geciken gün", tur: "gun" }, { a: "geciken", ad: "Geciken", tur: "tl", top: "toplam" }] as const) : []),
      { a: "bakiye", ad: alacakta ? "Alacağımız" : "Borcumuz", tur: "tl", top: "toplam" },
    ],
    satirlar: suzulen.map((s) => ({ cari: s.unvan, telefon: s.telefon, son: s.son, odeme: s.odeme, ...(alacakta ? { gun: s.gun, geciken: s.geciken } : {}), bakiye: Math.abs(s.bakiye) })),
  };
}

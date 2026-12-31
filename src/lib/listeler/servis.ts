import "server-only";
import type { Prisma, ServisDurum } from "@prisma/client";
import { belgeNoGoster } from "../belgeSeriHesap";
import { telefonGoster } from "../bicim";
import { db } from "../db";
import { belgeNoAra, siraOku, tarihKosulu, type Suzgecler } from "../liste";
import { para } from "../normalize";
import type { OturumKullanici } from "../oturum";
import { trKunye } from "../panoHesap";
import { servisAyarlari } from "../servis";
import { ACIK_DURUMLAR, SERVIS_DURUM_AD, sureDurumu } from "../servisHesap";
import { yetkiVar } from "../yetki";
import type { ListeVerisi } from "./index";

/** Kaydın kendi durumu olmayan, süreye ve teknisyene bakılarak bulunan süzgeçler */
export const HESAPLANAN = { ONARIM: "Bende onarılacaklar", GECIKEN: "Süresi geçenler", YAKIN: "Süresi yaklaşanlar" } as const;

/** Tarih aralığının hangi güne uygulanacağı */
export const TARIHLER = { kabul: "Kabul tarihi", teslim: "Teslim tarihi", soz: "Söz verilen gün" } as const;

/** Başlığa basınca sıralanan sütunlar */
export const SIRALANIR = { "No / kabul": "kabul", "Müşteri": "musteri", "Araç / cihaz": "cihaz", "Durum": "durum", "Teknisyen": "teknisyen", "Teslim günü": "soz" };
const siraKosulu = (sira: string): Prisma.ServisKaydiOrderByWithRelationInput[] => {
  const yon = sira.startsWith("-") ? "desc" : "asc", bos = { sort: yon, nulls: "last" } as const;
  const sutun: Record<string, Prisma.ServisKaydiOrderByWithRelationInput[]> = {
    kabul: [{ kabulTarihi: yon }], musteri: [{ cari: { unvan: yon } }], cihaz: [{ marka: bos }, { model: bos }], durum: [{ durum: yon }], teknisyen: [{ teknisyen: { adSoyad: yon } }], soz: [{ sozTarihi: bos }],
  };
  return [...sutun[sira.replace("-", "")], { id: yon }];
};

/** Servis listesinin süzgeci ve sırası; ekran ve Excel aynısını kullanır */
export async function servisListesi(k: OturumKullanici, p: Suzgecler) {
  const durum = p.durum && (p.durum in SERVIS_DURUM_AD || p.durum in HESAPLANAN || p.durum === "ACIK") ? p.durum : "HEPSI"; // teslim edilenler de listede; atölyedekiler üstteki kutudan ve süzgeçten
  const q = (p.q ?? "").trim();
  const teknisyenId = Number(p.teknisyen) || null;
  const rakam = q.replace(/\D/g, "");
  const servisNo = belgeNoAra(q), buyuk = q.toLocaleUpperCase("tr-TR");
  const tarihTuru = p.tarih && p.tarih in TARIHLER ? (p.tarih as keyof typeof TARIHLER) : "kabul";
  const garanti = p.garanti === "1" ? true : p.garanti === "0" ? false : null;
  const bugun = new Date(), gun = trKunye(bugun);
  const [ayar, acikTum] = await Promise.all([
    servisAyarlari(),
    db.servisKaydi.findMany({ where: { durum: { in: ACIK_DURUMLAR } }, select: { id: true, durum: true, kabulTarihi: true, sozTarihi: true } }),
  ]);
  // yasal süresi dolan ya da müşteriye söylenen günü geçen kayıt; teslime hazır olanda süre müşteridedir
  const seviye = (x: (typeof acikTum)[number]) => (x.durum !== "HAZIR" && x.sozTarihi && x.sozTarihi < gun ? "gecikti" : sureDurumu(x, bugun, ayar.azamiGun, ayar.uyariGun, ayar.tatiller)?.seviye);
  const geciken = acikTum.filter((x) => seviye(x) === "gecikti").map((x) => x.id), yakin = acikTum.filter((x) => seviye(x) === "yakin").map((x) => x.id);
  const atolye = k.rol === "SERVIS" || k.rol === "YONETICI"; // sahipsiz iş atölyede çalışanın listesindedir (lib/islerHesap.ts servisGrubu)
  const where: Prisma.ServisKaydiWhereInput = {
    ...(tarihTuru === "teslim" ? { teslimTarihi: tarihKosulu(p) } : tarihTuru === "soz" ? { sozTarihi: tarihKosulu(p, true) } : { kabulTarihi: tarihKosulu(p) }),
    ...(garanti === null ? {} : { garanti }),
    ...(p.cihaz ? { cihaz: p.cihaz } : {}),
    ...(durum === "ACIK" ? { durum: { in: ACIK_DURUMLAR } } : durum === "HEPSI" ? {} : durum === "GECIKEN" ? { id: { in: geciken } } : durum === "YAKIN" ? { id: { in: yakin } } : durum === "ONARIM" ? { durum: { in: ["KABUL", "INCELEME", "ONARIMDA"] }, AND: [{ OR: [{ teknisyenId: k.id }, ...(atolye ? [{ teknisyenId: null }] : [])] }] } : { durum: durum as ServisDurum }),
    ...(teknisyenId ? { teknisyenId } : {}),
    ...(q
      ? {
          OR: [
            ...(servisNo !== null ? [{ servisNo }] : []),
            { belgeNo: { contains: q.toLocaleUpperCase("tr-TR") } },
            { cari: { unvan: { contains: q.toLocaleUpperCase("tr-TR") } } },
            ...(rakam.length >= 4 ? [{ cari: { telefon: { contains: rakam.replace(/^0/, "") } } }] : []),
            { seriNo: { contains: q.toLocaleUpperCase("tr-TR") } },
            { plaka: { contains: buyuk.replace(/\s/g, "") } },
            { marka: { contains: buyuk, mode: "insensitive" } },
            { model: { contains: buyuk, mode: "insensitive" } },
            { sikayet: { contains: q, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const sira = siraOku(p.sira, Object.values(SIRALANIR), durum === "ACIK" ? "kabul" : "-kabul");
  return { where, sira, orderBy: siraKosulu(sira.secili), durum, q, teknisyenId, tarihTuru, garanti, bugun, gun, ayar, acikTum, geciken, yakin };
}

export async function servisExcel(k: OturumKullanici, p: Suzgecler): Promise<ListeVerisi | null> {
  if (!yetkiVar(k, "servis.islem")) return null;
  const { where, orderBy } = await servisListesi(k, p), ucret = yetkiVar(k, "servis.ucret");
  const l = await db.servisKaydi.findMany({ where, orderBy, include: { cari: { select: { unvan: true, telefon: true } }, teknisyen: { select: { adSoyad: true } }, kalemler: { select: { tutar: true, garanti: true } } } });
  return {
    baslik: "Servis kayıtları",
    kolonlar: [
      { a: "no", ad: "Servis no", tur: "metin" }, { a: "kabul", ad: "Kabul", tur: "tarih" }, { a: "musteri", ad: "Müşteri", tur: "metin" }, { a: "telefon", ad: "Telefon", tur: "metin" }, { a: "cihaz", ad: "Araç / cihaz", tur: "metin" },
      { a: "seri", ad: "Şase / seri no", tur: "metin" }, { a: "plaka", ad: "Plaka", tur: "metin" }, { a: "sikayet", ad: "Arıza", tur: "metin" }, { a: "garanti", ad: "Garanti", tur: "metin" }, { a: "durum", ad: "Durum", tur: "metin" },
      ...(ucret ? ([{ a: "tutar", ad: "Ücretli iş", tur: "tl", top: "toplam" }] as const) : []),
      { a: "teknisyen", ad: "Teknisyen", tur: "metin" }, { a: "soz", ad: "Söz verilen gün", tur: "tarih" }, { a: "teslim", ad: "Teslim", tur: "tarih" },
    ],
    satirlar: l.map((s) => ({
      no: belgeNoGoster(s.belgeNo, s.servisNo), kabul: s.kabulTarihi, musteri: s.cari.unvan, telefon: telefonGoster(s.cari.telefon), cihaz: [s.cihaz, s.marka, s.model].filter(Boolean).join(" "),
      seri: s.seriNo, plaka: s.plaka, sikayet: s.sikayet, garanti: s.garanti ? "Evet" : "Hayır", durum: SERVIS_DURUM_AD[s.durum],
      ...(ucret ? { tutar: s.durum === "IPTAL" ? null : para(s.kalemler.reduce((t, x) => t + (x.garanti ? 0 : Number(x.tutar)), 0)) } : {}),
      teknisyen: s.teknisyen?.adSoyad ?? null, soz: s.sozTarihi, teslim: s.teslimTarihi,
    })),
  };
}

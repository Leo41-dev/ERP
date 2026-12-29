import "server-only";
import { workUnitAsyncStorage } from "next/dist/server/app-render/work-unit-async-storage.external";
import { db } from "../db";
import { denemeMi } from "../deneme";
import { ACIK_ANAHTARLAR } from "./acikAnahtar";
import { lisansDurumuHesapla, type LisansDurum } from "./hesap";
import { lisansOku } from "./imza";

/** Deneme programı (örnek veriler) lisanstan etkilenmez */
const acik = () => ACIK_ANAHTARLAR.length > 0 && !denemeMi();

export async function lisansDurumu(): Promise<LisansDurum> {
  const simdi = new Date();
  if (!acik()) return lisansDurumuHesapla({ acik: false, muaf: false, kurulus: simdi, anahtarVar: false, lisans: null, vknler: [], simdi });
  const [d, firmalar] = await Promise.all([
    db.lisansDurumu.findUnique({ where: { id: 1 } }),
    db.firma.findMany({ where: { aktif: true }, select: { vkn: true } }),
  ]);
  // satırı göç yazar; yoksa kimse kilitlenmesin diye deneme bugün başlar
  const s = d ?? (await db.lisansDurumu.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} }));
  return lisansDurumuHesapla({ acik: true, muaf: s.muaf, kurulus: s.kurulus, anahtarVar: !!s.anahtar, lisans: s.anahtar ? lisansOku(s.anahtar, ACIK_ANAHTARLAR) : null, vknler: firmalar.map((f) => f.vkn), simdi });
}

/**
 * Şu an bir sunucu işlemi (form kaydı, düğme) mi çalışıyor? Sayfa ve rota (Excel, PDF, yazdırma) değilse true.
 * Next bunu dışarı açmıyor; iç durumundan okunur (tests/lisans.test.ts Next yükseltilince uyarır). Okunamazsa kısıtlama yapılmaz.
 */
export function sunucuIslemindeMi(): boolean {
  const s = workUnitAsyncStorage.getStore();
  // rotalar da "action" aşamasında çalışır; GET isteğinde content-type olmaz
  return s?.type === "request" && s.phase === "action" && s.headers.has("content-type");
}

/** Lisans ya da deneme süresi dolduysa kayıt değiştiren işlem yapılamaz; ekranlar açık kalır */
export async function yazmaEngelliMi(): Promise<boolean> {
  return acik() && sunucuIslemindeMi() && !(await lisansDurumu()).yazma;
}

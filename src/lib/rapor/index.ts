import "server-only";
import type { OturumKullanici } from "../oturum";
import { yetkiVar } from "../yetki";
import { RAPOR_DONEM_AD, raporAraligi } from "./donem";
import { grupSecenekleri, hazirUygun, istekOku, izinliKolonlar, raporHesapla, raporKolonlari, suzgecOzeti } from "./hesap";
import { AKIS_RAPORLARI } from "./kaynak/akis";
import { ARAC_RAPORLARI } from "./kaynak/arac";
import { ARAC_IADE_RAPORLARI } from "./kaynak/aracIade";
import { CARI_RAPORLARI } from "./kaynak/cari";
import { DOVIZ_RAPORLARI } from "./kaynak/doviz";
import { DEPO_RAPORLARI } from "./kaynak/depo";
import { FINANS_RAPORLARI } from "./kaynak/finans";
import { GELIR_GIDER_RAPORLARI } from "./kaynak/gelirGider";
import { GOREV_RAPORLARI } from "./kaynak/gorev";
import { GUN_SONU_RAPORLARI } from "./kaynak/gunSonu";
import { IRSALIYE_RAPORLARI } from "./kaynak/irsaliye";
import { MUSTERI_SIPARIS_RAPORLARI } from "./kaynak/musteriSiparis";
import { MUTABAKAT_RAPORLARI } from "./kaynak/mutabakat";
import { NAKIT_AKISI_RAPORLARI } from "./kaynak/nakitAkisi";
import { PERSONEL_RAPORLARI } from "./kaynak/personel";
import { SATIS_RAPORLARI } from "./kaynak/satis";
import { SERVIS_RAPORLARI } from "./kaynak/servis";
import { SIPARIS_RAPORLARI } from "./kaynak/siparis";
import { STOK_RAPORLARI } from "./kaynak/stok";
import { YONETIM_RAPORLARI } from "./kaynak/yonetim";
import type { Rapor } from "./tur";

/** Yeni modül raporlarını kaynak/ altında tanımlayıp buraya ekler; ekran, Excel ve yazdırma kendiliğinden çalışır. */
export const RAPORLAR: readonly Rapor[] = [...AKIS_RAPORLARI, ...SATIS_RAPORLARI, ...MUSTERI_SIPARIS_RAPORLARI, ...SERVIS_RAPORLARI, ...CARI_RAPORLARI, ...DOVIZ_RAPORLARI, ...GUN_SONU_RAPORLARI, ...FINANS_RAPORLARI, ...ARAC_RAPORLARI, ...ARAC_IADE_RAPORLARI, ...STOK_RAPORLARI, ...IRSALIYE_RAPORLARI, ...SIPARIS_RAPORLARI, ...YONETIM_RAPORLARI, ...GELIR_GIDER_RAPORLARI, ...NAKIT_AKISI_RAPORLARI, ...MUTABAKAT_RAPORLARI, ...DEPO_RAPORLARI, ...PERSONEL_RAPORLARI, ...GOREV_RAPORLARI];

export const raporGorur = (k: Pick<OturumKullanici, "rol" | "yetkiler" | "cokluDepo">, r: Rapor) => (!r.cokluDepo || !!k.cokluDepo) && r.yetki.every((y) => yetkiVar(k, y));

/** Kullanıcının açabildiği raporlar; hazır görünümlerden yalnız görebildiği sütunları kullananlar kalır */
export function raporlari(k: Pick<OturumKullanici, "rol" | "yetkiler" | "cokluDepo">) {
  return RAPORLAR.filter((r) => raporGorur(k, r)).map((r) => {
    const kolonlar = izinliKolonlar(r, k);
    return { a: r.a, modul: r.modul, ad: r.ad, aciklama: r.aciklama, hazir: r.hazir.filter((h) => hazirUygun(h.sorgu, kolonlar)) };
  });
}

/** Ekran, yazdırma ve Excel'in ortak girişi. Rapor yoksa ya da yetki yetmiyorsa null. */
export async function raporCalistir(a: string, p: URLSearchParams, k: OturumKullanici) {
  const r = RAPORLAR.find((x) => x.a === a);
  if (!r || !raporGorur(k, r)) return null;
  const izinli = raporKolonlari(p, izinliKolonlar(r, k));
  const istek = istekOku(p, r, izinli);
  const aralik = istek.donem ? raporAraligi(istek.donem, istek) : null;
  const ham = await r.veri({ k, ...(aralik ?? { bas: new Date(0), bit: new Date() }) });
  const sonuc = raporHesapla(r, ham, izinli, istek);
  const gruplar = grupSecenekleri(izinli);
  return { rapor: r, baslik: istek.baslik ?? r.ad, istek, aralik, sonuc, grupAdlari: istek.gruplar.map((g) => gruplar.find((x) => x.a === g)!.ad), ozet: suzgecOzeti(istek, aralik, istek.donem ? `${r.donem!.ad}, ${RAPOR_DONEM_AD[istek.donem].toLocaleLowerCase("tr-TR")}` : undefined, izinli) };
}
export type CalisanRapor = NonNullable<Awaited<ReturnType<typeof raporCalistir>>>;

import type { Hatalar } from "./dogrulama/cari";
import { sayi } from "./normalize";

/**
 * Verilen çek / senedin saf kuralları (istemcide de kullanılır). Kayıtları yazan taraf: lib/cekSenet.ts
 */
export type EvrakSatiri = { tutar: number; vade: Date; evrakNo: string | null };
type Evrak = { tahsilatId: number | null; odemeTarihi: Date | null; vade: Date | null; iptalZamani: Date | null };

export const EVRAK_DURUM = {
  IPTAL: { ad: "İptal", renk: "gri" },
  CIRO: { ad: "Ciro edildi", renk: "gri" },
  ODENDI: { ad: "Ödendi", renk: "yesil" },
  GECTI: { ad: "Vadesi geçti", renk: "kirmizi" },
  BEKLIYOR: { ad: "Ödenecek", renk: "sari" },
} as const;

/** bugun: Türkiye takvim gününün UTC gece yarısı (trKunye). Ciro edilen evrakı keşidecisi öder, bizim ödememiz beklenmez. */
export function evrakDurumu(e: Evrak, bugun: Date): keyof typeof EVRAK_DURUM {
  if (e.iptalZamani) return "IPTAL";
  if (e.tahsilatId) return "CIRO";
  if (e.odemeTarihi) return "ODENDI";
  return e.vade && e.vade < bugun ? "GECTI" : "BEKLIYOR";
}

const GUN = /^\d{4}-\d{2}-\d{2}$/;

/** Formdaki kendi çek / senet satırları (evrak_vade, evrak_tutar, evrak_no); tamamen boş satır atlanır */
export function evrakSatirlari(f: FormData, h: Hatalar): EvrakSatiri[] {
  const [vadeler, tutarlar, nolar] = ["evrak_vade", "evrak_tutar", "evrak_no"].map((a) => f.getAll(a).map((x) => String(x).trim()));
  const l: EvrakSatiri[] = [];
  tutarlar.forEach((ham, i) => {
    const vade = vadeler[i] ?? "", evrakNo = (nolar[i] ?? "").toLocaleUpperCase("tr-TR") || null;
    if (!ham && !vade && !evrakNo) return;
    const tutar = sayi(ham);
    if (!tutar || tutar <= 0) h.evraklar ??= `${i + 1}. satırda tutar geçersiz.`;
    else if (!GUN.test(vade) || Number.isNaN(Date.parse(vade))) h.evraklar ??= `${i + 1}. satırda vade girilmeli.`;
    else if (evrakNo && l.some((x) => x.evrakNo === evrakNo)) h.evraklar ??= `${evrakNo} numarası iki kez yazılmış.`;
    else l.push({ tutar, vade: new Date(`${vade}T00:00:00Z`), evrakNo });
  });
  if (!l.length) h.evraklar ??= "En az bir çek ya da senet girilmeli.";
  return l;
}

/** Bir ay sonrası; ay kısaysa ayın son günü (31 Ocak → 28 Şubat) */
export function ayEkle(gun: string): string {
  if (!GUN.test(gun)) return "";
  const [y, a, g] = gun.split("-").map(Number);
  const son = new Date(Date.UTC(y, a + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, a, Math.min(g, son))).toISOString().slice(0, 10);
}

/** Sıradaki evrak numarası: sondaki rakamlar bir artar, baştaki sıfırlar korunur */
export function sonrakiNo(no: string): string {
  const m = /^(.*?)(\d{1,15})$/.exec(no.trim());
  return m ? m[1] + String(Number(m[2]) + 1).padStart(m[2].length, "0") : "";
}

/** Tutarla ağırlıklı ortalama vade; vadesi yazılmamış evrak varsa bulunamaz */
export function ortalamaVade(l: { vade: Date | null; tutar: number }[]): Date | null {
  const toplam = l.reduce((t, x) => t + x.tutar, 0);
  if (!toplam || l.some((x) => !x.vade)) return null;
  const gun = l.reduce((t, x) => t + (x.vade!.getTime() / 86_400_000) * x.tutar, 0) / toplam;
  return new Date(Math.round(gun) * 86_400_000);
}

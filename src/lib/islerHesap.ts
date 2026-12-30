import type { ServisDurum } from "@prisma/client";

/** İş takibi listesinin veri biçimi ve saf kuralları (istemcide de kullanılır). Kayıtları okuyan taraf: lib/isler.ts */
export type Is = { id: number; ad: string; not?: string; href: string; gec?: boolean };
/** modul: lib/moduller.ts içindeki modül adı, rozet onun üstünde görünür. href: varsa bütün işleri gösteren süzülmüş liste. */
export type IsGrubu = { kod: string; modul: string; ad: string; adet: number; gec: number; href?: string; isler: Is[] };
export type Haber = { id: number; mesaj: string; href: string; zaman: string };
export type IsVerisi = { gruplar: IsGrubu[]; bekleyenler: IsGrubu[]; haberler: Haber[] };
export type Rozet = { adet: number; gec: boolean };

/** Listeye gönderilen en çok satır; sayı her zaman tamdır */
export const IS_SINIRI = 30;

/** Gecikenler üstte, kendi içinde gelen sıra korunur. adet verilmezse satır sayısıdır. Boş grup listeye girmez. */
export function isGrubu(g: Omit<IsGrubu, "adet" | "gec">): IsGrubu | null {
  if (!g.isler.length) return null;
  const isler = [...g.isler.filter((x) => x.gec), ...g.isler.filter((x) => !x.gec)];
  return { ...g, adet: isler.length, gec: isler.filter((x) => x.gec).length, isler: isler.slice(0, IS_SINIRI) };
}

/** Üst menü rozetleri: modül adına ve süzülmüş liste adresine göre. Başkasından beklenen iş rozete girmez. */
export function rozetler(v: Pick<IsVerisi, "gruplar">): { toplam: Rozet; modul: Record<string, Rozet>; liste: Record<string, Rozet> } {
  const ekle = (r: Rozet | undefined, g: IsGrubu): Rozet => ({ adet: (r?.adet ?? 0) + g.adet, gec: !!r?.gec || g.gec > 0 });
  let toplam: Rozet = { adet: 0, gec: false };
  const modul: Record<string, Rozet> = {}, liste: Record<string, Rozet> = {};
  for (const g of v.gruplar) {
    toplam = ekle(toplam, g);
    modul[g.modul] = ekle(modul[g.modul], g);
    if (g.href) liste[g.href] = ekle(liste[g.href], g);
  }
  return { toplam, modul, liste };
}
/** Birkaç modülün tek rozeti (menüdeki "Diğer") */
export function rozetToplami(modul: Record<string, Rozet>, adlar: string[]): Rozet | undefined {
  const r = adlar.flatMap((a) => modul[a] ?? []);
  return r.length ? { adet: r.reduce((t, x) => t + x.adet, 0), gec: r.some((x) => x.gec) } : undefined;
}
export const rozetYazisi = (n: number) => (n > 99 ? "99+" : String(n));

export const SERVIS_GRUP = {
  HAZIR: { ad: "Teslim edilecek", href: "/servis?durum=HAZIR" },
  ONAY: { ad: "Müşteri onayı alınacak", href: "/servis?durum=ONAY_BEKLIYOR" },
  ONARIM: { ad: "Onarılacak", href: "/servis?durum=ONARIM" },
  GECIKEN: { ad: "Süresi geçen servis", href: "/servis?durum=GECIKEN" },
  PARCA_GELDI: { ad: "Parçası geldi, takılacak", href: "/servis?durum=PARCA_BEKLIYOR" },
  PARCA: { ad: "Parça bekleniyor", href: "/servis?durum=PARCA_BEKLIYOR" },
} as const;

/**
 * Açık servis kaydı bu kullanıcının listesinde nerede görünür (tek yerde görünür).
 * Teknisyen kendi işini ve henüz kimseye verilmemiş kayıtları, teslim yetkilisi hazır olanları görür;
 * süresi geçen kayıt teslim yetkilisinin de önüne gelir. Parça beklemek iş sayılmaz; istenen parçaların hepsi gelince iş olur.
 */
export function servisGrubu(s: { durum: ServisDurum; teknisyenId: number | null; gec: boolean; parcaGeldi?: boolean }, k: { id: number; atolye: boolean; teslim: boolean }): keyof typeof SERVIS_GRUP | null {
  const benim = s.teknisyenId === k.id || (s.teknisyenId === null && k.atolye);
  if (s.durum === "HAZIR") return k.teslim ? "HAZIR" : null;
  if (s.durum === "ONAY_BEKLIYOR") return k.teslim || benim ? "ONAY" : null;
  if (s.durum === "PARCA_BEKLIYOR" && s.parcaGeldi && benim) return "PARCA_GELDI";
  if (s.durum === "PARCA_BEKLIYOR") return s.gec && k.teslim ? "GECIKEN" : benim ? "PARCA" : null;
  if (s.durum !== "KABUL" && s.durum !== "INCELEME" && s.durum !== "ONARIMDA") return null;
  return benim ? "ONARIM" : s.gec && k.teslim ? "GECIKEN" : null;
}

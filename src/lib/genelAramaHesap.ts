import { anahtar } from "./normalize";
import type { MenuOgesi } from "./moduller";

/** Her yerden aramanın veritabanına dokunmayan kuralları; sorgular lib/genelArama.ts */
export type AramaSonucu = { ad: string; not?: string; href: string; tam?: true /* okutulan barkod ya da kod birebir bu */ };
export type AramaGrubu = { ad: string; sonuclar: AramaSonucu[]; tumu?: string /* bölümün süzülmüş listesi */ };

/** TCKN 11, VKN 10 hanedir; yarım yazılan kimlik numarası aranmaz */
export const kimlikNoMu = (rakam: string) => rakam.length === 10 || rakam.length === 11;

/** Ekran adında "siparis" yazan da "sipariş"i bulsun */
const sade = (v: string) => anahtar(v).replace(/[ÇĞÖŞÜ]/g, (h) => ({ Ç: "C", Ğ: "G", Ö: "O", Ş: "S", Ü: "U" })[h]!);

/** Adında aranan geçen ekranlar ("kasa", "sayım"); Türkçe harf farkına bakılmaz */
export function ekranlariBul(ogeler: MenuOgesi[], q: string, kac = 4) {
  const a = sade(q);
  if (a.length < 2) return [];
  const hepsi = ogeler.flatMap((o) => [{ ad: o.ad, modul: "", href: o.href }, ...o.islemler.map((i) => ({ ad: i.ad, modul: o.ad, href: i.href }))]);
  const tekil = hepsi.filter((e, i) => hepsi.findIndex((x) => x.href === e.href) === i);
  // kelime başından eşleşir: "banka" → "Kasa ve banka", ama "asa" hiçbir şey bulmaz
  return tekil.filter((e) => e.ad.split(/\s+/).some((_, i, l) => sade(l.slice(i).join("")).startsWith(a))).slice(0, kac);
}

/** Enter: seçili satır; seçim yoksa birebir okutulan ürün, o da yoksa tek sonuç açılır. Kararsızsa null, liste açık kalır. */
export function enterSonucu(gruplar: AramaGrubu[], imlec: number): AramaSonucu | null {
  const l = gruplar.flatMap((g) => g.sonuclar);
  return l[imlec] ?? l.find((x) => x.tam) ?? (l.length === 1 ? l[0] : null);
}

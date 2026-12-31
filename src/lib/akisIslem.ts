import { gecerliSatis, type SurecTam } from "./akis";
import { siradakiIs, type Adim, type AdimSonucu, type AkisGorunumu } from "./akisHesap";
import { kendiDisi, yetkiVar, type Yetkili } from "./yetki";

type Gorunum = { surec: SurecTam; akis: AkisGorunumu };

export const satisGorur = (k: Yetkili, x: { saticiId: number | null }) => yetkiVar(k, "satis.gor") && !kendiDisi(k, x.saticiId);
export const teklifGorur = (k: Yetkili, x: { saticiId: number | null }) => yetkiVar(k, "teklif") && !kendiDisi(k, x.saticiId);

/** Bu adımı bu kullanıcı yapabilir mi. Yapamıyorsa düğme çıkmaz, iş "bekleniyor" diye görünür; asıl kontrol açılan ekranın kendisindedir. */
export function adimYapabilir(k: Yetkili, s: SurecTam, a: Pick<Adim, "tur">): boolean {
  const satis = gecerliSatis(s);
  switch (a.tur) {
    case "ELLE": return true;
    case "IZIN": return yetkiVar(k, "izin.al");
    case "TEKLIF": return yetkiVar(k, "teklif");
    case "SATIS": return yetkiVar(k, "satis.arac", "satis.hizli");
    case "ODEME": return !!satis && yetkiVar(k, "tahsilat.al") && satisGorur(k, satis);
    case "FATURA": return !!satis && yetkiVar(k, "satis.fatura") && satisGorur(k, satis);
    case "TESCIL": return yetkiVar(k, "arac.yonet");
    case "TESLIM": return !!satis && yetkiVar(k, "satis.teslim") && (satisGorur(k, satis) || !yetkiVar(k, "satis.gor"));
  }
}

/** Satış ekranı; açık teklif varsa onun bilgileriyle açılır */
export function satisAdresi(k: Yetkili, s: SurecTam): string {
  const teklif = s.teklifler.find((t) => t.durum === "ACIK" && teklifGorur(k, t));
  return `/satislar/yeni?surec=${s.id}${teklif ? `&teklif=${teklif.id}` : ""}`;
}

/** Adımı tamamlatacak ekran ve düğme yazısı; adım o kayıt yapılınca kendiliğinden işaretlenir */
export function adimBaglantisi(k: Yetkili, s: SurecTam, a: AdimSonucu): { href: string; ad: string } | null {
  if (s.durum !== "ACIK" || !adimYapabilir(k, s, a) || (a.tamam && a.tur !== "IZIN")) return null;
  const satis = gecerliSatis(s);
  switch (a.tur) {
    case "ELLE": return null;
    case "IZIN": return { href: `/izinler/al?surec=${s.id}&metin=${a.izinMetniId}`, ad: a.tamam ? "Yenile" : "İmzalat" };
    case "TEKLIF": return satis ? null : { href: `/teklifler/yeni?surec=${s.id}`, ad: "Teklif ver" };
    case "SATIS": return { href: satisAdresi(k, s), ad: "Satışı kaydet" };
    case "ODEME": return satis && { href: `/tahsilat/yeni?satis=${satis.id}`, ad: "Tahsilat al" };
    case "FATURA": return satis && { href: `/satislar/${satis.id}`, ad: "Fatura kes" };
    case "TESCIL": {
      const arac = satis?.kalemler.find((x) => x.arac && x.arac.tescilDurum !== "TESCILLI")?.arac;
      return arac ? { href: `/araclar/${arac.id}/duzenle`, ad: "Tescili işle" } : null;
    }
    case "TESLIM": return satis && { href: `/satislar/${satis.id}#kontrol`, ad: "Kontrol listesini doldur" };
  }
}

/** Adımın yapılacak iş olarak yazılışı; elle eklenen adımlar kendi adıyla görünür */
export function isAdi(a: Pick<Adim, "tur" | "ad">): string {
  switch (a.tur) {
    case "IZIN": return `${a.ad} imzalatılacak`;
    case "TEKLIF": return "Teklif verilecek";
    case "SATIS": return "Satış kaydedilecek";
    case "ODEME": return "Kalan ödeme alınacak";
    case "FATURA": return "Fatura kesilecek";
    case "TESCIL": return "Tescil işlenecek";
    case "TESLIM": return "Teslim öncesi kontrol listesi doldurulacak";
    default: return a.ad;
  }
}
const BEKLEME: Partial<Record<Adim["tur"], string>> = { SATIS: "Satış kaydı", ODEME: "Ödeme", FATURA: "Muhasebeden fatura", TESCIL: "Tescil", TESLIM: "Teslim kontrolü", TEKLIF: "Teklif" };
export const beklemeAdi = (l: readonly Pick<Adim, "tur" | "ad">[]) => {
  const adlar = l.map((a, i) => { const ad = BEKLEME[a.tur]; return !ad ? a.ad : i ? ad.toLocaleLowerCase("tr-TR") : ad; });
  return `${adlar.join(" ve ")} bekleniyor`;
};

export const isDurumu = (k: Yetkili, g: Gorunum) => siradakiIs(g.akis, !!gecerliSatis(g.surec), (a) => adimYapabilir(k, g.surec, a));

/**
 * Hatalı giriş sınırı. İki katmanlıdır:
 *  - hesap başına: Kullanici.hataliDeneme / kilitBitis (veritabanında, program kapansa da sürer; lib/oturum.ts)
 *  - bilgisayar başına: aynı adresten çok sayıda hesap adı denenmesin diye bellekte sayılır
 * Doğru giriş engellenmesin diye ikisi de kendiliğinden kalkar; kalıcı kilit yoktur.
 */
export const HESAP_LIMIT = 5;
export const ADRES_LIMIT = 30;
export const KILIT_DAKIKA = 10;
export const KILIT_MS = KILIT_DAKIKA * 60_000;

/** Türkçe klavyede Caps Lock ile yazılan ad da tanınır: "ALİ", "ALI" ve "ali" aynı hesaptır */
export const kullaniciAdiDuzelt = (ad: string) => ad.trim().replace(/[İIı]/g, "i").toLowerCase();

/** Hatalı denemeden sonra hesabın yeni sayacı */
export const sonrakiSayac = (hataliDeneme: number, simdi: Date) =>
  hataliDeneme + 1 >= HESAP_LIMIT ? { hataliDeneme: 0, kilitBitis: new Date(simdi.getTime() + KILIT_MS) } : { hataliDeneme: hataliDeneme + 1, kilitBitis: null };

export const kilitMetni = (bitis: Date, simdi = new Date()) =>
  `Çok fazla hatalı deneme. ${Math.max(1, Math.ceil((bitis.getTime() - simdi.getTime()) / 60_000))} dakika sonra tekrar deneyin.`;

/** Bellekteki sayaç: anahtar için ilk hatadan başlayan sürede en çok `limit` hata */
export class HataSayaci {
  private kayit = new Map<string, { adet: number; bitis: number }>();
  constructor(private limit: number, private sure = KILIT_MS, private enCok = 5000) {}

  /** Sınır aşıldıysa açılacağı an, değilse null */
  engel(anahtar: string, simdi = Date.now()): Date | null {
    const x = this.kayit.get(anahtar);
    return x && x.bitis > simdi && x.adet >= this.limit ? new Date(x.bitis) : null;
  }

  sil(anahtar: string) { this.kayit.delete(anahtar); }

  hata(anahtar: string, simdi = Date.now()) {
    const x = this.kayit.get(anahtar);
    if (x && x.bitis > simdi) { x.adet++; return; }
    if (this.kayit.size >= this.enCok) {
      for (const [a, y] of this.kayit) if (y.bitis <= simdi) this.kayit.delete(a);
      if (this.kayit.size >= this.enCok) this.kayit.delete(this.kayit.keys().next().value!);
    }
    this.kayit.set(anahtar, { adet: 1, bitis: simdi + this.sure });
  }
}

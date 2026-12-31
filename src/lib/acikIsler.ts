/**
 * Açık işler: yarım kalan formlar başka ekrana geçince silinmez, burada durur ve üst çubuktan geri açılır.
 * Bu dosya yalnız kuralları tutar (ekran yok); çizimi components/AcikIsler.tsx yapar. Bilgi bellekte kalır,
 * diske yazılmaz: çıkış yapılınca ya da kullanıcı değişince kaybolur.
 *
 * tur "rota": adresi olan pencere (@pencere). "ic": sayfadaki düğmeyle açılan pencere. "tam": tam sayfa form (satış ekranı).
 * sahip: formu şu an sayfada tutan bileşen. Sayfa değişince sahip gider; dokunulmuş form kalır, dokunulmamış olan silinir.
 */
export type IsTuru = "rota" | "ic" | "tam";
export type AcikIs<I = unknown> = {
  id: number; tur: IsTuru;
  /** aynı form ikinci kez açılmasın diye karşılaştırılan ad */
  anahtar: string; adres: string;
  /** pencerenin göründüğü ekran; başka ekrana geçilince arkaya alınır */
  yol: string;
  icerik: I; genislik?: string;
  /** sayfa içi pencerenin değişmeyen başlığı */
  baslik: string;
  /** çubukta görünen ad: başlık ve müşteri */
  ad: string;
  sahip: object | null; dokunuldu: boolean; degisti: boolean;
  /** yarım kalan form yeniden istendi: "kaldığı yerden açıldı" bilgisi gösterilir */
  devam: boolean;
  /** içerik baştan kurulsun diye artar */
  surum: number;
};
type Istek<I> = Pick<AcikIs<I>, "tur" | "anahtar" | "adres" | "yol" | "icerik"> & { baslik?: string; genislik?: string };

/** /musteriler/5/birlestir ile /musteriler/9/birlestir aynı ekrandır */
const kalip = (adres: string) => adres.split("?")[0].replace(/\d+/g, "#");

export class AcikIsler<I = unknown> {
  private l: AcikIs<I>[] = [];
  private dinleyen = new Set<() => void>();
  private sayac = 0;
  private taze = new Map<number, I>(); // yeniden istenen formun boş hali
  private donuk = new Set<number>(); // geri açılan yarım form: kullanıcı kaydedene kadar yeni gelen içerik yazılanı ezmesin
  private istenen: number | null = null;
  private ayrilan: { is: AcikIs<I>; etkilesim: boolean } | null = null;
  /** önde duran pencere */
  onde: number | null = null;
  /** son tıklama ya da tuşun yapıldığı iş */
  etkilesim: number | null = null;
  /** pencere kapandığı için program bir adım geri dönüyor (kullanıcının geri tuşu değil) */
  kapaniyor = false;

  private dugmeler = new Map<string, number>();
  /** Aynı pencereyi açan düğmeler sayılır; birden çoksa hangi satırın formu olduğu içerikten ayırt edilmelidir */
  dugme(ad: string, fark: 1 | -1) { this.dugmeler.set(ad, (this.dugmeler.get(ad) ?? 0) + fark); }
  tekDugme = (ad: string) => (this.dugmeler.get(ad) ?? 0) <= 1;

  liste = () => this.l;
  abone = (f: () => void) => { this.dinleyen.add(f); return () => { this.dinleyen.delete(f); }; };
  bul = (id: number | null) => this.l.find((x) => x.id === id);
  sahipli = (s: object) => this.l.find((x) => x.sahip === s);
  /** ekranda görünen iş mi */
  gorunur = (x: AcikIs<I>) => (x.tur === "tam" ? !!x.sahip : x.id === this.onde);
  kaydedilmemis = () => this.l.filter((x) => x.degisti);

  private haber(l = this.l) { this.l = [...l]; for (const f of this.dinleyen) f(); }
  private yaz(id: number, d: Partial<AcikIs<I>>) { this.haber(this.l.map((x) => (x.id === id ? { ...x, ...d } : x))); }

  /** Formu açar; aynısı yarım duruyorsa onu geri getirir. */
  ac(sahip: object, p: Istek<I>) {
    const pencere = p.tur !== "tam";
    const ayni = this.l.filter((x) => x.tur === p.tur && !x.sahip && (p.tur === "ic" ? x.anahtar === p.anahtar : x.adres === p.adres));
    const eski = ayni.find((x) => x.id === this.istenen) ?? ayni.find((x) => x.anahtar === p.anahtar) ?? ayni[0];
    const secilerek = eski?.id === this.istenen;
    this.istenen = null;
    if (eski) {
      if (eski.degisti) { this.donuk.add(eski.id); this.taze.set(eski.id, p.icerik); }
      if (pencere) this.onde = eski.id;
      this.yaz(eski.id, { sahip, yol: p.yol, devam: !secilerek, ...(eski.degisti ? {} : { icerik: p.icerik }) });
      return;
    }
    // pencerenin içinden müşteri değiştirmek gibi: aynı ekran yeni adresle, eskisinin yerine geçer
    const a = this.ayrilan;
    if (a?.etkilesim && a.is.tur === p.tur && p.tur === "rota" && kalip(a.is.adres) === kalip(p.adres)) {
      this.ayrilan = null;
      const yeni = { ...a.is, ...p, baslik: p.baslik ?? "", sahip, degisti: false, dokunuldu: a.is.dokunuldu, devam: false, surum: a.is.surum + 1 };
      this.unut(a.is.id);
      this.onde = yeni.id;
      this.haber([...this.l.filter((x) => x.id !== yeni.id), yeni]);
      return;
    }
    this.ekle(sahip, p);
  }
  private ekle(sahip: object, p: Istek<I>) {
    const id = ++this.sayac;
    if (p.tur !== "tam") this.onde = id;
    this.haber([...this.l, { baslik: "", ad: "", ...p, id, sahip, dokunuldu: false, degisti: false, devam: false, surum: 0 }]);
  }

  /**
   * Formu tutan sayfa yeniden çizildi. Yalnız sorgusu değişen adreste (?cari=5) Next sayfayı yeniden kurmaz: pencerenin
   * içinden değiştirildiyse aynı iş sürer, dışarıdan gelindiyse yarım form ayrılır ve yenisi açılır.
   */
  yenile(sahip: object, p: Istek<I>) {
    const x = this.sahipli(sahip);
    if (!x) return this.ac(sahip, p);
    if (x.adres === p.adres) return this.guncelle(sahip, p.icerik);
    if (p.tur === "rota" && this.etkilesim === x.id) {
      this.unut(x.id);
      return this.yaz(x.id, { adres: p.adres, anahtar: p.anahtar, icerik: p.icerik, devam: false });
    }
    this.ayril(sahip);
    this.ayrilan = null;
    this.ac(sahip, p);
  }

  /** Sayfa yenilenince içerik de yenilenir; yazılanlar durur */
  guncelle(sahip: object, icerik: I) {
    const x = this.sahipli(sahip);
    if (!x || x.icerik === icerik || this.taze.get(x.id) === icerik) return;
    if (this.donuk.has(x.id)) { this.taze.set(x.id, icerik); return; }
    this.yaz(x.id, { icerik });
  }

  /** Formu tutan sayfa gitti */
  ayril(sahip: object) {
    const x = this.sahipli(sahip);
    if (!x) return;
    const ayrilan = this.ayrilan = { is: x, etkilesim: this.etkilesim === x.id };
    setTimeout(() => { if (this.ayrilan === ayrilan) this.ayrilan = null; }, 0); // yerine geçen aynı anda açılır
    if (x.id === this.onde && x.tur !== "ic") this.onde = null;
    if (x.dokunuldu) this.yaz(x.id, { sahip: null, devam: false });
    else if (x.tur === "ic" && x.id === this.onde) this.yaz(x.id, { sahip: null }); // sayfa değiştiyse az sonra ekranDegisti siler
    else this.haber(this.l.filter((y) => y.id !== x.id));
  }

  /** Başka ekrana geçildi: öndeki pencere arkaya alınır, dokunulmamışsa kapanır */
  ekranDegisti(yol: string) {
    const x = this.bul(this.onde);
    if (!x || x.yol === yol || (x.tur === "rota" && x.sahip)) return;
    this.onde = null;
    this.haber(x.dokunuldu ? this.l : this.l.filter((y) => y !== x));
  }

  /**
   * Geçmişte bir pencerenin adımına gelindi. Üst üste açılan pencerelerden üstteki kapandıysa alttaki yarım form geri
   * gelir (true). Kullanıcının geri tuşunda pencere adımı atlanır, alttaki ekrana gidilir (false); form çubukta durur.
   */
  geriGelinen(adres: string): boolean {
    const x = this.kapaniyor && [...this.l].reverse().find((y) => y.tur === "rota" && !y.sahip && y.adres === adres);
    if (x) this.istenen = x.id;
    return !!x;
  }

  kucult(id: number) {
    if (this.onde === id) this.onde = null;
    this.yaz(id, { dokunuldu: true, devam: false });
  }

  /** Çubuktan seçildi. Adresi olan iş için gidilecek adresi döndürür; gidilmesi gerekmiyorsa null. */
  goster(id: number, yol: string): string | null {
    const x = this.bul(id);
    if (!x) return null;
    if (x.tur !== "tam") this.onde = id;
    if (x.tur === "ic" || x.sahip) { this.yaz(id, { yol, devam: false }); return null; }
    // aynı adreste ikinci bir form önde: yer değiştirirler
    const yerinde = this.l.find((y) => y.sahip && y.tur === x.tur && y.adres === x.adres);
    if (yerinde) {
      const { sahip } = yerinde;
      this.haber(this.l.filter((y) => y !== yerinde || y.dokunuldu).map((y) => (y === yerinde ? { ...y, sahip: null, devam: false } : y.id === id ? { ...y, sahip, devam: false } : y)));
      return null;
    }
    this.istenen = id;
    this.yaz(id, { yol: x.adres.split("?")[0], devam: false });
    return x.adres;
  }

  /** Yarım form durur, yanında aynı formun boşu açılır */
  ikinci(id: number) {
    const x = this.bul(id);
    if (!x?.sahip) return;
    const { sahip } = x;
    this.yaz(id, { sahip: null, anahtar: `${x.anahtar}~${id}`, devam: false });
    this.ekle(sahip, { tur: x.tur, anahtar: x.anahtar, adres: x.adres, yol: x.yol, icerik: this.taze.get(id) ?? x.icerik, baslik: x.baslik, genislik: x.genislik });
    this.unut(id);
  }

  dokun(id: number, degisti: boolean) {
    const x = this.bul(id);
    if (x && (!x.dokunuldu || (degisti && !x.degisti))) this.yaz(id, { dokunuldu: true, degisti: x.degisti || degisti });
  }
  /** form gönderildi: sunucudan gelen yeni içerik artık işlensin */
  gonderildi(id: number) { this.unut(id); }
  /** iş kaydedildi ama ekranda duruyor (ekleme yapıp aynı sayfada kalan formlar) */
  kaydedildi(id: number) { if (this.bul(id)) this.yaz(id, { dokunuldu: false, degisti: false, devam: false }); }
  adla(id: number, ad: string) { const x = this.bul(id); if (x && x.ad !== ad) this.yaz(id, { ad }); }

  /** Kapatıldı ya da kaydedildi */
  kaldir(id: number) {
    const x = this.bul(id);
    if (!x) return;
    if (this.onde === id) this.onde = null;
    this.unut(id);
    this.haber(this.l.filter((y) => y.id !== id));
  }
  private unut(id: number) { this.donuk.delete(id); this.taze.delete(id); }
  /** Kullanıcı değişti: hiçbir şey sorulmadan silinir */
  temizle() { this.onde = null; this.donuk.clear(); this.taze.clear(); this.haber([]); }
}

/**
 * Sayfa içi pencerenin aynı kayda ait olup olmadığı içeriğinin verisinden anlaşılır (kayıt no, ad). tam false: içinde
 * okunamayan bir şey (işlev, henüz gelmemiş bölüm) var; ekranda aynı düğmeden birkaç tane varsa bu ize güvenilmez.
 */
export function icerikIzi(icerik: unknown): { iz: string; tam: boolean } {
  let tam = true;
  const iz = JSON.stringify(icerik, (a, d: unknown) => {
    if (a.startsWith("_") || a === "ref" || a === "$$typeof") return undefined;
    // öğenin türü (hangi form) düğme ve başlıktan bellidir, kaydı ayırt etmez
    if (a === "type" && typeof d !== "string") return undefined;
    if (typeof d === "function" || typeof d === "symbol" || (d && typeof d === "object" && ("then" in d || "_payload" in d))) { tam = false; return undefined; }
    return d;
  });
  return { iz: iz ?? "", tam };
}

/** Bu bağlantı ekran değiştirmez, dosya indirir; "kaydedilmedi" diye sorulmaz */
export const dosyaAdresi = (yol: string) => /(^|\/)(excel|csv|xml|pdf|dosya|sablon|liste-excel)(\/|$)/.test(yol);

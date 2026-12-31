import { bolumRaporu } from "./hesapBolum";
import { yetkiVar, type Yetki, type Yetkili } from "./yetki";

/**
 * Modül haritası: üst menü ve dar ekrandaki modül kutuları buradan üretilir.
 * Yeni modül eklenince yalnızca bu listeye eklenir. yetki boşsa herkes görür (birden çoksa biri yeterlidir);
 * sayfaların kendi yetki kontrolü ayrıca geçerlidir, buradaki yetki onunla aynı tutulur.
 */
export type Baglanti = { href: string; ad: string; yetki?: Yetki[]; cokluDepo?: true /* yalnız "Birden fazla depo" ayarı açıkken görünür */ };
export type Modul = { ad: string; aciklama: string; ana: Baglanti; islemler: Baglanti[]; yakinda?: boolean; menuAd?: string /* üst menüde kısa ad */; ustteYok?: true /* üst menüde yer tutmaz; İş takibi listesinden ve ana ekrandaki kutulardan açılır */ };

export const MODULLER: Modul[] = [
  {
    ad: "İş akışı",
    aciklama: "Görüşmeden teslime satış süreci, KVKK ve diğer müşteri izinleri",
    ana: { href: "/akis", ad: "İş akışı paneli", yetki: ["akis"] },
    islemler: [
      { href: "/akis/yeni", ad: "Yeni görüşme", yetki: ["akis"] },
      { href: "/izinler", ad: "İzinler ve İYS", yetki: ["izin.yonet"] },
      { href: "/raporlar?modul=akis", ad: "Raporlar", yetki: ["akis"] },
    ],
  },
  {
    ad: "Satış",
    aciklama: "Araç, parça ve hizmet satışı, fatura, iade",
    ana: { href: "/satislar", ad: "Satışlar", yetki: ["satis.gor", "satis.teslim"] },
    islemler: [
      { href: "/satislar/yeni", ad: "Yeni satış", yetki: ["satis.arac", "satis.hizli"] },
      { href: "/musteri-siparis", ad: "Müşteri siparişleri", yetki: ["musteriSiparisi"] },
      { href: "/satislar?durum=KAYITLI", ad: "Fatura kesilecekler", yetki: ["satis.fatura"] },
      { href: "/satislar/iadeler", ad: "Müşteri iadeleri", yetki: ["satis.gor"] },
      { href: "/irsaliye", ad: "Sevk irsaliyeleri", yetki: ["irsaliye"] },
      { href: "/raporlar?modul=satis", ad: "Raporlar", yetki: ["satis.gor"] },
    ],
  },
  {
    ad: "Teknik servis",
    menuAd: "Servis",
    aciklama: "Servis kabul, iş emri, parça ve işçilik, teslim",
    ana: { href: "/servis", ad: "Teknik servis", yetki: ["servis.islem"] },
    islemler: [
      { href: "/servis/yeni", ad: "Servis kabul", yetki: ["servis.islem"] },
      { href: "/servis?gorunum=pano", ad: "Servis panosu", yetki: ["servis.islem"] },
      { href: "/servis/randevu", ad: "Randevular", yetki: ["servis.islem"] },
      { href: "/musteri-siparis", ad: "Müşteri siparişleri", yetki: ["musteriSiparisi"] },
      { href: "/servis/isler", ad: "Hazır işler", yetki: ["servis.paket"] },
      { href: "/servis/garanti", ad: "Garanti talepleri", yetki: ["servis.garanti"] },
      { href: "/servis?durum=HAZIR", ad: "Teslime hazırlar", yetki: ["servis.islem"] },
      { href: "/raporlar?modul=servis", ad: "Raporlar", yetki: ["servis.islem"] },
    ],
  },
  {
    ad: "Teklif",
    aciklama: "Fiyat teklifi, satışa dönüşüm",
    ana: { href: "/teklifler", ad: "Teklifler", yetki: ["teklif"] },
    islemler: [
      { href: "/teklifler/yeni", ad: "Yeni teklif", yetki: ["teklif"] },
      { href: "/raporlar?modul=teklif", ad: "Raporlar", yetki: ["teklif"] },
    ],
  },
  {
    ad: "Tahsilat ve cari",
    menuAd: "Tahsilat",
    aciklama: "Tahsilat, senet/çek, açık alacaklar",
    ana: { href: "/tahsilat", ad: "Tahsilat", yetki: ["tahsilat.al"] },
    islemler: [
      { href: "/tahsilat/yeni", ad: "Tahsilat al", yetki: ["tahsilat.al"] },
      { href: "/tahsilat/onay", ad: "Ödeme onayı", yetki: ["tahsilat.onay"] },
      { href: "/cek-senet", ad: "Çek ve senet", yetki: ["tahsilat.al"] },
      { href: "/tahsilat/cariler", ad: "Cari bakiyeler", yetki: ["cari.bakiye"] },
      { href: "/raporlar?modul=tahsilat", ad: "Raporlar", yetki: ["tahsilat.al"] },
    ],
  },
  {
    ad: "Kasa",
    aciklama: "Eldeki nakit, masraf, bankaya yatırma",
    ana: { href: "/kasa", ad: "Kasa", yetki: ["finans.gor"] },
    islemler: [
      { href: "/finans/hareket?bolum=kasa&tur=CIKIS", ad: "Masraf / ödeme gir", yetki: ["finans.islem"] },
      { href: "/finans/masraflar", ad: "Masraflar", yetki: ["finans.gor"] },
      { href: "/cari-fis/yeni?tur=MASRAF", ad: "Sonra ödenecek masraf faturası", yetki: ["finans.islem"] },
      { href: "/finans/hareket?bolum=kasa&tur=VIRMAN", ad: "Bankaya yatır", yetki: ["finans.islem"] },
      { href: "/finans/tekrar", ad: "Tekrarlayan giderler", yetki: ["finans.islem"] },
      { href: "/finans/sayim", ad: "Kasayı say (gün sonu)", yetki: ["finans.islem"] },
      { href: bolumRaporu("kasa"), ad: "Kasa raporu", yetki: ["finans.gor"] },
    ],
  },
  {
    ad: "Banka",
    aciklama: "Banka, POS ve kredi kartı hesapları, verilen çek ve senetler",
    ana: { href: "/banka", ad: "Banka", yetki: ["finans.gor"] },
    islemler: [
      { href: "/finans/hareket?bolum=banka&tur=CIKIS", ad: "Masraf / ödeme gir", yetki: ["finans.islem"] },
      { href: "/finans/hareket?bolum=banka&tur=VIRMAN", ad: "Bankadan çek / virman", yetki: ["finans.islem"] },
      { href: "/cek-senet", ad: "Çek ve senet", yetki: ["finans.gor"] },
      { href: bolumRaporu("banka"), ad: "Banka raporu", yetki: ["finans.gor"] },
    ],
  },
  {
    ad: "Müşteriler",
    aciklama: "Cari kartlar, ekstre",
    ana: { href: "/musteriler", ad: "Müşteriler", yetki: ["cari.gor"] },
    islemler: [
      { href: "/musteriler/yeni", ad: "Yeni müşteri", yetki: ["cari.duzenle"] },
      { href: "/cari-fis", ad: "Cari fişleri (dekont, virman)", yetki: ["finans.gor"] },
      { href: "/raporlar?modul=cari", ad: "Raporlar", yetki: ["cari.gor"] },
    ],
  },
  {
    ad: "Araçlar",
    aciklama: "Şase bazlı araç stoğu, konum, QR etiket",
    ana: { href: "/araclar", ad: "Araçlar", yetki: ["arac.gor"] },
    islemler: [
      { href: "/araclar/fatura", ad: "Faturayla araç girişi", yetki: ["arac.yonet"] },
      { href: "/araclar/yeni", ad: "Elle araç girişi", yetki: ["arac.yonet"] },
      { href: "/araclar/yukle", ad: "Excel'den araç yükle", yetki: ["arac.yonet"] },
      { href: "/araclar/alis-iade", ad: "Tedarikçiye araç iadeleri", yetki: ["arac.iade"] },
      { href: "/raporlar?modul=arac", ad: "Raporlar", yetki: ["arac.gor"] },
    ],
  },
  {
    ad: "Stok",
    aciklama: "Parça, aksesuar, hizmet kartları",
    ana: { href: "/stok", ad: "Stok", yetki: ["stok.gor"] },
    islemler: [
      { href: "/stok/siparis", ad: "Satın alma siparişi", yetki: ["stok.siparis"] },
      { href: "/musteri-siparis", ad: "Müşteri siparişleri", yetki: ["musteriSiparisi"] },
      { href: "/stok/kabul", ad: "Mal kabul", yetki: ["stok.kabul"] },
      { href: "/stok/giris/yeni", ad: "Stok girişi", yetki: ["stok.giris"] },
      { href: "/stok/alis-iade", ad: "Alış iadeleri", yetki: ["alis.iade"] },
      { href: "/irsaliye", ad: "Sevk irsaliyeleri", yetki: ["irsaliye"] },
      { href: "/stok/yeni", ad: "Yeni ürün / hizmet", yetki: ["stok.kart"] },
      { href: "/stok/fiyat", ad: "Toplu fiyat değiştir", yetki: ["stok.fiyat"] },
      { href: "/stok/sayim", ad: "Sayım", yetki: ["stok.sayim"] },
      { href: "/stok/transfer", ad: "Depo transferi", yetki: ["stok.transfer"], cokluDepo: true },
      { href: "/stok/etiket", ad: "Etiket bas", yetki: ["stok.gor"] },
      { href: "/raporlar?modul=stok", ad: "Raporlar", yetki: ["stok.gor"] },
    ],
  },
  {
    ad: "Personel",
    aciklama: "Personel kartları, izinler, maaş, avans ve ödemeler",
    ana: { href: "/personel", ad: "Personel", yetki: ["personel.gor"] },
    islemler: [
      { href: "/personel/yeni", ad: "Yeni personel", yetki: ["personel.duzenle"] },
      { href: "/personel/izinler", ad: "İzinler", yetki: ["personel.gor"] },
      { href: "/personel/tahakkuk", ad: "Aylık maaş yazma", yetki: ["personel.maasIslem"] },
      { href: "/personel/odeme", ad: "Maaş ödeme", yetki: ["personel.maasIslem"] },
      { href: "/raporlar?modul=personel", ad: "Raporlar", yetki: ["personel.gor"] },
    ],
  },
  {
    ad: "Görevler",
    ustteYok: true,
    aciklama: "Kişilere verilen işler, son günü ve sonucu",
    ana: { href: "/gorevler", ad: "Görevler" },
    islemler: [
      { href: "/gorevler/yeni", ad: "Yeni görev" },
      { href: "/raporlar?modul=gorev", ad: "Raporlar", yetki: ["gorev.ver"] },
    ],
  },
  {
    ad: "E-fatura",
    aciklama: "Kesilen faturalar ve durumları, tedarikçilerden gelen faturalar",
    ana: { href: "/efatura", ad: "Gelen e-faturalar", yetki: ["efatura.gelen"] },
    islemler: [
      { href: "/efatura/giden", ad: "Kesilen e-faturalar", yetki: ["satis.fatura"] },
      { href: "/ayarlar/efatura", ad: "E-fatura ayarları", yetki: ["ayarlar"] },
    ],
  },
  {
    ad: "Raporlar",
    aciklama: "Her modülün ayrıntılı raporları, Excel ve yazdırma",
    ana: { href: "/raporlar", ad: "Raporlar", yetki: ["akis", "izin.yonet", "satis.gor", "teklif", "servis.islem", "tahsilat.al", "cari.gor", "finans.gor", "arac.gor", "stok.gor", "kullanici.yonet", "personel.gor", "gorev.ver"] },
    islemler: [],
  },
  {
    ad: "Analiz",
    aciklama: "Stok yaşlandırma, kârlılık, ABC, teklif hunisi",
    ana: { href: "/analiz", ad: "Analiz", yetki: ["analiz"] },
    islemler: [],
  },
  {
    ad: "Ayarlar",
    aciklama: "Firma, oranlar, tanımlar, kullanıcılar",
    ana: { href: "/ayarlar", ad: "Ayarlar", yetki: ["ayarlar"] },
    islemler: [
      { href: "/ayarlar/satis", ad: "Satış ayarları", yetki: ["ayarlar"] },
      { href: "/ayarlar/akis", ad: "İş akışı ve izin metinleri", yetki: ["ayarlar"] },
      { href: "/ayarlar/stok", ad: "Stok ayarları", yetki: ["ayarlar"] },
      { href: "/ayarlar/finans", ad: "Finans ayarları", yetki: ["ayarlar"] },
      { href: "/ayarlar/yazdirma", ad: "Yazdırılan belgeleri düzenle", yetki: ["ayarlar"] },
      { href: "/ayarlar/servis", ad: "Servis ayarları", yetki: ["ayarlar"] },
      { href: "/ayarlar/kisayollar", ad: "Kısayol tuşları", yetki: ["ayarlar"] },
      { href: "/ayarlar/kullanicilar", ad: "Kullanıcılar", yetki: ["kullanici.yonet"] },
    ],
  },
];

type Kisi = Pick<Yetkili, "rol" | "yetkiler" | "kapali"> & { cokluDepo?: boolean };
export const gorur = (k: Kisi, b: Baglanti) => (!b.cokluDepo || !!k.cokluDepo) && (!b.yetki?.length || yetkiVar(k, ...b.yetki));

/** Kişinin üst menü tercihi: modül adları. Yetkiyi etkilemez, yalnız sıra ve yer değiştirir. */
export type MenuTercihi = { sira: string[]; gizli: string[] };

/** Modülleri kişinin sırasına dizer. Tercihte olmayan modül (yeni eklenen ya da yetkisi sonradan verilen) varsayılan sırada kendinden öncekinin ardına girer. */
function sirala<T extends { ad: string }>(liste: T[], sira: readonly string[]): T[] {
  const sonuc = [...new Set(sira)].flatMap((ad) => liste.find((m) => m.ad === ad) ?? []);
  liste.forEach((m, i) => {
    if (!sonuc.includes(m)) sonuc.splice(i ? sonuc.indexOf(liste[i - 1]) + 1 : 0, 0, m);
  });
  return sonuc;
}

/** Kullanıcının erişebildiği modüller ve işlemleri, kendi sırasıyla */
export function modulleri(k: Kisi, tercih?: MenuTercihi) {
  // ana sayfasına yetkisi olmayan ama bir işlemine olan kullanıcıda modül o işlemle açılır (ör. yalnız Kullanıcılar ayarı)
  const hepsi = MODULLER.map((m) => {
    const islemler = m.islemler.filter((i) => gorur(k, i));
    return { ...m, ana: gorur(k, m.ana) ? m.ana : islemler[0], islemler };
  });
  return sirala(hepsi, tercih?.sira ?? []).filter((m) => m.yakinda || m.ana);
}

/**
 * Menü düzenleme formundan kaydedilecek tercih. sira: formdaki modüller yeni sırasıyla, gosterilen: menüde kalacaklar.
 * Kişinin şu an göremediği modüllerin eski tercihi korunur. Varsayılan sıra boş saklanır; varsayılan ileride değişirse kişi onu görür.
 */
export function menuTercihi(k: Kisi, eski: MenuTercihi, sira: string[], gosterilen: string[]): MenuTercihi {
  const acik = menuOgeleri(k).flatMap((o) => (o.ustteYok ? [] : o.modul ?? []));
  const yeni = sirala(modulleri(k).filter((m) => acik.includes(m.ad)), sira).map((m) => m.ad);
  // üst menüde yer tutmayan modülün sırası olmaz, kayda da yazılmaz
  const sirali = MODULLER.filter((m) => !m.ustteYok);
  const tam = sirala(sirali, eski.sira).map((m) => (acik.includes(m.ad) ? yeni.shift()! : m.ad));
  return {
    sira: tam.every((ad, i) => ad === sirali[i].ad) ? [] : tam,
    gizli: sirali.map((m) => m.ad).filter((ad) => (acik.includes(ad) ? !gosterilen.includes(ad) : eski.gizli.includes(ad))),
  };
}

/** Üst çubuktaki düğme: araç, parça ve hizmet aynı ekranda; fatura kesebilen kişi faturasını da oradan işler */
export const YENI_SATIS: Baglanti = { href: "/satislar/yeni", ad: "Yeni satış", yetki: ["satis.arac", "satis.hizli"] };

export type MenuOgesi = { ad: string; modul?: string; href: string; islemler: Baglanti[]; gizli?: boolean; ustteYok?: true };

/** Üst menü: ana ekran + modüller; her modülün işlemleri açılan listede. gizli olanlar menünün sonundaki "Diğer" altında durur. */
export function menuOgeleri(k: Kisi, tercih?: MenuTercihi): MenuOgesi[] {
  return [
    { ad: "Ana ekran", href: "/", islemler: [] },
    ...modulleri(k, tercih).filter((m) => !m.yakinda).map((m) => ({ ad: m.menuAd ?? m.ad, modul: m.ad, href: m.ana.href, islemler: m.islemler, gizli: tercih?.gizli.includes(m.ad), ...(m.ustteYok ? { ustteYok: m.ustteYok } : {}) })),
  ];
}

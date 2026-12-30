import "server-only";
import { HESAP_TUR_AD, hesapYolu } from "../../hesapBolum";
import { yuzde } from "../../bicim";
import { belgeNoGoster } from "../../belgeSeriHesap";
import { aracVergisi } from "../../aracAlisIadeHesap";
import { db } from "../../db";
import { para } from "../../normalize";
import { EVRAK_DURUM, evrakDurumu } from "../../cekSenetHesap";
import { gunFarki, trKunye } from "../../panoHesap";
import { gunAraligi } from "../donem";
import type { Rapor, Satir } from "../tur";
import { GECERLI, KALEM_VERGI, evet, kalemVergisi, s0, satisBelgeNo, satisBelgesi, topla } from "./ortak";
import { garantiBedelleri } from "../../garanti";
import { kurFarkiKayitlari } from "./doviz";

const KAYNAK_AD = { MANUEL: "Elle girilen", TAHSILAT: "Tahsilat", GERI_ODEME: "İade ödemesi", VIRMAN: "Virman", ENTEGRASYON: "Banka entegrasyonu", CEK_SENET: "Çek / senet ödemesi", PERSONEL: "Personel" } as const;

const hareketler: Rapor = {
  a: "hesap-hareketleri", modul: "finans", ad: "Kasa ve banka hareketleri", yetki: ["finans.gor"], donem: { ad: "Tarih", varsayilan: "ay" }, sirala: "-tarih", olcu: "giris", paraBirimi: "para",
  aciklama: "Bütün hesapların giriş ve çıkışları: tahsilat, masraf, gelir, ödeme, virman. İptal edilen hareketler girmez. Virman bir hesaptan çıkıp diğerine girdiği için toplam girişi ve çıkışı şişirir; gerçek gelir gider için virmanı süzün.",
  kolonlar: [
    { a: "tarih", ad: "Tarih", tur: "tarih" },
    { a: "hesap", ad: "Hesap", tur: "metin", suz: true, grup: true },
    { a: "hesapTuru", ad: "Hesap türü", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "yon", ad: "Yön", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "kaynak", ad: "Kaynak", tur: "metin", suz: true, grup: true },
    { a: "kategori", ad: "Gelir / gider türü", tur: "metin", suz: true, grup: true },
    { a: "yontem", ad: "Ödeme yöntemi", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "cari", ad: "Cari", tur: "metin", grup: true },
    { a: "belge", ad: "Belge / dekont no", tur: "metin", gizli: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin" },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "para", ad: "Para birimi", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "giris", ad: "Giriş", tur: "tutar", top: "toplam" },
    { a: "cikis", ad: "Çıkış", tur: "tutar", top: "toplam" },
    { a: "net", ad: "Net", tur: "tutar", top: "toplam" },
  ],
  hazir: [
    { ad: "Hareket listesi", sorgu: "" },
    { ad: "Yalnız kasa", sorgu: "s_hesapTuru=Kasa" },
    { ad: "Yalnız banka", sorgu: "s_hesapTuru=Banka hesabı&s_hesapTuru=POS&s_hesapTuru=Kredi kartı" },
    { ad: "Masraflar, türüne göre", sorgu: "s_kaynak=Elle girilen&s_yon=Çıkış&g1=kategori&gor=ozet&sirala=-cikis" },
    { ad: "Aylık nakit akışı (12 ay)", sorgu: "donem=365&s_kaynak=Elle girilen&s_kaynak=Tahsilat&s_kaynak=İade ödemesi&s_kaynak=Banka entegrasyonu&s_kaynak=Çek / senet ödemesi&s_kaynak=Personel&g1=tarih@ay&gor=ozet" },
    { ad: "Hesap ve güne göre", sorgu: "g1=hesap&g2=tarih@gun&gor=ozet" },
    { ad: "Aya ve gider türüne göre", sorgu: "donem=365&s_kaynak=Elle girilen&g1=tarih@ay&g2=kategori&gor=ozet" },
  ],
  veri: async (b) =>
    (await db.hesapHareketi.findMany({ where: { iptalZamani: null, tarih: { gte: b.bas, lt: b.bit } }, include: { hesap: { select: { id: true, ad: true, tur: true, paraBirimi: true } }, kategori: { select: { ad: true } }, tanim: { select: { ad: true } }, tahsilat: { select: { tanim: { select: { ad: true } } } }, geriOdeme: { select: { tanim: { select: { ad: true } } } }, cari: { select: { unvan: true } } } })).map((h): Satir => {
      const giris = s0(h.giris), cikis = s0(h.cikis);
      return { _yol: hesapYolu(h.hesap), tarih: h.tarih, hesap: h.hesap.ad, hesapTuru: HESAP_TUR_AD[h.hesap.tur], yon: giris > 0 ? "Giriş" : "Çıkış", kaynak: KAYNAK_AD[h.kaynak], kategori: h.kategori?.ad ?? null, yontem: (h.tanim ?? h.tahsilat?.tanim ?? h.geriOdeme?.tanim)?.ad ?? null, cari: h.cari?.unvan ?? null, belge: h.belgeSeriNo ?? h.belgeNo, aciklama: h.aciklama, kaydeden: h.kaydeden, para: h.hesap.paraBirimi, giris, cikis, net: para(giris - cikis) };
    }),
};

const bakiyeler: Rapor = {
  a: "hesap-bakiyeleri", modul: "finans", ad: "Hesap bakiyeleri", yetki: ["finans.gor"], donem: { ad: "Dönem", varsayilan: "ay" }, sirala: "hesap", olcu: "kapanis", paraBirimi: "para",
  aciklama: "Her hesabın dönem başı bakiyesi, dönemdeki giriş ve çıkışı, dönem sonu bakiyesi.",
  kolonlar: [
    { a: "hesap", ad: "Hesap", tur: "metin" },
    { a: "tur", ad: "Tür", tur: "metin", suz: true, grup: true },
    { a: "banka", ad: "Banka", tur: "metin", suz: true, grup: true },
    { a: "iban", ad: "IBAN / hesap no", tur: "metin", gizli: true },
    { a: "aktif", ad: "Aktif", tur: "metin", suz: true, gizli: true },
    { a: "para", ad: "Para birimi", tur: "metin", suz: true, grup: true },
    { a: "devreden", ad: "Dönem başı", tur: "tutar", top: "toplam" },
    { a: "giris", ad: "Giriş", tur: "tutar", top: "toplam" },
    { a: "cikis", ad: "Çıkış", tur: "tutar", top: "toplam" },
    { a: "kapanis", ad: "Dönem sonu", tur: "tutar", top: "toplam" },
  ],
  hazir: [{ ad: "Hesap bakiyeleri", sorgu: "" }, { ad: "Hesap türüne göre", sorgu: "g1=tur&gor=ozet" }],
  veri: async (b) => {
    const grupla = (tarih: { lt: Date; gte?: Date }) => db.hesapHareketi.groupBy({ by: ["hesapId"], where: { iptalZamani: null, tarih }, _sum: { giris: true, cikis: true } });
    const [hesaplar, once, donem] = await Promise.all([db.finansHesabi.findMany(), grupla({ lt: b.bas }), grupla({ gte: b.bas, lt: b.bit })]);
    return hesaplar.map((h): Satir => {
      const o = once.find((x) => x.hesapId === h.id)?._sum, d = donem.find((x) => x.hesapId === h.id)?._sum;
      const devreden = para(s0(h.acilisBakiye) + s0(o?.giris) - s0(o?.cikis)), giris = s0(d?.giris), cikis = s0(d?.cikis);
      return { _yol: hesapYolu(h), hesap: h.ad, tur: HESAP_TUR_AD[h.tur], banka: h.banka, iban: h.iban ?? h.hesapNo, aktif: evet(h.aktif), para: h.paraBirimi, devreden, giris, cikis, kapanis: para(devreden + giris - cikis) };
    });
  },
};

const verilenEvrak: Rapor = {
  a: "verilen-cek-senet", modul: "finans", ad: "Verilen çek ve senetler", yetki: ["finans.gor"], donem: { ad: "Vade", varsayilan: "tumu" }, sirala: "vade", olcu: "tutar",
  aciklama: "Tedarikçilere verilen çek ve senetler vadesine göre: ödenecek, vadesi geçen, ödenen ve müşteriden alınıp ciro edilen. İptal edilenler girmez.",
  kolonlar: [
    { a: "vade", ad: "Vade", tur: "tarih" },
    { a: "yontem", ad: "Tür", tur: "metin", suz: true, grup: true },
    { a: "no", ad: "Çek / senet no", tur: "metin" },
    { a: "durum", ad: "Durum", tur: "metin", suz: true, grup: true },
    { a: "cari", ad: "Verilen cari", tur: "metin", grup: true },
    { a: "musteri", ad: "Alındığı müşteri (ciro)", tur: "metin", grup: true },
    { a: "verildi", ad: "Verildiği tarih", tur: "tarih" },
    { a: "odendi", ad: "Ödeme tarihi", tur: "tarih" },
    { a: "gecikme", ad: "Gecikme", tur: "gun", top: "ort" },
    { a: "hesap", ad: "Banka / kasa hesabı", tur: "metin", suz: true, grup: true },
    { a: "belge", ad: "Makbuz no", tur: "metin", gizli: true },
    { a: "kaydeden", ad: "Kaydeden", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "aciklama", ad: "Açıklama", tur: "metin", gizli: true },
    { a: "tutar", ad: "Tutar", tur: "tl", top: "toplam" },
  ],
  hazir: [
    { ad: "Ödenecekler", sorgu: "s_durum=Ödenecek&s_durum=Vadesi geçti" },
    { ad: "Aylık ödeme takvimi", sorgu: "s_durum=Ödenecek&s_durum=Vadesi geçti&g1=vade@ay&g2=hesap&gor=ozet" },
    { ad: "Cariye göre", sorgu: "g1=cari&g2=durum&gor=ozet" },
    { ad: "Ciro edilenler", sorgu: "s_durum=Ciro edildi" },
    { ad: "Bütün verilenler", sorgu: "" },
  ],
  veri: async (b) => {
    const bugun = trKunye(new Date());
    return (await db.verilenEvrak.findMany({
      where: { iptalZamani: null, ...(b.bas.getUTCFullYear() === 1900 ? {} : { vade: gunAraligi(b) }) },
      include: { cari: { select: { unvan: true } }, tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, tahsilat: { select: { cari: { select: { unvan: true } } } } },
    })).map((e): Satir => {
      const durum = evrakDurumu(e, bugun);
      return { _yol: `/musteriler/${e.cariId}`, vade: e.vade, yontem: e.tanim.ad, no: e.evrakNo, durum: EVRAK_DURUM[durum].ad, cari: e.cari.unvan, musteri: e.tahsilat?.cari.unvan ?? null, verildi: e.tarih, odendi: e.odemeTarihi, gecikme: durum === "GECTI" ? gunFarki(e.vade!, new Date()) : null, hesap: e.hesap?.ad ?? null, belge: e.belgeNo, kaydeden: e.kaydeden, aciklama: e.aciklama, tutar: s0(e.tutar) };
    });
  },
};

const kdv: Rapor = {
  a: "kdv", modul: "finans", ad: "KDV ve ÖTV dökümü", yetki: ["satis.tumu", "maliyet"], donem: { ad: "Belge tarihi", varsayilan: "gecenay" }, sirala: "tarih", olcu: "hesaplanan",
  aciklama: "Satışların hesaplanan KDV ve ÖTV'si, iadeler (eksi) ve stok ile araç alış faturalarının indirilecek KDV'si, orana göre. Tedarikçiye iade indirilecek KDV'yi azaltır. Fatura ya da fiş tarihi yazılmışsa o, yoksa satış tarihi kullanılır. Masraf, girerken KDV'si yazıldıysa ödeme tarihiyle, sonra ödenecek masraf faturası fatura tarihiyle yer alır. KDV'si yazılmamış masrafların ve borcu programa yazılmadan girilmiş araçların KDV'si burada yoktur; beyanname öncesi kontrol içindir. Tevkifatlı satışta ve iadesinde hesaplanan KDV yalnız bizim beyan edeceğimiz kısımdır; alıcının beyan edeceği kısım \"Tevkif edilen KDV\" sütunundadır.",
  kolonlar: [
    { a: "tarih", ad: "Belge tarihi", tur: "tarih" },
    { a: "tur", ad: "Belge türü", tur: "metin", suz: true, grup: true },
    { a: "belge", ad: "Belge no", tur: "metin" },
    { a: "fatura", ad: "Fatura / fiş no", tur: "metin" },
    { a: "faturali", ad: "Faturalı", tur: "metin", suz: true, grup: true },
    { a: "cari", ad: "Cari", tur: "metin", grup: true },
    { a: "kimlik", ad: "TCKN / VKN", tur: "metin", gizli: true },
    { a: "firma", ad: "Firma", tur: "metin", suz: true, grup: true, gizli: true },
    { a: "oran", ad: "KDV oranı", tur: "metin", suz: true, grup: true },
    { a: "matrah", ad: "Vergisiz tutar", tur: "tl", top: "toplam" },
    { a: "otv", ad: "ÖTV", tur: "tl", top: "toplam" },
    { a: "ekVergi", ad: "Diğer vergiler", tur: "tl", top: "toplam", gizli: true },
    { a: "hesaplanan", ad: "Hesaplanan KDV", tur: "tl", top: "toplam" },
    { a: "tevkifat", ad: "Tevkif edilen KDV", tur: "tl", top: "toplam", gizli: true },
    { a: "indirilecek", ad: "İndirilecek KDV", tur: "tl", top: "toplam" },
    { a: "toplam", ad: "Vergiler dahil", tur: "tl", top: "toplam" },
  ],
  hazir: [
    { ad: "Tür ve orana göre özet", sorgu: "g1=tur&g2=oran&gor=ozet" },
    { ad: "Aylara göre (12 ay)", sorgu: "donem=365&g1=tarih@ay&g2=tur&gor=ozet" },
    { ad: "Belge belge döküm", sorgu: "" },
    { ad: "KDV'li fişle kapatılan satışlar", sorgu: "s_tur=Satış&s_faturali=Fiş" },
    { ad: "Faturası olmayan satışlar", sorgu: "s_tur=Satış&s_faturali=Hayır" },
  ],
  veri: async (b) => {
    const aralik = { gte: b.bas, lt: b.bit }, gunler = gunAraligi(b);
    const kimlik = (c: { tckn: string | null; vkn: string | null } | null) => c?.vkn ?? c?.tckn ?? null;
    const CARI = { select: { unvan: true, tckn: true, vkn: true } } as const;
    const [satislar, iadeler, alislar, alisIadeleri, aracAlislari, masraflar, aracIadeleri, masrafFaturalari] = await Promise.all([
      db.satis.findMany({ where: { durum: { in: [...GECERLI] }, OR: [{ faturaTarihi: gunler }, { fisTarihi: gunler }, { faturaTarihi: null, fisTarihi: null, tarih: aralik }] }, include: { cari: CARI, firma: { select: { unvan: true } }, kalemler: { include: { vergiler: KALEM_VERGI } } } }),
      db.iade.findMany({ where: { tarih: aralik, iptalZamani: null }, include: { satis: { select: { id: true, cari: CARI, firma: { select: { unvan: true } } } }, kalemler: { include: { satisKalemi: { include: { vergiler: KALEM_VERGI } } } } } }),
      db.stokGiris.findMany({ where: { tarih: gunler, iptalZamani: null }, include: { tedarikci: CARI, kalemler: true } }),
      db.alisIade.findMany({ where: { tarih: gunler, iptalZamani: null }, include: { stokGiris: { select: { tedarikci: CARI } }, kalemler: { include: { girisKalemi: { select: { kdvOrani: true } } } } } }),
      db.aracAlisFaturasi.findMany({ where: { tarih: gunler, iptalZamani: null }, include: { tedarikci: CARI, kalemler: { where: { silinme: null } } } }),
      db.hesapHareketi.findMany({ where: { tarih: aralik, iptalZamani: null, kdvTutar: { not: null } }, include: { cari: CARI, kategori: { select: { ad: true } }, hesap: { select: { id: true, tur: true, firma: { select: { unvan: true } } } } } }),
      db.aracAlisIade.findMany({ where: { tarih: gunler, iptalZamani: null, genelToplam: { gt: 0 } }, include: { tedarikci: CARI, kalemler: true } }),
      db.cariFisi.findMany({ where: { tur: "MASRAF", tarih: aralik, iptalZamani: null, kdvTutar: { not: null } }, include: { cari: CARI, kategori: { select: { ad: true } } } }),
    ]);
    const satir = (ortak: Satir, oran: unknown, v: { matrah: number; otv: number; kdv: number; ekVergi: number; tevkifat: number }, tutar: number, yon: number): Satir => ({ ...ortak, oran: yuzde(Number(oran)), matrah: yon * v.matrah, otv: yon * v.otv, ekVergi: yon * v.ekVergi, hesaplanan: yon * para(v.kdv - v.tevkifat), tevkifat: yon * v.tevkifat, indirilecek: 0, toplam: yon * tutar });
    // KDV satır satır değil belgede yuvarlanır; aynı orandaki satırlar toplanıp hesaplanır
    const alisSatirlari = (ortak: Satir, kalemler: { oran: number; tutar: number }[], yon: number): Satir[] => {
      const oranlar = new Map<number, number>();
      for (const k of kalemler) oranlar.set(k.oran, (oranlar.get(k.oran) ?? 0) + k.tutar);
      return [...oranlar].map(([oran, matrah]) => ({ ...ortak, firma: null, oran: yuzde(oran), matrah: yon * para(matrah), otv: 0, ekVergi: 0, hesaplanan: 0, indirilecek: yon * para(matrah * oran), toplam: yon * para(matrah * (1 + oran)) }));
    };
    const [kurFarklari, garantiler] = await Promise.all([kurFarkiKayitlari(b), garantiBedelleri(b)]);
    return [
      ...garantiler.map(({ t, tutar, oran, kdv: v, matrah }): Satir => ({ _yol: `/servis/${t.servisId}`, tarih: t.sonucTarihi!, tur: "Garanti bedeli", belge: belgeNoGoster(t.servis.belgeNo, t.servis.servisNo), fatura: t.belgeNo, faturali: evet(!!t.belgeNo), cari: t.cari?.unvan ?? null, kimlik: kimlik(t.cari), firma: t.servis.firma?.unvan ?? null, oran: yuzde(oran), matrah, otv: 0, ekVergi: 0, hesaplanan: v, indirilecek: 0, toplam: tutar })),
      ...kurFarklari.map(({ x, lehimize, tutar, kdv: v, matrah }): Satir => ({ _yol: `/musteriler/${x.cariId}`, tarih: x.tarih, tur: "Kur farkı", belge: x.belgeNo, fatura: x.faturaNo, faturali: evet(!!x.faturaNo), cari: x.cari.unvan, kimlik: kimlik(x.cari), firma: null, oran: yuzde(s0(x.kdvOrani)), matrah, otv: 0, ekVergi: 0, hesaplanan: lehimize ? v : 0, indirilecek: lehimize ? 0 : v, toplam: tutar })),
      ...satislar.flatMap((s) => s.kalemler.map((k) => satir({ _yol: `/satislar/${s.id}`, tarih: s.faturaTarihi ?? s.fisTarihi ?? s.tarih, tur: "Satış", belge: belgeNoGoster(s.belgeNo, s.formNo), fatura: satisBelgeNo(s), faturali: satisBelgesi(s), cari: s.cari.unvan, kimlik: kimlik(s.cari), firma: s.firma?.unvan ?? null }, k.kdvOrani, kalemVergisi(k, s0(k.tutar)), s0(k.tutar), 1))),
      ...iadeler.flatMap((i) => {
        const kalemToplam = topla(i.kalemler, (x) => x.tutar);
        return i.kalemler.map((x) => {
          const tutar = kalemToplam ? para((s0(x.tutar) * s0(i.tutar)) / kalemToplam) : 0;
          return satir({ _yol: `/satislar/${i.satis.id}`, tarih: i.tarih, tur: "Satıştan iade", belge: belgeNoGoster(i.belgeNo, i.iadeNo), fatura: i.faturaNo, faturali: evet(!!i.faturaNo), cari: i.satis.cari.unvan, kimlik: kimlik(i.satis.cari), firma: i.satis.firma?.unvan ?? null }, x.satisKalemi.kdvOrani, kalemVergisi(x.satisKalemi, tutar, s0(x.miktar)), tutar, -1);
        });
      }),
      ...alislar.flatMap((g) => alisSatirlari({ _yol: `/stok/giris/${g.id}`, tarih: g.tarih, tur: "Alış", belge: `Giriş ${g.girisNo}`, fatura: g.faturaNo, faturali: evet(!!g.faturaNo), cari: g.tedarikci?.unvan ?? null, kimlik: kimlik(g.tedarikci) }, g.kalemler.map((k) => ({ oran: s0(k.kdvOrani), tutar: s0(k.tutar) })), 1)),
      ...aracAlislari.flatMap((f) => f.kalemler.map((x): Satir => {
        const v = kalemVergisi({ kdvOrani: x.kdvOrani, otvOrani: x.otvOrani, miktar: 1, vergiler: [] }, s0(x.tutar));
        return { _yol: `/araclar/alis/${f.id}`, tarih: f.tarih, tur: "Alış", belge: `Araç ${x.sase}`, fatura: f.faturaNo, faturali: evet(!!f.faturaNo), cari: f.tedarikci.unvan, kimlik: kimlik(f.tedarikci), firma: null, oran: yuzde(s0(x.kdvOrani)), matrah: v.matrah, otv: v.otv, ekVergi: 0, hesaplanan: 0, indirilecek: v.kdv, toplam: s0(x.tutar) };
      })),
      ...aracIadeleri.flatMap((i) => i.kalemler.map((x): Satir => {
        const v = aracVergisi(s0(x.tutar), s0(x.kdvOrani), s0(x.otvOrani));
        return { _yol: `/araclar/alis-iade/${i.id}`, tarih: i.tarih, tur: "Alıştan iade", belge: `${i.belgeNo} · araç ${x.sase}`, fatura: i.faturaNo, faturali: evet(!!i.faturaNo), cari: i.tedarikci.unvan, kimlik: kimlik(i.tedarikci), firma: null, oran: yuzde(s0(x.kdvOrani)), matrah: -v.matrah, otv: -v.otv, ekVergi: 0, hesaplanan: 0, indirilecek: -v.kdv, toplam: -s0(x.tutar) };
      })),
      ...masraflar.map((h): Satir => {
        const tutar = s0(h.cikis), v = s0(h.kdvTutar);
        return { _yol: hesapYolu(h.hesap), tarih: h.tarih, tur: "Masraf", belge: h.kategori?.ad ?? null, fatura: h.belgeNo, faturali: evet(!!h.belgeNo), cari: h.cari?.unvan ?? h.aciklama, kimlik: kimlik(h.cari), firma: h.hesap.firma?.unvan ?? null, oran: yuzde(s0(h.kdvOrani)), matrah: para(tutar - v), otv: 0, ekVergi: 0, hesaplanan: 0, indirilecek: v, toplam: tutar };
      }),
      ...masrafFaturalari.map((x): Satir => {
        const tutar = s0(x.tutar), v = s0(x.kdvTutar);
        return { _yol: `/cari-fis?q=${encodeURIComponent(x.belgeNo)}`, tarih: x.tarih, tur: "Masraf", belge: x.kategori?.ad ?? x.belgeNo, fatura: x.faturaNo, faturali: evet(!!x.faturaNo), cari: x.cari.unvan, kimlik: kimlik(x.cari), firma: null, oran: yuzde(s0(x.kdvOrani)), matrah: para(tutar - v), otv: 0, ekVergi: 0, hesaplanan: 0, indirilecek: v, toplam: tutar };
      }),
      ...alisIadeleri.flatMap((i) => alisSatirlari({ _yol: `/stok/giris/${i.stokGirisId}`, tarih: i.tarih, tur: "Alıştan iade", belge: i.belgeNo, fatura: i.faturaNo, faturali: evet(!!i.faturaNo), cari: i.stokGiris.tedarikci?.unvan ?? null, kimlik: kimlik(i.stokGiris.tedarikci) }, i.kalemler.map((k) => ({ oran: s0(k.girisKalemi.kdvOrani), tutar: s0(k.tutar) })), -1)),
    ];
  },
};

export const FINANS_RAPORLARI = [hareketler, bakiyeler, verilenEvrak, kdv];

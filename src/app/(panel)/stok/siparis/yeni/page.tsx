import { SayfaBaslik } from "@/components/ui";
import { miktar } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { ACIK_TALEP, talepSatirlari } from "@/lib/musteriSiparis";
import { talepEksigi } from "@/lib/musteriSiparisHesap";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { miktarYuvarla } from "@/lib/stokHesap";
import { siparisOku, siparisOnerileri } from "@/lib/siparis";
import { kdvOranlari } from "@/lib/vergi";
import { siparisFiyati } from "@/lib/tedarikciHesap";
import { tedarikciFiyatlari } from "@/lib/urunTedarikci";
import { siparisKaydet } from "../eylem";
import { SiparisFormu, type FormSatiri } from "../SiparisFormu";

export const metadata = { title: "Yeni sipariş" };

/** Yerine yenisi geçen parçanın siparişi yeni kartla açılır. ?oneri=<tedarikçi id> (0: tedarikçisi belli olmayanlar) öneriyle, ?kopya=<sipariş id> eski siparişle, ?urun=<id> tek ürünle (&tedarikci=<id> firması seçili), ?musteriSiparis=<id> bir müşterinin, ?serbest=1 bütün müşterilerin kartsız istekleriyle dolu açılır */
export default async function YeniSiparis({ searchParams }: { searchParams: Promise<{ oneri?: string; kopya?: string; urun?: string; tedarikci?: string; musteriSiparis?: string; serbest?: string }> }) {
  const k = await yetkiIste("stok.siparis");
  const p = await searchParams;
  const fiyatli = maliyetGorur(k);
  const [tedarikciler, oranlar] = await Promise.all([
    db.cari.findMany({ where: { rol: { in: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] }, ...KULLANILABILIR }, orderBy: { unvan: "asc" }, select: { id: true, unvan: true } }),
    kdvOranlari(db),
  ]);
  let tedarikciId: number | null = null, satirlar: FormSatiri[] = [];
  if (p.kopya) {
    const s = await siparisOku(Number(p.kopya));
    tedarikciId = s?.tedarikciId ?? null;
    satirlar = (s?.satirlar ?? []).map((x) => ({ id: null, urun: x.urun && { ...x.urun, birim: x.birim, miktar: Number(x.urun.miktar) }, ad: x.ad, birim: x.birim, miktar: x.miktar, fiyat: fiyatli ? x.birimFiyat : null, kdv: x.kdvOrani, not: x.not ?? "", elle: true }));
  } else if (p.musteriSiparis || p.serbest) {
    const no = Number(p.musteriSiparis);
    const bekleyen = (await talepSatirlari(db, ACIK_TALEP)).filter((x) => talepEksigi(x) > 0 && x.yolda === 0 && (p.serbest ? !x.urunId : x.siparisId === no));
    const urunler = new Map((await db.urun.findMany({ where: { id: { in: bekleyen.flatMap((x) => x.urunId ?? []) } } })).map((u) => [u.id, u]));
    // aynı ürün (kartsızda aynı ad) tek satırda toplanır
    const toplam = new Map<string, { x: (typeof bekleyen)[number]; m: number }>();
    for (const x of bekleyen) { const a = x.urunId ? `u${x.urunId}` : `a${x.ad}`; toplam.set(a, { x, m: miktarYuvarla((toplam.get(a)?.m ?? 0) + talepEksigi(x)) }); }
    tedarikciId = [...urunler.values()].find((u) => u.tedarikciId)?.tedarikciId ?? null;
    satirlar = [...toplam.values()].map(({ x, m }) => {
      const u = x.urunId ? urunler.get(x.urunId) : null;
      return { id: null, urun: u ? { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, miktar: Number(u.miktar) } : null, ad: u?.ad ?? x.ad, birim: x.birim, miktar: m, fiyat: fiyatli && u && u.alisFiyati !== null ? Number(u.alisFiyati) : null, kdv: u ? Number(u.kdvOrani) : 0.2, not: "", bilgi: "Müşteri bekliyor" };
    });
  } else if (p.oneri !== undefined || p.urun) {
    const urunId = p.urun ? ((await db.urun.findUnique({ where: { id: Number(p.urun) || 0 }, select: { yeniUrunId: true } }))?.yeniUrunId ?? (Number(p.urun) || 0)) : 0;
    const l = (await siparisOnerileri(db)).filter((x) => x.oneri > 0 && (p.urun ? x.urunId === urunId : (x.tedarikciId ?? 0) === Number(p.oneri)));
    const oneri = new Map(l.map((x) => [x.urunId, x]));
    const urunler = await db.urun.findMany({ where: { id: { in: p.urun ? [urunId] : l.map((x) => x.urunId) }, tur: { notIn: ["ARAC", "HIZMET"] } }, orderBy: { ad: "asc" } });
    tedarikciId = l[0]?.tedarikciId ?? urunler[0]?.tedarikciId ?? null;
    satirlar = urunler.map((u) => {
      const o = oneri.get(u.id);
      return {
        id: null, urun: { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, miktar: Number(u.miktar) }, ad: u.ad, birim: u.birim, miktar: o?.oneri ?? 1, fiyat: fiyatli && u.alisFiyati !== null ? Number(u.alisFiyati) : null, kdv: Number(u.kdvOrani), not: "",
        ...(o ? { bilgi: `Stokta ${miktar(o.miktar)}${o.eski ? ` (${miktar(o.eski)} eski kodlu)` : ""}${o.yolda ? `, yolda ${miktar(o.yolda)}` : ""}${o.musteri ? `, müşteriye gereken ${miktar(o.musteri)}` : ""}${o.kritik === null ? "" : `, kritik ${miktar(o.kritik)}`}, 30 günde çıkan ${miktar(o.tuketim30)}` } : {}),
      };
    });
  }
  satirlar = await yeniKartlarla(satirlar);
  if (tedarikciler.some((t) => t.id === Number(p.tedarikci))) tedarikciId = Number(p.tedarikci);
  const fiyatlar = fiyatli ? await tedarikciFiyatlari(db, satirlar.flatMap((x) => x.urun?.id ?? [])) : null;
  if (fiyatlar) satirlar = satirlar.map((x) => (x.urun && !x.elle ? { ...x, fiyat: siparisFiyati(fiyatlar.get(x.urun.id), tedarikciId, x.fiyat) } : x));
  return (
    <>
      <SayfaBaslik baslik="Yeni sipariş" aciklama="Tedarikçiye verilecek sipariş. Stok ve borç değişmez; mal gelince Mal kabul ekranından alınır." />
      <SiparisFormu eylem={siparisKaydet.bind(null, null)} tedarikciler={tedarikciler} kdvOranlari={oranlar} bugun={bugunTr()} fiyatli={fiyatli} fiyatlar={fiyatlar ? Object.fromEntries(fiyatlar) : undefined} veri={{ tedarikciId, tarih: bugunTr(), beklenenTarih: "", not: "", satirlar }} />
    </>
  );
}

/** Kopyalanan siparişteki ve müşterinin beklediği eski parçalar yerine geçen kartla yazılır; ikisi de varsa miktarlar birleşir */
async function yeniKartlarla(satirlar: FormSatiri[]): Promise<FormSatiri[]> {
  const eskiler = new Map((await db.urun.findMany({ where: { id: { in: satirlar.flatMap((x) => x.urun?.id ?? []) }, yeniUrunId: { not: null } }, select: { id: true, kod: true, yeniUrun: true } })).map((u) => [u.id, u]));
  if (!eskiler.size) return satirlar;
  const sonuc: FormSatiri[] = [];
  for (const x of satirlar) {
    const e = x.urun && eskiler.get(x.urun.id), u = e?.yeniUrun;
    const y = u ? { ...x, urun: { id: u.id, kod: u.kod, ad: u.ad, birim: u.birim, miktar: Number(u.miktar) }, ad: u.ad, birim: u.birim, fiyat: null, elle: false, kdv: Number(u.kdvOrani), bilgi: `${e.kod} kodlu eski parçanın yerine geçti` } : x;
    const ayni = eskiler.size && y.urun ? sonuc.find((z) => z.urun?.id === y.urun!.id) : undefined;
    if (ayni) ayni.miktar = miktarYuvarla(ayni.miktar + y.miktar);
    else sonuc.push({ ...y });
  }
  return sonuc;
}

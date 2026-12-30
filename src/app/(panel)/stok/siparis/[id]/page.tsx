import Link from "next/link";
import { notFound } from "next/navigation";
import { BekleyenMusteriler } from "@/components/BekleyenMusteriler";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { SilButonu } from "@/components/SilButonu";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { miktar, tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { bekleyenMusteriler } from "@/lib/musteriSiparis";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { siparisOku, tedarikciyeKod } from "@/lib/siparis";
import { SIPARIS_DURUM, siparisDurumu, siparisGecikti, siparisToplami } from "@/lib/siparisHesap";
import { yetkiVar } from "@/lib/yetki";
import { KabulEtiketi } from "../../kabul/KabulEtiketi";
import { siparisBitir, siparisYenidenAc } from "../eylem";
import { YenidenAc } from "./YenidenAc";

const ikincil = "border border-zinc-300 !bg-white !text-zinc-800 hover:!bg-zinc-50";

export default async function SiparisDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("stok.siparis");
  const s = await siparisOku(Number((await params).id));
  if (!s) notFound();
  const maliyet = maliyetGorur(k), acik = s.durum === "ACIK", kabulEder = yetkiVar(k, "stok.kabul");
  const d = siparisDurumu(s.durum, s.satirlar), [renk, ad] = SIPARIS_DURUM[d], gec = siparisGecikti(d, s.beklenenTarih, bugunTr());
  const t = siparisToplami(s.satirlar), kabuller = s.kabuller.filter((x) => x.durum !== "IPTAL"), sayilan = kabuller.find((x) => x.durum === "SAYILIYOR");
  const [ayar, firma] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true }, select: { unvan: true } })]);
  const bekleyen = s.durum === "IPTAL" ? [] : await bekleyenMusteriler(db, { siparisSatirlari: s.satirlar.map((x) => x.id) });
  // fiyat yazılmaz: mesaj yanlış numaraya giderse alış fiyatı görünmesin
  const mesaj = [`Merhaba, ${firma?.unvan ?? ayar["belge.baslik"]} siparişi (No ${s.belgeNo}, ${tarih(s.tarih)}):`, ...s.satirlar.map((x) => `- ${[tedarikciyeKod(x), x.ad].filter(Boolean).join(" ")}: ${miktar(x.miktar)} ${x.birim}${x.not ? ` (${x.not})` : ""}`), s.beklenenTarih && `İstenen teslim: ${tarih(s.beklenenTarih)}`, s.not].filter(Boolean).join("\n");
  const sutunlar = ["Sipariş", "Gelen", "Kalan", ...(maliyet ? ["Birim fiyat", "KDV", "Tutar (KDV hariç)"] : [])];

  return (
    <>
      <SayfaBaslik
        baslik={`Sipariş ${s.belgeNo}`}
        aciklama={`${s.olusturan}, ${tarihSaat(s.olusturma)}`}
        sag={
          <div className="flex flex-wrap items-center gap-2">
            <Etiket renk={renk}>{ad}</Etiket>
            {acik && !kabuller.length && <NedenPenceresi baslik="Siparişi iptal et" aciklama="Sipariş iptal edilir. Tedarikçiye ayrıca haber vermeniz gerekir." eylem={siparisBitir.bind(null, s.id, "IPTAL")} bitti="Sipariş iptal edildi." dugme="İptal et" />}
            {acik && kabuller.length > 0 && d !== "TESLIM" && !sayilan && <NedenPenceresi baslik="Kalanı kapat" aciklama="Kalan miktar artık beklenmez, siparişte yolda görünmez. Gelen mal etkilenmez." eylem={siparisBitir.bind(null, s.id, "KAPALI")} bitti="Siparişin kalanı kapatıldı." dugme="Kalanı kapat" />}
            {!s.kabuller.length && <SilButonu tur="siparis" id={s.id} ad={`Sipariş ${s.belgeNo}`} />}
            <BaglantiButon href={`/yazdir/siparis/${s.id}`} target="_blank" className={ikincil}>Yazdır / PDF</BaglantiButon>
            <a href={`/stok/siparis/${s.id}/excel`} className={`inline-flex items-center rounded-md px-3.5 py-2 text-sm font-medium ${ikincil}`}>Excel</a>
            {s.tedarikci.telefon && acik && <BaglantiButon href={`https://wa.me/90${s.tedarikci.telefon}?text=${encodeURIComponent(mesaj)}`} target="_blank" className={ikincil}>WhatsApp ile gönder</BaglantiButon>}
            <BaglantiButon href={`/stok/siparis/yeni?kopya=${s.id}`} className={ikincil}>Yeniden sipariş ver</BaglantiButon>
            {acik && <BaglantiButon href={`/stok/siparis/${s.id}/duzenle`} className={ikincil}>Düzenle</BaglantiButon>}
            {(s.durum === "KAPALI" || s.durum === "IPTAL") && <YenidenAc eylem={siparisYenidenAc.bind(null, s.id)} />}
            {kabulEder && sayilan && <BaglantiButon href={`/stok/kabul/${sayilan.id}`}>Sayıma devam et</BaglantiButon>}
            {kabulEder && !sayilan && (d === "BEKLIYOR" || d === "KISMI") && <BaglantiButon href={`/stok/kabul/yeni?siparis=${s.id}`}>Mal geldi, kabule başla</BaglantiButon>}
          </div>
        }
      />
      {s.kapanisNedeni && <p className={`mb-4 rounded-md px-3 py-2 text-sm ${s.durum === "IPTAL" ? "bg-red-50 text-red-800" : "bg-zinc-100 text-zinc-700"}`}>{ad} · {s.kapatan}, {tarihSaat(s.kapanisZamani)}: {s.kapanisNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-4">
          <Bilgi ad="Tedarikçi">{yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${s.tedarikci.id}`} className="hover:underline">{s.tedarikci.unvan}</Link> : s.tedarikci.unvan}</Bilgi>
          <Bilgi ad="Sipariş tarihi">{tarih(s.tarih)}</Bilgi>
          <Bilgi ad="Beklenen teslim"><span className={gec ? "font-medium text-red-700" : ""}>{tarih(s.beklenenTarih)}{gec ? " · gecikti" : ""}</span></Bilgi>
          {maliyet && <Bilgi ad="Toplam (KDV dahil)"><b>{tl(t.genel)}</b>{t.fiyatsiz ? <span className="text-zinc-500"> · {t.fiyatsiz} kalemin fiyatı yok</span> : ""}</Bilgi>}
        </dl>
        {s.not && <p className="mt-3 whitespace-pre-line text-sm text-zinc-600">{s.not}</p>}
      </Kart>
      <Tablo basliklar={["#", "Kod", "Ürün", ...sutunlar, "Not"]} sagaYasli={sutunlar}>
        {s.satirlar.map((x) => (
          <tr key={x.id}>
            <Hucre>{x.sira}</Hucre>
            <Hucre>{x.urun ? <Link href={`/stok/${x.urun.id}`} className="font-mono hover:underline">{x.urun.kod}</Link> : "-"}</Hucre>
            <Hucre className="max-w-96 truncate">{x.ad}{!x.urun && <span className="ml-2 text-xs text-amber-700">stok kartı yok</span>}</Hucre>
            <Hucre className="text-right tabular-nums">{miktar(x.miktar)} {x.birim}</Hucre>
            <Hucre className="text-right tabular-nums">{x.gelen ? miktar(x.gelen) : "-"}{x.gelen > x.miktar && <span className="ml-1 text-xs text-amber-700">fazla</span>}</Hucre>
            <Hucre className={`text-right font-medium tabular-nums ${acik && x.kalan ? "" : "text-zinc-400"}`}>{miktar(x.kalan)}</Hucre>
            {maliyet && <Hucre className="text-right tabular-nums">{tl(x.birimFiyat)}</Hucre>}
            {maliyet && <Hucre className="text-right">{yuzde(x.kdvOrani)}</Hucre>}
            {maliyet && <Hucre className="text-right tabular-nums">{x.birimFiyat === null ? "-" : tl(x.miktar * x.birimFiyat)}</Hucre>}
            <Hucre className="max-w-64 truncate text-zinc-500">{x.not ?? ""}</Hucre>
          </tr>
        ))}
      </Tablo>
      <BekleyenMusteriler l={bekleyen} baslik="Bu siparişi bekleyen müşteriler" aciklama="Mal kabul tamamlanınca bu müşterilere kendiliğinden ayrılır." baglanti={yetkiVar(k, "musteriSiparisi")} className="mt-6" />
      <h2 className="mb-2 mt-6 text-sm font-semibold">Bu siparişten gelenler</h2>
      <Tablo basliklar={["Mal kabul", "Geliş", "İrsaliye", "Durum"]} bos={!s.kabuller.length}>
        {s.kabuller.map((x) => (
          <tr key={x.id}>
            <Hucre>{kabulEder ? <Link href={`/stok/kabul/${x.id}`} className="font-medium hover:underline">{x.belgeNo}</Link> : x.belgeNo}</Hucre>
            <Hucre>{tarih(x.tarih)}</Hucre>
            <Hucre>{x.irsaliyeNo ?? "-"}</Hucre>
            <Hucre><KabulEtiketi durum={x.durum} faturaBekliyor={false} bedelsiz={false} /></Hucre>
          </tr>
        ))}
      </Tablo>
      <KayitGecmisi tablo="SatinalmaSiparisi" id={s.id} className="mt-6" />
    </>
  );
}

function Bilgi({ ad, children }: { ad: string; children: React.ReactNode }) {
  return <div><dt className="text-xs text-zinc-500">{ad}</dt><dd>{children}</dd></div>;
}

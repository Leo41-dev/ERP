import { notFound } from "next/navigation";
import { DuzeltmeEngeli } from "@/components/DuzeltmeEngeli";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { Kart, SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { hareketEngeli } from "@/lib/duzeltmeKural";
import { kapamalar } from "@/lib/faturaKapama";
import { PORTFOY } from "@/lib/finans";
import { gunMetni, hareketOku } from "@/lib/finansDuzelt";
import { yetkiIste } from "@/lib/oturum";
import { HareketDuzeltFormu } from "../../DuzeltFormlari";

export const metadata = { title: "Hareketi düzelt" };

export default async function HareketDuzelt({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("finans.duzelt");
  const id = Number((await params).id);
  const o = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await hareketOku(db, id) : null;
  if (!o) notFound();
  const { x, cikan, giren } = o;
  const engel = hareketEngeli(x);
  const virman = !!x.virmanNo;
  const kullanilan = [x.hesapId, cikan?.hesapId, giren?.hesapId].filter((n): n is number => !!n);
  const [hesaplar, kategoriler, yontemler, oranlar] = engel ? [[], [], [], []] : await Promise.all([
    db.finansHesabi.findMany({ where: { OR: [{ aktif: true }, { id: { in: kullanilan } }] }, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true, tur: true, paraBirimi: true } }),
    db.finansKategori.findMany({ where: { OR: [{ aktif: true }, { id: x.kategoriId ?? 0 }] }, orderBy: { ad: "asc" }, select: { id: true, ad: true, tur: true } }),
    db.odemeTanimi.findMany({ where: { tur: { notIn: PORTFOY }, OR: [{ aktif: true }, { id: x.tanimId ?? 0 }] }, orderBy: [{ sira: "asc" }, { id: "asc" }], select: { id: true, ad: true, tur: true } }),
    db.kdvOrani.findMany({ where: { aktif: true, oran: { gt: 0 } }, orderBy: { oran: "desc" }, select: { oran: true } }),
  ]);
  const kapali = engel || virman ? [] : await kapamalar({ hesapHareketiId: id });
  const oran = x.kdvOrani ? Number(x.kdvOrani) : null;
  return (
    <>
      <SayfaBaslik baslik={virman ? "Virmanı düzelt" : "Hareketi düzelt"} aciklama={x.hesap.ad} />
      {engel ? <DuzeltmeEngeli e={engel} /> : (
        <Kart>
          <HareketDuzeltFormu
            bugun={bugunTr()} hesaplar={hesaplar} kategoriler={kategoriler} yontemler={yontemler}
            kdvOranlari={[...new Set([...oranlar.map((y) => Number(y.oran)), ...(oran ? [oran] : [])])].sort((a, b) => b - a)}
            x={{
              id, iz: o.iz, tur: virman ? "VIRMAN" : Number(x.giris) > 0 ? "GIRIS" : "CIKIS", hesapId: cikan?.hesapId ?? x.hesapId, hedefId: virman ? (giren?.hesapId ?? null) : null,
              ...(virman ? {} : { hesapId: x.hesapId }), tutar: virman ? Number(cikan?.cikis ?? 0) : Number(x.giris) || Number(x.cikis), hedefTutar: virman && giren ? Number(giren.giris) : null,
              gun: gunMetni(x.tarih), dovizli: !!x.cariHareket?.doviz, kategoriId: x.kategoriId, tanimId: x.tanimId, kdvOrani: oran, kdvTutar: x.kdvTutar ? Number(x.kdvTutar) : null, belgeNo: x.belgeNo, aciklama: x.aciklama,
              cari: x.cari && { ...x.cari, telefon: null }, kapat: kapali.map((b) => b.anahtar),
            }}
          />
        </Kart>
      )}
      <KayitGecmisi tablo="HesapHareketi" id={id} degerler islemler={["DUZELT", "IPTAL"]} className="mt-4" />
    </>
  );
}

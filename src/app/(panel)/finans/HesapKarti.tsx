import { notFound, redirect } from "next/navigation";
import { SilButonu } from "@/components/SilButonu";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { BaglantiButon, Kart, SayfaBaslik } from "@/components/ui";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { paraYaz, tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { hesapOzeti } from "@/lib/finans";
import { HESAP_TUR_AD, hesapBolumu, hesapYolu, type HesapBolumu } from "@/lib/hesapBolum";
import { gunler, type Suzgecler } from "@/lib/liste";
import { HAREKET_SUZ, hareketSayfasi } from "@/lib/listeler/hesapHareket";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { HareketSuzgeci, HareketTablosu } from "./HareketTablosu";
import { HesapDuzelt } from "./HesapDuzelt";

export type HesapKartiProps = { params: Promise<{ id: string }>; searchParams: Promise<Suzgecler> };

/** Kasa ya da banka hesabının dökümü; adres öbür bölümünkiyse doğru bölüme gider */
export async function HesapKarti({ bolum, params, searchParams }: HesapKartiProps & { bolum: HesapBolumu }) {
  const k = await yetkiIste("finans.gor");
  const islem = yetkiVar(k, "finans.islem"), duzelt = yetkiVar(k, "finans.duzelt");
  const id = Number((await params).id);
  const p = await searchParams;
  const bugun = bugunTr();
  // tarih seçilmediyse bu ay; tek gün seçildiyse öbür ucu ona uydurulur
  const g = gunler(p);
  const bit = g.bit ?? (g.bas && g.bas > bugun ? g.bas : bugun);
  const bas = g.bas ?? `${bit.slice(0, 7)}-01`;
  const d = Number.isInteger(id) ? await hesapOzeti(id, new Date(`${bas}T00:00:00+03:00`), new Date(new Date(`${bit}T00:00:00+03:00`).getTime() + 86_400_000)) : null;
  if (!d) notFound();
  const h = d.hesap;
  if (hesapBolumu(h.tur) !== bolum) redirect(hesapYolu(h));
  const para = (n: number) => paraYaz(n, h.paraBirimi);
  const yol = hesapYolu(h), pTarih = { ...p, hesap: undefined, bas, bit };
  const [firmalar, liste] = await Promise.all([db.firma.findMany({ where: { aktif: true }, select: { id: true, unvan: true }, orderBy: { id: "asc" } }), hareketSayfasi(k, { hesapId: h.id }, pTarih)]);
  return (
    <>
      <SayfaBaslik
        baslik={h.ad}
        aciklama={`${HESAP_TUR_AD[h.tur]}${h.banka ? ` · ${h.banka}` : ""}${h.iban ? ` · ${h.iban}` : ""}${h.aktif ? "" : " · pasif"}`}
        sag={islem &&
          <div className="flex gap-2">
            {duzelt && <HesapDuzelt h={h} firmalar={firmalar} bugun={bugun} />}
            <SilButonu tur="finansHesabi" id={h.id} ad={h.ad} />
            {h.aktif && h.tur === "KASA" && <BaglantiButon href={`/finans/sayim?hesap=${h.id}`} tur="ikincil">Kasayı say</BaglantiButon>}
            {h.aktif && h.tur === "POS" && <BaglantiButon href={`/finans/hareket?bolum=banka&tur=VIRMAN&hesap=${h.id}`} tur="ikincil">Bankaya geçeni işle</BaglantiButon>}
            {h.aktif && <BaglantiButon href={`/finans/hareket?bolum=${bolum}&hesap=${h.id}`}>Masraf ya da gelir gir</BaglantiButon>}
          </div>
        }
      />
      {p.kayit && <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Hareket kaydedildi.</p>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kart><p className="text-xs text-zinc-500">Devreden ({tarih(new Date(`${bas}T12:00:00Z`))})</p><p className="mt-1 text-lg font-semibold tabular-nums">{para(d.devreden)}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Giriş</p><p className="mt-1 text-lg font-semibold tabular-nums text-green-700">{para(d.giris)}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Çıkış</p><p className="mt-1 text-lg font-semibold tabular-nums text-red-700">{para(d.cikis)}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Bakiye ({tarih(new Date(`${bit}T12:00:00Z`))})</p><p className="mt-1 text-lg font-semibold tabular-nums">{para(d.kapanis)}</p></Kart>
      </div>
      <SuzgecFormu yol={yol} p={p} suz={HAREKET_SUZ} koru={["sira"]} tarih="Tarih" ilk={{ bas, bit }} className="mb-3"><HareketSuzgeci s={liste} /></SuzgecFormu>
      <ListeOzeti d={liste.d} birim="hareket"><ExcelBagi ad="hesap-hareketleri" k={k} p={{ ...pTarih, hesap: String(h.id) }} /></ListeOzeti>
      <HareketTablosu k={k} s={liste} yol={yol} p={p} />
      <Sayfalar yol={yol} p={p} d={liste.d} />
      <KayitGecmisi tablo="FinansHesabi" id={h.id} degerler className="mt-6" />
    </>
  );
}

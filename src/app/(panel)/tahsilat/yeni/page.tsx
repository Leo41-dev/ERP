import Link from "next/link";
import { CariOzet } from "@/components/CariOzet";
import { BaglantiButon, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import { AlacaktanDus } from "@/components/AlacaktanDus";
import { acikSatislar } from "@/lib/cari";
import { satistanDusulebilir } from "@/lib/satis/mahsup";
import { db } from "@/lib/db";
import { cariDovizi, satisDovizi } from "@/lib/doviz";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { yetkiIste } from "@/lib/oturum";
import { ACIK_DURUMLAR } from "@/lib/servisHesap";
import { yalnizKendi } from "@/lib/yetki";
import { CariDegistir } from "./CariDegistir";
import { TahsilatFormu } from "./TahsilatFormu";
import { OdemeNotlari } from "@/components/OdemeNotlari";
import { satisinServisNotlari } from "@/lib/odemeOnay";
import { odemeHesapSecenekleri } from "@/lib/finans";
import { FATURA_BEKLEYEN_SATIS, fisEngeli } from "@/lib/satis/belge";
import { fisSiniri } from "@/lib/satis/fatura";
import { satisOdemeIzleri, servisOdemeIzi } from "@/lib/satis/odemeIzi";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export default async function YeniTahsilat({ searchParams }: { searchParams: Promise<{ cari?: string; satis?: string; servis?: string; kapora?: string }> }) {
  const k = await yetkiIste("tahsilat.al");
  const p = await searchParams;
  let cariId = Number(p.cari) || null;
  // başkasının satışı seçilerek gelinmişse yok sayılır
  const satis = Number(p.satis) ? await db.satis.findFirst({ where: { id: Number(p.satis), ...yalnizKendi(k) }, select: { id: true, cariId: true } }) : null;
  const satisId = satis?.id ?? null;
  // servis kaydından gelindiyse para o servise ayrılan kaporadır; kayıt kapandıysa genel tahsilat olarak devam eder
  const servis = !satis && Number(p.servis) ? await db.servisKaydi.findFirst({ where: { id: Number(p.servis), durum: { in: ACIK_DURUMLAR } }, select: { id: true, cariId: true, servisNo: true, belgeNo: true } }) : null;
  if (servis) cariId = servis.cariId;
  if (!cariId && satis) cariId = satis.cariId;
  const cari = cariId ? await db.cari.findUnique({ where: { id: cariId } }) : null;

  if (!cari) {
    // önce müşteri bulunur; ödemesi kalan satışlardan da seçilebilir
    const acik = await acikSatislar(yalnizKendi(k));
    return (
      <>
        <SayfaBaslik baslik="Tahsilat al" aciklama="Müşteriyi arayın ya da ödemesi kalan bir satış seçin." />
        <div className="esit grid gap-4 lg:grid-cols-[22rem_1fr]">
          <Kart><CariDegistir odakla /></Kart>
          <Tablo basliklar={["Müşteri", "Satış", "Tarih", "Vade", "Tutar", "Kalan", ""]} bos={!acik.length}>
            {acik.slice(0, 50).map((s) => (
              <tr key={s.id} className="hover:bg-zinc-50">
                <Hucre className="font-medium">{s.unvan}</Hucre>
                <Hucre>{belgeNoGoster(s.belgeNo, s.formNo)}</Hucre>
                <Hucre>{tarih(s.tarih)}</Hucre>
                <Hucre>{tarih(s.vade)}</Hucre>
                <Hucre>{tl(s.genelToplam)}</Hucre>
                <Hucre className="font-medium">{tl(s.kalan)}</Hucre>
                <Hucre><Link replace scroll={false} href={`/tahsilat/yeni?satis=${s.id}`} className="font-medium text-blue-700 hover:underline">Seç</Link></Hucre>
              </tr>
            ))}
          </Tablo>
        </div>
      </>
    );
  }

  const acik = await acikSatislar({ cariId: cari.id, ...yalnizKendi(k) });
  const servisNotlari = await satisinServisNotlari(k, satisId);
  const kalemler = await db.satisKalemi.findMany({ where: { satisId: { in: acik.map((s) => s.id) } }, select: { satisId: true, aciklama: true } });
  // faturası bekleyen satışta ödemeyle birlikte belgesi de seçilir (yazar kasa POS fişi satışın belgesidir)
  const sinir = await fisSiniri();
  const belgeler = new Map((await db.satis.findMany({
    where: { id: { in: acik.map((s) => s.id) }, ...FATURA_BEKLEYEN_SATIS, eBelgeler: { none: { kilit: { not: null } } } },
    select: { id: true, genelToplam: true, kalemler: { where: { aracId: { not: null } }, select: { id: true } }, mahsuplar: { where: { iptalZamani: null }, select: { id: true } }, tahsilatlar: { where: { iptalZamani: null }, select: { tanim: { select: { yazarKasa: true } } } } },
  })).map((s) => [s.id, { engel: fisEngeli({ aracli: s.kalemler.length > 0, vkn: cari.vkn, tutar: Number(s.genelToplam), sinir }), eskiler: !s.mahsuplar.length && s.tahsilatlar.every((t) => t.tanim.yazarKasa) }]));
  const izler = await satisOdemeIzleri(db, acik.map((s) => s.id));
  const alacak = acik.length ? await satistanDusulebilir(cari.id) : 0;
  const birim = await cariDovizi(db, cari.id);
  const dovizler = new Map(birim ? await Promise.all(acik.map(async (s) => [s.id, await satisDovizi(db, s.id)] as const)) : []);
  return (
    <>
      <SayfaBaslik baslik={servis ? "Servis kaporası al" : "Tahsilat al"} aciklama={cari.unvan} sag={birim && !servis && <BaglantiButon replace scroll={false} href={`/doviz/tahsilat?cari=${cari.id}${satisId ? `&satis=${satisId}` : ""}`}>Döviz al ({birim === "EUR" ? "€" : "$"})</BaglantiButon>} />
      <div className="esit grid gap-4 lg:grid-cols-[22rem_1fr]">
        <CariOzet cariId={cari.id} satisId={satisId} sag={!servis && <Link replace scroll={false} href="/tahsilat/yeni" className="shrink-0 text-xs text-blue-700 hover:underline">Değiştir</Link>} />
        <div className="space-y-4">
          {servisNotlari.length > 0 && <div className="rounded-md bg-amber-50 px-3 py-2"><p className="mb-1 text-xs font-semibold text-amber-900">Servisin ödeme notu</p><OdemeNotlari notlar={servisNotlari} /></div>}
          {!servis && !acik.length && <p className="rounded-md bg-blue-50 px-3 py-2 text-sm text-blue-900">Bu müşterinin görebildiğiniz ödemesi kalan satışı yok. Kapora ya da genel tahsilat girebilirsiniz.</p>}
          {!servis && alacak > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
              <p>Müşterinin daha önce verdiği <b>{tl(alacak)}</b> hiçbir satışa sayılmamış.</p>
              <AlacaktanDus cariId={cari.id} yazi="Açık satışlardan düş" />
            </div>
          )}
          <TahsilatFormu hesaplar={await odemeHesapSecenekleri()}
            key={`${cari.id}-${satisId ?? ""}-${servis?.id ?? ""}`}
            servis={servis && { id: servis.id, no: belgeNoGoster(servis.belgeNo, servis.servisNo), odemeIzi: await servisOdemeIzi(db, servis.id) }}
            cariId={cari.id}
            secili={satisId}
            kapora={p.kapora === "1" || !!servis}
            bugun={bugunTr()}
            satislar={acik.map((s) => ({ id: s.id, formNo: s.formNo, belgeNo: s.belgeNo, kalan: s.kalan, odemeIzi: izler.get(s.id), belge: belgeler.get(s.id) ?? null, doviz: dovizler.get(s.id) ? { kur: dovizler.get(s.id)!.kur, acik: dovizler.get(s.id)!.acikDoviz } : null, aciklama: kalemler.filter((k) => k.satisId === s.id).map((k) => k.aciklama).join(", ").slice(0, 60) }))}
          />
        </div>
      </div>
    </>
  );
}

import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, tl } from "@/lib/bicim";
import { EVRAK_DURUM, evrakDurumu } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { ODEME_HESABI } from "@/lib/finans";
import { dilimle, kes, tarihKosulu, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yetkiVar } from "@/lib/yetki";
import { EvrakIptalButonu, EvrakOdeButonu, OdemeGeriAlButonu } from "./Formlar";

export const metadata = { title: "Çek ve senet" };

const ILGI = { cari: { select: { id: true, unvan: true } }, tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, tahsilat: { select: { cari: { select: { id: true, unvan: true } } } } } as const;

/** Tedarikçilere verdiğimiz çek ve senetler: ödenecekler, ödenenler, ciro edilenler. Müşteriden alınanlar Tahsilat sayfasındadır. */
export default async function CekSenet({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("finans.gor");
  const islem = yetkiVar(k, "finans.islem"), duzelt = yetkiVar(k, "finans.duzelt");
  const bugunMetin = bugunTr(), bugun = new Date(bugunMetin);
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const biten: Prisma.VerilenEvrakWhereInput = {
    tarih: tarihKosulu(p),
    AND: [
      { OR: [{ tahsilatId: { not: null } }, { odemeTarihi: { not: null } }, { iptalZamani: { not: null } }] },
      ...(q ? [{ OR: buyukHarfler(q).flatMap((b) => [{ evrakNo: { contains: b } }, { belgeNo: { contains: b } }, { cari: { unvan: { contains: b } } }, { tahsilat: { cari: { unvan: { contains: b } } } }]) }] : []),
    ],
  };
  const d = dilimle(await db.verilenEvrak.count({ where: biten }), p.sayfa);
  const [bekleyen, son, hesaplar] = await Promise.all([
    db.verilenEvrak.findMany({ where: { tahsilatId: null, odemeTarihi: null, iptalZamani: null }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: ILGI }),
    db.verilenEvrak.findMany({ where: biten, orderBy: { id: "desc" }, skip: d.skip, take: d.take, include: ILGI }),
    islem ? db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true } }) : [],
  ]);
  const topla = (l: typeof bekleyen) => tl(l.reduce((t, e) => t + Number(e.tutar), 0));
  const bekleyenDilim = dilimle(bekleyen.length, p.bekleyen);
  const gecen = bekleyen.filter((e) => evrakDurumu(e, bugun) === "GECTI");
  const otuz = bekleyen.filter((e) => e.vade && e.vade >= bugun && e.vade.getTime() <= bugun.getTime() + 30 * 86_400_000);
  const makbuz = (id: number) => (
    <>
      <Link href={`/yazdir/tediye?evrak=${id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>
      <Link href={`/yazdir/bordro?evrak=${id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Bordro</Link>
    </>
  );
  const cariBag = (c: { id: number; unvan: string }) => <Link href={`/musteriler/${c.id}`} className="hover:underline">{c.unvan}</Link>;
  return (
    <>
      <SayfaBaslik baslik="Çek ve senet" aciklama="Tedarikçilere verdiğiniz çek ve senetler. Müşteriden aldıklarınız Tahsilat sayfasında." sag={islem &&
        <div className="flex gap-2">
          {yetkiVar(k, "tahsilat.yonet") && <BaglantiButon href="/cek-senet/ver?kaynak=ciro" className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Müşteri çekini ciro et</BaglantiButon>}
          <BaglantiButon href="/cek-senet/ver">Çek / senet ver</BaglantiButon>
        </div>
      } />
      <div className="mb-6 grid grid-cols-1 gap-3 md:grid-cols-3">
        <Kart><p className="text-xs text-zinc-500">Ödenecek toplam ({bekleyen.length})</p><p className="mt-1 text-xl font-semibold tabular-nums">{topla(bekleyen)}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Önümüzdeki 30 gün ({otuz.length})</p><p className="mt-1 text-xl font-semibold tabular-nums">{topla(otuz)}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Vadesi geçen ({gecen.length})</p><p className={`mt-1 text-xl font-semibold tabular-nums ${gecen.length ? "text-red-600" : ""}`}>{topla(gecen)}</p></Kart>
      </div>

      <h2 id="bekleyen" className="mb-2 scroll-mt-24 text-sm font-semibold">Ödenecekler</h2>
      <ListeOzeti d={bekleyenDilim} birim="çek / senet" />
      <Tablo basliklar={["Vade", "Tür", "No", "Verilen", "Hesap", "Açıklama", "Tutar", ""]} sagaYasli={["Tutar"]} bos={!bekleyen.length}>
        {kes(bekleyen, bekleyenDilim).map((e) => {
          const gecti = evrakDurumu(e, bugun) === "GECTI";
          return (
            <tr key={e.id} className={gecti ? "bg-red-50" : ""}>
              <Hucre>{tarih(e.vade)} {gecti && <Etiket renk="kirmizi">Geçti</Etiket>}</Hucre>
              <Hucre>{e.tanim.ad}</Hucre>
              <Hucre>{e.evrakNo ?? "-"}</Hucre>
              <Hucre>{cariBag(e.cari)}</Hucre>
              <Hucre>{e.hesap?.ad ?? "-"}</Hucre>
              <Hucre className="max-w-48 truncate">{e.aciklama ?? "-"}</Hucre>
              <Hucre className="text-right font-medium tabular-nums">{tl(e.tutar)}</Hucre>
              <Hucre>
                <div className="flex items-center gap-3">
                  {islem && <EvrakOdeButonu id={e.id} ad={`${e.cari.unvan} · ${[e.tanim.ad, e.evrakNo].filter(Boolean).join(" ")} · ${tl(e.tutar)}`} hesapId={e.hesapId} hesaplar={hesaplar} gun={gecti && e.vade! >= new Date(e.tarih.toISOString().slice(0, 10)) ? e.vade!.toISOString().slice(0, 10) : bugunMetin} bugun={bugunMetin} />}
                  {makbuz(e.id)}
                  <DuzeltBagi href={duzelt ? `/cek-senet/${e.id}/duzelt` : null} />
                  {islem && <EvrakIptalButonu id={e.id} ciro={false} />}
                </div>
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/cek-senet" p={p} d={bekleyenDilim} ad="bekleyen" capa="bekleyen" />

      <div id="biten" className="mb-2 mt-6 flex scroll-mt-24 items-center justify-between">
        <h2 className="text-sm font-semibold">Ödenen, ciro edilen ve iptal edilenler</h2>
        <Link href="/raporlar/verilen-cek-senet" className="text-sm text-zinc-600 hover:underline">Rapor</Link>
      </div>
      <SuzgecFormu yol="/cek-senet" p={p} suz={["q"]} tarih="Verildiği tarih" capa="biten" className="mb-2"><Girdi name="q" defaultValue={q} placeholder="Evrak no ya da cari" className="!w-auto min-w-64 flex-1" /></SuzgecFormu>
      <ListeOzeti d={d} birim="çek / senet" />
      <Tablo basliklar={["Verildi", "Durum", "Tür", "No", "Verilen", "Vade", "Hesap / müşteri", "Tutar", ""]} sagaYasli={["Tutar"]} bos={!son.length}>
        {son.map((e) => {
          const durum = evrakDurumu(e, bugun);
          return (
            <tr key={e.id} className={e.iptalZamani ? "text-zinc-400" : ""}>
              <Hucre>{tarih(e.tarih)}</Hucre>
              <Hucre><Etiket renk={EVRAK_DURUM[durum].renk}>{EVRAK_DURUM[durum].ad}</Etiket>{durum === "ODENDI" && <span className="ml-1 text-xs text-zinc-500">{tarih(e.odemeTarihi)}</span>}{durum === "IPTAL" && <span className="ml-1 text-xs">{e.iptalNedeni}</span>}</Hucre>
              <Hucre>{e.tanim.ad}</Hucre>
              <Hucre>{e.evrakNo ?? "-"}</Hucre>
              <Hucre>{cariBag(e.cari)}</Hucre>
              <Hucre>{tarih(e.vade)}</Hucre>
              <Hucre>{e.tahsilat ? <>Alınan: {cariBag(e.tahsilat.cari)}</> : e.hesap?.ad ?? "-"}</Hucre>
              <Hucre className={`text-right tabular-nums ${e.iptalZamani ? "line-through" : ""}`}>{tl(e.tutar)}</Hucre>
              <Hucre>{!e.iptalZamani && <div className="flex items-center gap-3">{makbuz(e.id)}<DuzeltBagi href={duzelt ? `/cek-senet/${e.id}/duzelt` : null} />{islem && (durum === "ODENDI" ? <OdemeGeriAlButonu id={e.id} /> : yetkiVar(k, "tahsilat.yonet") && <EvrakIptalButonu id={e.id} ciro />)}</div>}</Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/cek-senet" p={p} d={d} capa="biten" />
    </>
  );
}

import Link from "next/link";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import { EVRAK_DURUM, evrakDurumu } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { ODEME_HESABI } from "@/lib/finans";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { EvrakIptalButonu, EvrakOdeButonu, OdemeGeriAlButonu } from "./Formlar";

export const metadata = { title: "Çek ve senet" };

const ILGI = { cari: { select: { id: true, unvan: true } }, tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, tahsilat: { select: { cari: { select: { id: true, unvan: true } } } } } as const;

/** Tedarikçilere verdiğimiz çek ve senetler: ödenecekler, ödenenler, ciro edilenler. Müşteriden alınanlar Tahsilat sayfasındadır. */
export default async function CekSenet() {
  const k = await yetkiIste("finans.gor");
  const islem = yetkiVar(k, "finans.islem");
  const bugunMetin = bugunTr(), bugun = new Date(bugunMetin);
  const [bekleyen, son, hesaplar] = await Promise.all([
    db.verilenEvrak.findMany({ where: { tahsilatId: null, odemeTarihi: null, iptalZamani: null }, orderBy: [{ vade: "asc" }, { id: "asc" }], include: ILGI }),
    db.verilenEvrak.findMany({ where: { OR: [{ tahsilatId: { not: null } }, { odemeTarihi: { not: null } }, { iptalZamani: { not: null } }] }, orderBy: { id: "desc" }, take: 50, include: ILGI }),
    islem ? db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true } }) : [],
  ]);
  const topla = (l: typeof bekleyen) => tl(l.reduce((t, e) => t + Number(e.tutar), 0));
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

      <h2 className="mb-2 text-sm font-semibold">Ödenecekler</h2>
      <Tablo basliklar={["Vade", "Tür", "No", "Verilen", "Hesap", "Açıklama", "Tutar", ""]} sagaYasli={["Tutar"]} bos={!bekleyen.length}>
        {bekleyen.map((e) => {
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
                  {islem && <EvrakIptalButonu id={e.id} ciro={false} />}
                </div>
              </Hucre>
            </tr>
          );
        })}
      </Tablo>

      <div className="mb-2 mt-6 flex items-center justify-between">
        <h2 className="text-sm font-semibold">Ödenen, ciro edilen ve iptal edilenler</h2>
        <Link href="/raporlar/verilen-cek-senet" className="text-sm text-zinc-600 hover:underline">Rapor</Link>
      </div>
      <Tablo basliklar={["Verildi", "Durum", "Tür", "No", "Verilen", "Vade", "Hesap / müşteri", "Tutar", ""]} sagaYasli={["Tutar"]} bos={!son.length}>
        {son.map((e) => {
          const d = evrakDurumu(e, bugun);
          return (
            <tr key={e.id} className={e.iptalZamani ? "text-zinc-400" : ""}>
              <Hucre>{tarih(e.tarih)}</Hucre>
              <Hucre><Etiket renk={EVRAK_DURUM[d].renk}>{EVRAK_DURUM[d].ad}</Etiket>{d === "ODENDI" && <span className="ml-1 text-xs text-zinc-500">{tarih(e.odemeTarihi)}</span>}{d === "IPTAL" && <span className="ml-1 text-xs">{e.iptalNedeni}</span>}</Hucre>
              <Hucre>{e.tanim.ad}</Hucre>
              <Hucre>{e.evrakNo ?? "-"}</Hucre>
              <Hucre>{cariBag(e.cari)}</Hucre>
              <Hucre>{tarih(e.vade)}</Hucre>
              <Hucre>{e.tahsilat ? <>Alınan: {cariBag(e.tahsilat.cari)}</> : e.hesap?.ad ?? "-"}</Hucre>
              <Hucre className={`text-right tabular-nums ${e.iptalZamani ? "line-through" : ""}`}>{tl(e.tutar)}</Hucre>
              <Hucre>{!e.iptalZamani && <div className="flex items-center gap-3">{makbuz(e.id)}{islem && (d === "ODENDI" ? <OdemeGeriAlButonu id={e.id} /> : <EvrakIptalButonu id={e.id} ciro />)}</div>}</Hucre>
            </tr>
          );
        })}
      </Tablo>
    </>
  );
}

import Link from "next/link";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { ExcelBagi, ListeOzeti, SayiKutusu, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { Etiket, Girdi, Hucre, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import { EVRAK_DURUM, evrakDurumu } from "@/lib/cekSenetHesap";
import { db } from "@/lib/db";
import { ODEME_HESABI } from "@/lib/finans";
import { dilimle, kes, listeAdresi, type Suzgecler } from "@/lib/liste";
import { VERILEN_SUZ, verilenEvrakListesi } from "@/lib/listeler/cekSenet";
import type { OturumKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { EvrakIptalButonu, EvrakOdeButonu, OdemeGeriAlButonu } from "./Formlar";

const YOL = "/cek-senet";

/** Tedarikçilere verdiğimiz çek ve senetler. Başta vadesi yaklaşan ödenecekler, sonra kapananlar durur. */
export async function Verilenler({ k, p }: { k: OturumKullanici; p: Suzgecler }) {
  const islem = yetkiVar(k, "finans.islem"), duzelt = yetkiVar(k, "finans.duzelt");
  const { bugunMetin, bugun, otuzGun, q, bekleyen, secili, acik, sira, sirali } = await verilenEvrakListesi(p);
  const d = dilimle(sirali.length, p.sayfa), idler = kes(sirali, d).map((e) => e.id);
  const [ayrinti, hesaplar] = await Promise.all([
    db.verilenEvrak.findMany({ where: { id: { in: idler } }, include: { cari: { select: { id: true, unvan: true } }, tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, tahsilat: { select: { cari: { select: { id: true, unvan: true } } } } } }),
    islem ? db.finansHesabi.findMany({ where: ODEME_HESABI, orderBy: [{ tur: "asc" }, { ad: "asc" }], select: { id: true, ad: true } }) : [],
  ]);
  const satirlar = idler.flatMap((id) => ayrinti.find((e) => e.id === id) ?? []);
  const topla = (l: { tutar: unknown; iptalZamani: Date | null }[]) => tl(l.reduce((t, e) => t + (e.iptalZamani ? 0 : Number(e.tutar)), 0)); // üstü çizili satırlar toplama girmez
  const gecen = bekleyen.filter((e) => evrakDurumu(e, bugun) === "GECTI"), yakin = bekleyen.filter((e) => e.vade && e.vade >= bugun && e.vade <= otuzGun);
  const adres = (durum: string, ek: Suzgecler = {}) => listeAdresi(YOL, { taraf: "verilen", durum, ...ek });
  const cariBag = (c: { id: number; unvan: string }) => <Link href={`/musteriler/${c.id}`} className="hover:underline">{c.unvan}</Link>;
  return (
    <>
      <div className="mb-4 grid grid-cols-1 gap-3 md:grid-cols-3">
        <SayiKutusu ad={`Ödenecek toplam (${bekleyen.length})`} deger={topla(bekleyen)} href={adres("bekleyen")} />
        <SayiKutusu ad={`Önümüzdeki 30 gün (${yakin.length})`} deger={topla(yakin)} href={adres("bekleyen", { bas: bugunMetin, bit: otuzGun.toISOString().slice(0, 10) })} />
        <SayiKutusu ad={`Vadesi geçen (${gecen.length})`} deger={topla(gecen)} renk={gecen.length ? "text-red-600" : ""} href={adres("gecti")} />
      </div>
      <SuzgecFormu yol={YOL} p={p} suz={["q", "durum"]} koru={["taraf", "sira"]} tarih="Vade" className="mb-3">
        <Girdi name="q" defaultValue={q} placeholder="Tedarikçi, evrak no ya da makbuz no" className="!w-auto min-w-64 flex-1" />
        <Secim name="durum" defaultValue={secili} className="!w-48" aria-label="Durum"><option value="">Bütün durumlar</option>{Object.entries(VERILEN_SUZ).map(([a, ad]) => <option key={a} value={a}>{ad}</option>)}</Secim>
      </SuzgecFormu>
      <ListeOzeti d={d} birim="çek / senet"><span className="flex gap-4"><ExcelBagi ad="verilen-evrak" k={k} p={p} /><Link href="/raporlar/verilen-cek-senet" className="hover:underline">Rapor</Link></span></ListeOzeti>
      <Tablo
        basliklar={["Vade", "Durum", "Çek / senet", "Verilen", "Verildi", "Hesap", "Tutar", ""]}
        sagaYasli={["Tutar"]}
        sirala={{ yol: YOL, p, secili: p.sira ? sira.secili : "", sutunlar: { Vade: "vade", Verilen: "cari", Verildi: "verildi", Tutar: "tutar" } }}
        bos={!satirlar.length}
        dip={<><ToplamHucre span={6}>Toplam ({d.toplam.toLocaleString("tr-TR")} çek / senet)</ToplamHucre><ToplamHucre sag>{topla(sirali)}</ToplamHucre><ToplamHucre /></>}
      >
        {satirlar.map((e) => {
          const durum = evrakDurumu(e, bugun), gecti = durum === "GECTI", bekliyor = acik(durum), ad = [e.tanim.ad, e.evrakNo].filter(Boolean).join(" ");
          const not = durum === "ODENDI" ? tarih(e.odemeTarihi) : durum === "IPTAL" ? e.iptalNedeni ?? "" : "";
          return (
            <tr key={e.id} className={`hover:bg-zinc-50 ${e.iptalZamani ? "text-zinc-500" : ""}`}>
              <Hucre className={gecti ? "font-medium text-red-600" : ""}>{tarih(e.vade)}</Hucre>
              <Hucre><Etiket renk={EVRAK_DURUM[durum].renk}>{EVRAK_DURUM[durum].ad}</Etiket>{not && <span title={not} className="ml-1.5 inline-block max-w-40 truncate align-middle text-xs text-zinc-500">{not}</span>}</Hucre>
              <Hucre className="max-w-52 truncate" baslik={e.aciklama ?? undefined}>{ad}{e.aciklama && <span className="block truncate text-xs text-zinc-500">{e.aciklama}</span>}</Hucre>
              <Hucre className="max-w-64 truncate" baslik={e.cari.unvan}>{cariBag(e.cari)}</Hucre>
              <Hucre>{tarih(e.tarih)}</Hucre>
              <Hucre className="max-w-52 truncate">{e.tahsilat ? <>Alınan: {cariBag(e.tahsilat.cari)}</> : e.hesap?.ad ?? "-"}</Hucre>
              <Hucre className={`text-right font-medium tabular-nums ${e.iptalZamani ? "line-through" : ""}`}>{tl(e.tutar)}</Hucre>
              <Hucre>
                {!e.iptalZamani && <div className="flex items-center gap-3">
                  {islem && bekliyor && <EvrakOdeButonu id={e.id} ad={`${e.cari.unvan} · ${ad} · ${tl(e.tutar)}`} hesapId={e.hesapId} hesaplar={hesaplar} gun={gecti && e.vade! >= new Date(e.tarih.toISOString().slice(0, 10)) ? e.vade!.toISOString().slice(0, 10) : bugunMetin} bugun={bugunMetin} />}
                  <Link href={`/yazdir/tediye?evrak=${e.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>
                  <Link href={`/yazdir/bordro?evrak=${e.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Bordro</Link>
                  <DuzeltBagi href={duzelt && durum !== "CIRO" ? `/cek-senet/${e.id}/duzelt` : null} />
                  {islem && (durum === "ODENDI" ? <OdemeGeriAlButonu id={e.id} /> : durum !== "CIRO" ? <EvrakIptalButonu id={e.id} ciro={false} /> : yetkiVar(k, "tahsilat.yonet") && <EvrakIptalButonu id={e.id} ciro />)}
                </div>}
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol={YOL} p={p} d={d} />
    </>
  );
}

import Link from "next/link";
import type { HesapTur } from "@prisma/client";
import { AcilirPencere } from "@/components/Pencere";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ExcelBagi, ListeOzeti, SayiKutusu, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { paraYaz, tarih, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { bugunkuHareket, hesapBakiyeleri } from "@/lib/finans";
import { HESAP_TUR_AD, bolumRaporu, bolumTurleri, hesapYolu, type HesapBolumu } from "@/lib/hesapBolum";
import type { Suzgecler } from "@/lib/liste";
import { HAREKET_SUZ, bolumKapsami, hareketSayfasi } from "@/lib/listeler/hesapHareket";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { dovizAcik } from "@/lib/doviz";
import { hesapKaydet } from "./eylem";
import { HesapFormu } from "./Formlar";
import { HareketSuzgeci, HareketTablosu } from "./HareketTablosu";
import { HesapDuzelt } from "./HesapDuzelt";

const METIN = {
  kasa: { aciklama: "Eldeki nakit. Nakit tahsilat ve iade ödemeleri kendiliğinden işlenir.", yeni: "Yeni kasa", virman: "Bankaya yatır" },
  banka: { aciklama: "Banka, POS ve kredi kartı hesapları. Havale ve kart tahsilatları kendiliğinden işlenir.", yeni: "Yeni hesap", virman: "Bankadan çek" },
} as const;

/** Kasa ve Banka ana sayfaları: yalnız kendi hesapları, toplamları ve hareketleri */
export async function BolumSayfasi({ bolum, p }: { bolum: HesapBolumu; p: Suzgecler }) {
  const k = await yetkiIste("finans.gor");
  const islem = yetkiVar(k, "finans.islem"), duzelt = yetkiVar(k, "finans.duzelt"), kurlar = yetkiVar(k, "doviz.islem") && (await dovizAcik());
  const bugun = bugunTr();
  const [hesaplar, hareketler, firmalar, bugunku] = await Promise.all([hesapBakiyeleri(bolum), hareketSayfasi(k, bolumKapsami(bolum), p), db.firma.findMany({ where: { aktif: true }, select: { id: true, unvan: true }, orderBy: { id: "asc" } }), bugunkuHareket(bolum)]);
  const { d, toplamlar } = hareketler;
  const suzgecli = [...HAREKET_SUZ, "bas", "bit"].some((a) => p[a]);
  const yol = `/${bolum}`;
  const m = METIN[bolum];
  const banka = bolum === "banka";
  const aktif = hesaplar.filter((h) => h.aktif), pos = aktif.find((h) => h.tur === "POS");
  // tür ve para birimine göre toplamlar
  const ozet = new Map<string, { tur: HesapTur; para: (typeof aktif)[number]["paraBirimi"]; toplam: number; adet: number }>();
  for (const h of aktif) {
    const x = ozet.get(h.tur + h.paraBirimi) ?? { tur: h.tur, para: h.paraBirimi, toplam: 0, adet: 0 };
    ozet.set(h.tur + h.paraBirimi, { ...x, toplam: x.toplam + h.bakiye, adet: x.adet + 1 });
  }
  return (
    <>
      <SayfaBaslik
        baslik={banka ? "Banka" : "Kasa"}
        aciklama={m.aciklama}
        sag={islem &&
          <div className="flex gap-2">
            {kurlar && <BaglantiButon href="/doviz" tur="ikincil">Döviz kurları</BaglantiButon>}
            <AcilirPencere acik={p.yeni === "1"} dugme={m.yeni} tur={aktif.length ? "ikincil" : "ana"} baslik={m.yeni}>
              <HesapFormu eylem={hesapKaydet.bind(null, null)} turler={bolumTurleri(bolum)} firmalar={firmalar} bugun={bugunTr()} />
            </AcilirPencere>
            {aktif.length > 0 && (
              <>
                {!banka && <BaglantiButon href="/finans/sayim" tur="ikincil">Kasayı say</BaglantiButon>}
                {pos && <BaglantiButon href={`/finans/hareket?bolum=banka&tur=VIRMAN&hesap=${pos.id}`} tur="ikincil">POS&apos;tan bankaya geçen</BaglantiButon>}
                <BaglantiButon href="/finans/masraflar" tur="ikincil">Masraflar</BaglantiButon>
                <BaglantiButon href={`/finans/hareket?bolum=${bolum}&tur=VIRMAN`} tur="ikincil">{m.virman}</BaglantiButon>
                <BaglantiButon href={`/finans/hareket?bolum=${bolum}`}>Masraf ya da gelir gir</BaglantiButon>
              </>
            )}
          </div>
        }
      />
      {ozet.size > 0 && (
        <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-3">
          {[...ozet.values()].map((x) => (
            <Kart key={x.tur + x.para}><p className="text-xs text-zinc-500">{banka ? HESAP_TUR_AD[x.tur] : "Kasadaki para"} ({x.adet})</p><p className={`mt-1 text-lg font-semibold tabular-nums ${x.toplam < 0 ? "text-red-700" : ""}`}>{paraYaz(x.toplam, x.para)}</p></Kart>
          ))}
          {([["giris", "Bugün giren", "text-green-700"], ["cikis", "Bugün çıkan", "text-red-700"]] as const).map(([yon, ad, renk]) => <SayiKutusu key={yon} ad={ad} deger={<span className="text-lg">{tl(bugunku[yon])}</span>} renk={renk} href={`${yol}?${new URLSearchParams({ yon, bas: bugun, bit: bugun })}#hareketler`} />)}
        </div>
      )}
      <Tablo basliklar={banka ? ["Hesap", "Tür", "Banka / IBAN", "Son hareket", "Bakiye", ...(duzelt ? [""] : [])] : ["Kasa", "Son hareket", "Bakiye", ...(duzelt ? [""] : [])]} sagaYasli={["Bakiye"]} bos={!hesaplar.length && (banka ? "Henüz hesap yok. “Yeni hesap” ile banka hesabınızı ve POS cihazınızı ekleyin; havale ve kart tahsilatları buraya kendiliğinden işlenir." : "Henüz kasa yok. “Yeni kasa” ile açın ve bugün kasadaki parayı yazın; nakit satışlar buraya kendiliğinden işlenir.")}>
        {hesaplar.map((h) => (
          <tr key={h.id} className={h.aktif ? "hover:bg-zinc-50" : "text-zinc-400"}>
            <Hucre><Link href={hesapYolu(h)} className="font-medium hover:underline">{h.ad}</Link>{!h.aktif && <span className="ml-2"><Etiket>Pasif</Etiket></span>}{h.firma && firmalar.length > 1 && <span className="ml-2 text-xs text-zinc-500">{h.firma.unvan}</span>}</Hucre>
            {banka && <Hucre>{HESAP_TUR_AD[h.tur]}</Hucre>}
            {banka && <Hucre>{[h.banka, h.iban ?? h.hesapNo].filter(Boolean).join(" · ") || "-"}</Hucre>}
            <Hucre>{tarih(h.son)}</Hucre>
            <Hucre className={`text-right tabular-nums ${h.bakiye < 0 ? "text-red-700" : ""}`}>{paraYaz(h.bakiye, h.paraBirimi)}</Hucre>
            {duzelt && <Hucre className="text-right"><HesapDuzelt satir h={h.kayit} firmalar={firmalar} bugun={bugunTr()} /></Hucre>}
          </tr>
        ))}
      </Tablo>
      {(d.toplam > 0 || suzgecli) && (
        <>
          <div id="hareketler" className="mb-2 mt-6 flex scroll-mt-24 items-center justify-between">
            <h2 className="text-sm font-semibold">Hareketler</h2>
            <Link href={bolumRaporu(bolum)} className="text-sm text-zinc-600 hover:underline">Rapor</Link>
          </div>
          <SuzgecFormu yol={yol} p={p} suz={HAREKET_SUZ} koru={["sira"]} tarih="Tarih" capa="hareketler" className="mb-2"><HareketSuzgeci s={hareketler} hesaplar={hesaplar} /></SuzgecFormu>
          <ListeOzeti d={d} birim="hareket" toplamlar={toplamlar.length > 1 ? toplamlar.map(([birim, t]) => `Giriş ${paraYaz(t.giris, birim)}, çıkış ${paraYaz(t.cikis, birim)}`) : []}><ExcelBagi ad="hesap-hareketleri" k={k} p={{ ...p, bolum }} /></ListeOzeti>
          <HareketTablosu k={k} s={hareketler} yol={yol} p={p} capa="hareketler" hesapli />
          <Sayfalar yol={yol} p={p} d={d} capa="hareketler" />
        </>
      )}
    </>
  );
}

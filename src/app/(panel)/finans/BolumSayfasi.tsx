import Link from "next/link";
import type { HesapTur } from "@prisma/client";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { AcilirPencere } from "@/components/Pencere";
import { BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { paraYaz, tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { hareketDuzeltYolu } from "@/lib/duzeltmeKural";
import { duzeltilenler } from "@/lib/finansDuzelt";
import { bolumHareketleri, hesapBakiyeleri } from "@/lib/finans";
import { HESAP_TUR_AD, bolumRaporu, bolumTurleri, hesapYolu, type HesapBolumu } from "@/lib/hesapBolum";
import type { Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { dovizAcik } from "@/lib/doviz";
import { hesapKaydet } from "./eylem";
import { HesapFormu } from "./Formlar";
import { HesapDuzelt } from "./HesapDuzelt";

const METIN = {
  kasa: { aciklama: "Eldeki nakit. Nakit tahsilat ve iade ödemeleri kendiliğinden işlenir.", yeni: "Yeni kasa", virman: "Bankaya yatır" },
  banka: { aciklama: "Banka, POS ve kredi kartı hesapları. Havale ve kart tahsilatları kendiliğinden işlenir.", yeni: "Yeni hesap", virman: "Bankadan çek" },
} as const;

/** Kasa ve Banka ana sayfaları: yalnız kendi hesapları, toplamları ve hareketleri */
export async function BolumSayfasi({ bolum, p }: { bolum: HesapBolumu; p: Suzgecler }) {
  const k = await yetkiIste("finans.gor");
  const islem = yetkiVar(k, "finans.islem"), duzelt = yetkiVar(k, "finans.duzelt"), kurlar = yetkiVar(k, "doviz.islem") && (await dovizAcik());
  const [hesaplar, hareketler, firmalar] = await Promise.all([hesapBakiyeleri(bolum), bolumHareketleri(bolum, p), db.firma.findMany({ where: { aktif: true }, select: { id: true, unvan: true }, orderBy: { id: "asc" } })]);
  const { d, toplamlar, liste } = hareketler;
  const duzeltilmis = await duzeltilenler("HesapHareketi", liste.map((x) => x.id)), tahsilatDuzelt = yetkiVar(k, "tahsilat.duzelt");
  const suzgecli = !!(p.q || p.bas || p.bit);
  const yol = `/${bolum}`;
  const m = METIN[bolum];
  const banka = bolum === "banka";
  const aktif = hesaplar.filter((h) => h.aktif);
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
            {kurlar && <BaglantiButon href="/doviz" className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Döviz kurları</BaglantiButon>}
            <AcilirPencere dugme={m.yeni} tur="ikincil" baslik={m.yeni}>
              <HesapFormu eylem={hesapKaydet.bind(null, null)} turler={bolumTurleri(bolum)} firmalar={firmalar} bugun={bugunTr()} />
            </AcilirPencere>
            {aktif.length > 0 && (
              <>
                {!banka && <BaglantiButon href="/finans/sayim" className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">Kasayı say</BaglantiButon>}
                <BaglantiButon href={`/finans/hareket?bolum=${bolum}&tur=VIRMAN`} className="!bg-white !text-zinc-800 border border-zinc-300 hover:!bg-zinc-50">{m.virman}</BaglantiButon>
                <BaglantiButon href={`/finans/hareket?bolum=${bolum}`}>Hareket gir</BaglantiButon>
              </>
            )}
          </div>
        }
      />
      {ozet.size > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {[...ozet.values()].map((x) => (
            <Kart key={x.tur + x.para}><p className="text-xs text-zinc-500">{banka ? HESAP_TUR_AD[x.tur] : "Kasadaki para"} ({x.adet})</p><p className={`mt-1 text-lg font-semibold tabular-nums ${x.toplam < 0 ? "text-red-700" : ""}`}>{paraYaz(x.toplam, x.para)}</p></Kart>
          ))}
        </div>
      )}
      <Tablo basliklar={banka ? ["Hesap", "Tür", "Banka / IBAN", "Son hareket", "Bakiye", ...(duzelt ? [""] : [])] : ["Kasa", "Son hareket", "Bakiye", ...(duzelt ? [""] : [])]} sagaYasli={["Bakiye"]} bos={!hesaplar.length}>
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
          <SuzgecFormu yol={yol} p={p} suz={["q"]} tarih="Tarih" capa="hareketler" className="mb-2"><Girdi name="q" defaultValue={p.q} placeholder="Açıklama, cari, kategori ya da belge no" className="!w-auto min-w-64 flex-1" /></SuzgecFormu>
          <ListeOzeti d={d} birim="hareket" toplamlar={toplamlar.map(([birim, t]) => `Giriş ${paraYaz(t.giris, birim)}, çıkış ${paraYaz(t.cikis, birim)}`)} />
          <Tablo basliklar={["Tarih", "Hesap", "Açıklama", "Kategori / cari", "Giriş", "Çıkış", ...(duzelt ? [""] : [])]} sagaYasli={["Giriş", "Çıkış"]} bos={!liste.length}>
            {liste.map((x) => (
              <tr key={x.id}>
                <Hucre>{tarih(x.tarih)}</Hucre>
                <Hucre><Link href={hesapYolu(x.hesap)} className="hover:underline">{x.hesap.ad}</Link></Hucre>
                <Hucre>{x.aciklama}</Hucre>
                <Hucre className="max-w-64 truncate"><HareketIlgisi x={x} /></Hucre>
                <Hucre className="text-right tabular-nums text-green-700">{x.giris ? paraYaz(x.giris, x.hesap.paraBirimi) : ""}</Hucre>
                <Hucre className="text-right tabular-nums text-red-700">{x.cikis ? paraYaz(x.cikis, x.hesap.paraBirimi) : ""}</Hucre>
                {duzelt && <Hucre><div className="flex items-center justify-end gap-2"><DuzeltBagi duzeltildi={duzeltilmis.has(x.id)} href={x.kaynak !== "TAHSILAT" || tahsilatDuzelt ? hareketDuzeltYolu(x) : null} /></div></Hucre>}
              </tr>
            ))}
          </Tablo>
          <Sayfalar yol={yol} p={p} d={d} capa="hareketler" />
        </>
      )}
    </>
  );
}

/** Hareketin kategorisi, carisi ve virmanda öbür hesap */
export function HareketIlgisi({ x }: { x: { giris: number; kategori: { ad: string } | null; cari: { id: number; unvan: string } | null; karsi: { id: number; ad: string; tur: HesapTur } | null } }) {
  const parcalar = [
    x.kategori?.ad,
    x.cari && <Link key="c" href={`/musteriler/${x.cari.id}`} className="hover:underline">{x.cari.unvan}</Link>,
    x.karsi && <span key="k">{x.giris ? "Gelen: " : "Giden: "}<Link href={hesapYolu(x.karsi)} className="hover:underline">{x.karsi.ad}</Link></span>,
  ].filter(Boolean);
  return <>{parcalar.reduce<React.ReactNode[]>((a, y, i) => (i ? [...a, " · ", y] : [y]), [])}</>;
}

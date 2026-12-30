import Link from "next/link";
import { SilButonu } from "@/components/SilButonu";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih, tl } from "@/lib/bicim";
import { yetkiIste } from "@/lib/oturum";
import { trKunye } from "@/lib/panoHesap";
import { ayAdi } from "@/lib/personelHesap";
import { beklenenTutar, tekrarlayanlar } from "@/lib/tekrar";
import { ARALIKLAR, hatirlatmaSonu, odenmeyenler, siradaki } from "@/lib/tekrarHesap";
import { DonemAtla } from "./Formlar";

export const metadata = { title: "Tekrarlayan giderler" };

export default async function TekrarlayanGiderler() {
  await yetkiIste("finans.islem");
  const bugun = trKunye(new Date());
  const l = (await tekrarlayanlar()).map((t) => ({ t, tutar: beklenenTutar(t), sira: t.aktif ? siradaki(t, t.odenen, bugun) : null, bekleyen: odenmeyenler(t, t.odenen, hatirlatmaSonu(t, bugun)) }));
  l.sort((a, b) => (a.sira?.vade.getTime() ?? Infinity) - (b.sira?.vade.getTime() ?? Infinity) || a.t.ad.localeCompare(b.t.ad, "tr"));
  const ay = new Date(Date.UTC(bugun.getUTCFullYear(), bugun.getUTCMonth() + 1, 0));
  const buAy = l.reduce((s, x) => s + odenmeyenler(x.t, x.t.odenen, ay).length * (x.tutar ?? 0), 0);
  return (
    <>
      <SayfaBaslik baslik="Tekrarlayan giderler" aciklama="Kira, internet, sigorta gibi giderleri bir kez yazın; günü gelince İş takibinde hatırlatılsın." sag={<BaglantiButon href="/finans/tekrar/yeni">Yeni tekrarlayan gider</BaglantiButon>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kart><p className="text-xs text-zinc-500">Günü gelen ödeme</p><p className="mt-1 text-lg font-semibold tabular-nums">{l.reduce((s, x) => s + x.bekleyen.length, 0)}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Ay sonuna kadar ödenecek</p><p className="mt-1 text-lg font-semibold tabular-nums">{tl(buAy)}</p></Kart>
      </div>
      <Tablo basliklar={["Gider", "Sıradaki ödeme", "Sıklık", "Tür / cari", "Tutar", ""]} sagaYasli={["Tutar"]} bos={!l.length}>
        {l.map(({ t, tutar, sira, bekleyen }) => {
          const gecti = !!sira && sira.vade < bugun, donemAdi = sira && ayAdi(sira.donem);
          return (
            <tr key={t.id} className={t.aktif ? "hover:bg-zinc-50" : "text-zinc-400"}>
              <Hucre><Link href={`/finans/tekrar/${t.id}`} className="font-medium hover:underline">{t.ad}</Link>{!t.aktif && <span className="ml-2"><Etiket>Pasif</Etiket></span>}</Hucre>
              <Hucre>{sira ? <span className={gecti ? "font-medium text-red-700" : ""}>{tarih(sira.vade)}{gecti && ", geçti"}</span> : t.aktif ? "Bitti" : "-"}{bekleyen.length > 1 && <span className="block text-xs text-red-700">{bekleyen.length} dönem ödenmemiş</span>}</Hucre>
              <Hucre>{ARALIKLAR[t.ayAraligi] ?? `${t.ayAraligi} ayda bir`}</Hucre>
              <Hucre className="max-w-64 truncate" baslik={[t.kategori?.ad, t.cari?.unvan].filter(Boolean).join(" · ")}>{[t.kategori?.ad, t.cari?.unvan].filter(Boolean).join(" · ")}</Hucre>
              <Hucre className="text-right tabular-nums">{t.tutar ? tl(t.tutar) : tutar ? <span title="Son ödenen tutar">yaklaşık {tl(tutar)}</span> : "Değişken"}</Hucre>
              <Hucre><span className="flex items-center justify-end gap-3">
                {sira && <><Link href={`/finans/hareket?tur=CIKIS&tekrar=${t.id}&donem=${sira.donem}${t.cariId ? `&cari=${t.cariId}` : ""}`} className="whitespace-nowrap text-sm text-blue-700 hover:underline">Ödemeyi gir</Link><DonemAtla key={sira.donem} id={t.id} donem={sira.donem} ad={`${t.ad}, ${donemAdi}`} /></>}
                {!t.hareketler.length && <SilButonu kucuk tur="tekrarlayan" id={t.id} ad={t.ad} />}
              </span></Hucre>
            </tr>
          );
        })}
      </Tablo>
    </>
  );
}

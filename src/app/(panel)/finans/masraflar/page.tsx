import Link from "next/link";
import { DuzeltBagi } from "@/components/DuzeltBagi";
import { ExcelBagi, ListeOzeti, SayiKutusu, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { BaglantiButon, Girdi, Hucre, Kart, SayfaBaslik, Tablo, ToplamHucre } from "@/components/ui";
import { paraYaz, tarih, tl } from "@/lib/bicim";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { hesapYolu } from "@/lib/hesapBolum";
import { dilimle, gunler, kes, listeAdresi, type Suzgecler } from "@/lib/liste";
import { masrafListesi } from "@/lib/listeler/masraf";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { FisIptalButonu } from "../../cari-fis/Formlar";
import { HareketIptalButonu } from "../Formlar";

export const metadata = { title: "Masraflar" };
const YOL = "/finans/masraflar";

export default async function Masraflar({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("finans.gor");
  const islem = yetkiVar(k, "finans.islem"), duzelt = yetkiVar(k, "finans.duzelt");
  const ham = await searchParams, bugun = bugunTr();
  // tarih seçilmediyse bu ay
  const g = gunler(ham), bit = g.bit ?? (g.bas && g.bas > bugun ? g.bas : bugun), bas = g.bas ?? `${bit.slice(0, 7)}-01`;
  const p: Suzgecler = { ...ham, bas, bit };
  const m = await masrafListesi(p), d = dilimle(m.liste.length, p.sayfa);
  const enCok = m.gruplar[0]?.tutar ?? 0, hepsi = m.gruplar.reduce((t, x) => t + x.tutar, 0);
  return (
    <>
      <SayfaBaslik
        baslik="Masraflar"
        aciklama="Kasadan ve bankadan ödenen, bir de sonra ödenecek masraflar. Maaş ve avans Personel bölümündedir; mal alışı masraf sayılmaz."
        sag={islem && <div className="flex gap-2"><BaglantiButon href="/finans/tekrar" tur="ikincil">Tekrarlayan giderler</BaglantiButon><BaglantiButon href="/cari-fis/yeni?tur=MASRAF" tur="ikincil">Sonra ödenecek fatura</BaglantiButon><BaglantiButon href="/finans/hareket?tur=CIKIS">Masraf gir</BaglantiButon></div>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <SayiKutusu ad="Toplam masraf" deger={tl(m.toplam)} />
        <SayiKutusu ad="KDV hariç" deger={tl(m.toplam - m.kdv)} />
        <SayiKutusu ad="İndirilecek KDV" deger={tl(m.kdv)} />
        <SayiKutusu ad="Sonra ödenecek yazılan" deger={tl(m.sonra)} />
      </div>
      <SuzgecFormu yol={YOL} p={ham} suz={["q", "kategori"]} koru={["sira", "kategori"]} tarih="Tarih" ilk={{ bas, bit }} className="mb-3">
        <Girdi name="q" defaultValue={m.q} placeholder="Açıklama, cari, belge no ya da hesap" className="!w-auto min-w-64 flex-1" />
      </SuzgecFormu>
      <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] panelli:grid-cols-1">
        <Kart className="self-start">
          <h2 className="mb-2 text-sm font-semibold">Kategoriye göre</h2>
          {!m.gruplar.length && <p className="text-sm text-zinc-500">Bu tarihlerde masraf yok.</p>}
          <ul className="space-y-1">
            {m.gruplar.map((x) => {
              const secili = m.kategoriId === x.id;
              return (
                <li key={x.id}>
                  <Link href={listeAdresi(YOL, ham, { kategori: secili ? "" : String(x.id), sayfa: "" })} aria-current={secili ? "true" : undefined} className={`block rounded-md px-2 py-1.5 text-sm hover:bg-zinc-50 ${secili ? "bg-zinc-100 font-medium" : ""}`}>
                    <span className="flex justify-between gap-2"><span className="truncate">{x.ad}</span><span className="tabular-nums">{tl(x.tutar)}</span></span>
                    <span className="mt-1 flex items-center gap-2 text-xs text-zinc-500"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100"><span className="block h-full rounded-full bg-marka" style={{ width: `${enCok ? Math.max(2, (x.tutar / enCok) * 100) : 0}%` }} /></span>%{hepsi ? Math.round((x.tutar / hepsi) * 100) : 0}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {m.kategoriId && <Link href={listeAdresi(YOL, ham, { kategori: "", sayfa: "" })} className="mt-2 block px-2 text-sm text-zinc-600 hover:underline">Bütün kategoriler</Link>}
        </Kart>
        <div className="min-w-0">
          <ListeOzeti d={d} birim="masraf" toplamlar={m.doviz.map(([b, n]) => `ayrıca ${paraYaz(n, b)}`)}><ExcelBagi ad="masraflar" k={k} p={p} /></ListeOzeti>
          <Tablo
            basliklar={["Tarih", "Kategori", "Açıklama", "Ödendiği yer", "KDV", "Tutar", ""]}
            sagaYasli={["KDV", "Tutar"]}
            sirala={{ yol: YOL, p: ham, secili: m.sira.secili, sutunlar: { Tarih: "tarih", Kategori: "kategori", Tutar: "tutar" } }}
            bos={!m.liste.length}
            dip={<><ToplamHucre span={4}>Toplam</ToplamHucre><ToplamHucre sag>{tl(m.kdv)}</ToplamHucre><ToplamHucre sag>{tl(m.toplam)}</ToplamHucre><ToplamHucre /></>}
          >
            {kes(m.liste, d).map((x) => {
              const ustu = x.iptal ? "line-through" : "", alt = x.iptal ? `İptal: ${x.iptal}` : [x.cari?.unvan, x.belge && `belge ${x.belge}`].filter(Boolean).join(" · ");
              return (
                <tr key={x.anahtar} className={`hover:bg-zinc-50 ${x.iptal ? "text-zinc-500" : ""}`}>
                  <Hucre>{tarih(x.tarih)}</Hucre>
                  <Hucre className="max-w-40 truncate genis:max-w-56" baslik={x.kategori.ad}>{x.kategori.ad}</Hucre>
                  <Hucre className="max-w-56 truncate genis:max-w-md" baslik={[x.aciklama, alt].filter(Boolean).join(" · ")}><span className={ustu}>{x.aciklama ?? "-"}</span>{alt && <span className="block truncate text-xs text-zinc-500">{alt}</span>}</Hucre>
                  <Hucre className="max-w-40 truncate genis:max-w-56">{x.hesap ? <Link href={hesapYolu(x.hesap)} className="hover:underline">{x.hesap.ad}</Link> : <>Sonra ödenecek{x.vade && <span className="block text-xs text-zinc-500">vade {tarih(x.vade)}</span>}</>}</Hucre>
                  <Hucre className={`text-right tabular-nums ${ustu}`}>{x.kdv ? tl(x.kdv) : ""}</Hucre>
                  <Hucre className={`text-right font-medium tabular-nums ${ustu}`}>{paraYaz(x.tutar, x.para)}</Hucre>
                  <Hucre>{!x.iptal && <div className="flex items-center justify-end gap-3"><DuzeltBagi href={duzelt ? (x.hesap ? `/finans/hareket/${x.id}` : `/cari-fis/${x.id}/duzelt`) : null} />{islem && (x.hesap ? <HareketIptalButonu id={x.id} /> : <FisIptalButonu id={x.id} />)}</div>}</Hucre>
                </tr>
              );
            })}
          </Tablo>
          <Sayfalar yol={YOL} p={ham} d={d} />
        </div>
      </div>
    </>
  );
}

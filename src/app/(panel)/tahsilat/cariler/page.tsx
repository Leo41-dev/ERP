import Link from "next/link";
import { Prisma } from "@prisma/client";
import { Girdi, Hucre, SayfaBaslik, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { ListeOzeti, SayiKutusu, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { acikSatislar } from "@/lib/cari";
import { db } from "@/lib/db";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { whatsappBaglanti } from "@/lib/servisHesap";
import { dilimle, kes, siraOku, sirala, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { vadeDurumu } from "@/lib/satis/vade";
import { yetkiVar } from "@/lib/yetki";
import { TahsilatSekmeleri } from "../Sekmeler";

export const metadata = { title: "Cari bakiyeler" };

type Satir = { id: number; unvan: string; telefon: string | null; bakiye: Prisma.Decimal; son: Date; odeme: Date | null };

/**
 * Bakiyesi kapanmamış cariler: alacaklar (cari bize ödeyecek) ve borçlar (biz ödeyeceğiz).
 * Geciken: vadesi geçmiş ya da vadesiz satışların kalanı, bakiyeyi aşmaz (satışa bağlanmamış ödeme düşülmüş olur). Gün, en eskisinden sayılır.
 */
export default async function CariBakiyeler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("cari.bakiye");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const yon = p.yon === "borcumuz" ? "borcumuz" : "alacagimiz", alacakta = yon === "alacagimiz";
  // son ödeme: alacakta carinin bize, borçta bizim cariye son ödememiz
  const [satirlar, acik] = await Promise.all([
    db.$queryRaw<Satir[]>`
      SELECT c.id, c.unvan, c.telefon, SUM(h.borc - h.alacak) AS bakiye, MAX(h.tarih) AS son,
        CASE WHEN SUM(h.borc - h.alacak) > 0 THEN (SELECT MAX(t.tarih) FROM "Tahsilat" t WHERE t."cariId" = c.id AND t."iptalZamani" IS NULL)
          ELSE GREATEST((SELECT MAX(x.tarih) FROM "HesapHareketi" x WHERE x."cariId" = c.id AND x.cikis > 0 AND x."iptalZamani" IS NULL AND x."verilenEvrakId" IS NULL), (SELECT MAX(e.tarih) FROM "VerilenEvrak" e WHERE e."cariId" = c.id AND e."iptalZamani" IS NULL)) END AS odeme
      FROM "CariHareket" h JOIN "Cari" c ON c.id = h."cariId"
      GROUP BY c.id HAVING ABS(SUM(h.borc - h.alacak)) >= 0.01`,
    acikSatislar(),
  ]);
  const gec = new Map<number, { tutar: number; gun: number }>();
  for (const s of acik) {
    const { gun } = vadeDurumu(s), o = gec.get(s.cariId);
    if (gun) gec.set(s.cariId, { tutar: (o?.tutar ?? 0) + s.kalan, gun: Math.max(o?.gun ?? 0, gun) });
  }
  const liste = satirlar.map((s) => { const bakiye = Number(s.bakiye), g = gec.get(s.id), geciken = g ? Math.min(g.tutar, Math.max(0, bakiye)) : 0; return { ...s, bakiye, geciken, gun: geciken ? g!.gun : null }; });
  const alacak = liste.filter((s) => s.bakiye > 0);
  const borc = liste.filter((s) => s.bakiye < 0);
  const gecikenler = alacak.filter((s) => s.geciken);
  const yalnizGeciken = alacakta && p.durum === "gecti";
  const uyar = (s: { unvan: string }) => !q || buyukHarfler(q).some((b) => s.unvan.includes(b));
  const sira = siraOku(p.sira, ["cari", "odeme", "son", "geciken", "gun", "bakiye"] as const, "-bakiye");
  const suzulen = sirala((yalnizGeciken ? gecikenler : alacakta ? alacak : borc).filter(uyar), (s) => (sira.kod === "cari" ? s.unvan : sira.kod === "bakiye" ? Math.abs(s.bakiye) : s[sira.kod]), sira.yon);
  const d = dilimle(suzulen.length, p.sayfa);
  const gosterilen = kes(suzulen, d);
  const firma = await uygulamaAdi();
  return (
    <>
      <SayfaBaslik baslik="Cari bakiyeler" aciklama="Hesabı kapanmamış cariler. Alacaklar tahsil edilecek, borçlar ödenecek tutarlardır; alış faturaları borçlara yazılır." sag={
        <div className="flex flex-wrap gap-3 text-sm text-zinc-600">
          <Link href="/raporlar/cari-mutabakat?s_durum=Alacağımız&s_durum=Borcumuz" className="hover:underline">Mutabakat listesi</Link>
          {yetkiVar(k, "rapor.aktar") && gosterilen.length > 0 && <Link href={`/yazdir/mutabakat?yon=${yon}`} target="_blank" className="hover:underline">Mutabakat mektupları ({gosterilen.length})</Link>}
        </div>
      } />
      <TahsilatSekmeleri k={k} secili="cariler" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SayiKutusu ad={`Alacaklar (${alacak.length} cari)`} deger={tl(alacak.reduce((t, s) => t + s.bakiye, 0))} renk="text-green-700" href="/tahsilat/cariler" />
        <SayiKutusu ad={`Bunun gecikeni (${gecikenler.length} cari)`} deger={tl(gecikenler.reduce((t, s) => t + s.geciken, 0))} renk={gecikenler.length ? "text-red-600" : ""} href="/tahsilat/cariler?durum=gecti" />
        <SayiKutusu ad={`Borçlar (${borc.length} cari)`} deger={tl(borc.reduce((t, s) => t - s.bakiye, 0))} renk="text-red-700" href="/tahsilat/cariler?yon=borcumuz" />
        <SayiKutusu ad="Net" deger={tl(liste.reduce((t, s) => t + s.bakiye, 0))} />
      </div>
      <SuzgecFormu yol="/tahsilat/cariler" p={p} suz={["q", "durum"]} koru={["sira"]} className="mb-3 max-w-3xl">
        <Secim name="yon" defaultValue={yon} className="!w-52" aria-label="Alacak ya da borç"><option value="alacagimiz">Alacaklar</option><option value="borcumuz">Borçlar</option></Secim>
        <Girdi name="q" defaultValue={q} placeholder="Cari adı" className="!w-auto min-w-64 flex-1" />
      </SuzgecFormu>
      <ListeOzeti d={d} birim={yalnizGeciken ? "ödemesi geciken cari" : "cari"} />
      <Tablo
        basliklar={["Cari", "Telefon", "Son hareket", "Son ödeme", ...(alacakta ? ["Geciken gün", "Geciken"] : []), alacakta ? "Alacağımız" : "Borcumuz", ""]}
        sagaYasli={["Geciken gün", "Geciken", "Alacağımız", "Borcumuz"]}
        sirala={{ yol: "/tahsilat/cariler", p, secili: sira.secili, sutunlar: { Cari: "cari", "Son hareket": "son", "Son ödeme": "odeme", "Geciken gün": "gun", Geciken: "geciken", Alacağımız: "bakiye", Borcumuz: "bakiye" } }}
        bos={!gosterilen.length}
        dip={<><ToplamHucre span={alacakta ? 5 : 4}>Toplam ({d.toplam.toLocaleString("tr-TR")} cari)</ToplamHucre>{alacakta && <ToplamHucre sag>{tl(suzulen.reduce((t, s) => t + s.geciken, 0))}</ToplamHucre>}<ToplamHucre sag>{tl(suzulen.reduce((t, s) => t + Math.abs(s.bakiye), 0))}</ToplamHucre><ToplamHucre /></>}
      >
        {gosterilen.map((s) => (
          <tr key={s.id} className="hover:bg-zinc-50">
            <Hucre className="max-w-72 truncate" baslik={s.unvan}><Link href={`/musteriler/${s.id}`} className="font-medium hover:underline">{s.unvan}</Link></Hucre>
            <Hucre>{s.telefon ? telefonGoster(s.telefon) : "-"}</Hucre>
            <Hucre>{tarih(s.son)}</Hucre>
            <Hucre>{s.odeme ? tarih(s.odeme) : "-"}</Hucre>
            {alacakta && <><Hucre className={`text-right tabular-nums ${s.gun && s.gun > 30 ? "text-red-600" : ""}`}>{s.gun ?? "-"}</Hucre><Hucre className="text-right tabular-nums">{s.geciken ? tl(s.geciken) : "-"}</Hucre></>}
            <Hucre className="text-right font-medium tabular-nums">{tl(Math.abs(s.bakiye))}</Hucre>
            <Hucre>
              {s.bakiye < 0
                ? yetkiVar(k, "finans.islem") && <Link href={`/finans/hareket?tur=CIKIS&cari=${s.id}&tutar=${Math.abs(s.bakiye).toFixed(2)}`} className="text-sm text-zinc-700 hover:underline">Ödeme yap</Link>
                : <span className="flex gap-4">
                    {yetkiVar(k, "tahsilat.al") && <Link href={`/tahsilat/yeni?cari=${s.id}`} className="text-sm text-zinc-700 hover:underline">Tahsilat al</Link>}
                    {whatsappBaglanti(s.telefon, "") && <a href={whatsappBaglanti(s.telefon, `Sayın ${s.unvan}, ${tarih(new Date())} itibarıyla hesabınızda ${tl(s.bakiye)} borç görünmektedir. Ödemeniz yolda ise bu mesajı dikkate almayın. ${firma}`)!} target="_blank" rel="noreferrer" title="Hatırlatma metni hazır gelir; siz göndermeden gitmez" className="text-sm text-zinc-700 hover:underline">WhatsApp ile hatırlat</a>}
                  </span>}
            </Hucre>
          </tr>
        ))}
      </Tablo>
      <Sayfalar yol="/tahsilat/cariler" p={p} d={d} />
    </>
  );
}

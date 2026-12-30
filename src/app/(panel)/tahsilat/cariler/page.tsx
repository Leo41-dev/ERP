import Link from "next/link";
import { Prisma } from "@prisma/client";
import { Girdi, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { uygulamaAdi } from "@/lib/belgeAyarlari";
import { whatsappBaglanti } from "@/lib/servisHesap";
import { dilimle, kes, listeAdresi, type Suzgecler } from "@/lib/liste";
import { yetkiIste } from "@/lib/oturum";
import { buyukHarfler } from "@/lib/stokTanim";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "Cari bakiyeler" };

type Satir = { id: number; unvan: string; telefon: string | null; bakiye: Prisma.Decimal; son: Date };

/** Bakiyesi kapanmamış cariler: bize borçlu olanlar (alacaklarımız) ve bizim borçlu olduklarımız (tedarikçi borçları) */
export default async function CariBakiyeler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("cari.bakiye");
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const yon = p.yon === "borcumuz" ? "borcumuz" : "alacagimiz";
  const satirlar = await db.$queryRaw<Satir[]>`
    SELECT c.id, c.unvan, c.telefon, SUM(h.borc - h.alacak) AS bakiye, MAX(h.tarih) AS son
    FROM "CariHareket" h JOIN "Cari" c ON c.id = h."cariId"
    GROUP BY c.id HAVING ABS(SUM(h.borc - h.alacak)) >= 0.01
    ORDER BY ABS(SUM(h.borc - h.alacak)) DESC`;
  const liste = satirlar.map((s) => ({ ...s, bakiye: Number(s.bakiye) }));
  const alacak = liste.filter((s) => s.bakiye > 0);
  const borc = liste.filter((s) => s.bakiye < 0);
  const uyar = (s: { unvan: string }) => !q || buyukHarfler(q).some((b) => s.unvan.includes(b));
  const suzulen = (yon === "borcumuz" ? borc : alacak).filter(uyar);
  const d = dilimle(suzulen.length, p.sayfa);
  const gosterilen = kes(suzulen, d);
  const firma = await uygulamaAdi();
  const sekme = (y: string, ad: string, n: number) => (
    <Link href={listeAdresi("/tahsilat/cariler", { yon: y, q })} className={`rounded-md border px-3 py-1.5 text-sm ${yon === y ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white"}`}>{ad} ({n})</Link>
  );
  return (
    <>
      <SayfaBaslik baslik="Cari bakiyeler" aciklama="Hesabı kapanmamış cariler. Alacaklarımız müşterilerden tahsil edilecek; borçlarımız tedarikçilere ödenecek (alış faturaları buraya alacak olarak düşer)." sag={
        <div className="flex flex-wrap gap-3 text-sm text-zinc-600">
          <Link href="/raporlar/cari-mutabakat?s_durum=Bize borçlu&s_durum=Biz borçluyuz" className="hover:underline">Mutabakat listesi</Link>
          {yetkiVar(k, "rapor.aktar") && gosterilen.length > 0 && <Link href={`/yazdir/mutabakat?yon=${yon}`} target="_blank" className="hover:underline">Mutabakat mektupları ({gosterilen.length})</Link>}
        </div>
      } />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Kart><p className="text-xs text-zinc-500">Alacağımız (bize borçlu)</p><p className="mt-1 text-lg font-semibold tabular-nums text-green-700">{tl(alacak.reduce((t, s) => t + s.bakiye, 0))}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Borcumuz (tedarikçilere)</p><p className="mt-1 text-lg font-semibold tabular-nums text-red-700">{tl(borc.reduce((t, s) => t - s.bakiye, 0))}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Net</p><p className="mt-1 text-lg font-semibold tabular-nums">{tl(liste.reduce((t, s) => t + s.bakiye, 0))}</p></Kart>
      </div>
      <div className="mb-3 flex gap-2">{sekme("alacagimiz", "Bize borçlular", alacak.length)}{sekme("borcumuz", "Borçlu olduklarımız", borc.length)}</div>
      <SuzgecFormu yol="/tahsilat/cariler" p={p} suz={["q"]} koru={["yon"]} className="mb-3 max-w-xl"><Girdi name="q" defaultValue={q} placeholder="Cari adı" className="!w-auto min-w-64 flex-1" /></SuzgecFormu>
      <ListeOzeti d={d} birim="cari" toplamlar={[`Toplam ${tl(suzulen.reduce((t, s) => t + Math.abs(s.bakiye), 0))}`]} />
      <Tablo sagaYasli={["Bakiye"]} basliklar={["Cari", "Telefon", "Son hareket", "Bakiye", ""]} bos={!gosterilen.length}>
        {gosterilen.map((s) => (
          <tr key={s.id}>
            <Hucre><Link href={`/musteriler/${s.id}`} className="font-medium hover:underline">{s.unvan}</Link></Hucre>
            <Hucre>{s.telefon ? telefonGoster(s.telefon) : "-"}</Hucre>
            <Hucre>{tarih(s.son)}</Hucre>
            <Hucre className="text-right tabular-nums">{tl(Math.abs(s.bakiye))}</Hucre>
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

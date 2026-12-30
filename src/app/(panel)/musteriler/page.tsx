import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { telefonGoster, tl } from "@/lib/bicim";
import { cariBakiyeleri } from "@/lib/cari";
import { cariAra } from "@/lib/cariAra";
import { db } from "@/lib/db";
import { dilimle, kes, listeAdresi, type Suzgecler } from "@/lib/liste";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

// adresteki değer carinin durumu, ekrandaki ad bizim açımızdan: borçlu cari alacağımızdır
const DURUMLAR = [["", "Tümü"], ["borclu", "Alacaklar"], ["alacakli", "Borçlar"]] as const;

export default async function Musteriler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("cari.gor");
  const bakiyeGorur = cariBakiyeGorur(k);
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const durum = bakiyeGorur && (p.durum === "borclu" || p.durum === "alacakli") ? p.durum : "";
  const personelGorur = yetkiVar(k, "personel.gor"), yalnizPersonel = personelGorur && p.durum === "personel";
  const aranan: Prisma.CariWhereInput = q ? { id: { in: (await cariAra(q, { sinir: 20_000, kapali: true })).map((c) => c.id) } } : {};
  const personelKosulu: Prisma.CariWhereInput = { AND: [aranan, { personel: { isNot: null } }] };
  const where = yalnizPersonel ? personelKosulu : aranan;

  const [bakiyeler, toplamKayit, personelSayisi] = await Promise.all([bakiyeGorur ? cariBakiyeleri(where) : null, db.cari.count({ where: aranan }), personelGorur ? db.cari.count({ where: personelKosulu }) : 0]);
  const hepsi = [...(bakiyeler ?? [])].map(([id, b]) => ({ id, ...b }));
  // süzülünce en yüksek bakiye üstte
  const borclular = hepsi.filter((b) => b.bakiye > 0.004).sort((a, b) => b.bakiye - a.bakiye);
  const alacaklilar = hepsi.filter((b) => b.bakiye < -0.004).sort((a, b) => a.bakiye - b.bakiye);
  const secilen = durum === "borclu" ? borclular : durum === "alacakli" ? alacaklilar : null;
  const d = dilimle(secilen ? secilen.length : yalnizPersonel ? personelSayisi : toplamKayit, p.sayfa);
  const sira = secilen && kes(secilen, d).map((b) => b.id);

  const cariler = await db.cari.findMany({
    where: sira ? { id: { in: sira } } : where,
    orderBy: { id: "desc" },
    ...(sira ? {} : { skip: d.skip, take: d.take }),
    include: { _count: { select: { satislar: true } }, personel: personelGorur ? { select: { id: true } } : false },
  });
  if (sira) {
    const yer = new Map(sira.map((id, i) => [id, i]));
    cariler.sort((a, b) => yer.get(a.id)! - yer.get(b.id)!);
  }

  const topla = (l: { bakiye: number }[]) => l.reduce((t, b) => t + b.bakiye, 0);
  const alacagimiz = topla(borclular);
  const borcumuz = Math.abs(topla(alacaklilar));
  const adet = { "": toplamKayit, borclu: borclular.length, alacakli: alacaklilar.length, personel: personelSayisi };
  const secili = yalnizPersonel ? "personel" : durum;
  const durumlar = [...(bakiyeGorur ? DURUMLAR : DURUMLAR.slice(0, 1)), ...(personelSayisi || yalnizPersonel ? [["personel", "Personel"] as const] : [])];

  return (
    <>
      <SayfaBaslik baslik="Müşteriler" aciklama={bakiyeGorur && "Alacaklar carinin bize, borçlar bizim cariye ödeyeceğimiz tutardır. Tablodaki borç ve alacak carinin kendi hesabına göre yazılır."} sag={yetkiVar(k, "cari.duzenle") && (
        <div className="flex gap-2">
          <BaglantiButon href="/musteriler/yukle" tur="ikincil">Excel&apos;den yükle</BaglantiButon>
          <BaglantiButon href="/musteriler/yeni">Yeni müşteri</BaglantiButon>
        </div>
      )} />
      {bakiyeGorur && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Kart><p className="text-xs text-zinc-500">Alacaklar ({borclular.length} cari)</p><p className="mt-1 text-lg font-semibold tabular-nums text-green-700">{tl(alacagimiz)}</p></Kart>
          <Kart><p className="text-xs text-zinc-500">Borçlar ({alacaklilar.length} cari)</p><p className="mt-1 text-lg font-semibold tabular-nums text-red-700">{tl(borcumuz)}</p></Kart>
          <Kart><p className="text-xs text-zinc-500">Net</p><p className="mt-1 text-lg font-semibold tabular-nums">{tl(alacagimiz - borcumuz)}</p></Kart>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SuzgecFormu yol="/musteriler" p={p} suz={["q"]} koru={["durum"]} className="w-full max-w-xl">
          <Girdi name="q" defaultValue={q} placeholder="Ad, telefon veya TCKN/VKN ile ara" className="!w-auto min-w-64 flex-1" />
        </SuzgecFormu>
        {durumlar.length > 1 && (
          <div className="flex gap-2">
            {durumlar.map(([x, ad]) => (
              <Link key={x} href={listeAdresi("/musteriler", { q, durum: x })} className={`whitespace-nowrap rounded-md border px-3 py-2 text-sm ${secili === x ? "border-marka bg-marka text-white" : "border-zinc-300 bg-white"}`}>{ad} ({adet[x].toLocaleString("tr-TR")})</Link>
            ))}
          </div>
        )}
      </div>
      <ListeOzeti d={d} />
      <Tablo
        basliklar={["Ad soyad / ünvan", "TCKN / VKN", "Telefon", "İl / ilçe", "Satış", ...(bakiyeGorur ? ["Borç", "Alacak", "Bakiye"] : [])]}
        sagaYasli={["Borç", "Alacak", "Bakiye"]}
        bos={!cariler.length}
      >
        {cariler.map((c) => {
          const b = bakiyeler?.get(c.id) ?? { borc: 0, alacak: 0, bakiye: 0 };
          return (
            <tr key={c.id} className="hover:bg-zinc-50">
              <Hucre className="max-w-80 truncate" baslik={c.unvan}><Link href={`/musteriler/${c.id}`} className="font-medium hover:underline">{c.unvan}</Link>{c.personel && <span className="ml-2"><Etiket renk="mavi">Personel</Etiket></span>}</Hucre>
              <Hucre>{c.tckn ?? c.vkn ?? "-"}</Hucre>
              <Hucre>{telefonGoster(c.telefon)}</Hucre>
              <Hucre>{[c.il, c.ilce].filter(Boolean).join(" / ") || "-"}</Hucre>
              <Hucre>{c._count.satislar}</Hucre>
              {bakiyeGorur && (
                <>
                  <Hucre className="text-right tabular-nums">{b.borc ? tl(b.borc) : "-"}</Hucre>
                  <Hucre className="text-right tabular-nums">{b.alacak ? tl(b.alacak) : "-"}</Hucre>
                  <Hucre className={`text-right font-medium tabular-nums ${b.bakiye > 0.004 ? "text-red-600" : b.bakiye < -0.004 ? "text-green-700" : "text-zinc-500"}`}>
                    {tl(Math.abs(b.bakiye))}{b.bakiye > 0.004 ? " borçlu" : b.bakiye < -0.004 ? " alacaklı" : ""}
                  </Hucre>
                </>
              )}
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/musteriler" p={p} d={d} />
    </>
  );
}

import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { cariBakiyeleri } from "@/lib/cari";
import { cariAra } from "@/lib/cariAra";
import { db } from "@/lib/db";
import { dilimle, kes, listeAdresi, siraOku, sirala, type Suzgecler } from "@/lib/liste";
import { cariBakiyeGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

// adresteki değer carinin durumu, ekrandaki ad bizim açımızdan: borçlu cari alacağımızdır
const DURUMLAR = [["", "Tümü"], ["borclu", "Alacaklar"], ["alacakli", "Borçlar"]] as const;
const ROLLER = { musteri: ["MUSTERI", "MUSTERI_TEDARIKCI"], tedarikci: ["TEDARIKCI", "MUSTERI_TEDARIKCI"] } as const;

export default async function Musteriler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("cari.gor");
  const bakiyeGorur = cariBakiyeGorur(k);
  const p = await searchParams;
  const q = (p.q ?? "").trim();
  const durum = bakiyeGorur && (p.durum === "borclu" || p.durum === "alacakli") ? p.durum : "";
  const personelGorur = yetkiVar(k, "personel.gor"), yalnizPersonel = personelGorur && p.durum === "personel";
  const rol = p.rol === "musteri" || p.rol === "tedarikci" ? p.rol : "";
  const aranan: Prisma.CariWhereInput = {
    ...(q ? { id: { in: (await cariAra(q, { sinir: 20_000, kapali: true })).map((c) => c.id) } } : {}),
    ...(rol ? { rol: { in: [...ROLLER[rol]] } } : {}),
  };
  const [hepsi, bakiyeler] = await Promise.all([
    db.cari.findMany({ where: aranan, orderBy: { id: "desc" }, select: { id: true, unvan: true, personel: personelGorur ? { select: { id: true } } : false } }),
    bakiyeGorur ? cariBakiyeleri(aranan) : null,
  ]);
  const bak = (id: number) => bakiyeler?.get(id) ?? { borc: 0, alacak: 0, bakiye: 0, son: null };
  const gruplar = { "": hepsi, borclu: hepsi.filter((c) => bak(c.id).bakiye > 0.004), alacakli: hepsi.filter((c) => bak(c.id).bakiye < -0.004), personel: hepsi.filter((c) => c.personel) };
  const secili = yalnizPersonel ? "personel" : durum;
  // süzülünce en yüksek bakiye üstte, sıralama seçilmemişse en son açılan kart üstte
  const sira = siraOku(p.sira, bakiyeGorur ? (["yeni", "ad", "son", "borc", "alacak", "bakiye"] as const) : (["yeni", "ad"] as const), durum === "borclu" ? "-bakiye" : durum === "alacakli" ? "bakiye" : "-yeni");
  const secilen = sirala(gruplar[secili], (c) => (sira.kod === "yeni" ? c.id : sira.kod === "ad" ? c.unvan : bak(c.id)[sira.kod as "son" | "borc"]), sira.yon);
  const d = dilimle(secilen.length, p.sayfa);
  const sayfa = kes(secilen, d).map((c) => c.id);
  const ayrinti = new Map((await db.cari.findMany({ where: { id: { in: sayfa } }, include: { _count: { select: { satislar: true } }, personel: personelGorur ? { select: { id: true } } : false } })).map((c) => [c.id, c]));
  const cariler = sayfa.flatMap((id) => ayrinti.get(id) ?? []);

  const topla = (l: { id: number }[], a: "borc" | "alacak" | "bakiye" = "bakiye") => l.reduce((t, c) => t + bak(c.id)[a], 0);
  const alacagimiz = topla(gruplar.borclu);
  const borcumuz = Math.abs(topla(gruplar.alacakli));
  const durumlar = [...(bakiyeGorur ? DURUMLAR : DURUMLAR.slice(0, 1)), ...(gruplar.personel.length || yalnizPersonel ? [["personel", "Personel"] as const] : [])];
  const tahsilat = yetkiVar(k, "tahsilat.al"), odeme = yetkiVar(k, "finans.islem"), islem = bakiyeGorur && (tahsilat || odeme);
  const bakiyeYaz = (b: number) => `${tl(Math.abs(b))}${b > 0.004 ? " borçlu" : b < -0.004 ? " alacaklı" : ""}`;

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
          <Kart><p className="text-xs text-zinc-500">Alacaklar ({gruplar.borclu.length} cari)</p><p className="mt-1 text-lg font-semibold tabular-nums text-green-700">{tl(alacagimiz)}</p></Kart>
          <Kart><p className="text-xs text-zinc-500">Borçlar ({gruplar.alacakli.length} cari)</p><p className="mt-1 text-lg font-semibold tabular-nums text-red-700">{tl(borcumuz)}</p></Kart>
          <Kart><p className="text-xs text-zinc-500">Net</p><p className="mt-1 text-lg font-semibold tabular-nums">{tl(alacagimiz - borcumuz)}</p></Kart>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SuzgecFormu yol="/musteriler" p={p} suz={["q", "rol"]} koru={["durum", "sira"]} className="w-full max-w-3xl">
          <Girdi name="q" defaultValue={q} placeholder="Ad, telefon veya TCKN/VKN ile ara" className="!w-auto min-w-64 flex-1" />
          <Secim name="rol" defaultValue={rol} className="!w-48" aria-label="Cari türü"><option value="">Müşteri ve tedarikçi</option><option value="musteri">Müşteriler</option><option value="tedarikci">Tedarikçiler</option></Secim>
        </SuzgecFormu>
        {durumlar.length > 1 && (
          <div className="flex gap-2">
            {durumlar.map(([x, ad]) => (
              <Link key={x} href={listeAdresi("/musteriler", { q, rol, durum: x })} className={`whitespace-nowrap rounded-md border px-3 py-2 text-sm ${secili === x ? "border-marka bg-marka text-white" : "border-zinc-300 bg-white"}`}>{ad} ({gruplar[x].length.toLocaleString("tr-TR")})</Link>
            ))}
          </div>
        )}
      </div>
      <ListeOzeti d={d} />
      <Tablo
        basliklar={["Ad soyad / ünvan", "TCKN / VKN", "Telefon", "İl / ilçe", ...(bakiyeGorur ? ["Son hareket", "Borç", "Alacak", "Bakiye"] : ["Satış"]), ...(islem ? [""] : [])]}
        sagaYasli={["Borç", "Alacak", "Bakiye"]}
        sirala={{ yol: "/musteriler", p, secili: sira.secili, sutunlar: { "Ad soyad / ünvan": "ad", ...(bakiyeGorur ? { "Son hareket": "son", Borç: "borc", Alacak: "alacak", Bakiye: "bakiye" } : {}) } }}
        bos={!cariler.length}
        dip={bakiyeGorur && <><ToplamHucre span={5}>Toplam ({d.toplam.toLocaleString("tr-TR")} cari)</ToplamHucre><ToplamHucre sag>{tl(topla(secilen, "borc"))}</ToplamHucre><ToplamHucre sag>{tl(topla(secilen, "alacak"))}</ToplamHucre><ToplamHucre sag>{bakiyeYaz(topla(secilen))}</ToplamHucre>{islem && <ToplamHucre />}</>}
      >
        {cariler.map((c) => {
          const b = bak(c.id);
          return (
            <tr key={c.id} className="hover:bg-zinc-50">
              <Hucre className="max-w-80 truncate" baslik={c.unvan}><Link href={`/musteriler/${c.id}`} className="font-medium hover:underline">{c.unvan}</Link>{c.rol !== "MUSTERI" && <span className="ml-2"><Etiket>{c.rol === "TEDARIKCI" ? "Tedarikçi" : "Müşteri + tedarikçi"}</Etiket></span>}{c.personel && <span className="ml-2"><Etiket renk="mavi">Personel</Etiket></span>}</Hucre>
              <Hucre>{c.tckn ?? c.vkn ?? "-"}</Hucre>
              <Hucre>{telefonGoster(c.telefon)}</Hucre>
              <Hucre className="max-w-40 truncate">{[c.il, c.ilce].filter(Boolean).join(" / ") || "-"}</Hucre>
              {bakiyeGorur ? (
                <>
                  <Hucre>{tarih(b.son)}</Hucre>
                  <Hucre className="text-right tabular-nums">{b.borc ? tl(b.borc) : "-"}</Hucre>
                  <Hucre className="text-right tabular-nums">{b.alacak ? tl(b.alacak) : "-"}</Hucre>
                  <Hucre className={`text-right font-medium tabular-nums ${b.bakiye > 0.004 ? "text-red-600" : b.bakiye < -0.004 ? "text-green-700" : "text-zinc-500"}`}>{bakiyeYaz(b.bakiye)}</Hucre>
                </>
              ) : <Hucre>{c._count.satislar}</Hucre>}
              {islem && <Hucre>
                {tahsilat && b.bakiye > 0.004 && <Link href={`/tahsilat/yeni?cari=${c.id}`} className="text-xs text-zinc-700 hover:underline">Tahsilat al</Link>}
                {odeme && b.bakiye < -0.004 && <Link href={`/finans/hareket?tur=CIKIS&cari=${c.id}&tutar=${Math.abs(b.bakiye).toFixed(2)}`} className="text-xs text-zinc-700 hover:underline">Ödeme yap</Link>}
              </Hucre>}
            </tr>
          );
        })}
      </Tablo>
      <Sayfalar yol="/musteriler" p={p} d={d} />
    </>
  );
}

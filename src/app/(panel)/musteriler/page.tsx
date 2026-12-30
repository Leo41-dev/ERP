import Link from "next/link";
import { bosListe, BaglantiButon, Etiket, Girdi, Hucre, Kart, SayfaBaslik, Secim, Tablo, ToplamHucre } from "@/components/ui";
import { ExcelBagi, ListeOzeti, Sayfalar, SuzgecFormu } from "@/components/Liste";
import { tarih, telefonGoster, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { dilimle, kes, listeAdresi, type Suzgecler } from "@/lib/liste";
import { cariListesi } from "@/lib/listeler/cari";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

// adresteki değer carinin durumu, ekrandaki ad bizim açımızdan: borçlu cari alacağımızdır
const DURUMLAR = [["", "Tümü"], ["borclu", "Alacaklar"], ["alacakli", "Borçlar"]] as const;

export default async function Musteriler({ searchParams }: { searchParams: Promise<Suzgecler> }) {
  const k = await yetkiIste("cari.gor");
  const p = await searchParams;
  const { bakiyeGorur, personelGorur, q, rol, yalnizPersonel, bak, gruplar, secili, sira, secilen } = await cariListesi(k, p);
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
      <SayfaBaslik baslik="Müşteriler" aciklama={bakiyeGorur && "“Borçlu” müşterinin size borcu, “alacaklı” sizin ona borcunuz var demektir."} sag={yetkiVar(k, "cari.duzenle") && (
        <div className="flex gap-2">
          {yetkiVar(k, "cari.birlestir") && <BaglantiButon href="/musteriler/benzer" tur="ikincil">Benzer kartlar</BaglantiButon>}
          <BaglantiButon href="/musteriler/yukle" tur="ikincil">Excel&apos;den yükle</BaglantiButon>
          <BaglantiButon href="/musteriler/yeni">Yeni müşteri</BaglantiButon>
        </div>
      )} />
      {bakiyeGorur && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Kart><p className="text-xs text-zinc-500">Alacaklar: size ödenecek ({gruplar.borclu.length} cari)</p><p className="mt-1 text-lg font-semibold tabular-nums text-green-700">{tl(alacagimiz)}</p></Kart>
          <Kart><p className="text-xs text-zinc-500">Borçlar: sizin ödeyeceğiniz ({gruplar.alacakli.length} cari)</p><p className="mt-1 text-lg font-semibold tabular-nums text-red-700">{tl(borcumuz)}</p></Kart>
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
      <ListeOzeti d={d}><ExcelBagi ad="cariler" k={k} p={p} /></ListeOzeti>
      <Tablo
        basliklar={["Ad soyad / ünvan", "TCKN / VKN", "Telefon", "İl / ilçe", ...(bakiyeGorur ? ["Son hareket", "Alacak", "Borç", "Bakiye"] : ["Satış"]), ...(islem ? [""] : [])]}
        sagaYasli={["Alacak", "Borç", "Bakiye"]}
        sirala={{ yol: "/musteriler", p, secili: sira.secili, sutunlar: { "Ad soyad / ünvan": "ad", ...(bakiyeGorur ? { "Son hareket": "son", Borç: "borc", Alacak: "alacak", Bakiye: "bakiye" } : {}) } }}
        bos={!cariler.length && bosListe(p, ["q", "rol", "durum"], "Henüz müşteri yok. Tek tek ekleyin ya da elinizdeki listeyi yükleyin.", yetkiVar(k, "cari.duzenle") && { ad: "Yeni müşteri", href: "/musteriler/yeni" }, yetkiVar(k, "cari.duzenle") && { ad: "Excel'den yükle", href: "/musteriler/yukle" })}
        dip={bakiyeGorur && <><ToplamHucre span={5}>Toplam ({d.toplam.toLocaleString("tr-TR")} cari)</ToplamHucre><ToplamHucre sag>{tl(topla(secilen, "alacak"))}</ToplamHucre><ToplamHucre sag>{tl(topla(secilen, "borc"))}</ToplamHucre><ToplamHucre sag>{bakiyeYaz(topla(secilen))}</ToplamHucre>{islem && <ToplamHucre />}</>}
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
                  <Hucre className="text-right tabular-nums">{b.alacak ? tl(b.alacak) : "-"}</Hucre>
                  <Hucre className="text-right tabular-nums">{b.borc ? tl(b.borc) : "-"}</Hucre>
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

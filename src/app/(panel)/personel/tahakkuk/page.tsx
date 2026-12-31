import { korunan } from "@/components/pencereSayfa";
import Link from "next/link";
import { Etiket, Girdi, Buton, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { trKunye } from "@/lib/panoHesap";
import { elleMaasGideri, maasBekleyenler, maasGiderAdi } from "@/lib/personel";
import { ayAdi, ayBasi, ayKaydir, ayMi, ayYaz, aySonu, aydaCalisti, calisilanGun, gecerliUcret, maasOnerisi } from "@/lib/personelHesap";
import { yetkiVar } from "@/lib/yetki";
import { AylikMaasFormu } from "../Formlar";

export const metadata = { title: "Aylık maaş yazma" };

export default korunan(AylikMaas);
async function AylikMaas({ searchParams }: { searchParams: Promise<{ ay?: string; kayit?: string }> }) {
  const k = await yetkiIste("personel.maasIslem");
  const { ay: q, kayit } = await searchParams;
  const bugun = trKunye(new Date()), buAy = ayYaz(bugun);
  // ay seçilmediyse yazılmamış maaşı olan geçen ay, yoksa bu ay
  const ay = ayMi(q) && q <= buAy ? q : (await maasBekleyenler(bugun)).yazilmayan.length ? ayKaydir(buAy, -1) : buAy;
  const [hepsi, elle, kategori] = await Promise.all([
    db.personel.findMany({ where: { iseGiris: { lte: aySonu(ay) }, OR: [{ istenCikis: null }, { istenCikis: { gte: ayBasi(ay) } }] }, orderBy: { adSoyad: "asc" }, include: { ucretler: true, izinler: { where: { tur: "UCRETSIZ", iptalZamani: null, baslangic: { lte: aySonu(ay) }, bitis: { gte: ayBasi(ay) } } }, hareketler: { where: { donem: ayBasi(ay), iptalZamani: null } } } }),
    elleMaasGideri(ay),
    maasGiderAdi(),
  ]);
  const kisiler = hepsi.filter((p) => aydaCalisti(p, ay));
  const yazilan = kisiler.filter((p) => p.hareketler.some((h) => h.tur === "MAAS")), bekleyen = kisiler.filter((p) => !yazilan.includes(p));
  const satirlar = bekleyen.map((p) => {
    const u = gecerliUcret(p.ucretler, ay), gun = calisilanGun(p, p.izinler, ay), maas = u ? Number(u.tutar) : null;
    return { id: p.id, ad: p.adSoyad, maas, gun, oneri: maas === null || !gun ? null : maasOnerisi(maas, gun) };
  });
  const topla = (l: typeof kisiler, tur: string) => l.flatMap((p) => p.hareketler).filter((h) => h.tur === tur).reduce((t, h) => t + Number(h.alacak) + Number(h.borc), 0);
  const toplam = topla(yazilan, "MAAS") + topla(yazilan, "EK_ODEME") - topla(yazilan, "KESINTI");
  return (
    <>
      <SayfaBaslik baslik={`${ayAdi(ay)} maaşları`} aciklama={`Yazılan maaş o ayın giderine (${kategori}) girer ve kişinin alacağı olur. Kasa ve banka, ödeme yapılınca değişir.`} />
      {kayit && /^\d+$/.test(kayit) && <p role="status" className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">{kayit} kişinin maaşı yazıldı. <Link href="/personel/odeme" className="font-medium underline">Ödemeye geç</Link></p>}
      <form role="search" action="/personel/tahakkuk" className="mb-4 flex flex-wrap items-center gap-2">
        <Link href={`/personel/tahakkuk?ay=${ayKaydir(ay, -1)}`} className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm hover:bg-zinc-50">Önceki ay</Link>
        <Girdi type="month" name="ay" key={ay} defaultValue={ay} max={buAy} className="!w-44" aria-label="Ay" />
        <Buton tur="ikincil">Göster</Buton>
        {ay < buAy && <Link href={`/personel/tahakkuk?ay=${ayKaydir(ay, 1)}`} className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm hover:bg-zinc-50">Sonraki ay</Link>}
      </form>
      {satirlar.length > 0 && <AylikMaasFormu key={`${ay}:${satirlar.map((s) => s.id).join()}`} ay={ay} ayAd={ayAdi(ay)} satirlar={satirlar} uyari={elle > 0 ? `Bu ay Kasa ya da Banka'dan "${kategori}" kategorisiyle ${yetkiVar(k, "finans.gor") ? `${tl(elle)} ` : ""}masraf girilmiş. Aynı maaşlarsa önce o hareketleri iptal edin, yoksa gider iki kez sayılır.` : null} />}
      {!kisiler.length && <Kart><p className="text-sm text-zinc-500">Bu ay çalışan personel yok. <Link href="/personel/yeni" className="underline">Yeni personel ekleyin</Link>.</p></Kart>}
      {yazilan.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold">Yazılanlar <span className="font-normal text-zinc-500">{yazilan.length} kişi · {tl(toplam)}</span> <Link href="/personel/odeme" className="ml-2 font-normal text-blue-700 hover:underline">Ödemeye geç</Link></h2>
          <Tablo basliklar={["Personel", "Maaş", "Ek ödeme", "Kesinti", "Net", ""]} sagaYasli={["Maaş", "Ek ödeme", "Kesinti", "Net"]}>
            {yazilan.map((p) => {
              const m = topla([p], "MAAS"), e = topla([p], "EK_ODEME"), c = topla([p], "KESINTI");
              return <tr key={p.id}><Hucre className="font-medium"><Link href={`/personel/${p.id}`} className="hover:underline">{p.adSoyad}</Link></Hucre><Hucre className="text-right tabular-nums">{tl(m)}</Hucre><Hucre className="text-right tabular-nums">{e ? tl(e) : ""}</Hucre><Hucre className="text-right tabular-nums">{c ? tl(c) : ""}</Hucre><Hucre className="text-right font-medium tabular-nums">{tl(m + e - c)}</Hucre><Hucre><Etiket renk="yesil">Yazıldı</Etiket></Hucre></tr>;
            })}
          </Tablo>
          <p className="mt-2 text-xs text-zinc-500">Yanlış yazılan maaş personel kartından iptal edilir, sonra burada yeniden yazılır.</p>
        </section>
      )}
    </>
  );
}

import Link from "next/link";
import { BELGE_AYARLARI, belgeAyarlari } from "@/lib/belgeAyarlari";
import { duzenUygula, type DuzenKaydi } from "@/lib/belgeDuzeni/hesap";
import { BELGE_TANIMLARI } from "@/lib/belgeDuzeni/tanim";
import { belgeKimligi } from "@/lib/belgeKimligi";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import type { BankaHesabi } from "@/lib/belgeDuzeni/tablo";
import { BelgeDuzenleyici } from "./BelgeDuzenleyici";

export const metadata = { title: "Ayarlar · Yazdırılan belgeler" };

export default async function YazdirilanBelgeler({ searchParams }: { searchParams: Promise<{ belge?: string }> }) {
  const k = await yetkiIste("ayarlar");
  const tanimlar = BELGE_TANIMLARI.filter((t) => yetkiVar(k, ...t.yetki));
  const secilen = (await searchParams).belge;
  const tanim = tanimlar.find((t) => t.a === secilen) ?? tanimlar[0];
  if (!tanim) return <p className="text-sm text-zinc-500">Yetkinizle açılabilen belge yok.</p>;
  const [kayitlar, ayar, kimlik] = await Promise.all([db.belgeDuzeni.findMany(), belgeAyarlari(), belgeKimligi(null)]);
  const kayit = kayitlar.find((x) => x.belge === tanim.a);
  const duzen = duzenUygula(tanim, (kayit?.duzen as DuzenKaydi | undefined) ?? null, k, tanim.baslikAyari && ayar[tanim.baslikAyari]);
  const anahtarlar = [tanim.baslikAyari, ...tanim.bolumler.map((b) => b.ayar)].filter((x) => x !== undefined);
  const f = kimlik.firma;
  // kendi tablosuna tek düğmeyle getirilen hesaplar; hesapları göremeyene gönderilmez
  const hesaplar = !yetkiVar(k, "finans.gor") ? null : (await db.finansHesabi.findMany({ where: { tur: "BANKA", aktif: true, iban: { not: null } }, include: { firma: { select: { unvan: true } } }, orderBy: { ad: "asc" } }))
    .map((h): BankaHesabi => ({ banka: `${h.banka ?? h.ad}${h.paraBirimi === "TRY" ? "" : ` (${h.paraBirimi})`}`.toLocaleUpperCase("tr-TR"), sahip: (h.firma?.unvan ?? f?.unvan ?? "").toLocaleUpperCase("tr-TR"), iban: h.iban! }));
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Belgede görünen alanları açıp kapatın, sırasını ve adını değiştirin, kendi alanınızı ya da bölümünüzü ekleyin. Değişiklik kaydedilince o belgenin bütün baskılarında geçerli olur, eski kayıtlar yeniden yazdırılınca da yeni düzenle çıkar. E-fatura, gider pusulası ve sevk irsaliyesi resmî belgedir, düzenleri değiştirilmez.</p>
      <nav aria-label="Belgeler" className="mb-4 flex flex-wrap gap-2">
        {tanimlar.map((t) => (
          <Link key={t.a} href={`/ayarlar/yazdirma?belge=${t.a}`} title={t.aciklama} aria-current={t === tanim ? "page" : undefined} className={`rounded-md border px-3 py-2 text-sm ${t === tanim ? "border-marka bg-marka text-white" : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>
            {t.ad}{kayitlar.some((x) => x.belge === t.a) && <span title="Düzenlenmiş" className="ml-1 text-xs opacity-70">✎</span>}
          </Link>
        ))}
      </nav>
      <BelgeDuzenleyici
        key={tanim.a}
        v={{
          belge: tanim.a, ad: tanim.ad, aciklama: tanim.aciklama, kagitSabit: !!tanim.kagitSabit, surum: kayit?.guncelleme.toISOString() ?? "", duzenli: !!kayit, duzen, baslikAyari: tanim.baslikAyari ?? null, asilBaslik: tanim.baslikAyari ? BELGE_AYARLARI[tanim.baslikAyari].varsayilan : tanim.baslik,
          hesaplar,
          metinler: Object.fromEntries(anahtarlar.map((a) => [a, ayar[a]])),
          kimlik: { logoId: kimlik.logoId, baslik: kimlik.baslik, unvan: kimlik.unvan, firma: f && { adres: f.adres, telefon: f.telefon, eposta: f.eposta, vergiDairesi: f.vergiDairesi, vkn: f.vkn } },
        }}
      />
    </>
  );
}

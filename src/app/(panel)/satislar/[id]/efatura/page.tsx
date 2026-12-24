import Link from "next/link";
import { notFound } from "next/navigation";
import { BaglantiButon, Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { FaturaBolumu } from "@/components/FaturaBolumu";
import { db } from "@/lib/db";
import { gonderimAcikMi } from "@/lib/efatura/ayar";
import { tl, yuzde } from "@/lib/bicim";
import { faturaHazirla } from "@/lib/efatura/kaynak";
import { faturaToplamlari } from "@/lib/efatura/ubl";
import { yetkiIste } from "@/lib/oturum";
import { testGonder } from "./eylem";
import { TestFormu } from "./TestFormu";

export const metadata = { title: "E-fatura önizleme" };

export default async function EfaturaOnizleme({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("satis.fatura");
  const id = Number((await params).id);
  const h = await faturaHazirla(id);
  if (!h) notFound();
  const { girdi: g, uyarilar, dikkat, baglanti } = h;
  const canli = baglanti.saglayici !== "YOK" && baglanti.ortam === "CANLI";
  const kayitli = canli && (await db.satis.count({ where: { id, durum: "KAYITLI" } })) > 0;
  const t = faturaToplamlari(g);
  const eArsiv = g.profil === "EARSIVFATURA";
  return (
    <>
      <SayfaBaslik
        baslik="E-fatura önizleme"
        aciklama={<Link href={`/satislar/${id}`} className="hover:underline">Satışa dön</Link>}
        sag={<div className="flex items-center gap-2"><Etiket renk={eArsiv ? "sari" : "yesil"}>{eArsiv ? "e-Arşiv" : g.profil === "TICARIFATURA" ? "e-Fatura (ticari)" : "e-Fatura (temel)"}</Etiket><BaglantiButon href={`/satislar/${id}/efatura/xml`} prefetch={false}>XML indir</BaglantiButon></div>}
      />
      <p className="mb-4 text-sm text-zinc-500">
        {h.mukellefKaynagi === "SORGU"
          ? "Alıcının mükellefiyeti entegratörden sorgulandı."
          : h.sorguHatasi
            ? `Mükellefiyet sorgulanamadı (${h.sorguHatasi}); belge türü tahmini.`
            : "Belge türü tahmini: VKN'li alıcı e-Fatura mükellefi sayıldı. Canlı bağlantı kurulunca GİB listesinden sorgulanır."}
      </p>
      {uyarilar.length > 0 && (
        <Kart baslik="Fatura kesilmeden önce düzeltilecekler" className="mb-4 border-amber-300 bg-amber-50">
          <ul className="list-disc space-y-1 pl-5 text-sm text-amber-900">{uyarilar.map((u) => <li key={u}>{u}</li>)}</ul>
        </Kart>
      )}
      {dikkat.map((x) => <p key={x} className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{x}</p>)}
      <div className="mb-4 grid gap-4 md:grid-cols-2">
        {([["Satıcı", g.satici], ["Alıcı", g.alici]] as const).map(([ad, x]) => (
          <Kart key={ad} baslik={ad}>
            <p className="text-sm font-medium">{x.unvan || "-"}</p>
            <p className="mt-1 text-sm text-zinc-600">{[x.vkn ?? x.tckn ?? "Kimlik no yok", x.vergiDairesi].filter(Boolean).join(" · ")}</p>
            <p className="text-sm text-zinc-600">{[x.adres, [x.ilce, x.il].filter(Boolean).join("/")].filter(Boolean).join(" ")}</p>
          </Kart>
        ))}
      </div>
      <Tablo basliklar={["Açıklama", "Miktar", "Matrah", "Diğer vergiler", "KDV", "Tevkifat"]}>
        {g.satirlar.map((s, i) => (
          <tr key={i}>
            <Hucre>{s.aciklama}{s.sase && <span className="block font-mono text-xs text-zinc-500">{s.sase}</span>}</Hucre>
            <Hucre>{s.miktar.toLocaleString("tr-TR")}</Hucre>
            <Hucre>{tl(s.matrah)}</Hucre>
            <Hucre>{s.vergiler?.length ? s.vergiler.map((v, j) => <span key={j} className="block">{v.ad}{v.oran ? ` ${yuzde(v.oran)}` : ""} ({v.kod || "kod yok"}): {tl(v.tutar)}</span>) : "-"}</Hucre>
            <Hucre>{yuzde(s.kdvOrani)}: {tl(s.kdv)}</Hucre>
            <Hucre>{s.tevkifat ? tl(s.tevkifat.tutar) : "-"}</Hucre>
          </tr>
        ))}
      </Tablo>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <Kart baslik="Toplam">
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt className="text-zinc-500">Matrah</dt><dd>{tl(t.matrah)}</dd>
            <dt className="text-zinc-500">Vergiler</dt><dd>{tl(t.vergiler)}</dd>
            {t.tevkifat > 0 && (<><dt className="text-zinc-500">Tevkifat</dt><dd>−{tl(t.tevkifat)}</dd></>)}
            <dt className="font-medium">Ödenecek</dt><dd className="font-medium">{tl(t.odenecek)}</dd>
          </dl>
        </Kart>
        <Kart baslik={canli ? "Fatura" : "Test gönderimi"}>
          {baglanti.saglayici === "YOK" ? (
            <p className="text-sm text-zinc-600">Denemek için <Link href="/ayarlar/efatura" className="underline">Ayarlar → E-fatura</Link> sayfasından Uyumsoft&apos;u test ortamıyla seçin.</p>
          ) : canli ? (
            <>
              {!gonderimAcikMi(baglanti) && <p className="mb-2 text-sm text-zinc-600">Gerçek fatura gönderimi kapalı. Yönetici Ayarlar → E-fatura sayfasından açabilir.</p>}
              <FaturaBolumu kaynak={{ tur: "SATIS", id }} kesilebilir={kayitli} dugme="Fatura kes" />
            </>
          ) : (
            <TestFormu satisId={id} eylem={testGonder.bind(null, id)} />
          )}
        </Kart>
      </div>
    </>
  );
}

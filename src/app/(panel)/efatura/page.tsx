import Link from "next/link";
import { Alan, Buton, Etiket, Girdi, HataKutusu, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { efaturaAyarlari, saglayiciAc } from "@/lib/efatura/ayar";
import type { GelenFatura } from "@/lib/efatura/saglayici";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

export const metadata = { title: "Gelen e-faturalar" };

const GUN = 86_400_000;
const gunMu = (x?: string) => !!x && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x));
const kaydir = (g: string, fark: number) => new Date(Date.parse(g) + fark * GUN).toISOString().slice(0, 10);

export default async function GelenFaturalar({ searchParams }: { searchParams: Promise<{ bas?: string; bit?: string }> }) {
  const k = await yetkiIste("efatura.gelen");
  const q = await searchParams;
  const bit = gunMu(q.bit) ? q.bit! : bugunTr();
  const bas = gunMu(q.bas) && q.bas! <= bit ? q.bas! : kaydir(bit, -30);
  const { baglanti } = await efaturaAyarlari();
  let faturalar: GelenFatura[] = [];
  let hata: string | null = null;
  if (baglanti.saglayici !== "YOK") {
    try {
      // gün sınırları Türkiye saatiyle
      faturalar = await saglayiciAc(baglanti)!.gelenFaturalar(new Date(`${bas}T00:00:00+03:00`), new Date(`${bit}T23:59:59+03:00`));
      faturalar.sort((a, b) => b.tarih.localeCompare(a.tarih));
    } catch (e) {
      hata = (e as Error).message;
    }
  }

  // daha önce girilmiş faturalar: tedarikçi kimliği + fatura no
  const nolar = faturalar.map((f) => f.belgeNo).filter(Boolean);
  const kimlik = { select: { vkn: true, tckn: true } };
  const [girisler, araclar, kabuller] = nolar.length
    ? await Promise.all([
        db.stokGiris.findMany({ where: { faturaNo: { in: nolar }, iptalZamani: null }, select: { id: true, girisNo: true, faturaNo: true, tedarikci: kimlik } }),
        db.arac.findMany({ where: { alisFaturaNo: { in: nolar } }, select: { alisFaturaNo: true, tedarikci: kimlik } }),
        db.malKabul.findMany({ where: { faturaNo: { in: nolar }, stokGirisId: null, durum: { not: "IPTAL" } }, select: { id: true, belgeNo: true, faturaNo: true, tedarikci: kimlik } }),
      ])
    : [[], [], []];
  const ayni = (f: GelenFatura, no: string | null, t: { vkn: string | null; tckn: string | null } | null) => no === f.belgeNo && !!t && [t.vkn, t.tckn].includes(f.gonderenVkn);

  return (
    <>
      <SayfaBaslik baslik="Gelen e-faturalar" aciklama="Tedarikçilerin kestiği faturalar. Seçtiğiniz fatura stok ya da araç girişi formuna dolar; siz kaydetmeden stoğa işlenmez." />
      {baglanti.saglayici === "YOK" ? (
        <Kart><p className="text-sm text-zinc-600">Faturaların listelenmesi için e-fatura entegratörü bağlanmalı. {yetkiVar(k, "ayarlar") ? <Link href="/ayarlar/efatura" className="underline">Ayarlar → E-fatura</Link> : "Yöneticiniz Ayarlar → E-fatura sayfasından bağlayabilir."}</p></Kart>
      ) : (
        <>
          {baglanti.ortam === "TEST" && <p className="mb-4 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Test ortamı: bu faturalar deneme amaçlıdır, firmanıza ait değildir. Gerçek stok kayıtlarınıza işlemeyin.</p>}
          <form role="search" className="mb-4 flex flex-wrap items-end gap-3">
            <Alan etiket="Başlangıç"><Girdi type="date" name="bas" defaultValue={bas} /></Alan>
            <Alan etiket="Bitiş"><Girdi type="date" name="bit" defaultValue={bit} /></Alan>
            <Buton>Listele</Buton>
          </form>
          <HataKutusu mesaj={hata} />
          {!hata && (
            <Tablo basliklar={["Tarih", "Gönderen", "Fatura no", "Tutar", "Durum", ""]} sagaYasli={["Tutar"]} bos={!faturalar.length}>
              {faturalar.map((f) => {
                const giris = girisler.find((g) => ayni(f, g.faturaNo, g.tedarikci));
                const kabul = kabuller.find((x) => ayni(f, x.faturaNo, x.tedarikci));
                const adet = araclar.filter((a) => ayni(f, a.alisFaturaNo, a.tedarikci)).length;
                return (
                  <tr key={f.uuid} className="hover:bg-zinc-50">
                    <Hucre>{f.tarih ? tarih(new Date(f.tarih)) : "-"}</Hucre>
                    <Hucre>{f.gonderenUnvan || "-"}<span className="block text-xs text-zinc-500">{f.gonderenVkn}</span></Hucre>
                    <Hucre className="font-mono text-xs">{f.belgeNo}</Hucre>
                    <Hucre className="text-right tabular-nums">{f.tutar === null ? "-" : `${f.tutar.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${f.paraBirimi ?? ""}`}</Hucre>
                    <Hucre>{giris ? (yetkiVar(k, "stok.giris") ? <Link href={`/stok/giris/${giris.id}`} className="hover:underline"><Etiket renk="yesil">Stok girişi {giris.girisNo}</Etiket></Link> : <Etiket renk="yesil">Stok girişi {giris.girisNo}</Etiket>) : kabul ? <Link href={`/stok/kabul/${kabul.id}`} className="hover:underline"><Etiket renk="sari">Mal kabul {kabul.belgeNo}</Etiket></Link> : adet ? <Etiket renk="yesil">{adet} araç girildi</Etiket> : <Etiket>Girilmedi</Etiket>}</Hucre>
                    <Hucre>
                      <span className="flex gap-3 whitespace-nowrap text-sm">
                        {yetkiVar(k, "stok.kabul") && <Link href={`/stok/kabul/yeni?efatura=${f.uuid}`} prefetch={false} className="text-zinc-600 hover:underline">Mal kabul</Link>}
                        {yetkiVar(k, "stok.giris") && <Link href={`/stok/giris/yeni?efatura=${f.uuid}`} prefetch={false} className="text-zinc-600 hover:underline">Stok girişi</Link>}
                        {yetkiVar(k, "arac.yonet") && <Link href={`/araclar/fatura?efatura=${f.uuid}`} prefetch={false} className="text-zinc-600 hover:underline">Araç girişi</Link>}
                      </span>
                    </Hucre>
                  </tr>
                );
              })}
            </Tablo>
          )}
        </>
      )}
    </>
  );
}

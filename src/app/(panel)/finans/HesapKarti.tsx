import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SilButonu } from "@/components/SilButonu";
import { AcilirPencere } from "@/components/Pencere";
import { BaglantiButon, Girdi, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { paraYaz, tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { hesapDokumu } from "@/lib/finans";
import { HESAP_TUR_AD, bolumTurleri, hesapBolumu, hesapYolu, type HesapBolumu } from "@/lib/hesapBolum";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { HareketIlgisi } from "./BolumSayfasi";
import { hesapKaydet } from "./eylem";
import { HareketIptalButonu, HesapFormu } from "./Formlar";

const KAYNAK_AD = { MANUEL: "Elle", TAHSILAT: "Tahsilat", GERI_ODEME: "İade ödemesi", VIRMAN: "Virman", ENTEGRASYON: "Banka entegrasyonu", CEK_SENET: "Çek / senet ödemesi" } as const;
const gunAl = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null);

export type HesapKartiProps = { params: Promise<{ id: string }>; searchParams: Promise<{ bas?: string; bit?: string; kayit?: string }> };

/** Kasa ya da banka hesabının dökümü; adres öbür bölümünkiyse doğru bölüme gider */
export async function HesapKarti({ bolum, params, searchParams }: HesapKartiProps & { bolum: HesapBolumu }) {
  const islem = yetkiVar(await yetkiIste("finans.gor"), "finans.islem");
  const id = Number((await params).id);
  const p = await searchParams;
  const bugun = bugunTr();
  const bas = gunAl(p.bas) ?? `${bugun.slice(0, 7)}-01`;
  const bit = gunAl(p.bit) ?? bugun;
  const d = Number.isInteger(id) ? await hesapDokumu(id, new Date(`${bas}T00:00:00+03:00`), new Date(new Date(`${bit}T00:00:00+03:00`).getTime() + 86_400_000)) : null;
  if (!d) notFound();
  const h = d.hesap;
  if (hesapBolumu(h.tur) !== bolum) redirect(hesapYolu(h));
  const para = (n: number) => paraYaz(n, h.paraBirimi);
  const firmalar = await db.firma.findMany({ where: { aktif: true }, select: { id: true, unvan: true }, orderBy: { id: "asc" } });
  const gecerli = d.satirlar.filter((x) => !x.iptalZamani);
  return (
    <>
      <SayfaBaslik
        baslik={h.ad}
        aciklama={`${HESAP_TUR_AD[h.tur]}${h.banka ? ` · ${h.banka}` : ""}${h.iban ? ` · ${h.iban}` : ""}${h.aktif ? "" : " · pasif"}`}
        sag={islem &&
          <div className="flex gap-2">
            <AcilirPencere dugme="Düzenle" tur="ikincil" baslik="Hesap bilgileri">
              <HesapFormu
                eylem={hesapKaydet.bind(null, h.id)}
                turler={[...bolumTurleri("kasa"), ...bolumTurleri("banka")]}
                firmalar={firmalar}
                bugun={bugun}
                hesap={{ ...h, acilisBakiye: Number(h.acilisBakiye), acilisTarihi: h.acilisTarihi.toISOString().slice(0, 10) }}
              />
            </AcilirPencere>
            <SilButonu tur="finansHesabi" id={h.id} ad={h.ad} />
            {h.aktif && <BaglantiButon href={`/finans/hareket?bolum=${bolum}&hesap=${h.id}`}>Hareket gir</BaglantiButon>}
          </div>
        }
      />
      {p.kayit && <p className="mb-4 rounded-md bg-green-50 px-3 py-2 text-sm text-green-800">Hareket kaydedildi.</p>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kart><p className="text-xs text-zinc-500">Devreden ({tarih(new Date(`${bas}T12:00:00Z`))})</p><p className="mt-1 text-lg font-semibold tabular-nums">{para(d.devreden)}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Giriş</p><p className="mt-1 text-lg font-semibold tabular-nums text-green-700">{para(gecerli.reduce((a, x) => a + x.giris, 0))}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Çıkış</p><p className="mt-1 text-lg font-semibold tabular-nums text-red-700">{para(gecerli.reduce((a, x) => a + x.cikis, 0))}</p></Kart>
        <Kart><p className="text-xs text-zinc-500">Bakiye ({tarih(new Date(`${bit}T12:00:00Z`))})</p><p className="mt-1 text-lg font-semibold tabular-nums">{para(d.kapanis)}</p></Kart>
      </div>
      <form role="search" className="mb-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-zinc-500">Başlangıç<Girdi type="date" name="bas" defaultValue={bas} /></label>
        <label className="text-xs text-zinc-500">Bitiş<Girdi type="date" name="bit" defaultValue={bit} /></label>
        <button className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm hover:bg-zinc-50">Göster</button>
      </form>
      <Tablo basliklar={["Tarih", "Açıklama", "Kategori / cari", "Kaynak", "Giriş", "Çıkış", "Bakiye", ""]} sagaYasli={["Giriş", "Çıkış", "Bakiye"]} bos={!d.satirlar.length}>
        {d.satirlar.map((x) => {
          const satisId = x.tahsilat?.satisId ?? x.geriOdeme?.iade.satisId;
          return (
            <tr key={x.id} className={x.iptalZamani ? "text-zinc-400 line-through" : ""}>
              <Hucre>{tarih(x.tarih)}</Hucre>
              <Hucre>
                {satisId ? <Link href={`/satislar/${satisId}`} className="hover:underline">{x.aciklama}</Link> : x.aciklama}
                {x.belgeNo && <span className="ml-1 text-xs text-zinc-500">({x.belgeNo})</span>}
                {x.kdvTutar && <span className="ml-1 text-xs text-zinc-500">KDV {para(Number(x.kdvTutar))}</span>}
                {x.iptalZamani && <span className="ml-1 text-xs no-underline">iptal: {x.iptalNedeni}</span>}
              </Hucre>
              <Hucre><HareketIlgisi x={x} /></Hucre>
              <Hucre className="text-xs text-zinc-500">{[KAYNAK_AD[x.kaynak], (x.tanim ?? x.tahsilat?.tanim ?? x.geriOdeme?.tanim)?.ad].filter(Boolean).join(" · ")}</Hucre>
              <Hucre className="text-right tabular-nums">{x.giris ? para(x.giris) : ""}</Hucre>
              <Hucre className="text-right tabular-nums">{x.cikis ? para(x.cikis) : ""}</Hucre>
              <Hucre className="text-right tabular-nums">{x.iptalZamani ? "" : para(x.bakiye)}</Hucre>
              <Hucre>
                <div className="flex items-center gap-2">
                  {x.cari && x.cikis > 0 && <Link href={`/yazdir/tediye?${x.verilenEvrakId ? `evrak=${x.verilenEvrakId}` : `id=${x.id}`}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>}
                  {x.virmanNo && !x.iptalZamani && <Link href={`/yazdir/virman?id=${x.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Fiş</Link>}
                  {islem && !x.iptalZamani && (x.kaynak === "MANUEL" || x.kaynak === "VIRMAN") && <HareketIptalButonu id={x.id} />}
                </div>
              </Hucre>
            </tr>
          );
        })}
      </Tablo>
    </>
  );
}

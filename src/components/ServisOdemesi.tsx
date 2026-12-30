import Link from "next/link";
import { OnayGeriAlButonu, OnaylaButonu, OdemeNotuButonu, SorButonu } from "@/app/(panel)/tahsilat/onay/Islemler";
import { tarih, tarihSaat, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { odemeninNotlari, ONAY_ICIN } from "@/lib/odemeOnay";
import { ONAY_AD, onayIzi } from "@/lib/odemeOnayHesap";
import { odemeDokumu, SATIS_ODEMESI } from "@/lib/satis/odemeDokumu";
import { servisAyarlari } from "@/lib/servis";
import { odemeIslenecek } from "@/lib/servisHesap";
import { kendiDisi, yetkiVar, type Yetkili } from "@/lib/yetki";
import { DuzeltBagi } from "./DuzeltBagi";
import { OdemeNotlari } from "./OdemeNotlari";
import { Etiket, Hucre, Kart, Tablo } from "./ui";

/** Servis kaydının ödemesi: ne kadar, hangi yöntemle, kim aldı, kalan, muhasebe onayı ve notlar. Ücretleri görmeyen yalnız kendi notlarını görür. */
export async function ServisOdemesi({ servis, k, className }: { servis: { id: number; satisId: number | null; durum: string }; k: Yetkili & { adSoyad: string }; className?: string }) {
  const ucret = yetkiVar(k, "servis.ucret");
  const { odemeMuhasebede } = await servisAyarlari();
  const [notlar, satis] = await Promise.all([
    db.odemeNotu.findMany({ where: { servisId: servis.id, ...(ucret ? {} : { yazan: k.adSoyad }) }, orderBy: { id: "asc" } }),
    ucret && servis.satisId ? db.satis.findUnique({ where: { id: servis.satisId }, include: { ...SATIS_ODEMESI, tahsilatlar: { where: { iptalZamani: null }, orderBy: [{ tarih: "asc" }, { id: "asc" }], include: { tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, ...ONAY_ICIN } } } }) : null,
  ]);
  const yaz = servis.durum !== "IPTAL" && <OdemeNotuButonu hedef={{ servisId: servis.id }} yazi="Ödeme notu yaz" />;
  if (!satis) {
    return (
      <Kart baslik="Ödeme" sag={yaz} className={className}>
        {ucret && servis.durum === "TESLIM" && <p className="text-sm text-zinc-600">Ücretsiz ya da garanti kapsamında teslim edildi; alınacak ödeme yok.</p>}
        {notlar.length ? <OdemeNotlari notlar={notlar} /> : servis.durum !== "TESLIM" && <p className="text-sm text-zinc-500">{odemeMuhasebede ? "İş teslim edilince muhasebenin Fatura kesilecekler listesine düşer; ödemeyi muhasebe işler." : "Ödeme teslimde alınır."} Muhasebenin bilmesi gereken bir şey varsa not yazın.</p>}
      </Kart>
    );
  }
  const iptal = satis.durum === "IPTAL", dokum = odemeDokumu(satis);
  const digerleri = dokum.satirlar.filter(([ad]) => !ad.startsWith("Alınan · ")); // kapora mahsubu, iade
  const onaylar = yetkiVar(k, "tahsilat.onay"), kendi = !kendiDisi(k, satis.saticiId);
  const islenecek = dokum.kalan >= 0.01 && odemeIslenecek(satis, odemeMuhasebede, notlar.some((n) => !n.gorulme && !n.soru));
  const durum = iptal ? <Etiket renk="gri">Satışı iptal edildi</Etiket> : islenecek ? <Etiket renk="mavi">Ödemesi muhasebede işlenecek</Etiket> : dokum.kalan >= 0.01 ? <Etiket renk="sari">{`Kalan ${tl(dokum.kalan)}`}</Etiket> : <Etiket renk="yesil">Ödemesi tamam</Etiket>;
  return (
    <Kart
      baslik="Ödeme" className={className}
      sag={<span className="flex flex-wrap items-center gap-4">{durum}{!iptal && dokum.kalan >= 0.01 && kendi && yetkiVar(k, "tahsilat.al") && (onaylar || !islenecek) && <Link href={`/tahsilat/yeni?satis=${satis.id}`} className="text-xs text-blue-700 hover:underline">{islenecek ? "Ödemeyi işle" : "Tahsilat al"}</Link>}{yaz}</span>}
    >
      <Tablo basliklar={["Zaman", "Yöntem", "Kasa / banka", "Tutar", "Alan", "Muhasebe onayı", ""]} sagaYasli={["Tutar"]}>
        {satis.tahsilatlar.map((t) => {
          const iz = onayIzi(t, odemeninNotlari(t));
          return (
            <tr key={t.id} className="align-top">
              <Hucre>{tarihSaat(t.tarih)}</Hucre>
              <Hucre className="font-medium">{t.tanim.ad}{t.taksit ? ` · ${t.taksit} taksit` : ""}{t.aciklama && <span className="block whitespace-normal text-xs font-normal text-zinc-500">{t.aciklama}</span>}</Hucre>
              <Hucre>{t.hesap?.ad ?? (t.vade ? "Portföyde" : "Hesaba işlenmedi")}</Hucre>
              <Hucre className="text-right tabular-nums">{tl(t.tutar)}</Hucre>
              <Hucre>{t.kaydeden ?? "-"}</Hucre>
              <Hucre>{t.onay ? <><Etiket renk={ONAY_AD[t.onay].renk}>{ONAY_AD[t.onay].ad}</Etiket>{t.onayZamani && <span className="block text-xs text-zinc-500">{t.onayEden}, {tarihSaat(t.onayZamani)}</span>}</> : <span className="text-xs text-zinc-500">istenmedi</span>}<OdemeNotlari notlar={t.notlar} /></Hucre>
              <Hucre>
                <span className="flex items-center justify-end gap-3">
                  <Link href={`/yazdir/makbuz?id=${t.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>
                  {!iptal && <DuzeltBagi href={yetkiVar(k, "tahsilat.duzelt") ? `/tahsilat/${t.id}/duzelt` : null} />}
                  {onaylar && t.onay === "ONAYLANDI" && <OnayGeriAlButonu id={t.id} />}
                  {onaylar && t.onay && t.onay !== "ONAYLANDI" && <><SorButonu id={t.id} iz={iz} /><OnaylaButonu key={iz} id={t.id} iz={iz} /></>}
                </span>
              </Hucre>
            </tr>
          );
        })}
        {digerleri.map(([ad, tutar]) => <tr key={ad}><Hucre>-</Hucre><Hucre className="font-medium">{ad}</Hucre><Hucre>-</Hucre><Hucre className="text-right tabular-nums">{tl(tutar)}</Hucre><Hucre>-</Hucre><Hucre>-</Hucre><Hucre>{" "}</Hucre></tr>)}
        {!satis.tahsilatlar.length && !digerleri.length && <tr><td colSpan={7} className="px-3 py-3 text-sm text-zinc-600">{islenecek ? "Henüz işlenmedi. Muhasebe faturayı ve ödemeyi Fatura kesilecekler listesinden işler." : "Ödeme alınmadı; tutar müşterinin borcuna yazıldı."}</td></tr>}
      </Tablo>
      <p className="mt-2 text-right text-sm">Servis ücreti <b>{tl(satis.genelToplam)}</b> · {islenecek ? "İşlenecek" : "Kalan"} <b className={dokum.kalan >= 0.01 && !islenecek ? "text-amber-700" : ""}>{tl(iptal ? 0 : dokum.kalan)}</b>{satis.vade && dokum.kalan >= 0.01 && <span className="text-zinc-500"> · vade {tarih(satis.vade)}</span>}</p>
      {notlar.length > 0 && <div className="mt-2 border-t border-zinc-100 pt-2"><OdemeNotlari notlar={notlar} /></div>}
    </Kart>
  );
}

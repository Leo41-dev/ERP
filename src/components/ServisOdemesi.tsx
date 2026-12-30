import Link from "next/link";
import type { ServisDurum } from "@prisma/client";
import { OnayGeriAlButonu, OnaylaButonu, OdemeNotuButonu, SorButonu } from "@/app/(panel)/tahsilat/onay/Islemler";
import { tarih, tarihSaat, tl } from "@/lib/bicim";
import { db } from "@/lib/db";
import { para } from "@/lib/normalize";
import { odemeninNotlari, ONAY_ICIN } from "@/lib/odemeOnay";
import { ONAY_AD, onayIzi } from "@/lib/odemeOnayHesap";
import { odemeDokumu, SATIS_ODEMESI } from "@/lib/satis/odemeDokumu";
import { servisAyarlari } from "@/lib/servis";
import { ACIK_DURUMLAR, odemeIslenecek } from "@/lib/servisHesap";
import { kendiDisi, yetkiVar, type Yetkili } from "@/lib/yetki";
import { DuzeltBagi } from "./DuzeltBagi";
import { OdemeNotlari } from "./OdemeNotlari";
import { Etiket, Hucre, Kart, Tablo } from "./ui";

const ODEME_SATIRI = { tanim: { select: { ad: true } }, hesap: { select: { ad: true } }, ...ONAY_ICIN } as const;
const BASLIKLAR = ["Zaman", "Yöntem", "Kasa / banka", "Tutar", "Alan", "Muhasebe onayı", ""];

/** Servis kaydının ödemesi: ne kadar, hangi yöntemle, kim aldı, kalan, muhasebe onayı ve notlar. Ücretleri görmeyen yalnız kendi notlarını görür. */
export async function ServisOdemesi({ servis, k, className }: { servis: { id: number; satisId: number | null; durum: ServisDurum }; k: Yetkili & { adSoyad: string }; className?: string }) {
  const ucret = yetkiVar(k, "servis.ucret");
  const { odemeMuhasebede } = await servisAyarlari();
  // ücretleri görmeyen de kendi aldığı ödemeye sorulanı görür; tutar yazılmaz
  const bununOdemesi = { iptalZamani: null, kaydedenId: k.id, OR: [{ servisId: servis.id }, { satis: { servis: { id: servis.id } } }] };
  const [notlar, kaporalar, satis, bekleyenSoru] = await Promise.all([
    db.odemeNotu.findMany({ where: ucret ? { servisId: servis.id } : { OR: [{ servisId: servis.id, yazan: k.adSoyad }, { tahsilat: bununOdemesi }] }, orderBy: { id: "asc" } }),
    ucret && !servis.satisId ? db.tahsilat.findMany({ where: { servisId: servis.id, iptalZamani: null }, orderBy: [{ tarih: "asc" }, { id: "asc" }], include: ODEME_SATIRI }) : [],
    ucret && servis.satisId ? db.satis.findUnique({ where: { id: servis.satisId }, include: { ...SATIS_ODEMESI, tahsilatlar: { where: { iptalZamani: null }, orderBy: [{ tarih: "asc" }, { id: "asc" }], include: ODEME_SATIRI } } }) : null,
    db.tahsilat.count({ where: { ...bununOdemesi, onay: "SORU" } }),
  ]);
  const onaylar = yetkiVar(k, "tahsilat.onay");
  const satir = (t: (typeof kaporalar)[number], duzeltilir: boolean) => {
    const iz = onayIzi(t, odemeninNotlari(t));
    return (
      <tr key={t.id} className="align-top">
        <Hucre>{tarihSaat(t.tarih)}</Hucre>
        <Hucre className="font-medium">{t.servisId && "Kapora · "}{t.tanim.ad}{t.taksit ? ` · ${t.taksit} taksit` : ""}{t.aciklama && <span className="block whitespace-normal text-xs font-normal text-zinc-500">{t.aciklama}</span>}</Hucre>
        <Hucre>{t.hesap?.ad ?? (t.vade ? "Portföyde" : "Hesaba işlenmedi")}</Hucre>
        <Hucre className="text-right tabular-nums">{tl(t.tutar)}</Hucre>
        <Hucre>{t.kaydeden ?? "-"}</Hucre>
        <Hucre>{t.onay ? <><Etiket renk={ONAY_AD[t.onay].renk}>{ONAY_AD[t.onay].ad}</Etiket>{t.onayZamani && <span className="block text-xs text-zinc-500">{t.onayEden}, {tarihSaat(t.onayZamani)}</span>}</> : <span className="text-xs text-zinc-500">istenmedi</span>}<OdemeNotlari notlar={t.notlar} /></Hucre>
        <Hucre>
          <span className="flex items-center justify-end gap-3">
            <Link href={`/yazdir/makbuz?id=${t.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Makbuz</Link>
            {duzeltilir && <DuzeltBagi href={yetkiVar(k, "tahsilat.duzelt") ? `/tahsilat/${t.id}/duzelt` : null} />}
            {t.servisId && t.onay === "SORU" && t.kaydedenId === k.id && <OdemeNotuButonu hedef={{ tahsilatId: t.id }} yazi="Yanıtla" />}
            {onaylar && t.onay === "ONAYLANDI" && <OnayGeriAlButonu id={t.id} />}
            {onaylar && t.onay && t.onay !== "ONAYLANDI" && <><SorButonu id={t.id} iz={iz} /><OnaylaButonu key={iz} id={t.id} iz={iz} /></>}
          </span>
        </Hucre>
      </tr>
    );
  };
  const yaz = servis.durum !== "IPTAL" && <OdemeNotuButonu hedef={{ servisId: servis.id }} yazi={bekleyenSoru ? "Soruyu yanıtla" : "Ödeme notu yaz"} />;
  if (!satis) {
    if (servis.durum === "IPTAL" && !kaporalar.length && !notlar.length) return null;
    const acik = ACIK_DURUMLAR.includes(servis.durum), kapora = para(kaporalar.reduce((t, x) => t + Number(x.tutar), 0));
    return (
      <Kart
        baslik="Ödeme" className={className}
        sag={<span className="flex flex-wrap items-center gap-4">{kapora > 0 && <Etiket renk="yesil">{`Kapora ${tl(kapora)}`}</Etiket>}{acik && ucret && yetkiVar(k, "tahsilat.al") && <Link href={`/tahsilat/yeni?servis=${servis.id}`} className="text-xs text-blue-700 hover:underline">Kapora al</Link>}{yaz}</span>}
      >
        {kaporalar.length > 0 && (
          <>
            <Tablo basliklar={BASLIKLAR} sagaYasli={["Tutar"]}>{kaporalar.map((t) => satir(t, true))}</Tablo>
            <p className="my-2 text-sm text-zinc-600">{acik ? "Kapora bu servise ayrıldı, teslimde ücretten düşer. Müşterinin eski borcuna sayılmaz." : `${servis.durum === "IPTAL" ? "Servis iptal edildiği" : "Servisin ücreti olmadığı"} için kapora müşterinin alacağı olarak duruyor. Geri verdiyseniz kasa ya da bankadan müşteriye ödeme girin.`}</p>
          </>
        )}
        {ucret && servis.durum === "TESLIM" && <p className="text-sm text-zinc-600">Ücretsiz ya da garanti kapsamında teslim edildi; alınacak ödeme yok.</p>}
        {notlar.length ? <OdemeNotlari notlar={notlar} /> : acik && <p className="text-sm text-zinc-500">{odemeMuhasebede ? "İş teslim edilince muhasebenin Fatura kesilecekler listesine düşer; ödemeyi muhasebe işler." : "Ödeme teslimde alınır."} Muhasebenin bilmesi gereken bir şey varsa not yazın.</p>}
      </Kart>
    );
  }
  const iptal = satis.durum === "IPTAL", dokum = odemeDokumu(satis);
  const digerleri = dokum.satirlar.filter(([ad]) => !ad.startsWith("Alınan · ") && !ad.startsWith("Kapora · ")); // kapora mahsubu, iade
  const kendi = !kendiDisi(k, satis.saticiId);
  const islenecek = dokum.kalan >= 0.01 && odemeIslenecek(satis, odemeMuhasebede, notlar.some((n) => !n.gorulme && !n.soru));
  const durum = iptal ? <Etiket renk="gri">Satışı iptal edildi</Etiket> : islenecek ? <Etiket renk="mavi">Ödemesi muhasebede işlenecek</Etiket> : dokum.kalan >= 0.01 ? <Etiket renk="sari">{`Kalan ${tl(dokum.kalan)}`}</Etiket> : <Etiket renk="yesil">Ödemesi tamam</Etiket>;
  return (
    <Kart
      baslik="Ödeme" className={className}
      sag={<span className="flex flex-wrap items-center gap-4">{durum}{!iptal && dokum.kalan >= 0.01 && kendi && yetkiVar(k, "tahsilat.al") && (onaylar || !islenecek) && <Link href={`/tahsilat/yeni?satis=${satis.id}`} className="text-xs text-blue-700 hover:underline">{islenecek ? "Ödemeyi işle" : "Tahsilat al"}</Link>}{yaz}</span>}
    >
      <Tablo basliklar={BASLIKLAR} sagaYasli={["Tutar"]}>
        {satis.tahsilatlar.map((t) => satir(t, !iptal))}
        {digerleri.map(([ad, tutar]) => <tr key={ad}><Hucre>-</Hucre><Hucre className="font-medium">{ad}</Hucre><Hucre>-</Hucre><Hucre className="text-right tabular-nums">{tl(tutar)}</Hucre><Hucre>-</Hucre><Hucre>-</Hucre><Hucre>{" "}</Hucre></tr>)}
        {!satis.tahsilatlar.length && !digerleri.length && <tr><td colSpan={7} className="px-3 py-3 text-sm text-zinc-600">{islenecek ? "Henüz işlenmedi. Muhasebe faturayı ve ödemeyi Fatura kesilecekler listesinden işler." : "Ödeme alınmadı; tutar müşterinin borcuna yazıldı."}</td></tr>}
      </Tablo>
      <p className="mt-2 text-right text-sm">Servis ücreti <b>{tl(satis.genelToplam)}</b> · {islenecek ? "İşlenecek" : "Kalan"} <b className={dokum.kalan >= 0.01 && !islenecek ? "text-amber-700" : ""}>{tl(iptal ? 0 : dokum.kalan)}</b>{satis.vade && dokum.kalan >= 0.01 && <span className="text-zinc-500"> · vade {tarih(satis.vade)}</span>}</p>
      {notlar.length > 0 && <div className="mt-2 border-t border-zinc-100 pt-2"><OdemeNotlari notlar={notlar} /></div>}
    </Kart>
  );
}

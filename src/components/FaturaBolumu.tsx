import type { ReactNode } from "react";
import { dusur } from "@/app/(panel)/efatura/giden/eylem";
import { tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { efaturaAyarlari, gonderimAcikMi } from "@/lib/efatura/ayar";
import { dusurmeYolu, EBELGE_DURUM_AD, EBELGE_DURUM_RENK, SONUCSUZ } from "@/lib/efatura/durum";
import type { BelgeKaynagi } from "@/lib/efatura/kaynak";
import { DurumDugmesi, FaturaKes } from "./FaturaKes";
import { NedenPenceresi } from "./NedenPenceresi";
import { Etiket } from "./ui";

const DUSURME = {
  ARSIV_IPTAL: { dugme: "Faturayı iptal et", aciklama: "e-Arşiv faturası entegratörde iptal edilir ve kayıt yeniden faturalanabilir olur. Kesiminin üzerinden 8 gün geçmiş ya da alıcısının işlediği faturada iptal yerine ne yapılacağını mali müşavirinize sorun." },
  PORTAL: { dugme: "İptalini işle", aciklama: "e-Fatura programdan iptal edilemez. Önce GİB e-Fatura İptal Portalı'nda iptal edip alıcının onayını alın; ticari faturada alıcı 8 gün içinde reddedebilir. İptal kesinleştiyse buradan işleyin: kayıt yeniden faturalanabilir olur." },
  KAPAT: { dugme: "Geçersiz say, yeniden kes", aciklama: "Bu fatura geçersiz olarak kapanır ve kayıt yeniden faturalanabilir olur. Aynı faturayı entegratörün ekranından tekrar göndermeyin, yoksa iki fatura oluşur." },
} as const;

/**
 * Satış ve tedarikçi iadesinde fatura işlemleri: gerçek e-faturayı kesme, durumu, görüntüsü ve iptali. Yalnız fatura kesme
 * yetkisi olana gösterilir. children: faturanın başka yerde kesildiği durumda numarayı elle yazma formu.
 */
export async function FaturaBolumu({ kaynak, kesilebilir, dugme, children }: { kaynak: BelgeKaynagi; kesilebilir: boolean; dugme: string; children?: ReactNode }) {
  const [belgeler, { baglanti }] = await Promise.all([
    db.eBelge.findMany({ where: kaynak.tur === "SATIS" ? { satisId: kaynak.id } : { alisIadeId: kaynak.id }, orderBy: { id: "desc" }, omit: { xml: true } }),
    efaturaAyarlari(),
  ]);
  const acik = gonderimAcikMi(baglanti);
  const gecerli = belgeler.find((b) => b.kilit);
  const eski = belgeler.filter((b) => !b.kilit);
  const yol = gecerli && dusurmeYolu(gecerli);
  return (
    <div className="space-y-3 text-sm">
      {gecerli && (
        <div className="space-y-2">
          <p className="flex flex-wrap items-center gap-2"><Etiket renk={EBELGE_DURUM_RENK[gecerli.durum]}>{EBELGE_DURUM_AD[gecerli.durum]}</Etiket><span className="font-mono">{gecerli.belgeNo ?? "numara bekleniyor"}</span></p>
          <p className="text-xs text-zinc-500">{gecerli.eArsiv ? "e-Arşiv" : "e-Fatura"} · {gecerli.gonderen}, {tarihSaat(gecerli.gonderim)}</p>
          {SONUCSUZ.includes(gecerli.durum) && <p className="rounded bg-amber-50 px-2 py-1 text-xs text-amber-900">Entegratörden yanıt alınamadı, fatura kesilmiş olabilir. Yeniden kesmeden önce sonucu sorgulayın.</p>}
          {gecerli.aciklama && <p className="whitespace-pre-line text-xs text-zinc-600">{gecerli.aciklama}</p>}
          <div className="flex flex-wrap items-center gap-3">
            {gecerli.belgeNo && <a href={`/efatura/giden/${gecerli.id}/pdf`} target="_blank" className="underline">Fatura görüntüsü</a>}
            <DurumDugmesi id={gecerli.id} sonucsuz={SONUCSUZ.includes(gecerli.durum)} />
            {yol && <NedenPenceresi baslik={DUSURME[yol].dugme} dugme={DUSURME[yol].dugme} aciklama={DUSURME[yol].aciklama} eylem={dusur.bind(null, gecerli.id)} bitti="Fatura düşürüldü; kayıt yeniden faturalanabilir." />}
          </div>
        </div>
      )}
      {kesilebilir && !gecerli && (
        <>
          {acik && <FaturaKes kaynak={kaynak} dugme={dugme} />}
          {acik && children ? <details><summary className="cursor-pointer text-zinc-600">Fatura başka yerde kesildi, numarasını yazacağım</summary><div className="mt-2">{children}</div></details> : children}
        </>
      )}
      {eski.length > 0 && (
        <ul className="space-y-1 border-t border-zinc-100 pt-2 text-xs text-zinc-500">
          {eski.map((b) => <li key={b.id}>{b.belgeNo ?? "Numarasız"} · {EBELGE_DURUM_AD[b.durum]} · {tarihSaat(b.iptalZamani ?? b.gonderim)}{b.iptalNedeni ?? b.aciklama ? ` · ${b.iptalNedeni ?? b.aciklama}` : ""}</li>)}
        </ul>
      )}
    </div>
  );
}

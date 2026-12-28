import type { ServisDurum, SmsMesaji } from "@prisma/client";
import { Etiket, Kart } from "@/components/ui";
import { tarihSaat, telefonGoster } from "@/lib/bicim";
import type { SmsAyarlari } from "@/lib/sms/ayar";
import { SMS_DURUM_AD, SMS_DURUM_RENK, SMS_OLAY, durumOlayi, smsAdi, smsBoyu, type SmsAlanlari } from "@/lib/sms/metin";
import { SmsBekliyor, SmsGonderButonu, SmsYazFormu } from "./Formlar";

/** Bu kayıttan müşteriye giden, bekleyen ve gitmeyen SMS'ler. SMS kullanılmıyorsa hiç görünmez. */
export function SmsKarti({ servisId, durum, cari, smsler, ayar, ucret, taslaklar, veri }: { taslaklar: { id: number; ad: string; metin: string }[]; veri: { alanlar: SmsAlanlari; telefon: string | null }; servisId: number; durum: ServisDurum; cari: { telefon: string | null }; smsler: SmsMesaji[]; ayar: SmsAyarlari; ucret: boolean }) {
  if (!ayar.acik && !smsler.length) return null;
  const olay = durumOlayi(durum);
  const buAn = smsler.filter((m) => m.olay === olay);
  const sirada = buAn.some((m) => m.durum === "BEKLIYOR" || m.durum === "GONDERILIYOR");
  const cep = veri.telefon;
  return (
    <Kart baslik="Müşteriye SMS" className="mt-4" sag={ayar.deneme ? <Etiket renk="sari">Deneme: gerçek SMS gitmez</Etiket> : ayar.acik ? undefined : <Etiket>SMS kapalı</Etiket>}>
      {!cep && durum !== "IPTAL" && <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">Müşterinin geçerli bir cep numarası yok ({telefonGoster(cari.telefon)}); SMS gitmez. Müşteri kartında düzeltin ya da arayın.</p>}
      {smsler.length ? (
        <ul className="divide-y divide-zinc-100 text-sm">
          {smsler.map((m) => (
            <li key={m.id} className="grid gap-x-4 gap-y-1 py-2 first:pt-0 md:grid-cols-[11rem_1fr_auto]">
              <span><span className="block font-medium">{smsAdi(m)}</span><span className="text-xs text-zinc-500">{tarihSaat(m.gonderim ?? m.olusturma)}</span></span>
              <span>
                <span className="block text-zinc-700">{!ucret && m.tutar ? m.metin.replaceAll(m.tutar, "•••") : m.metin}</span>
                <span className="text-xs text-zinc-500">{[m.telefon && telefonGoster(m.telefon), `${smsBoyu(m.metin).adet} SMS`, `${m.isteyen}${m.elle ? " elle gönderdi" : ""}`].filter(Boolean).join(" · ")}</span>
                {m.aciklama && <span className={`block text-xs ${m.durum === "HATA" ? "text-red-600" : "text-zinc-600"}`}>{m.aciklama}</span>}
              </span>
              <span className="flex items-start gap-3">
                {(m.durum === "BEKLIYOR" || m.durum === "GONDERILIYOR") && <SmsBekliyor id={servisId} mesajId={m.id} vazgec={m.durum === "BEKLIYOR"} />}
                <Etiket renk={SMS_DURUM_RENK[m.durum]}>{SMS_DURUM_AD[m.durum]}</Etiket>
              </span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-zinc-500">Bu kayıttan henüz SMS gitmedi.</p>}
      {ayar.acik && olay && cep && !sirada && (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-3 text-sm text-zinc-600">
          {SMS_OLAY[olay].ad} mesajı: <SmsGonderButonu key={buAn[0]?.id ?? 0} id={servisId} olay={olay} gitti={buAn.some((m) => m.durum === "GONDERILDI" || m.durum === "BELIRSIZ")} />
        </div>
      )}
      {ayar.acik && cep && durum !== "IPTAL" && (
        <details className="mt-3 border-t border-zinc-100 pt-3">
          <summary className="cursor-pointer text-sm font-medium text-blue-700">Başka bir mesaj yaz ya da taslak seç</summary>
          {/* ücreti göremeyene tutar gönderilmez; {tutar} sunucuda dolar */}
          <SmsYazFormu id={servisId} taslaklar={taslaklar} turkce={ayar.turkce} alanlar={ucret || !veri.alanlar.tutar ? veri.alanlar : { ...veri.alanlar, tutar: "{tutar}" }} />
        </details>
      )}
    </Kart>
  );
}

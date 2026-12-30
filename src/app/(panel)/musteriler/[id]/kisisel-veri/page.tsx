import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { Etiket, Kart, SayfaBaslik } from "@/components/ui";
import { tarih, tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { ortakKart, SILME_NEDENLERI, silmeKayitlari, silmePlani } from "@/lib/kisiselVeri";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { SilFormu } from "./SilFormu";

export const metadata = { title: "Kişisel veriler" };

const Liste = ({ l, isaret }: { l: { ad: string; ayrinti: string }[]; isaret: string }) => (
  <ul className="space-y-2 text-sm">{l.map((x) => <li key={x.ad} className="flex gap-2"><span aria-hidden className="select-none">{isaret}</span><span><b className="font-medium">{x.ad}</b><span className="block text-xs text-zinc-600">{x.ayrinti}</span></span></li>)}</ul>
);
const dugme = "inline-flex items-center rounded-md px-3.5 py-2 text-sm font-medium";

export default async function KisiselVeri({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("kvkk.dokum");
  const id = Number((await params).id);
  const c = Number.isInteger(id) ? await db.cari.findUnique({ where: { id }, select: { unvan: true, tckn: true, vkn: true, birlestigiId: true } }) : null;
  if (!c) notFound();
  if (c.birlestigiId) redirect(`/musteriler/${c.birlestigiId}/kisisel-veri`);
  const silebilir = yetkiVar(k, "kvkk.sil");
  const [plan, gecmis, dokumler] = await Promise.all([
    silebilir ? silmePlani(id) : null,
    silmeKayitlari(id),
    db.denetimKaydi.findMany({ where: { islem: "KVKK_DOKUM", tablo: "Cari", kayitId: String(id) }, orderBy: { id: "desc" }, take: 10, select: { id: true, zaman: true, detay: true } }),
  ]);
  const silindi = plan?.cari.kisiselKapsam === "TAM";
  return (
    <>
      <SayfaBaslik baslik="Kişisel veriler" aciklama={<><Link href={`/musteriler/${id}`} className="hover:underline">{c.unvan}</Link> · KVKK kapsamında bilgi ve silme istekleri. Müşteriye en geç 30 gün içinde yazılı ya da elektronik yanıt verilmelidir.</>} />
      <div className="esit grid gap-4 lg:grid-cols-[22rem_1fr]">
        <div className="space-y-4">
          <Kart baslik="Verisinin dökümünü isteyen müşteri">
            {ortakKart(c) ? <p className="text-sm text-zinc-600">Perakende müşteri ortak karttır; birden çok kişinin işlemi olduğu için döküm verilmez.</p> : (
              <>
                <p className="mb-3 text-sm text-zinc-600">Bu müşteriyle ilgili programda ne varsa tek belgede: kimlik, satış, ödeme, teklif, servis, SMS ve izinler. Alış fiyatı, kâr ve çalışan adı yazılmaz.</p>
                {/* açılışı işlem geçmişine yazıldığı için ön yükleme yapan Link kullanılmaz */}
                <div className="flex flex-wrap gap-2">
                  <a href={`/yazdir/kisisel-veri/${id}`} target="_blank" className={`${dugme} bg-marka text-white hover:bg-marka-koyu`}>Yazdır / PDF</a>
                  <a href={`/musteriler/${id}/kisisel-veri/excel`} className={`${dugme} border border-zinc-300 bg-white hover:bg-zinc-50`}>Excel indir</a>
                </div>
                <p className="mt-3 text-xs text-zinc-500">Vermeden önce isteyenin kimliğini doğrulayın.</p>
              </>
            )}
          </Kart>
          {(gecmis.length > 0 || dokumler.length > 0) && (
            <Kart baslik="Yapılan işlemler">
              <ul className="space-y-2 text-sm">
                {gecmis.map((g) => <li key={g.id}><b className="font-medium">{g.kapsam === "TAM" ? "Tamamı silindi" : "Kısmen silindi"}</b> <span className="text-xs text-zinc-500">{tarihSaat(g.zaman)} · {g.neden}</span><br /><Link href={`/yazdir/kisisel-veri/sonuc/${g.id}`} target="_blank" className="text-xs text-zinc-600 underline">Müşteriye yanıt yazısı</Link></li>)}
                {dokumler.map((d) => <li key={d.id}>Döküm alındı <span className="text-xs text-zinc-500">{tarihSaat(d.zaman)} · {(d.detay as { bicim?: string } | null)?.bicim}</span></li>)}
              </ul>
            </Kart>
          )}
        </div>
        {plan && (
          <Kart baslik="Verisinin silinmesini isteyen müşteri" sag={<Etiket renk={silindi ? "gri" : plan.engeller.length ? "sari" : plan.kapsam === "TAM" ? "yesil" : "mavi"}>{silindi ? "Silindi" : plan.engeller.length ? "Şu an silinemez" : plan.kapsam === "TAM" ? "Tamamı silinebilir" : "Bir kısmı silinebilir"}</Etiket>}>
            {plan.engeller.length > 0 ? (
              <>
                <p className="mb-2 text-sm font-medium">{silindi ? "Yapılacak bir şey kalmadı." : "Önce şunlar tamamlanmalı:"}</p>
                <ul className="list-inside list-disc space-y-1 text-sm">{plan.engeller.map((e) => <li key={e.mesaj}>{e.href ? <Link href={e.href} className="underline">{e.mesaj}</Link> : e.mesaj}</li>)}</ul>
              </>
            ) : (
              <>
                <div className="grid gap-5 md:grid-cols-2">
                  <section><h3 className="mb-2 text-sm font-semibold text-red-700">Silinecekler</h3>{plan.silinecek.length ? <Liste l={plan.silinecek} isaret="×" /> : <p className="text-sm text-zinc-500">{plan.bos ? "Silinebilecek veri yok." : "Kalan kişisel veri yok; kart kapatılır."}</p>}</section>
                  <section><h3 className="mb-2 text-sm font-semibold">Kalacaklar</h3>{plan.kalacak.length ? <Liste l={plan.kalacak} isaret="✓" /> : <p className="text-sm text-zinc-500">Yok.</p>}</section>
                </div>
                {plan.kapsam === "KISMI" && <p className="mt-4 text-sm text-zinc-600">Kalanlar yasal süre dolunca silinebilir: {tarih(plan.durum.mali && plan.durum.servis ? new Date(Math.max(+plan.durum.mali, +plan.durum.servis)) : (plan.durum.mali ?? plan.durum.servis))}. O gün geldiğinde müşteri, Raporlar → Saklama süresi dolan müşteriler listesinde çıkar.</p>}
                {plan.bos ? null : (
                  <div className="mt-4">
                    <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-900">
                      <p className="font-semibold">Bu işlem geri alınamaz.</p>
                      <p className="mt-1">Eski yedek dosyalarında bilgiler, o yedekler silinene kadar durur. Bugünden eski bir yedek geri yüklenirse silmeyi yeniden yapın. {plan.kalacak.some((x) => x.ad.includes("izin kaydı")) && "İzin kayıtları ad ve imza taşıdığı için bu müşteri tümüyle anonim sayılmaz; saklama süresini hukukçunuza sorun."}</p>
                      {plan.iysRet && <p className="mt-1">Ticari ileti onayı İYS&apos;ye işlenmiş. Silmeden sonra İzinler ve İYS ekranında çıkan reddi 3 iş günü içinde İYS&apos;ye siz bildirin.</p>}
                    </div>
                  </div>
                )}
              </>
            )}
            {/* silme bitince form kapanır ama yerinde kalır; kaldırılırsa pencereyi kapatıp sonucu gösteremez */}
            <SilFormu acik={!plan.engeller.length && !plan.bos} id={id} unvan={c.unvan} imza={plan.imza} nedenler={SILME_NEDENLERI} bugun={bugunTr()} />
          </Kart>
        )}
      </div>
    </>
  );
}

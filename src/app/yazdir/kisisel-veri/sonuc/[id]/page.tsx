import { notFound } from "next/navigation";
import { BelgeLogosu } from "@/components/BelgeKimligi";
import { YazdirButon } from "@/components/YazdirButon";
import { belgeAyarlari } from "@/lib/belgeAyarlari";
import { belgeKimligi } from "@/lib/belgeKimligi";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { silmeKaydi } from "@/lib/kisiselVeri";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Silme isteğine yanıt" };

/** Silme isteğine yazılı yanıt. Silinen ad ve iletişim bilgisi programda kalmadığı için elle yazılır. */
export default async function SilmeYaniti({ params }: { params: Promise<{ id: string }> }) {
  await yetkiIste("kvkk.dokum");
  const id = Number((await params).id);
  const s = Number.isInteger(id) ? await silmeKaydi(id) : null;
  if (!s) notFound();
  const [ayar, f] = await Promise.all([belgeAyarlari(), db.firma.findFirst({ where: { varsayilan: true } })]);
  const liste = (l: typeof s.silinen) => <ul className="my-2 list-disc space-y-1 pl-6">{l.map((x) => <li key={x.ad}><b>{x.ad}:</b> {x.ayrinti}</li>)}</ul>;
  return (
    <main className="mx-auto max-w-[210mm] bg-white p-10 text-[12px] leading-relaxed text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 20mm; }`}</style>
      <div className="mb-4 flex justify-end print:hidden"><YazdirButon /></div>
      <header className="mb-6 flex justify-between gap-6 border-b border-zinc-800 pb-3">
        <div><p className="text-[14px] font-bold">{ayar["belge.baslik"]}</p>{f && <p className="text-[10px] text-zinc-600">{[f.adres, f.telefon, f.eposta].filter(Boolean).join(" · ")}</p>}</div>
        <div className="flex shrink-0 items-start gap-6"><p className="whitespace-nowrap">{tarih(s.zaman)}<br />İşlem no {s.id}</p><BelgeLogosu kimlik={await belgeKimligi(null)} className="max-h-[14mm] max-w-[45mm]" /></div>
      </header>
      <p className="mb-4">Sayın ......................................................,</p>
      <p className="mb-3">{s.basvuru ? `${tarih(new Date(`${s.basvuru}T12:00:00Z`))} tarihli isteğiniz üzerine k` : "K"}işisel verileriniz 6698 sayılı Kişisel Verilerin Korunması Kanunu&apos;nun 7. ve 11. maddeleri kapsamında değerlendirilmiş, {tarih(s.zaman)} tarihinde aşağıdaki işlem yapılmıştır.</p>
      {s.silinen.length > 0 && <><p className="font-bold">Silinen veriler</p>{liste(s.silinen)}</>}
      {s.kalan.length > 0 && <><p className="mt-3 font-bold">Yasal yükümlülük nedeniyle saklanan veriler</p>{liste(s.kalan)}
        <p>Satış ve muhasebe kayıtları Vergi Usul Kanunu ile Türk Ticaret Kanunu, servis kayıtları Satış Sonrası Hizmetler Yönetmeliği gereği saklanır ve süreleri dolunca silinir. İzin kayıtları, iznin alındığının ispatı için tutulur. Bu kayıtlar başka bir amaçla kullanılmaz.</p></>}
      <p className="mt-3">Yedek kopyalarda bulunan veriler, yedeklerin saklama süresi sonunda silinir.</p>
      <p className="mt-3">Yanıtımızı yetersiz bulursanız, yanıtı öğrendiğiniz günden itibaren otuz gün ve her durumda başvuru tarihinden itibaren altmış gün içinde Kişisel Verileri Koruma Kurulu&apos;na şikâyette bulunabilirsiniz.</p>
      <p className="mt-12 text-right">Yetkili ad soyad, imza<br /><br />......................................................</p>
    </main>
  );
}

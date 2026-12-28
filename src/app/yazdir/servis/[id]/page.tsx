import { notFound } from "next/navigation";
import { YazdirButon } from "@/components/YazdirButon";
import { miktar, tarih, tarihSaat, telefonGoster, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { servisAyarlari } from "@/lib/servis";
import { gecerliImza, imzadanSonra, isGunuEkle, servisToplam } from "@/lib/servisHesap";
import { tutarYazi } from "@/lib/sayiYazi";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export const metadata = { title: "Servis fişi" };

const kenar = "border border-zinc-800 px-2 py-1";
const etiket = `${kenar} w-[20%] bg-zinc-50 font-semibold`;

/**
 * Servis kabul ve teslim fişi (A4). Satış Sonrası Hizmetler Yönetmeliği m.11'deki alanlar:
 * servisin unvanı ve iletişim bilgisi, teslim tarihi, arıza ve yapılan işlem, garanti dışıysa ücret,
 * yetkili imzası, tüketicinin adı, adresi, telefonu ve imzası; m.10'daki sorumluluklar alt metinde.
 */
export default async function ServisFisi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tip?: string }> }) {
  const k = await yetkiIste("servis.islem");
  const ucret = yetkiVar(k, "servis.ucret");
  const id = Number((await params).id);
  const teslim = (await searchParams).tip === "teslim";
  const s = Number.isInteger(id)
    ? await db.servisKaydi.findUnique({ where: { id }, include: { firma: true, cari: true, teknisyen: { select: { adSoyad: true } }, kalemler: { orderBy: { id: "asc" } }, gecmis: { select: { zaman: true, degisiklik: true } }, imzalar: { omit: { imza: true } }, _count: { select: { fotolar: { where: { durum: "KABUL" } } } } } })
    : null;
  if (!s || (teslim && (s.durum !== "TESLIM" || !ucret))) notFound();
  const [ayar, varsayilan] = await Promise.all([servisAyarlari(), s.firma ? null : db.firma.findFirst({ where: { varsayilan: true } })]);
  const firma = s.firma ?? varsayilan;
  const t = servisToplam(s.kalemler.map((x) => ({ miktar: Number(x.miktar), birimFiyat: Number(x.birimFiyat), garanti: x.garanti })));
  const sonGun = isGunuEkle(s.kabulTarihi, ayar.azamiGun, ayar.tatiller);
  const imza = gecerliImza(s.imzalar, teslim, s.teslimTarihi);
  const sonra = imza ? imzadanSonra(s.gecmis, imza.zaman) : [];
  const adres = [s.cari.acikAdres, s.cari.ilce, s.cari.il].filter(Boolean).join(", ");

  return (
    <main className="mx-auto max-w-[210mm] bg-white p-6 text-[11px] leading-snug text-zinc-900 print:p-0">
      <style>{`@page { size: A4; margin: 10mm; } main { -webkit-print-color-adjust: exact; print-color-adjust: exact; }`}</style>
      <div className="mb-4 flex justify-end print:hidden"><YazdirButon /></div>

      <table className="mb-2 w-full table-fixed border-collapse">
        <tbody>
          <tr>
            <td className={`${kenar} py-2`} colSpan={3}>
              <p className="text-[15px] font-bold">{ayar.belgeBaslik}</p>
              {firma && <p className="text-[10px] text-zinc-600">{[firma.unvan, firma.adres, firma.telefon && `Tel: ${firma.telefon}`, firma.eposta, [firma.vergiDairesi, firma.vkn].filter(Boolean).join(" / ")].filter(Boolean).join(" · ")}</p>}
            </td>
            <td className={kenar}>
              <p><b>Servis No:</b> {belgeNoGoster(s.belgeNo, s.servisNo)}</p>
              <p><b>Kabul:</b> {tarihSaat(s.kabulTarihi)}</p>
              {teslim ? <p><b>Teslim:</b> {tarihSaat(s.teslimTarihi)}</p> : <p><b>Söz verilen:</b> {tarih(s.sozTarihi)}</p>}
            </td>
          </tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-300 py-1.5 text-center text-[13px] tracking-wide`}>{teslim ? ayar.teslimBaslik : ayar.kabulBaslik}</th></tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-200 text-left tracking-wide`}>MÜŞTERİ</th></tr>
          <tr><td className={etiket}>AD SOYAD / ÜNVAN</td><td className={kenar} colSpan={3}>{s.cari.unvan}</td></tr>
          <tr><td className={etiket}>TELEFON</td><td className={kenar}>{telefonGoster(s.cari.telefon)}</td><td className={etiket}>TCKN / VKN</td><td className={kenar}>{s.cari.tckn ?? s.cari.vkn ?? " "}</td></tr>
          <tr><td className={etiket}>ADRES</td><td className={kenar} colSpan={3}>{adres || " "}</td></tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-200 text-left tracking-wide`}>ARAÇ / CİHAZ</th></tr>
          <tr><td className={etiket}>CİHAZ</td><td className={kenar}>{s.cihaz}</td><td className={etiket}>MARKA / MODEL</td><td className={kenar}>{[s.marka, s.model].filter(Boolean).join(" ") || " "}</td></tr>
          <tr><td className={etiket}>ŞASE / SERİ NO</td><td className={`${kenar} font-mono`}>{s.seriNo ?? " "}</td><td className={etiket}>PLAKA</td><td className={kenar}>{s.plaka ?? " "}</td></tr>
          <tr><td className={etiket}>KM / SAAT</td><td className={kenar}>{s.sayac !== null ? `${s.sayac.toLocaleString("tr-TR")} ${s.sayacBirim}` : " "}</td><td className={etiket}>GARANTİ</td><td className={kenar}>{s.garanti ? "Garanti kapsamında" : "Garanti dışı (ücretli)"}</td></tr>
          <tr><th colSpan={4} className={`${kenar} bg-zinc-200 text-left tracking-wide`}>ARIZA VE KABUL BİLGİLERİ</th></tr>
          <tr><td className={etiket}>BİLDİRİLEN ARIZA</td><td className={`${kenar} h-12 whitespace-pre-line align-top`} colSpan={3}>{s.sikayet}</td></tr>
          <tr><td className={etiket}>TESLİM ALINANLAR</td><td className={`${kenar} whitespace-pre-line`} colSpan={3}>{s.teslimAlinanlar ?? " "}</td></tr>
          <tr><td className={etiket}>KABULDEKİ DURUM</td><td className={`${kenar} whitespace-pre-line`} colSpan={3}>{s.gorselDurum ?? " "}{s._count.fotolar > 0 && <span className="block text-[10px] text-zinc-600">Kabulde {s._count.fotolar} fotoğraf çekildi, servis kaydında saklıdır.</span>}</td></tr>
          {!teslim && (
            <tr><td className={etiket}>TAHMİNİ ÜCRET</td><td className={kenar}>{s.garanti && !Number(s.tahminiTutar ?? 0) ? "Garanti kapsamında ücretsiz" : s.tahminiTutar !== null ? (ucret ? tl(s.tahminiTutar) : "Servis yetkilisi bildirecek") : "Tespitten sonra bildirilecek"}</td><td className={etiket}>AZAMİ TAMİR SÜRESİ</td><td className={kenar}>{ayar.azamiGun} iş günü (en geç {tarih(sonGun)})</td></tr>
          )}
          {teslim && (
            <>
              <tr><td className={etiket}>TESPİT</td><td className={`${kenar} whitespace-pre-line`} colSpan={3}>{s.onTespit ?? " "}</td></tr>
              <tr><td className={etiket}>YAPILAN İŞLEM</td><td className={`${kenar} h-12 whitespace-pre-line align-top`} colSpan={3}>{s.yapilanIslem ?? " "}</td></tr>
            </>
          )}
        </tbody>
      </table>

      {teslim && (
        <>
          <table className="mb-2 w-full border-collapse">
            <thead>
              <tr><th colSpan={6} className={`${kenar} bg-zinc-200 text-left tracking-wide`}>PARÇA VE İŞÇİLİK</th></tr>
              <tr className="bg-zinc-50 text-left"><th className={kenar}>#</th><th className={kenar}>AÇIKLAMA</th><th className={`${kenar} text-right`}>MİKTAR</th><th className={`${kenar} text-right`}>BİRİM FİYAT</th><th className={`${kenar} text-right`}>KDV</th><th className={`${kenar} text-right`}>TUTAR</th></tr>
            </thead>
            <tbody>
              {s.kalemler.map((x, i) => (
                <tr key={x.id}>
                  <td className={`${kenar} text-center`}>{i + 1}</td>
                  <td className={kenar}>{x.aciklama}{x.garanti ? " (GARANTİ)" : ""}</td>
                  <td className={`${kenar} text-right`}>{miktar(x.miktar)}</td>
                  <td className={`${kenar} text-right`}>{tl(x.birimFiyat)}</td>
                  <td className={`${kenar} text-right`}>{yuzde(x.kdvOrani)}</td>
                  <td className={`${kenar} text-right`}>{x.garanti ? "0,00 ₺" : tl(x.tutar)}</td>
                </tr>
              ))}
              {!s.kalemler.length && <tr><td className={`${kenar} text-center text-zinc-500`} colSpan={6}>Kalem yok</td></tr>}
            </tbody>
          </table>
          <table className="mb-1 ml-auto w-1/2 border-collapse">
            <tbody>
              {t.garanti > 0 && <tr><td className={`${kenar} bg-zinc-50 font-semibold`}>GARANTİ KAPSAMINDA</td><td className={`${kenar} text-right`}>{tl(t.garanti)}</td></tr>}
              <tr><td className={`${kenar} bg-zinc-200 font-bold`}>MÜŞTERİYE ÜCRET (KDV DAHİL)</td><td className={`${kenar} text-right text-[13px] font-bold`}>{tl(t.ucretli)}</td></tr>
            </tbody>
          </table>
          {t.ucretli > 0 && <p className="mb-2 text-right text-[10px] italic">{tutarYazi(t.ucretli)}</p>}
          {s.sonrakiBakimTarihi && <p className="mb-2"><b>Sonraki bakım:</b> {tarih(s.sonrakiBakimTarihi)}{s.sonrakiBakimSayac ? ` veya ${s.sonrakiBakimSayac.toLocaleString("tr-TR")} ${s.sayacBirim}` : ""}</p>}
        </>
      )}

      <p className="mb-4 whitespace-pre-line text-[10px] italic">{imza?.metin ?? ayar.sorumluluk}</p>

      <table className="w-full table-fixed border-collapse">
        <tbody>
          <tr>
            <th className={`${kenar} bg-zinc-200`}>SERVİS YETKİLİSİ</th>
            <th className={`${kenar} bg-zinc-200`}>{teslim ? "TESLİM ALAN (MÜŞTERİ)" : "TESLİM EDEN (MÜŞTERİ)"}</th>
          </tr>
          <tr>
            <td className={`${kenar} h-20 text-center align-bottom`}>{teslim ? (s.teknisyen?.adSoyad ?? s.kabulEden) : s.kabulEden}</td>
            <td className={`${kenar} h-20 text-center align-bottom`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {imza && <img src={`/servis/imza/${imza.id}`} alt="Müşterinin imzası" className="mx-auto h-16 object-contain" />}
              {imza ? <>{imza.adSoyad}<span className="block text-[9px] text-zinc-600">{tarihSaat(imza.zaman)} tarihinde ekranda imzalandı</span></> : teslim ? (s.teslimAlan ?? s.cari.unvan) : s.cari.unvan}
            </td>
          </tr>
        </tbody>
      </table>
      {sonra.length > 0 && <p className="mt-1 text-[10px]">İmzadan sonra düzeltilen bilgiler: {sonra.join(", ")}.</p>}
    </main>
  );
}

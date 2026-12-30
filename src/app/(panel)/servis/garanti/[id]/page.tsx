import Link from "next/link";
import { notFound } from "next/navigation";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { Etiket, Kart, SayfaBaslik } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { bugunTr } from "@/lib/dogrulama/teklif";
import { kayitIzi } from "@/lib/duzeltme";
import { cariyeYazilan, GARANTI_TALEP_DURUM, talepIslemleri } from "@/lib/garantiHesap";
import { yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { kdvOranlari } from "@/lib/vergi";
import { sonucGeriAl, talepIptal } from "../eylem";
import { SonucFormu, TalepFormu } from "../Formlar";

export const metadata = { title: "Garanti talebi" };

const yazi = (n: unknown) => Number(n).toFixed(2).replace(".", ",");

export default async function GarantiTalebi({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("servis.garanti");
  const id = Number((await params).id);
  const kayit = Number.isInteger(id) && id > 0 && id < 2 ** 31 ? await db.garantiTalebi.findUnique({ where: { id }, include: { cari: { select: { id: true, unvan: true, telefon: true } }, servis: { select: { id: true, belgeNo: true, servisNo: true, marka: true, model: true, cihaz: true, seriNo: true } }, cariHareketler: { select: { borc: true, alacak: true } } } }) : null;
  if (!kayit) notFound();
  const { cari, servis: s, cariHareketler, ...t } = kayit;
  const izin = talepIslemleri(t), d = GARANTI_TALEP_DURUM[t.durum], cariye = cariyeYazilan(cariHareketler);
  const oranlar = [...(await kdvOranlari(db)).map(Number)].sort((a, b) => b - a);
  const bilgi: [string, React.ReactNode][] = [
    ["Servis kaydı", <Link key="s" href={`/servis/${s.id}`} className="text-blue-700 hover:underline">{belgeNoGoster(s.belgeNo, s.servisNo)}</Link>],
    ["Araç / cihaz", [[s.marka, s.model].filter(Boolean).join(" ") || s.cihaz, s.seriNo].filter(Boolean).join(" · ")],
    ...(cari ? [["Firma", yetkiVar(k, "cari.gor") ? <Link key="c" href={`/musteriler/${cari.id}`} className="text-blue-700 hover:underline">{cari.unvan}</Link> : cari.unvan], ["Talep no", t.talepNo ?? "-"], ["İstenen", tl(t.tutar)]] as [string, React.ReactNode][] : []),
    [t.durum === "EDILMEYECEK" ? "Karar tarihi" : "Talep tarihi", tarih(t.tarih)],
    ...(t.sonucTarihi ? [["Yanıt tarihi", tarih(t.sonucTarihi)]] as [string, React.ReactNode][] : []),
    ...(t.kabulTutar ? [["Kabul edilen", `${tl(t.kabulTutar)}${Number(t.kabulTutar) ? ` (KDV ${yuzde(t.kdvOrani)})` : ""}`], ["Cari hesap", cariye ? `${tl(cariye)} alacağımız yazıldı` : "Yazılmadı"], ["Fatura / dekont no", t.belgeNo ?? "-"]] as [string, React.ReactNode][] : []),
    ...(t.not ? [[t.durum === "EDILMEYECEK" ? "Neden" : "Not", t.not]] as [string, React.ReactNode][] : []),
    ...(t.sonucNotu ? [["Yanıt notu", t.sonucNotu]] as [string, React.ReactNode][] : []),
    ...(t.iptalZamani ? [["İptal", `${t.iptalEden}: ${t.iptalNedeni}`]] as [string, React.ReactNode][] : []),
  ];
  return (
    <>
      <SayfaBaslik
        baslik="Garanti talebi"
        aciklama={cari?.unvan}
        sag={<div className="flex items-center gap-4">
          <Etiket renk={t.iptalZamani ? "kirmizi" : d.renk}>{t.iptalZamani ? "İptal" : d.ad}</Etiket>
          {izin.geriAl && <NedenPenceresi dugme="Yanıtı geri al" baslik="Yanıtı geri al" aciklama="Talep yeniden yanıt bekler. Firmanın hesabına yazılan bedel varsa ters kayıtla kapatılır." eylem={sonucGeriAl.bind(null, id)} bitti="Yanıt geri alındı." />}
          {izin.iptal && <NedenPenceresi dugme="İptal et" baslik="Garanti kaydını iptal et" aciklama="Kayıt silinmez, iptal işaretlenir. Servis kaydı yeniden talep açılacaklara düşer." eylem={talepIptal.bind(null, id)} bitti="Garanti kaydı iptal edildi." />}
        </div>}
      />
      <Kart className="mb-4"><dl className="grid grid-cols-[10rem_1fr] gap-y-1 text-sm">{bilgi.map(([ad, x]) => <div key={ad} className="contents"><dt className="text-zinc-500">{ad}</dt><dd className="whitespace-pre-line">{x}</dd></div>)}</dl></Kart>
      <SonucFormu acik={izin.sonuc} id={id} tutar={yazi(t.tutar)} bugun={bugunTr()} kdvOranlari={[...new Set([...oranlar, 0])].map((o) => ({ deger: String(o), ad: o ? yuzde(o) : "KDV yok" }))} />
      {izin.duzelt && <details className="mb-4 rounded-lg border border-zinc-200 bg-white p-4"><summary className="cursor-pointer text-sm font-medium">Talep bilgilerini düzelt</summary><div className="mt-3"><TalepFormu servisId={s.id} id={id} iz={kayitIzi(t)} bugun={bugunTr()} v={{ cari, talepNo: t.talepNo ?? "", tarih: t.tarih.toISOString().slice(0, 10), tutar: yazi(t.tutar), not: t.not ?? "" }} /></div></details>}
      <KayitGecmisi tablo="GarantiTalebi" id={id} degerler />
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { CariBagi } from "@/components/CariBagi";
import { AcilirPencere } from "@/components/Pencere";
import { Etiket, SayfaBaslik } from "@/components/ui";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, tarihSaat, telefonGoster } from "@/lib/bicim";
import { db } from "@/lib/db";
import { kayitIzi } from "@/lib/duzeltme";
import { GOREV_ICERIK, gorevKisisi } from "@/lib/gorev";
import { GOREV_DURUM, GOREV_RENK, gorevDurumu, gorevIzni } from "@/lib/gorevHesap";
import { yetkiIste } from "@/lib/oturum";
import { trKunye } from "@/lib/panoHesap";
import { yetkiVar } from "@/lib/yetki";
import { BitirFormu, GorevAc, GorevFormu, GorevIptal } from "../Formlar";
import { gorevKisileri, numara } from "../veri";

export const metadata = { title: "Görev" };

export default async function GorevSayfasi({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste(), id = numara((await params).id);
  const g = await db.gorev.findUnique({ where: { id }, include: GOREV_ICERIK });
  const izin = g && gorevIzni(g, gorevKisisi(k));
  if (!g || !izin?.gorur) notFound();
  const durum = gorevDurumu(g, trKunye(new Date())), acik = !g.bitis && !g.iptalZamani;
  const { kisi: _k, veren: _v, cari: _c, servis: _s, ...kayit } = g;
  const servisAd = g.servis && `Servis ${belgeNoGoster(g.servis.belgeNo, g.servis.servisNo)}`;
  const satir = (ad: string, deger: React.ReactNode) => <><dt className="text-zinc-500">{ad}</dt><dd className="break-words">{deger}</dd></>;
  return (
    <>
      <SayfaBaslik baslik={g.konu} sag={<Etiket renk={GOREV_RENK[durum]}>{GOREV_DURUM[durum]}</Etiket>} />
      {g.aciklama && <p className="mb-3 whitespace-pre-line rounded-md bg-zinc-50 px-3 py-2 text-sm">{g.aciklama}</p>}
      <dl className="mb-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
        {satir("Kime", g.kisi.adSoyad)}
        {satir("Veren", `${g.veren.adSoyad}, ${tarihSaat(g.olusturma)}`)}
        {g.sonGun && satir("Son gün", <span className={durum === "GECIKEN" ? "font-medium text-red-700" : ""}>{tarih(g.sonGun)}</span>)}
        {g.cari && satir("Müşteri", <><CariBagi id={g.cari.id} unvan={g.cari.unvan} />{g.cari.telefon && ` · ${telefonGoster(g.cari.telefon)}`}</>)}
        {g.servis && satir("Kayıt", yetkiVar(k, "servis.islem") ? <Link href={`/servis/${g.servis.id}`} className="text-blue-700 hover:underline">{servisAd}</Link> : servisAd)}
        {g.bitis && satir("Yapıldı", `${g.bitiren}, ${tarihSaat(g.bitis)}${g.sonuc ? `: ${g.sonuc}` : ""}`)}
        {g.iptalZamani && satir("İptal", `${g.iptalEden}, ${tarihSaat(g.iptalZamani)}: ${g.iptalNedeni}`)}
      </dl>
      {acik ? <BitirFormu id={g.id} /> : (g.bitis || izin.yonetir) && <GorevAc id={g.id} />}
      {acik && izin.yonetir && (
        <div className="mt-3 flex gap-4 border-t border-zinc-200 pt-3">
          <AcilirPencere tur="yazi" dugme="Düzelt" dugmeSinif="text-xs text-blue-700 hover:underline" baslik="Görevi düzelt">
            <GorevFormu g={{ id: g.id, iz: kayitIzi(kayit), konu: g.konu, aciklama: g.aciklama, sonGun: g.sonGun?.toISOString().slice(0, 10) ?? "", kisiId: g.kisiId }} benim={k.id} kisiler={await gorevKisileri(k, g.kisiId)} cari={g.cari} cariSecer={yetkiVar(k, "cari.gor")} servis={g.servis && { id: g.servis.id, ad: servisAd! }} />
          </AcilirPencere>
          <GorevIptal id={g.id} />
        </div>
      )}
    </>
  );
}

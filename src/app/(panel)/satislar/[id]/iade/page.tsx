import { notFound, redirect } from "next/navigation";
import { CariOzet } from "@/components/CariOzet";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { kendiDisi } from "@/lib/yetki";
import { ETKIN_MAHSUP, mahsupToplami } from "@/lib/satis/mahsup";
import { alinanOdemeler, kalemKesintisi, satisKalani } from "@/lib/satis/iade";
import { iadeKaydet } from "./eylem";
import { IadeFormu } from "./IadeFormu";
import { odemeHesapSecenekleri } from "@/lib/finans";
import { depoSecimi } from "@/lib/depo";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";

export default async function IadeAl({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("satis.iade");
  const id = Number((await params).id);
  const s = Number.isInteger(id)
    ? await db.satis.findUnique({
        where: { id },
        include: { cari: true, kalemler: { orderBy: { id: "asc" }, include: { iadeler: { where: { iade: { iptalZamani: null } } }, arac: true, vergiler: true, urun: { select: { tur: true } } } }, iadeler: { where: { iptalZamani: null }, include: { geriOdemeler: true } }, tahsilatlar: true, mahsuplar: ETKIN_MAHSUP },
      })
    : null;
  if (!s || (kendiDisi(k, s.saticiId))) notFound();
  if (!(s.durum === "FATURALANDI" || (s.durum === "KAYITLI" && s.tur !== "ARAC"))) redirect(`/satislar/${id}`);
  const { eldeki, bekleyen, toplam: tahsil } = alinanOdemeler(s.tahsilatlar, mahsupToplami(s.mahsuplar));
  const geri = s.iadeler.reduce((a, i) => a + i.geriOdemeler.reduce((b, g) => b + Number(g.tutar), 0), 0);
  const iade = s.iadeler.reduce((a, i) => a + Number(i.tutar), 0);
  // iade edilen mal, satıldığı depo seçili gelir
  const cikis = k.cokluDepo ? await db.stokHareketi.findFirst({ where: { OR: [{ satisId: s.id, tur: "SATIS" }, { tur: "SERVIS", servis: { satisId: s.id } }] }, select: { depoId: true } }) : null;
  const depolar = await depoSecimi({ depoId: cikis?.depoId ?? k.depoId });
  return (
    <>
      <SayfaBaslik baslik={`Satış ${belgeNoGoster(s.belgeNo, s.formNo)} · iade`} aciklama={`${s.cari.unvan} · kayıt silinmez; iade cariye alacak, geri ödeme borç olarak yazılır.`} />
      <div className="grid items-start gap-4 lg:grid-cols-[22rem_1fr]">
      <CariOzet cariId={s.cariId} satisId={s.id} />
      <IadeFormu depolar={depolar} hesaplar={await odemeHesapSecenekleri()}
        eylem={iadeKaydet.bind(null, s.id)}
        alinan={Math.round((eldeki - geri) * 100) / 100}
        bekleyen={bekleyen}
        acik={satisKalani({ genelToplam: Number(s.genelToplam), iade, tahsil, geriOdeme: geri, kesinti: Number(s.kesintiToplam), iadeKesinti: s.iadeler.reduce((a, i) => a + Number(i.kesintiToplam), 0) })}
        tescilli={s.kalemler.some((x) => x.arac && (x.arac.tescilDurum !== "TESCILSIZ" || x.arac.plaka))}
        kalemler={s.kalemler.map((x) => {
          const miktar = Number(x.miktar);
          return {
            id: x.id,
            aciklama: x.arac ? `${x.aciklama} · ${x.arac.sase}` : x.aciklama,
            arac: !!x.aracId,
            stoklu: !!x.urunId && x.urun?.tur !== "HIZMET",
            miktar,
            kalan: Math.round((miktar - x.iadeler.reduce((a, i) => a + Number(i.miktar), 0)) * 1000) / 1000,
            birim: Number(x.tutar) / miktar,
            kesinti: kalemKesintisi(x.vergiler),
          };
        })}
      />
      </div>
    </>
  );
}

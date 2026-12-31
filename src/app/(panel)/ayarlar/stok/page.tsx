import { db } from "@/lib/db";
import { Etiket, Kart, Secim } from "@/components/ui";
import { KOR_SAYIM } from "@/lib/malKabul";
import { kabulAyarKaydet } from "../../stok/kabul/eylem";
import { SilButonu } from "@/components/SilButonu";
import { IC_BARKOD_ONEKLERI, icBarkod } from "@/lib/barkod";
import { barkodOneki, etiketSablonlari } from "@/lib/etiket";
import { sayfadaki } from "@/lib/etiketHesap";
import Link from "next/link";
import { AyarFormu } from "../Formlar";
import { TanimKarti } from "../ortak";
import { barkodOnekKaydet } from "./etiket/eylem";
import { DepoKarti } from "./DepoKarti";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Ayarlar · Stok" };

export default async function StokAyarlari() {
  await yetkiIste("ayarlar");
  const [gruplar, markalar, kor, sablonlar, onek] = await Promise.all([
    db.urunGrubu.findMany({ orderBy: { ad: "asc" }, include: { _count: { select: { urunler: true } } } }),
    db.urunMarkasi.findMany({ orderBy: { ad: "asc" }, include: { _count: { select: { urunler: true } } } }),
    db.ayar.findUnique({ where: { anahtar: KOR_SAYIM } }),
    etiketSablonlari(),
    barkodOneki(),
  ]);
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Parça, aksesuar ve hizmet kartlarında seçilen tanımlar. Ad değişikliği bağlı bütün ürünlerde görünür; pasif kayıt yeni kartlarda çıkmaz.</p>
      <div className="grid gap-4 lg:grid-cols-2">
        <TanimKarti tur="urunGrubu" baslik="Ürün grupları" ipucu="Yeni grup (ör. FİLTRE)" liste={gruplar} />
        <TanimKarti tur="urunMarkasi" baslik="Ürün markaları" ipucu="Yeni marka (ör. MOTUL)" liste={markalar} />
        <Kart baslik="Mal kabul">
          <AyarFormu key={kor?.deger ?? ""} eylem={kabulAyarKaydet} buton="Kaydet">
            <label className="flex flex-1 items-start gap-2 text-sm"><input type="checkbox" name="korSayim" defaultChecked={kor?.deger === "1"} className="mt-1" /><span>Kör sayım: alış fiyatı görme yetkisi olmayan personel (varsayılan: depo) belgede yazan miktarı sayım bitene kadar görmez, gerçekten saymış olur</span></label>
          </AyarFormu>
        </Kart>
        <DepoKarti />
        <Kart baslik="Etiket şablonları" sag={<Link href="/ayarlar/stok/etiket/yeni" className="text-sm font-medium hover:underline">Yeni şablon</Link>}>
          <ul className="divide-y divide-zinc-100 text-sm">
            {sablonlar.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                <span><Link href={`/ayarlar/stok/etiket/${s.id}`} className="font-medium hover:underline">{s.ad}</Link> <span className="text-xs text-zinc-500">{s.kagit === "RULO" ? "rulo" : `yapraklı, sayfada ${sayfadaki(s)}`}{s.qr ? ", QR" : ""}</span> {s.varsayilan && <Etiket renk="yesil">Ürün varsayılanı</Etiket>} {s.aracVarsayilan && <Etiket renk="mavi">Araç varsayılanı</Etiket>}</span>
                <span className="flex items-center gap-3"><Link href={`/ayarlar/stok/etiket/${s.id}`} className="text-xs text-zinc-500 hover:text-zinc-900">Düzenle</Link><Link href={`/ayarlar/stok/etiket/yeni?kopya=${s.id}`} className="text-xs text-zinc-500 hover:text-zinc-900">Kopyala</Link><SilButonu kucuk tur="etiketSablonu" id={s.id} ad={s.ad} /></span>
              </li>
            ))}
            {!sablonlar.length && <li className="text-zinc-500">Şablon yok; etiket basmak için ekleyin.</li>}
          </ul>
        </Kart>
        <Kart baslik="Barkodu olmayan ürünler">
          <p className="mb-3 text-sm text-zinc-600">Ürün formundaki “Barkod oluştur” ve etiket ekranındaki “Barkod ver” düğmeleri iş yeri içi 13 haneli barkod üretir (ör. <span className="font-mono">{icBarkod(onek, 12)}</span>). Terazi barkodu kullanıyorsanız önekler çakışmasın diye değiştirin; verilmiş barkodlar değişmez.</p>
          <AyarFormu eylem={barkodOnekKaydet} buton="Kaydet"><Secim key={onek} name="onek" defaultValue={onek} className="!w-24" aria-label="Barkod öneki">{IC_BARKOD_ONEKLERI.map((x) => <option key={x}>{x}</option>)}</Secim></AyarFormu>
        </Kart>
      </div>
    </>
  );
}

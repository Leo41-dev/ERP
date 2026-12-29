import { SilButonu } from "@/components/SilButonu";
import { Etiket, Girdi, Kart } from "@/components/ui";
import { db } from "@/lib/db";
import { cokluDepoAcik } from "@/lib/depo";
import { AyarFormu } from "../Formlar";
import { DepoDugmesi } from "./DepoDugmesi";
import { cokluDepoKaydet, depoAktiflik, depoKaydet, depoVarsayilan } from "./depoEylem";

/** "Birden fazla depo" ayarı; açıkken depo tanımları da burada */
export async function DepoKarti() {
  const acik = await cokluDepoAcik();
  const depolar = acik ? await db.depo.findMany({ orderBy: [{ varsayilan: "desc" }, { aktif: "desc" }, { ad: "asc" }], include: { _count: { select: { stoklar: { where: { miktar: { not: 0 } } } } } } }) : [];
  return (
    <Kart baslik="Depolar">
      <AyarFormu key={String(acik)} eylem={cokluDepoKaydet} buton="Kaydet">
        <label className="flex flex-1 items-start gap-2 text-sm"><input type="checkbox" name="cokluDepo" defaultChecked={acik} className="mt-1" /><span>Birden fazla depo kullanılıyor: ürün miktarı depo depo tutulur; satış, servis, mal kabul, iade ve sayımda depo sorulur, depolar arası transfer yapılır. Kapalıyken bütün stok tek depodadır ve depo hiçbir ekranda görünmez</span></label>
      </AyarFormu>
      {acik && (
        <div className="mt-4 border-t border-zinc-100 pt-4">
          <ul className="mb-4 space-y-3">
            {depolar.map((d) => (
              <li key={d.id} className={d.aktif ? "" : "opacity-60"}>
                <AyarFormu key={`${d.ad}|${d.adres}`} eylem={depoKaydet.bind(null, d.id)} buton="Kaydet">
                  <Girdi name="ad" defaultValue={d.ad} required className="!w-44" aria-label="Depo adı" />
                  <Girdi name="adres" defaultValue={d.adres ?? ""} placeholder="Adres (isteğe bağlı)" className="!w-auto min-w-40 flex-1" aria-label="Adres" />
                </AyarFormu>
                <div className="mt-1 flex flex-wrap items-start gap-x-4 gap-y-1 text-xs text-zinc-500">
                  <span>{d._count.stoklar} ürün</span>
                  {d.varsayilan && <Etiket renk="yesil">Varsayılan</Etiket>}
                  {!d.aktif && <Etiket>Pasif</Etiket>}
                  {!d.varsayilan && d.aktif && <DepoDugmesi eylem={depoVarsayilan.bind(null, d.id)}>Varsayılan yap</DepoDugmesi>}
                  {!d.varsayilan && <DepoDugmesi eylem={depoAktiflik.bind(null, d.id)}>{d.aktif ? "Pasif yap" : "Aktif yap"}</DepoDugmesi>}
                  {!d.varsayilan && d.id !== 1 && <SilButonu kucuk tur="depo" id={d.id} ad={d.ad} />}
                </div>
              </li>
            ))}
          </ul>
          <AyarFormu eylem={depoKaydet.bind(null, null)} buton="Depo ekle">
            <Girdi name="ad" placeholder="Yeni depo (ör. Servis deposu)" required className="!w-56" aria-label="Yeni depo adı" />
            <Girdi name="adres" placeholder="Adres (isteğe bağlı)" className="!w-auto min-w-40 flex-1" aria-label="Yeni depo adresi" />
          </AyarFormu>
          <p className="mt-3 text-xs text-zinc-500">Depo seçilmeden giren mal (Excel&apos;den açılış stoğu) varsayılan depoya yazılır. Kişinin formlarda seçili gelecek deposu Kullanıcılar ekranından verilir. Araçların yeri ayrıdır, Araçlar ayarındaki konumlarla izlenir.</p>
        </div>
      )}
    </Kart>
  );
}

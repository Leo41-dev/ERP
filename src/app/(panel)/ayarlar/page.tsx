import { SilButonu } from "@/components/SilButonu";
import { Alan, Buton, Girdi, Kart, MetinAlani } from "@/components/ui";
import { db } from "@/lib/db";
import { markaRengi } from "@/lib/gorunum";
import { kurulumAtlanan } from "@/lib/kurulum";
import { firmaKaydet, kurulumAtla, logoKaydet, renkKaydet } from "./eylem";
import { AyarFormu } from "./Formlar";
import { LogoFormu } from "./LogoFormu";
import { RenkFormu } from "./RenkFormu";
import { BelgeAyarKarti } from "./ortak";
import { yetkiIste } from "@/lib/oturum";

export const metadata = { title: "Ayarlar · Genel" };

export default async function GenelAyarlar() {
  await yetkiIste("ayarlar");
  const [firmalar, atlanan, renk] = await Promise.all([db.firma.findMany({ orderBy: { id: "asc" }, include: { logo: { select: { id: true } } } }), kurulumAtlanan(), markaRengi()]);
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Firma bilgileri ve bütün belgelerde ortak olan alanlar. Kullanılmayan tanım silinebilir; işlem görmüş olan silinmez, pasif yapılır ki eski kayıtlar bozulmasın.</p>
      <div className="esit grid gap-4 lg:grid-cols-2">
        <Kart baslik="Firma bilgileri">
          {[...firmalar, null].map((f) => (
            <div key={f?.id ?? "yeni"} className="mb-4 last:mb-0">
              {!f && firmalar.length > 0 && <p className="mb-2 text-xs font-medium text-zinc-500">Yeni firma (ör. hizmet satışı yapan firma)</p>}
              <AyarFormu eylem={firmaKaydet} buton={f ? "Kaydet" : "Firma ekle"} className="grid gap-2 md:grid-cols-2">
                {f && <input type="hidden" name="id" value={f.id} />}
                <Alan etiket="Unvan" className="md:col-span-2"><Girdi name="unvan" defaultValue={f?.unvan} required /></Alan>
                <Alan etiket="VKN / TCKN"><Girdi name="vkn" defaultValue={f?.vkn} inputMode="numeric" required /></Alan>
                <Alan etiket="Vergi dairesi"><Girdi name="vergiDairesi" defaultValue={f?.vergiDairesi ?? ""} /></Alan>
                <Alan etiket="Telefon"><Girdi name="telefon" defaultValue={f?.telefon ?? ""} placeholder="0212 ..." /></Alan>
                <Alan etiket="E-posta"><Girdi name="eposta" type="email" defaultValue={f?.eposta ?? ""} /></Alan>
                <Alan etiket="Adres" className="md:col-span-2"><MetinAlani name="adres" rows={2} defaultValue={f?.adres ?? ""} /></Alan>
                <label className="flex items-center gap-2 text-sm md:col-span-2">
                  <input type="checkbox" name="varsayilan" defaultChecked={f ? f.varsayilan : firmalar.length === 0} /> Satış formunda varsayılan firma
                </label>
              </AyarFormu>
              {f && <LogoFormu key={f.logo?.id ?? 0} eylem={logoKaydet.bind(null, f.id)} logoId={f.logo?.id ?? null} unvan={f.unvan} />}
              {f && <div className="mt-1 text-right"><SilButonu kucuk yazi="Firmayı sil" tur="firma" id={f.id} ad={f.unvan} /></div>}
            </div>
          ))}
        </Kart>
        <div className="space-y-4">
          <Kart baslik="Görünüm"><RenkFormu eylem={renkKaydet} kayitli={renk} /></Kart>
          <BelgeAyarKarti baslik="Belgelerde ortak" anahtarlar={["belge.baslik"]} />
          {atlanan.size > 0 && (
            <Kart baslik="İlk kurulum adımları">
              <p className="mb-3 text-sm text-zinc-600">Ana ekranda kapattığınız adımlar var.</p>
              <form action={kurulumAtla.bind(null, null)}><Buton tur="ikincil">Ana ekranda yeniden göster</Buton></form>
            </Kart>
          )}
        </div>
      </div>
    </>
  );
}

import type { ReactNode } from "react";
import { Alan, Etiket, Girdi, Hucre, Kart, MetinAlani, Secim, Tablo } from "@/components/ui";
import { tarih } from "@/lib/bicim";
import { db } from "@/lib/db";
import { denemeMi } from "@/lib/deneme";
import { lisansDurumu } from "@/lib/lisans";
import { DENEME_GUN, EK_SURE_GUN, gunEkle, gunMetni, type LisansDurum } from "@/lib/lisans/hesap";
import { ozelAnahtar } from "@/lib/lisans/imza";
import { yetkiIste } from "@/lib/oturum";
import { AyarFormu } from "../Formlar";
import { lisansGir, lisansVer } from "./eylem";
import { Kopyala } from "./Kopyala";
import { KurtarmaYaniti } from "./KurtarmaYaniti";

export const metadata = { title: "Ayarlar · Lisans" };

const gun = (s: string) => s.split("-").reverse().join(".");

function ozet(d: LisansDurum): { ad: string; renk: "yesil" | "sari" | "kirmizi" | "gri"; metin: ReactNode } {
  if (d.tur === "KAPALI") return { ad: "Devrede değil", renk: "gri", metin: "Bu kurulumda lisans aranmıyor; program kısıtsız çalışır." };
  if (d.tur === "MUAF") return { ad: "Süresiz", renk: "yesil", metin: "Bu kurulum lisans sisteminden önce kullanılmaya başlandı. Lisans gerekmez, hiçbir zaman kısıtlanmaz." };
  if (!d.yazma) return { ad: "Yalnız görüntüleme", renk: "kirmizi", metin: "Yeni kayıt ve değişiklik yapılamaz. Bütün kayıtlar görülebilir, yazdırılabilir, dışa aktarılabilir, yedek alınabilir. Geçerli anahtar girilince program kaldığı yerden devam eder." };
  if (d.tur === "SURESIZ") return { ad: "Süresiz", renk: "yesil", metin: "Lisansın bitiş tarihi yok." };
  if (d.tur === "DENEME") return { ad: "Deneme sürümü", renk: "sari", metin: `Son gün ${gun(d.bitis!)}. ${DENEME_GUN} günlük denemede bütün özellikler açıktır; girdiğiniz kayıtlar lisans alınca aynen kalır.` };
  return d.kalan! < 0
    ? { ad: "Süresi bitti", renk: "kirmizi", metin: `Lisans ${gun(d.bitis!)} tarihinde bitti. Program ${gun(gunEkle(d.bitis!, EK_SURE_GUN))} gününün sonuna kadar kısıtsız çalışır.` }
    : { ad: "Geçerli", renk: "yesil", metin: `Son gün ${gun(d.bitis!)} (${d.kalan} gün kaldı).` };
}

export default async function LisansAyarlari() {
  const k = await yetkiIste("ayarlar");
  const d = await lisansDurumu();
  const o = ozet(d);
  const satici = k.rol === "YONETICI" && !denemeMi() && !!ozelAnahtar();
  const verilen = satici ? await db.verilenLisans.findMany({ orderBy: { id: "desc" } }) : [];
  const bugun = gunMetni(new Date());
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Kart baslik="Bu kurulumun lisansı" sag={<Etiket renk={o.renk}>{o.ad}</Etiket>}>
        <p className="text-sm text-zinc-700">{o.metin}</p>
        {d.sorun && <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{d.sorun === "GECERSIZ" ? "Kayıtlı lisans anahtarı bu sürümde doğrulanamıyor; satıcınızdan yenisini isteyin." : `Kayıtlı lisans ${d.lisans!.unvan} (${d.lisans!.vkn}) için verilmiş; Ayarlar → Genel'de bu vergi numaralı firma yok.`}</p>}
        {d.lisans && (
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-zinc-500">Lisans no</dt><dd>{d.lisans.no}</dd>
            <dt className="text-zinc-500">Firma</dt><dd>{d.lisans.unvan} ({d.lisans.vkn})</dd>
            <dt className="text-zinc-500">Veriliş</dt><dd>{gun(d.lisans.verilis)}</dd>
          </dl>
        )}
      </Kart>
      {d.tur !== "KAPALI" && (
        <Kart baslik="Lisans anahtarı gir">
          <AyarFormu eylem={lisansGir} buton="Kaydet" className="grid justify-items-start gap-3">
            <Alan etiket="Satıcınızın gönderdiği anahtar" className="w-full"><MetinAlani name="anahtar" rows={4} required spellCheck={false} autoComplete="off" placeholder="ERPL1..." className="break-all font-mono text-xs" /></Alan>
          </AyarFormu>
          <p className="mt-3 text-xs text-zinc-500">İnternet gerekmez. Anahtar firmanın vergi numarasına bağlıdır; bilgisayar değişince yedekle birlikte taşınır.</p>
        </Kart>
      )}
      {satici && (
        <Kart baslik="Müşteriye lisans ver" className="lg:col-span-2" sag={<span className="text-xs text-zinc-500">Yalnız imza anahtarının durduğu bu bilgisayarda görünür</span>}>
          <AyarFormu eylem={lisansVer} buton="Lisans oluştur" className="flex flex-wrap items-end gap-3">
            <Alan etiket="Müşterinin unvanı" className="min-w-64 flex-1"><Girdi name="unvan" required maxLength={200} /></Alan>
            <Alan etiket="VKN / TCKN"><Girdi name="vkn" required inputMode="numeric" /></Alan>
            <Alan etiket="Tür"><Secim name="tur" defaultValue="SURELI"><option value="SURELI">Süreli (yıllık)</option><option value="SURESIZ">Süresiz (tek sefer)</option></Secim></Alan>
            <Alan etiket="Son gün (sürelide)"><Girdi name="bitis" type="date" min={gunEkle(bugun, 1)} defaultValue={gunEkle(bugun, 365)} /></Alan>
          </AyarFormu>
          <div className="mt-4">
            <Tablo basliklar={["Lisans no", "Firma", "VKN / TCKN", "Veriliş", "Son gün", "Anahtar"]} bos={!verilen.length}>
              {verilen.map((v) => (
                <tr key={v.id} className="align-top">
                  <Hucre>{v.no}</Hucre>
                  <Hucre className="max-w-64 truncate" baslik={v.unvan}>{v.unvan}</Hucre>
                  <Hucre>{v.vkn}</Hucre>
                  <Hucre>{tarih(v.olusturma)}</Hucre>
                  <Hucre>{v.bitis ? gun(v.bitis.toISOString().slice(0, 10)) : "Süresiz"}</Hucre>
                  <Hucre><Kopyala metin={v.anahtar} /></Hucre>
                </tr>
              ))}
            </Tablo>
          </div>
        </Kart>
      )}
      {satici && (
        <Kart baslik="Kurtarma kodunu unutan müşteriye yanıt ver" className="lg:col-span-2" sag={<span className="text-xs text-zinc-500">Yalnız bu bilgisayarda görünür</span>}>
          <KurtarmaYaniti />
        </Kart>
      )}
    </div>
  );
}

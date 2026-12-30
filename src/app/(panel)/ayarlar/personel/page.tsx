import { Alan, Buton, Etiket, Kart, Secim } from "@/components/ui";
import { db } from "@/lib/db";
import { personelAcik } from "@/lib/modulAyar";
import { yetkiIste } from "@/lib/oturum";
import { maasKategorisi } from "@/lib/personel";
import { AyarFormu } from "../Formlar";
import { BelgeAyarKarti } from "../ortak";
import { maasKategorisiKaydet, personelBolumuAc } from "./eylem";

export const metadata = { title: "Ayarlar · Personel" };

export default async function PersonelAyarlari() {
  await yetkiIste("ayarlar");
  const [acik, kategoriler, secili] = await Promise.all([personelAcik(), db.finansKategori.findMany({ where: { tur: "GIDER", aktif: true }, orderBy: { ad: "asc" }, select: { id: true, ad: true } }), maasKategorisi()]);
  if (secili && !kategoriler.some((x) => x.id === secili.id)) kategoriler.push(secili);
  return (
    <div className="esit grid gap-4 lg:grid-cols-2">
      <Kart baslik="Personel bölümü" sag={<Etiket renk={acik ? "yesil" : "gri"}>{acik ? "Açık" : "Kapalı"}</Etiket>}>
        <div className="space-y-3 text-sm text-zinc-700">
          <p>Personel kartları, izinler, net maaş, avans ve ödemeler burada tutulur. Ödemeler Kasa ve Banka&apos;ya işlenir, maaş gelir gider özetine bir kez yazılır.</p>
          <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">Bu bölüm bordro hazırlamaz; vergi ve SGK hesabı yapmaz, bildirge vermez. Bu işler mali müşavirinizindir.</p>
          <p>Bölüm kapalıyken hiç kimse, yönetici de, personel ekranlarını görmez; girilen kayıtlar silinmez. Açıkken varsayılan olarak yalnız yönetici görür. Başkasına izin vermek için Ayarlar → Kullanıcılar&apos;da kişinin yetkilerini değiştirin.</p>
          <form action={personelBolumuAc.bind(null, !acik)}><Buton tur={acik ? "ikincil" : "ana"}>{acik ? "Bölümü kapat" : "Bölümü aç"}</Buton></form>
        </div>
      </Kart>
      <Kart baslik="Maaşın gider kategorisi">
        <p className="mb-3 text-sm text-zinc-700">Maaşlar gelir gider özetinde bu kategoride görünür. Bölüm açıkken bu kategoriyle Kasa ya da Banka&apos;dan elle masraf girilemez, böylece maaş iki kez sayılmaz.</p>
        <AyarFormu eylem={maasKategorisiKaydet} buton="Kaydet">
          <Alan etiket="Kategori"><Secim name="kategori" key={secili?.id ?? "yok"} defaultValue={String(secili?.id ?? "yok")} className="!w-64">{kategoriler.map((x) => <option key={x.id} value={x.id}>{x.ad}</option>)}<option value="yok">Ayrı satır (Maaş ve ücretler)</option></Secim></Alan>
        </AyarFormu>
      </Kart>
      <div className="flex flex-col [&>:first-child]:flex-1">
        <BelgeAyarKarti baslik="İzin kuralları" anahtarlar={["belge.personelIzinGunleri", "belge.personelHaftaTatili"]} />
        <p className="mt-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">İzin günlerini mali müşavirinize teyit ettirin. Program 18 yaş ve altı ile 50 yaş ve üstü için en az 20 gün sayar; kişiye özel daha fazla gün personel kartından yazılır.</p>
      </div>
      <BelgeAyarKarti baslik="Personel belgeleri" anahtarlar={["belge.personelIzinBaslik", "belge.personelOdemeNotu"]} />
    </div>
  );
}

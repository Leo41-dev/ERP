import Link from "next/link";
import { AcilirPencere } from "@/components/Pencere";
import { SilButonu } from "@/components/SilButonu";
import { Etiket, Girdi, Kart, Secim } from "@/components/ui";
import { ADIM_TUR_AD, IZIN_TUR_AD } from "@/lib/akisHesap";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { AktiflikButonu, AyarFormu } from "../Formlar";
import { BelgeAyarKarti } from "../ortak";
import { adimKaydet, akisAktiflik, asamaKaydet } from "./eylem";
import { MetinFormu } from "./MetinFormu";

export const metadata = { title: "Ayarlar · İş akışı ve izinler" };

export default async function AkisAyarlari() {
  await yetkiIste("ayarlar");
  const [asamalar, metinler] = await Promise.all([
    db.akisAsama.findMany({ orderBy: [{ sira: "asc" }, { id: "asc" }], include: { adimlar: { orderBy: [{ sira: "asc" }, { id: "asc" }] } } }),
    db.izinMetni.findMany({ orderBy: [{ sira: "asc" }, { id: "asc" }], include: { _count: { select: { kayitlar: true } } } }),
  ]);
  const alanlar = (x?: (typeof asamalar)[number]["adimlar"][number]) => {
    const tur = x ? (x.tur === "IZIN" ? `IZIN:${x.izinMetniId ?? ""}` : x.tur) : "ELLE";
    return (
      <>
        {x && <Girdi name="sira" type="number" min={1} defaultValue={x.sira} className="!w-16" aria-label="Sıra" />}
        <Girdi name="ad" defaultValue={x?.ad} placeholder={x ? undefined : "Yeni adım"} className={`!w-auto min-w-48 flex-1 ${x && !x.aktif ? "text-zinc-400 line-through" : ""}`} required aria-label="Adım" />
        <Secim key={tur} name="tur" defaultValue={tur} className="!w-60" aria-label="Nasıl tamamlanır">
          {Object.entries(ADIM_TUR_AD).filter(([a]) => a !== "IZIN").map(([a, b]) => <option key={a} value={a}>{b}</option>)}
          <optgroup label="Metin sunulup cevabı alınınca">{metinler.map((m) => <option key={m.id} value={`IZIN:${m.id}`}>{m.ad}</option>)}</optgroup>
        </Secim>
        <label className="flex items-center gap-1 py-2 text-xs text-zinc-600"><input type="checkbox" name="zorunlu" defaultChecked={x?.zorunlu} /> Zorunlu</label>
      </>
    );
  };
  return (
    <>
      <p className="mb-4 text-sm text-zinc-500">Satışçıların iş akışı panelindeki aşamalar, her aşamada yapılacaklar ve müşteriye okutulan metinler.</p>
      <div className="space-y-4">
        <Kart baslik="KVKK ve diğer izin metinleri" sag={<AcilirPencere dugme="Yeni metin" baslik="Yeni izin metni"><MetinFormu /></AcilirPencere>}>
          <p className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">Programla gelen metinler taslaktır, hukuki görüş değildir. Köşeli parantezli yerleri doldurup bir hukukçuya kontrol ettirin, sonra &quot;Hukukçu kontrolünden geçti&quot; kutusunu işaretleyin.</p>
          <ul className="divide-y divide-zinc-100 text-sm">
            {metinler.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-3 py-2">
                <span className={`min-w-0 flex-1 ${m.aktif ? "font-medium" : "text-zinc-400 line-through"}`}>{m.ad}</span>
                <span className="text-xs text-zinc-500">{IZIN_TUR_AD[m.tur]} · sürüm {m.surum} · {m._count.kayitlar} kayıt</span>
                <Etiket renk={m.hukukOnayi ? "yesil" : "sari"}>{m.hukukOnayi ? "Hukukçu kontrol etti" : "Taslak"}</Etiket>
                <AcilirPencere tur="yazi" dugme="Düzenle" dugmeSinif="text-xs text-zinc-600 hover:underline" baslik={m.ad}><MetinFormu m={{ id: m.id, ad: m.ad, tur: m.tur, metin: m.metin, beyan: m.beyan, imzaGerekli: m.imzaGerekli, hukukOnayi: m.hukukOnayi, sira: m.sira }} /></AcilirPencere>
                {m.aktif && <Link href={`/yazdir/izin/bos?metin=${m.id}`} target="_blank" className="text-xs text-zinc-600 hover:underline">Boş form</Link>}
                <AktiflikButonu aktif={m.aktif} eylem={akisAktiflik.bind(null, "izinMetni", m.id)} /><SilButonu kucuk tur="izinMetni" id={m.id} ad={m.ad} />
              </li>
            ))}
          </ul>
        </Kart>
        <Kart baslik="Aşamalar ve adımlar" sag={<span className="text-xs text-zinc-500">Zorunlu adım bitmeden sonraki aşamaya geçilemez</span>}>
          <div className="space-y-5">
            {asamalar.map((a) => (
              <section key={a.id} className={`rounded-md border border-zinc-200 p-3 ${a.aktif ? "" : "opacity-60"}`}>
                <div className="mb-3 flex items-start gap-3">
                  <div className="flex-1">
                    <AyarFormu eylem={asamaKaydet.bind(null, a.id)} buton="Kaydet">
                      <Girdi name="sira" type="number" min={1} defaultValue={a.sira} className="!w-16" aria-label="Aşama sırası" />
                      <Girdi name="ad" defaultValue={a.ad} className="!w-72 font-semibold" required aria-label="Aşama adı" />
                    </AyarFormu>
                  </div>
                  <div className="flex gap-3 pt-2"><AktiflikButonu aktif={a.aktif} eylem={akisAktiflik.bind(null, "akisAsama", a.id)} /><SilButonu kucuk tur="akisAsama" id={a.id} ad={a.ad} /></div>
                </div>
                <ul className="space-y-1.5 border-l-2 border-zinc-200 pl-3">
                  {a.adimlar.map((x) => (
                    <li key={x.id} className="flex items-start gap-3">
                      <div className="flex-1"><AyarFormu eylem={adimKaydet.bind(null, a.id, x.id)} buton="Kaydet">{alanlar(x)}</AyarFormu></div>
                      <div className="flex gap-3 pt-2"><AktiflikButonu aktif={x.aktif} eylem={akisAktiflik.bind(null, "akisAdimi", x.id)} /><SilButonu kucuk tur="akisAdimi" id={x.id} ad={x.ad} /></div>
                    </li>
                  ))}
                  <li><AyarFormu eylem={adimKaydet.bind(null, a.id, null)}>{alanlar()}</AyarFormu></li>
                </ul>
              </section>
            ))}
            <AyarFormu eylem={asamaKaydet.bind(null, null)} buton="Aşama ekle"><Girdi name="ad" placeholder="Yeni aşama" className="!w-72" required aria-label="Yeni aşama" /></AyarFormu>
          </div>
        </Kart>
        <BelgeAyarKarti baslik="Seçenekler" anahtarlar={["belge.akisKaynaklar", "belge.akisKayipNedenleri", "belge.akisHareketsizGun", "belge.akisOtomatik"]} />
        <BelgeAyarKarti baslik="Kişisel verilerin saklama süreleri" anahtarlar={["belge.kvkkMaliYil", "belge.kvkkServisYil", "belge.kvkkHareketsizYil"]} />
      </div>
    </>
  );
}

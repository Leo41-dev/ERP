import Link from "next/link";
import { BaglantiButon, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar } from "@/lib/bicim";
import { db } from "@/lib/db";
import { ACIK_TALEP, talepSatirlari } from "@/lib/musteriSiparis";
import { talepEksigi } from "@/lib/musteriSiparisHesap";
import { yetkiIste } from "@/lib/oturum";
import { siparisOnerileri, type SiparisOnerisi } from "@/lib/siparis";

export const metadata = { title: "Sipariş önerisi" };

export default async function Oneri() {
  await yetkiIste("stok.siparis");
  const [hepsi, talepler] = await Promise.all([siparisOnerileri(db), talepSatirlari(db, ACIK_TALEP)]);
  const kartsiz = talepler.filter((x) => !x.urunId && talepEksigi(x) > 0 && x.yolda === 0);
  const gruplar = new Map<number, SiparisOnerisi[]>();
  for (const x of hepsi.filter((y) => y.oneri > 0)) gruplar.set(x.tedarikciId ?? 0, [...(gruplar.get(x.tedarikciId ?? 0) ?? []), x]);
  const yolda = hepsi.filter((x) => x.oneri === 0);
  return (
    <>
      <SayfaBaslik
        baslik="Sipariş önerisi"
        aciklama="Stoğu kritik seviyeye inen ve müşterilerin beklediği ürünler, tedarikçisine göre. Müşteriye ayrılan ve beklenen miktar stoktan düşülür. Öneri; stoğu, yoldakiyle birlikte, kritik seviyenin iki katına ya da kritik seviye + 30 günlük tüketime (büyük olanına) tamamlar. Miktarları siparişte değiştirebilirsiniz."
      />
      {!gruplar.size && !kartsiz.length && <p className="rounded-lg border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">Şu an sipariş verilmesi gereken ürün yok. Öneri çıkması için ürün kartında kritik seviye yazılı olmalı ya da ürünü bekleyen müşteri siparişi olmalı.</p>}
      <div className="space-y-6">
        {[...gruplar].map(([id, l]) => (
          <section key={id}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{id ? l[0].tedarikci : "Tedarikçisi belli olmayanlar"} <span className="font-normal text-zinc-500">· {l.length} ürün</span></h2>
              <BaglantiButon href={`/stok/siparis/yeni?oneri=${id}`}>Sipariş hazırla</BaglantiButon>
            </div>
            <Oneriler l={l} />
          </section>
        ))}
        {kartsiz.length > 0 && (
          <section>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">Müşterinin istediği, stok kartı olmayanlar <span className="font-normal text-zinc-500">· {kartsiz.length} satır</span></h2>
              <BaglantiButon href="/stok/siparis/yeni?serbest=1">Sipariş hazırla</BaglantiButon>
            </div>
            <Tablo basliklar={["Ürün", "İstenen"]} sagaYasli={["İstenen"]}>
              {kartsiz.map((x) => <tr key={x.id}><Hucre className="max-w-96 truncate">{x.ad}</Hucre><Hucre className="text-right font-medium tabular-nums">{miktar(talepEksigi(x))} {x.birim}</Hucre></tr>)}
            </Tablo>
          </section>
        )}
        {yolda.length > 0 && (
          <section>
            <h2 className="mb-2 text-sm font-semibold">Siparişi verilmiş, bekleniyor <span className="font-normal text-zinc-500">· {yolda.length} ürün</span></h2>
            <Oneriler l={yolda} />
          </section>
        )}
      </div>
    </>
  );
}

function Oneriler({ l }: { l: SiparisOnerisi[] }) {
  const sayilar = ["Stokta", "Yolda", "Müşteri bekliyor", "Kritik seviye", "30 günde çıkan", "Önerilen"];
  return (
    <Tablo basliklar={["Kod", "Ürün", ...sayilar]} sagaYasli={sayilar}>
      {l.map((x) => (
        <tr key={x.urunId}>
          <Hucre className="w-32"><Link href={`/stok/${x.urunId}`} className="font-mono hover:underline">{x.kod}</Link></Hucre>
          <Hucre className="max-w-96 truncate">{x.ad}</Hucre>
          <Hucre className={`text-right tabular-nums ${x.miktar <= 0 ? "text-red-700" : ""}`}>{miktar(x.miktar)} {x.birim}{x.eski ? <span className="block text-xs text-zinc-500">{miktar(x.eski)} eski kodlu</span> : null}</Hucre>
          <Hucre className="text-right tabular-nums">{x.yolda ? miktar(x.yolda) : "-"}</Hucre>
          <Hucre className={`text-right tabular-nums ${x.musteri ? "font-medium text-amber-700" : ""}`}>{x.musteri ? miktar(x.musteri) : "-"}</Hucre>
          <Hucre className="text-right tabular-nums">{x.kritik === null ? "-" : miktar(x.kritik)}</Hucre>
          <Hucre className="text-right tabular-nums">{x.tuketim30 ? miktar(x.tuketim30) : "-"}</Hucre>
          <Hucre className="text-right font-medium tabular-nums">{x.oneri ? `${miktar(x.oneri)} ${x.birim}` : "-"}</Hucre>
        </tr>
      ))}
    </Tablo>
  );
}

import Link from "next/link";
import { BaglantiButon, Hucre, SayfaBaslik, Tablo } from "@/components/ui";
import { miktar } from "@/lib/bicim";
import { db } from "@/lib/db";
import { yetkiIste } from "@/lib/oturum";
import { siparisOnerileri, type SiparisOnerisi } from "@/lib/siparis";

export const metadata = { title: "Sipariş önerisi" };

export default async function Oneri() {
  await yetkiIste("stok.siparis");
  const hepsi = await siparisOnerileri(db);
  const gruplar = new Map<number, SiparisOnerisi[]>();
  for (const x of hepsi.filter((y) => y.oneri > 0)) gruplar.set(x.tedarikciId ?? 0, [...(gruplar.get(x.tedarikciId ?? 0) ?? []), x]);
  const yolda = hepsi.filter((x) => x.oneri === 0);
  return (
    <>
      <SayfaBaslik
        baslik="Sipariş önerisi"
        aciklama="Stoğu kritik seviyeye inen ürünler, tedarikçisine göre. Öneri; stoğu, yoldakiyle birlikte, kritik seviyenin iki katına ya da kritik seviye + 30 günlük tüketime (büyük olanına) tamamlar. Miktarları siparişte değiştirebilirsiniz."
      />
      {!gruplar.size && <p className="rounded-lg border border-zinc-200 bg-white p-6 text-center text-sm text-zinc-500">Şu an sipariş verilmesi gereken ürün yok. Öneri çıkması için ürün kartında kritik seviye yazılı olmalı.</p>}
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
  const sayilar = ["Stokta", "Yolda", "Kritik seviye", "30 günde çıkan", "Önerilen"];
  return (
    <Tablo basliklar={["Kod", "Ürün", ...sayilar]} sagaYasli={sayilar}>
      {l.map((x) => (
        <tr key={x.urunId}>
          <Hucre className="w-32"><Link href={`/stok/${x.urunId}`} className="font-mono hover:underline">{x.kod}</Link></Hucre>
          <Hucre className="max-w-96 truncate">{x.ad}</Hucre>
          <Hucre className={`text-right tabular-nums ${x.miktar <= 0 ? "text-red-700" : ""}`}>{miktar(x.miktar)} {x.birim}</Hucre>
          <Hucre className="text-right tabular-nums">{x.yolda ? miktar(x.yolda) : "-"}</Hucre>
          <Hucre className="text-right tabular-nums">{x.kritik === null ? "-" : miktar(x.kritik)}</Hucre>
          <Hucre className="text-right tabular-nums">{x.tuketim30 ? miktar(x.tuketim30) : "-"}</Hucre>
          <Hucre className="text-right font-medium tabular-nums">{x.oneri ? `${miktar(x.oneri)} ${x.birim}` : "-"}</Hucre>
        </tr>
      ))}
    </Tablo>
  );
}

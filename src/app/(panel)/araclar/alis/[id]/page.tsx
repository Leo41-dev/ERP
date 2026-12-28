import Link from "next/link";
import { notFound } from "next/navigation";
import { NedenPenceresi } from "@/components/NedenPenceresi";
import { KayitGecmisi } from "@/components/KayitGecmisi";
import { Etiket, Hucre, Kart, SayfaBaslik, Tablo } from "@/components/ui";
import { tarih, tarihSaat, tl, yuzde } from "@/lib/bicim";
import { db } from "@/lib/db";
import { maliyetGorur, yetkiIste } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";
import { aracAlisIptal } from "../eylem";

export default async function AracAlisDetay({ params }: { params: Promise<{ id: string }> }) {
  const k = await yetkiIste("arac.yonet");
  const maliyet = maliyetGorur(k);
  const id = Number((await params).id);
  const f = Number.isInteger(id) ? await db.aracAlisFaturasi.findUnique({ where: { id }, include: { tedarikci: true, kalemler: { orderBy: { id: "asc" } } } }) : null;
  if (!f) notFound();
  const toplam = f.kalemler.reduce((t, x) => t + (x.silinme ? 0 : Number(x.tutar)), 0);
  return (
    <>
      <SayfaBaslik
        baslik={`Araç alış faturası ${f.faturaNo ?? ""}`}
        aciklama={`${tarih(f.tarih)} · ${{ XML: "e-fatura", EXCEL: "Excel'den yükleme" }[f.kaynak] ?? "elle"} · ${f.kaydeden}, ${tarihSaat(f.olusturma)}`}
        sag={!f.iptalZamani && yetkiVar(k, "alis.iptal") && (
          <div className="flex items-center gap-4">
            <NedenPenceresi baslik="Yalnız borcu geri al" dugme="Yalnız borcu geri al" aciklama="Tedarikçi borcu silinir, araçlar stokta kalır. Açılış stoğu yanlışlıkla yeni alış girildiyse bunu kullanın." eylem={aracAlisIptal.bind(null, f.id, true)} bitti="Tedarikçi borcu geri alındı." />
            <NedenPenceresi baslik="Alış faturasını iptal et" dugme="İptal et" aciklama="Tedarikçi borcu geri alınır ve bu faturanın araçları stoktan çıkarılır." eylem={aracAlisIptal.bind(null, f.id, false)} bitti="Alış faturası iptal edildi." />
          </div>
        )}
      />
      {f.iptalZamani && <p className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">İptal edildi. {f.iptalEden}, {tarihSaat(f.iptalZamani)}: {f.iptalNedeni}</p>}
      <Kart className="mb-4">
        <dl className="grid gap-4 text-sm md:grid-cols-3">
          <div><dt className="text-xs text-zinc-500">Tedarikçi</dt><dd>{yetkiVar(k, "cari.gor") ? <Link href={`/musteriler/${f.tedarikciId}`} className="hover:underline">{f.tedarikci.unvan}</Link> : f.tedarikci.unvan}</dd></div>
          <div><dt className="text-xs text-zinc-500">Fatura no</dt><dd>{f.faturaNo ?? "-"}</dd></div>
          {maliyet && <div><dt className="text-xs text-zinc-500">Tedarikçi borcuna yazılan (vergiler dahil)</dt><dd className="text-base font-semibold tabular-nums">{tl(toplam)}</dd></div>}
        </dl>
      </Kart>
      <Tablo basliklar={["Şase", "Durum", "KDV / ÖTV", ...(maliyet ? ["Tutar (vergiler dahil)"] : [])]}>
        {f.kalemler.map((x) => (
          <tr key={x.id}>
            <Hucre className="font-mono text-xs">{x.aracId ? <Link href={`/araclar/${x.aracId}`} className="hover:underline">{x.sase}</Link> : x.sase}</Hucre>
            <Hucre>{x.aracId ? "Kayıtlı" : <Etiket renk="kirmizi">Silindi</Etiket>}</Hucre>
            <Hucre>{yuzde(x.kdvOrani)} / {yuzde(x.otvOrani)}</Hucre>
            {maliyet && <Hucre className="text-right tabular-nums">{tl(x.tutar)}</Hucre>}
          </tr>
        ))}
      </Tablo>
      <KayitGecmisi tablo="AracAlisFaturasi" id={f.id} className="mt-6" />
    </>
  );
}

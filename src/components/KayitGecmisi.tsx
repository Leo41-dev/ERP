import { Kart } from "@/components/ui";
import { tarihSaat } from "@/lib/bicim";
import { db } from "@/lib/db";
import { denetimAciklamasi, farkOku } from "@/lib/denetim";
import { mevcutKullanici } from "@/lib/oturum";
import { ISLEM_AD } from "@/lib/rapor/kaynak/yonetim";
import { yetkiVar } from "@/lib/yetki";

const EN_COK = 50;

/**
 * Kayıt kartlarının altındaki "kim, ne zaman değiştirdi" bölümü. İşlem geçmişinden (DenetimKaydi) okunur; tutar yazılmaz.
 * degerler: düzeltmelerin eski ve yeni değeri de yazılır; yalnız tutarları görme yetkisi aranan ekranlarda verilir.
 * islemler verilirse yalnız o işlemler listelenir.
 * tablo ve id geçmişe yazıldığı gibidir. Yetkisi olmayana ve geçmişi olmayan kayıtta hiçbir şey göstermez.
 */
export async function KayitGecmisi({ tablo, id, className, degerler = false, islemler }: { tablo: string; id: number; className?: string; degerler?: boolean; islemler?: string[] }) {
  const k = await mevcutKullanici();
  if (!k || !yetkiVar(k, "kayit.gecmis")) return null;
  // birlikte yapılan işlemlerde kayıt numaraları virgülle yazılır ("12,13")
  const l = await db.$queryRaw<{ id: number; zaman: Date; kullanici: string | null; islem: string; detay: unknown }[]>`
    SELECT id, zaman, kullanici, islem, detay FROM "DenetimKaydi"
    WHERE tablo = ${tablo} AND ("kayitId" = ${String(id)} OR ("kayitId" LIKE '%,%' AND ${String(id)} = ANY(string_to_array("kayitId", ','))))
    AND (${!islemler} OR islem = ANY(${islemler ?? []}))
    ORDER BY id DESC LIMIT ${EN_COK}`;
  if (!l.length) return null;
  const adlar = new Map((await db.kullanici.findMany({ where: { kullaniciAdi: { in: l.flatMap((x) => (x.kullanici ? [x.kullanici] : [])) } }, select: { kullaniciAdi: true, adSoyad: true } })).map((x) => [x.kullaniciAdi, x.adSoyad]));
  const satir = (x: (typeof l)[number]) => {
    const a = denetimAciklamasi(x.detay);
    const fark = degerler ? farkOku(x.detay) : [];
    return (
      <li key={x.id} className="py-1.5">
        <span className="text-zinc-500">{tarihSaat(x.zaman)}</span> · <b className="font-medium">{(x.kullanici && adlar.get(x.kullanici)) ?? x.kullanici ?? "Program"}</b> · {ISLEM_AD[x.islem] ?? x.islem}
        {a && <span className="block text-xs text-zinc-500">{a}</span>}
        {fark.map((y) => <span key={y.alan} className="block text-xs text-zinc-700">{y.alan}: <s className="text-zinc-500">{y.once}</s> yerine <b className="font-medium">{y.sonra}</b></span>)}
      </li>
    );
  };
  return (
    <Kart baslik="Kim, ne zaman değiştirdi" className={`gecmis ${className ?? ""}`}>
      <ul className="divide-y divide-zinc-100 text-sm">{l.slice(0, 5).map(satir)}</ul>
      {l.length > 5 && <details className="text-sm"><summary className="cursor-pointer py-1.5 text-zinc-600">Öncekiler ({l.length - 5}{l.length === EN_COK && "+"})</summary><ul className="divide-y divide-zinc-100">{l.slice(5).map(satir)}</ul></details>}
    </Kart>
  );
}

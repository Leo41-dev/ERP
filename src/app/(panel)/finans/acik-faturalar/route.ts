import { db } from "@/lib/db";
import { cariDovizi } from "@/lib/doviz";
import { FATURA_TUR_AD, acikFaturalar } from "@/lib/faturaKapama";
import type { AcikFaturaYaniti } from "@/components/KapanacakFaturalar";
import { cariBakiyeGorur, mevcutKullanici } from "@/lib/oturum";
import { yetkiVar } from "@/lib/yetki";

const no = (s: string | null) => { const n = Number(s); return Number.isInteger(n) && n > 0 && n < 2 ** 31 ? n : 0; };

/** Ödeme formu için carinin ödenmemiş faturaları: ?cari=12, düzeltmede &hareket=5 (o ödeme yapılmamış gibi) */
export async function GET(istek: Request) {
  const k = await mevcutKullanici();
  if (!k) return Response.json({}, { status: 401 });
  if (!yetkiVar(k, "finans.islem", "finans.duzelt")) return Response.json({}, { status: 403 });
  const p = new URL(istek.url).searchParams, cariId = no(p.get("cari")), hareket = no(p.get("hareket"));
  if (!cariId) return Response.json({}, { status: 400 });
  const l = (await acikFaturalar([cariId], db, hareket ? { hesapHareketiId: hareket } : undefined)).get(cariId)?.faturalar ?? [];
  // dövizli caride fatura kapama yapılmaz; borcu göremeyene fatura ve tutar verilmez, yalnız gider uyarısı kalır
  const gorunur = cariBakiyeGorur(k) && !(await cariDovizi(db, cariId));
  const yanit: AcikFaturaYaniti = { masraf: l.some((x) => x.tur === "MASRAF"), faturalar: gorunur ? l.map((x) => ({ anahtar: x.anahtar, tur: FATURA_TUR_AD[x.tur], no: x.no, tarih: x.tarih.toISOString(), vade: x.vade?.toISOString() ?? null, tutar: x.net, kalan: x.kalan })) : [] };
  return Response.json(yanit, { headers: { "Cache-Control": "no-store" } });
}

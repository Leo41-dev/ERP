"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { SUREC_KAYITLARI, gecerliSatis, surecAc, surecGorunumleri, surecNotu, surecSuzgeci } from "@/lib/akis";
import { SUREC_DURUM_AD } from "@/lib/akisHesap";
import { belgeNoGoster } from "@/lib/belgeSeriHesap";
import { tarih, telefonGoster } from "@/lib/bicim";
import { KULLANILABILIR } from "@/lib/cari";
import { db } from "@/lib/db";
import { gunOku, surecDogrula } from "@/lib/dogrulama/akis";
import type { Hatalar } from "@/lib/dogrulama/cari";
import { yetkiIste, type OturumKullanici } from "@/lib/oturum";
import { tamamla, type Bitti } from "@/lib/pencere";
import { gecerliYetkiler, kendiDisi, yetkiVar } from "@/lib/yetki";

export type AkisDurum = { bitti?: Bitti; hatalar?: Hatalar; hata?: string; tamam?: string; uyari?: string } | undefined;

const yazi = (f: FormData, ad: string) => String(f.get(ad) ?? "").trim();
const YOK = "Süreç bulunamadı ya da üzerinde yetkiniz yok.";
const KAPALI = "Süreç kapalı. İşlem yapmak için önce yeniden açın.";

async function gorunum(k: OturumKullanici, id: number) {
  const s = await db.surec.findFirst({ where: { id, ...surecSuzgeci(k) }, include: SUREC_KAYITLARI });
  return s ? (await surecGorunumleri([s]))[0] : null;
}
const tazele = () => revalidatePath("/akis", "layout");

/** id verilirse süreç bilgileri güncellenir, yoksa yeni süreç açılır (cariId: müşteri kartından başlatıldıysa) */
export async function surecKaydet(id: number | null, cariId: number | null, _: AkisDurum, f: FormData): Promise<AkisDurum> {
  const k = await yetkiIste("akis");
  const { veri, hatalar } = surecDogrula(f);
  if (Object.keys(hatalar).length) return { hatalar };
  if (id) {
    if (!(await db.surec.count({ where: { id, ...surecSuzgeci(k) } }))) return { hata: YOK };
    await db.$transaction((tx) => surecNotu(tx, id, k.adSoyad, "Müşteri ve görüşme bilgileri güncellendi", veri));
    tazele();
    return tamamla(f, `/akis/${id}`, { mesaj: "Bilgiler kaydedildi." });
  }
  // aynı müşteriyle iki satıcı ayrı ayrı ilgilenmesin
  if (veri.telefon && f.get("ayniOnay") !== "1") {
    const acik = await db.surec.findFirst({ where: { telefon: veri.telefon, durum: "ACIK" }, include: { satici: { select: { id: true, adSoyad: true } } } });
    if (acik) return { uyari: `${telefonGoster(veri.telefon)} ile ${acik.satici?.id === k.id ? "sizde" : `${acik.satici?.adSoyad ?? "satıcı atanmamış"} üzerinde`} açık bir görüşme var. Yine de yeni görüşme açmak için tekrar Kaydet'e basın.` };
  }
  const cari = cariId && yetkiVar(k, "cari.gor") ? await db.cari.findUnique({ where: { id: cariId, ...KULLANILABILIR }, select: { id: true } }) : null;
  const s = await db.$transaction((tx) => surecAc(tx, { ...veri, cariId: cari?.id ?? null, saticiId: k.id }, k.adSoyad, "Görüşme açıldı"));
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "EKLE", tablo: "Surec", kayitId: String(s.id) } });
  tazele();
  return tamamla(f, `/akis/${s.id}`, {
    mesaj: `${veri.musteriAd} için görüşme açıldı.`,
    baglantilar: [{ ad: "Süreci aç", href: `/akis/${s.id}` }, ...(yetkiVar(k, "izin.al") ? [{ ad: "KVKK ve izinleri al", href: `/izinler/al?surec=${s.id}` }] : [])],
  });
}

/** Elle işaretlenen adım; işaretliyse işaret kalkar. Diğer adımlar kayıttan okunur, buradan değiştirilemez. */
export async function adimIsaretle(id: number, adimId: number): Promise<void> {
  const k = await yetkiIste("akis");
  const g = await gorunum(k, id);
  const adim = g?.akis.asamalar.flatMap((a) => a.adimlar).find((x) => x.id === adimId && x.tur === "ELLE");
  if (!g || g.surec.durum !== "ACIK" || !adim) return;
  await db.$transaction(async (tx) => {
    if (adim.tamam) await tx.surecAdimi.deleteMany({ where: { surecId: id, adimId } });
    else await tx.surecAdimi.createMany({ data: [{ surecId: id, adimId, kullanici: k.adSoyad }], skipDuplicates: true });
    await surecNotu(tx, id, k.adSoyad, adim.tamam ? `İşaret kaldırıldı: ${adim.ad}` : `Tamamlandı: ${adim.ad}`);
  });
  tazele();
}

/** İleri: önceki aşamaların zorunlu adımları tamam olmalı (yetkili nedenini yazarak geçebilir). Geri: kayıtların gösterdiği aşamanın gerisine inilemez. */
export async function asamayaAl(id: number, _: AkisDurum, f: FormData): Promise<AkisDurum> {
  const k = await yetkiIste("akis");
  const g = await gorunum(k, id);
  if (!g) return { hata: YOK };
  if (g.surec.durum !== "ACIK") return { hata: KAPALI };
  const l = g.akis.asamalar;
  const hedef = l.findIndex((a) => a.id === Number(f.get("asamaId")));
  if (hedef < 0) return { hata: "Aşama seçin." };
  if (hedef === g.akis.sira) return { hata: "Süreç zaten bu aşamada." };
  const neden = yazi(f, "neden");
  if (hedef > g.akis.sira) {
    const eksik = l.slice(0, hedef).flatMap((a) => a.adimlar.filter((x) => x.zorunlu && !x.tamam));
    if (eksik.length) {
      const liste = eksik.map((x) => x.ad).join(", ");
      if (!yetkiVar(k, "akis.tumu")) return { hata: `Önce tamamlanmalı: ${liste}.` };
      if (!neden) return { hata: `Eksik zorunlu adım var: ${liste}. Yine de geçmek için nedenini yazın.` };
    }
  } else if (g.akis.kayittan > hedef) {
    return { hata: "Teklif, satış ya da fatura kaydı süreci bu aşamanın ilerisinde gösteriyor; geri alınamaz." };
  }
  await db.$transaction((tx) => surecNotu(tx, id, k.adSoyad, `Aşama: ${l[g.akis.sira].ad} → ${l[hedef].ad}${neden ? ` (${neden})` : ""}`, { asamaId: l[hedef].id }));
  tazele();
  return { tamam: `${l[hedef].ad} aşamasına alındı.` };
}

export async function hatirlatmaKaydet(id: number, _: AkisDurum, f: FormData): Promise<AkisDurum> {
  const k = await yetkiIste("akis");
  const gun = gunOku(yazi(f, "sonrakiTarih"));
  if (gun === "hata") return { hata: "Tarih geçersiz." };
  const s = await db.surec.findFirst({ where: { id, ...surecSuzgeci(k) } });
  if (!s) return { hata: YOK };
  if (s.durum !== "ACIK") return { hata: KAPALI };
  const not = yazi(f, "sonrakiNot") || null;
  await db.$transaction((tx) => surecNotu(tx, id, k.adSoyad, gun ? `Sıradaki iş: ${tarih(gun)}${not ? `, ${not}` : ""}` : "Hatırlatma kaldırıldı", { sonrakiTarih: gun, sonrakiNot: gun ? not : null }));
  tazele();
  return { tamam: gun ? "Hatırlatma kaydedildi." : "Hatırlatma kaldırıldı." };
}

export async function gorusmeNotuEkle(id: number, _: AkisDurum, f: FormData): Promise<AkisDurum> {
  const k = await yetkiIste("akis");
  const not = yazi(f, "gorusmeNotu");
  if (!not) return { hata: "Not yazın." };
  if (!(await db.surec.count({ where: { id, ...surecSuzgeci(k) } }))) return { hata: YOK };
  await db.$transaction((tx) => surecNotu(tx, id, k.adSoyad, not));
  tazele();
  return { tamam: "Not eklendi." };
}

export async function surecKapat(id: number, durum: "TAMAMLANDI" | "KAYBEDILDI", _: AkisDurum, f: FormData): Promise<AkisDurum> {
  const k = await yetkiIste("akis");
  const g = await gorunum(k, id);
  if (!g) return { hata: YOK };
  if (g.surec.durum !== "ACIK") return { hata: "Süreç zaten kapalı." };
  const neden = [yazi(f, "neden"), yazi(f, "ayrinti")].filter(Boolean).join(": ");
  if (durum === "KAYBEDILDI") {
    if (gecerliSatis(g.surec)) return { hata: "Bu süreçte geçerli bir satış var. Önce satış iptal edilmeli ya da iade alınmalı." };
    if (!neden) return { hata: "Neden seçin." };
  } else if (g.akis.kalan.length) {
    const liste = g.akis.kalan.map((x) => x.ad).join(", ");
    if (!yetkiVar(k, "akis.tumu")) return { hata: `Önce tamamlanmalı: ${liste}.` };
    if (!neden) return { hata: `Eksik zorunlu adım var: ${liste}. Yine de kapatmak için nedenini yazın.` };
  }
  await db.$transaction((tx) => surecNotu(tx, id, k.adSoyad, `Süreç kapatıldı: ${SUREC_DURUM_AD[durum]}${neden ? ` (${neden})` : ""}`, { durum, kapanisNedeni: neden || null, kapanisZamani: new Date(), sonrakiTarih: null, sonrakiNot: null }));
  // burada tazelenmez: açık süreç düğmesi pencereyle birlikte kalkar, bilgi gösterilemezdi. Pencere kapanınca ekranı kendisi yeniler.
  return tamamla(f, `/akis/${id}`, { mesaj: durum === "TAMAMLANDI" ? "Süreç tamamlandı." : "Süreç kapatıldı." });
}

export async function surecYenidenAc(id: number): Promise<void> {
  const k = await yetkiIste("akis");
  const s = await db.surec.findFirst({ where: { id, durum: { not: "ACIK" }, ...surecSuzgeci(k) } });
  if (!s) return;
  await db.$transaction((tx) => surecNotu(tx, id, k.adSoyad, "Süreç yeniden açıldı", { durum: "ACIK", kapanisNedeni: null, kapanisZamani: null }));
  tazele();
}

export async function surecDevret(id: number, _: AkisDurum, f: FormData): Promise<AkisDurum> {
  const k = await yetkiIste("akis.tumu");
  const u = await db.kullanici.findFirst({ where: { id: Number(f.get("saticiId")) || 0, aktif: true } });
  if (!u || !gecerliYetkiler(u).includes("akis")) return { hata: "İş akışını kullanabilen bir personel seçin." };
  const s = await db.surec.findUnique({ where: { id }, include: { satici: true } });
  if (!s) return { hata: YOK };
  if (s.saticiId === u.id) return { hata: "Süreç zaten bu kişide." };
  await db.$transaction((tx) => surecNotu(tx, id, k.adSoyad, `Devredildi: ${s.satici?.adSoyad ?? "atanmamış"} → ${u.adSoyad}`, { saticiId: u.id }));
  await db.denetimKaydi.create({ data: { kullanici: k.kullaniciAdi, islem: "DEVIR", tablo: "Surec", kayitId: String(id), detay: { onceki: s.saticiId, yeni: u.id } } });
  tazele();
  return { tamam: `${u.adSoyad} üzerine devredildi.` };
}

/** Akış dışında açılmış satış ya da teklifi iş akışına alır */
export async function kayittanSurec(tur: "satis" | "teklif", id: number): Promise<void> {
  const k = await yetkiIste("akis");
  const no = await db.$transaction(async (tx) => {
    if (tur === "satis") {
      const s = await tx.satis.findUnique({ where: { id }, include: { cari: true, kalemler: { select: { aciklama: true }, take: 1 } } });
      if (!s || !yetkiVar(k, "satis.gor") || kendiDisi(k, s.saticiId)) return null;
      if (s.surecId) return s.surecId;
      const y = await surecAc(tx, { musteriAd: s.cari.unvan, telefon: s.cari.telefon, eposta: s.cari.eposta, cariId: s.cariId, saticiId: s.saticiId ?? k.id, ilgi: s.kalemler[0]?.aciklama }, k.adSoyad, `Satış ${belgeNoGoster(s.belgeNo, s.formNo)} iş akışına alındı`);
      await tx.satis.update({ where: { id }, data: { surecId: y.id } });
      return y.id;
    }
    const t = await tx.teklif.findUnique({ where: { id }, include: { kalemler: { select: { aciklama: true }, orderBy: { sira: "asc" }, take: 1 } } });
    if (!t || !yetkiVar(k, "teklif") || kendiDisi(k, t.saticiId)) return null;
    if (t.surecId) return t.surecId;
    const y = await surecAc(tx, { musteriAd: t.musteriAd, telefon: t.telefon, eposta: t.eposta, cariId: t.cariId, saticiId: t.saticiId ?? k.id, ilgi: t.kalemler[0]?.aciklama }, k.adSoyad, `Teklif ${belgeNoGoster(t.belgeNo, t.teklifNo)} iş akışına alındı`);
    await tx.teklif.update({ where: { id }, data: { surecId: y.id } });
    if (t.satisId) await tx.satis.updateMany({ where: { id: t.satisId, surecId: null }, data: { surecId: y.id } });
    return y.id;
  });
  tazele();
  if (no) redirect(`/akis/${no}`);
}

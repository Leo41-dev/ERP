/**
 * UBL-TR 2.1 (GİB e-Fatura / e-Arşiv) fatura XML'i üretir. Saf: veritabanına ve entegratöre bağlı değildir;
 * hangi özel entegratörle (Uyumsoft, Logo, EDM, Sovos...) gönderilirse gönderilsin aynı belge kullanılır.
 *
 * Eleman sırası UBL şemasındaki sıradır; sıra bozulursa GİB şema denetimi faturayı reddeder.
 * İmza entegratör tarafından atılır; burada yalnızca imzanın kime ait olduğu (cac:Signature) yazılır.
 */

export type Profil = "TEMELFATURA" | "TICARIFATURA" | "EARSIVFATURA";
export type FaturaTipi = "SATIS" | "IADE" | "TEVKIFAT" | "ISTISNA";

export type Taraf = {
  vkn?: string | null; // 10 hane (tüzel kişi)
  tckn?: string | null; // 11 hane (gerçek kişi)
  unvan: string; // tüzel kişide ticaret unvanı, gerçek kişide ad soyad
  vergiDairesi?: string | null;
  adres?: string | null; // sokak, no vb.
  ilce?: string | null;
  il?: string | null;
  ulke?: string; // varsayılan Türkiye
  postaKodu?: string | null;
  telefon?: string | null;
  eposta?: string | null;
  webSitesi?: string | null;
  mersisNo?: string | null;
  ticaretSicilNo?: string | null;
};

/** Satırdaki KDV dışı vergi (ÖTV, ÖİV, damga vb.); tutarı hesaplanmış olarak gelir */
export type SatirVergisi = { kod: string; ad: string; oran?: number | null; tutar: number; matrah: number; kdvMatrahina?: boolean }; // kdvMatrahina: ÖTV gibi KDV matrahına girer (varsayılan evet)
/** KDV tevkifatı: kod GİB tevkifat kodu (ör. 616), oran kesir (5/10 → 0,5) */
export type Tevkifat = { kod: string; ad: string; oran: number; tutar: number; matrah: number };

export type FaturaSatiri = {
  aciklama: string;
  miktar: number;
  birimKodu?: string; // UN/ECE Rec 20: C62 adet, KGM kg, LTR litre, HUR saat
  matrah: number; // satır tutarı, tüm vergiler hariç (LineExtensionAmount)
  kdvOrani: number; // kesir
  kdv: number;
  kdvIstisnaKodu?: string | null; // KDV 0 ise zorunlu (ör. 351)
  kdvIstisnaAciklama?: string | null;
  vergiler?: SatirVergisi[];
  tevkifat?: Tevkifat | null;
  marka?: string | null;
  model?: string | null;
  saticiKodu?: string | null; // stok kodu
  sase?: string | null; // araçlarda şasi (ItemInstance/SerialID)
  motorNo?: string | null;
  not?: string | null;
};

export type FaturaGirdisi = {
  uuid: string; // ETTN
  belgeNo?: string | null; // 16 karakter (ABC2026000000001); boşsa entegratör verir
  profil: Profil;
  tip: FaturaTipi;
  tarih: Date;
  paraBirimi?: string; // TRY
  kur?: number | null; // TRY dışı para biriminde 1 birimin TL karşılığı
  satici: Taraf;
  alici: Taraf;
  satirlar: FaturaSatiri[];
  notlar?: string[];
  iadeReferans?: { belgeNo: string; tarih: Date } | null; // iade faturasında iade edilen fatura
  siparis?: { no: string; tarih: Date } | null;
  irsaliyeler?: { no: string; tarih: Date }[]; // malın önceden sevk edildiği, resmî numarası olan irsaliyeler
};

export const KDV_KODU = "0015";
/** Motorlu taşıt ÖTV'si. Tahakkukta tescilsizler için ayrı kod (4072) var ama GİB fatura denetimi onu kabul etmiyor; faturada hepsi 9077 */
export const OTV_KODU_ARAC = "9077";
/** Hiçbir kimliği olmayan nihai tüketiciye e-Arşiv'de kullanılan genel TCKN */
export const NIHAI_TUKETICI_TCKN = "11111111111";

const GIB_NO = /^[A-Z0-9]{3}20\d{2}\d{9}$/;

/** GİB fatura numarası: 3 karakter seri + 4 hane yıl + 9 hane sıra (KRT2026000000001) */
export function gibFaturaNo(seri: string, yil: number, sira: number) {
  const s = seri.toLocaleUpperCase("tr-TR");
  if (!/^[A-Z0-9]{3}$/.test(s)) throw new Error("Fatura serisi 3 karakter olmalı (harf veya rakam, Türkçe karakter olmadan).");
  if (sira < 1 || sira > 999_999_999) throw new Error("Fatura sıra numarası 1 ile 999.999.999 arasında olmalı.");
  return `${s}${yil}${String(sira).padStart(9, "0")}`;
}

export const kac = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const tutar = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
/** Birim fiyat ve miktar: gereksiz sıfırlar atılır, en çok 8 hane */
export const ondalik = (n: number, hane = 8) => {
  const s = n.toFixed(hane).replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
};
const yuzde = (oran: number) => ondalik(oran * 100, 4);
const gun = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const saat = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;

/** <cbc:Ad>değer</cbc:Ad>; değer boşsa hiç yazılmaz */
export function e(ad: string, deger: string | number | null | undefined, nitelik = ""): string {
  if (deger === null || deger === undefined || deger === "") return "";
  return `<${ad}${nitelik}>${kac(String(deger))}</${ad}>`;
}
const para = (ad: string, n: number, pb: string) => `<${ad} currencyID="${kac(pb)}">${tutar(n)}</${ad}>`;

export function kimlik(t: Taraf) {
  const vkn = (t.vkn ?? "").replace(/\D/g, "");
  const tckn = (t.tckn ?? "").replace(/\D/g, "");
  if (vkn.length === 10) return { sema: "VKN" as const, no: vkn };
  if (tckn.length === 11) return { sema: "TCKN" as const, no: tckn };
  return { sema: "TCKN" as const, no: NIHAI_TUKETICI_TCKN };
}

/** "Ayşe Nur Kaya" → ad "Ayşe Nur", soyad "Kaya" */
export function adSoyadAyir(adSoyad: string) {
  const p = adSoyad.trim().split(/\s+/);
  if (p.length < 2) return { ad: p[0] ?? "", soyad: p[0] ?? "" };
  return { ad: p.slice(0, -1).join(" "), soyad: p[p.length - 1] };
}

export function adres(t: Taraf) {
  return (
    "<cac:PostalAddress>" +
    e("cbc:StreetName", t.adres) +
    e("cbc:CitySubdivisionName", t.ilce || t.il || "-") +
    e("cbc:CityName", t.il || "-") +
    e("cbc:PostalZone", t.postaKodu) +
    `<cac:Country>${e("cbc:Name", t.ulke || "Türkiye")}</cac:Country>` +
    "</cac:PostalAddress>"
  );
}

export function taraf(t: Taraf) {
  const k = kimlik(t);
  const ekKimlik = [e("cbc:ID", t.mersisNo, ' schemeID="MERSISNO"'), e("cbc:ID", t.ticaretSicilNo, ' schemeID="TICARETSICILNO"')]
    .filter(Boolean)
    .map((x) => `<cac:PartyIdentification>${x}</cac:PartyIdentification>`)
    .join("");
  const iletisim = t.telefon || t.eposta ? `<cac:Contact>${e("cbc:Telephone", t.telefon)}${e("cbc:ElectronicMail", t.eposta)}</cac:Contact>` : "";
  const kisi = k.sema === "TCKN" ? adSoyadAyir(t.unvan) : null;
  return (
    "<cac:Party>" +
    e("cbc:WebsiteURI", t.webSitesi) +
    `<cac:PartyIdentification><cbc:ID schemeID="${k.sema}">${k.no}</cbc:ID></cac:PartyIdentification>` +
    ekKimlik +
    (k.sema === "VKN" ? `<cac:PartyName>${e("cbc:Name", t.unvan)}</cac:PartyName>` : "") +
    adres(t) +
    (t.vergiDairesi ? `<cac:PartyTaxScheme><cac:TaxScheme>${e("cbc:Name", t.vergiDairesi)}</cac:TaxScheme></cac:PartyTaxScheme>` : "") +
    iletisim +
    (kisi ? `<cac:Person>${e("cbc:FirstName", kisi.ad)}${e("cbc:FamilyName", kisi.soyad)}</cac:Person>` : "") +
    "</cac:Party>"
  );
}

type AltToplam = { kod: string; ad: string; oran: number | null; matrah: number; tutar: number; istisnaKodu?: string | null; istisnaAciklama?: string | null };

function altToplam(a: AltToplam, pb: string, sira?: number) {
  const istisna = a.istisnaKodu ? e("cbc:TaxExemptionReasonCode", a.istisnaKodu) + e("cbc:TaxExemptionReason", a.istisnaAciklama) : "";
  return (
    "<cac:TaxSubtotal>" +
    para("cbc:TaxableAmount", a.matrah, pb) +
    para("cbc:TaxAmount", a.tutar, pb) +
    (sira ? e("cbc:CalculationSequenceNumeric", sira) : "") +
    (a.oran !== null ? e("cbc:Percent", yuzde(a.oran)) : "") +
    `<cac:TaxCategory>${istisna}<cac:TaxScheme>${e("cbc:Name", a.ad)}${e("cbc:TaxTypeCode", a.kod)}</cac:TaxScheme></cac:TaxCategory>` +
    "</cac:TaxSubtotal>"
  );
}

function vergiToplami(kalemler: AltToplam[], pb: string, etiket = "cac:TaxTotal") {
  if (!kalemler.length) return "";
  const toplam = kalemler.reduce((t, a) => t + a.tutar, 0);
  return `<${etiket}>${para("cbc:TaxAmount", toplam, pb)}${kalemler.map((a, i) => altToplam(a, pb, etiket === "cac:TaxTotal" ? i + 1 : undefined)).join("")}</${etiket}>`;
}

/** Satırın vergileri: önce KDV dışı vergiler (ÖTV KDV matrahına girdiği için önce hesaplanır), sonra KDV */
function satirVergileri(s: FaturaSatiri): AltToplam[] {
  const digerleri = (s.vergiler ?? []).map((v) => ({ kod: v.kod, ad: v.ad, oran: v.oran ?? null, matrah: v.matrah, tutar: v.tutar }));
  const kdvMatrahi = s.matrah + (s.vergiler ?? []).filter((v) => v.kdvMatrahina !== false).reduce((t, v) => t + v.tutar, 0);
  const kdv: AltToplam = { kod: KDV_KODU, ad: "KDV", oran: s.kdvOrani, matrah: kdvMatrahi, tutar: s.kdv, istisnaKodu: s.kdv === 0 ? s.kdvIstisnaKodu : null, istisnaAciklama: s.kdv === 0 ? s.kdvIstisnaAciklama : null };
  return [...digerleri, kdv];
}

/** Aynı vergi kodu ve oranındaki satırlar belge toplamında tek alt toplamdır */
function topla(liste: AltToplam[]): AltToplam[] {
  const m = new Map<string, AltToplam>();
  for (const a of liste) {
    const anahtar = `${a.kod}|${a.oran ?? ""}|${a.istisnaKodu ?? ""}`;
    const v = m.get(anahtar);
    if (v) {
      v.matrah += a.matrah;
      v.tutar += a.tutar;
    } else m.set(anahtar, { ...a });
  }
  return [...m.values()];
}

export type FaturaToplamlari = { matrah: number; vergiler: number; vergilerDahil: number; tevkifat: number; odenecek: number };

export function faturaToplamlari(g: Pick<FaturaGirdisi, "satirlar">): FaturaToplamlari {
  const r = (n: number) => Math.round(n * 100) / 100;
  const matrah = r(g.satirlar.reduce((t, s) => t + s.matrah, 0));
  const vergiler = r(g.satirlar.reduce((t, s) => t + s.kdv + (s.vergiler ?? []).reduce((x, v) => x + v.tutar, 0), 0));
  const tevkifat = r(g.satirlar.reduce((t, s) => t + (s.tevkifat?.tutar ?? 0), 0));
  return { matrah, vergiler, vergilerDahil: r(matrah + vergiler), tevkifat, odenecek: r(matrah + vergiler - tevkifat) };
}

/** Gönderimden önce denetim: boş liste = belge gönderilebilir */
export function faturaDenetle(g: FaturaGirdisi): string[] {
  const h: string[] = [];
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(g.uuid)) h.push("ETTN (UUID) biçimi geçersiz.");
  if (g.belgeNo && !GIB_NO.test(g.belgeNo)) h.push(`Fatura numarası GİB biçiminde değil: ${g.belgeNo} (ör. KRT2026000000001).`);
  if (!g.satirlar.length) h.push("Faturada satır yok.");
  const sk = kimlik(g.satici);
  if (sk.no === NIHAI_TUKETICI_TCKN) h.push("Firmanın VKN/TCKN'si eksik (Ayarlar → Genel → Firma).");
  if (!g.satici.vergiDairesi) h.push("Firmanın vergi dairesi eksik.");
  if (!g.satici.il || !g.satici.ilce) h.push("Firmanın il ve ilçesi eksik (Ayarlar → E-fatura).");
  const ak = kimlik(g.alici);
  if (g.profil !== "EARSIVFATURA" && ak.sema !== "VKN" && ak.no === NIHAI_TUKETICI_TCKN) h.push("e-Fatura için alıcının VKN veya TCKN'si gerekir.");
  const aracli = g.satirlar.some((s) => s.sase);
  if (g.tip === "IADE" && ak.no === NIHAI_TUKETICI_TCKN) h.push("İade faturasında tedarikçinin VKN veya TCKN'si gerekir (müşteri kartı).");
  if (aracli && ak.no === NIHAI_TUKETICI_TCKN) h.push("Araç faturasında alıcının TCKN veya VKN'si gerekir (müşteri kartı).");
  if (!g.alici.il && (aracli || g.tip === "IADE" || g.profil !== "EARSIVFATURA")) h.push("Alıcının ili eksik (müşteri kartında il ve ilçe).");
  if (g.tip === "IADE" && !g.iadeReferans) h.push("İade faturasında iade edilen faturanın numarası ve tarihi gerekir.");
  if (g.tip === "IADE" && g.iadeReferans && !GIB_NO.test(g.iadeReferans.belgeNo)) h.push(`İade edilen faturanın numarası 16 haneli e-fatura numarası değil: ${g.iadeReferans.belgeNo}. İade faturasını elle kesip numarasını yazın.`);
  if (g.profil === "TICARIFATURA" && g.tip === "IADE") h.push("İade faturası TİCARİ senaryoda gönderilemez; TEMEL senaryo kullanılır.");
  g.satirlar.forEach((s, i) => {
    const n = `${i + 1}. satır`;
    if (!s.aciklama.trim()) h.push(`${n}: açıklama boş.`);
    if (!(s.miktar > 0)) h.push(`${n}: miktar sıfırdan büyük olmalı.`);
    if (s.matrah < 0) h.push(`${n}: tutar eksi olamaz.`);
    if (s.kdv === 0 && !s.kdvIstisnaKodu) h.push(`${n}: KDV sıfır; KDV istisna kodu (ör. 351) gerekir.`);
    for (const v of s.vergiler ?? []) if (!/^\d{4}$/.test(v.kod)) h.push(`${n}: "${v.ad}" vergisinin GİB vergi kodu eksik (Ayarlar → Satış → Vergi tanımları).`);
    if (s.tevkifat && !/^\d{3}$/.test(s.tevkifat.kod)) h.push(`${n}: tevkifat kodu eksik veya hatalı (616 gibi 3 hane).`);
  });
  if (g.satirlar.some((s) => s.tevkifat) && g.tip !== "TEVKIFAT" && g.tip !== "IADE") h.push("Tevkifatlı satır var; fatura tipi TEVKİFAT olmalı.");
  return h;
}

/** Belge gönderilebilir ama kesen kişinin bilerek onaylaması gereken noktalar */
export function faturaDikkat(g: FaturaGirdisi): string[] {
  if (kimlik(g.alici).no !== NIHAI_TUKETICI_TCKN || g.profil !== "EARSIVFATURA" || g.satirlar.some((s) => s.sase)) return [];
  return ["Alıcının kimlik numarası yok; fatura 11111111111 ile kesilecek. Yasal sınırı aşan tutarlarda alıcının TCKN'si yazılmalı."];
}

export function faturaXml(g: FaturaGirdisi): string {
  const pb = g.paraBirimi ?? "TRY";
  const t = faturaToplamlari(g);
  const sk = kimlik(g.satici);
  const notlar = (g.notlar ?? []).filter((n) => n.trim()).map((n) => e("cbc:Note", n)).join("");

  const satirlar = g.satirlar
    .map((s, i) => {
      const vergiler = satirVergileri(s);
      const birimFiyat = s.miktar ? s.matrah / s.miktar : 0;
      const ornek = s.sase || s.motorNo ? `<cac:ItemInstance>${e("cbc:ProductTraceID", s.motorNo)}${e("cbc:SerialID", s.sase)}</cac:ItemInstance>` : "";
      const aciklama = [s.sase ? `ŞASİ NO: ${s.sase}` : "", s.motorNo ? `MOTOR NO: ${s.motorNo}` : ""].filter(Boolean).join(" ");
      return (
        "<cac:InvoiceLine>" +
        e("cbc:ID", i + 1) +
        e("cbc:Note", [s.not, aciklama].filter(Boolean).join(" - ")) +
        `<cbc:InvoicedQuantity unitCode="${kac(s.birimKodu ?? "C62")}">${ondalik(s.miktar, 3)}</cbc:InvoicedQuantity>` +
        para("cbc:LineExtensionAmount", s.matrah, pb) +
        vergiToplami(vergiler, pb) +
        (s.tevkifat
          ? vergiToplami([{ kod: s.tevkifat.kod, ad: s.tevkifat.ad, oran: s.tevkifat.oran, matrah: s.tevkifat.matrah, tutar: s.tevkifat.tutar }], pb, "cac:WithholdingTaxTotal")
          : "") +
        "<cac:Item>" +
        e("cbc:Description", aciklama) +
        e("cbc:Name", s.aciklama) +
        e("cbc:BrandName", s.marka) +
        e("cbc:ModelName", s.model) +
        (s.saticiKodu ? `<cac:SellersItemIdentification>${e("cbc:ID", s.saticiKodu)}</cac:SellersItemIdentification>` : "") +
        ornek +
        "</cac:Item>" +
        `<cac:Price><cbc:PriceAmount currencyID="${kac(pb)}">${ondalik(birimFiyat)}</cbc:PriceAmount></cac:Price>` +
        "</cac:InvoiceLine>"
      );
    })
    .join("");

  const belgeVergileri = topla(g.satirlar.flatMap(satirVergileri));
  const tevkifatlar = topla(g.satirlar.filter((s) => s.tevkifat).map((s) => ({ kod: s.tevkifat!.kod, ad: s.tevkifat!.ad, oran: s.tevkifat!.oran, matrah: s.tevkifat!.matrah, tutar: s.tevkifat!.tutar })));

  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">' +
    "<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent/></ext:UBLExtension></ext:UBLExtensions>" +
    "<cbc:UBLVersionID>2.1</cbc:UBLVersionID>" +
    "<cbc:CustomizationID>TR1.2</cbc:CustomizationID>" +
    e("cbc:ProfileID", g.profil) +
    e("cbc:ID", g.belgeNo) +
    "<cbc:CopyIndicator>false</cbc:CopyIndicator>" +
    e("cbc:UUID", g.uuid.toUpperCase()) +
    e("cbc:IssueDate", gun(g.tarih)) +
    e("cbc:IssueTime", saat(g.tarih)) +
    e("cbc:InvoiceTypeCode", g.tip) +
    notlar +
    e("cbc:DocumentCurrencyCode", pb) +
    e("cbc:LineCountNumeric", g.satirlar.length) +
    (g.siparis ? `<cac:OrderReference>${e("cbc:ID", g.siparis.no)}${e("cbc:IssueDate", gun(g.siparis.tarih))}</cac:OrderReference>` : "") +
    (g.iadeReferans
      ? `<cac:BillingReference><cac:InvoiceDocumentReference>${e("cbc:ID", g.iadeReferans.belgeNo)}${e("cbc:IssueDate", gun(g.iadeReferans.tarih))}${e("cbc:DocumentTypeCode", "IADE")}</cac:InvoiceDocumentReference></cac:BillingReference>`
      : "") +
    (g.irsaliyeler ?? []).map((x) => `<cac:DespatchDocumentReference>${e("cbc:ID", x.no)}${e("cbc:IssueDate", gun(x.tarih))}</cac:DespatchDocumentReference>`).join("") +
    "<cac:Signature>" +
    `<cbc:ID schemeID="VKN_TCKN">${sk.no}</cbc:ID>` +
    `<cac:SignatoryParty><cac:PartyIdentification><cbc:ID schemeID="${sk.sema}">${sk.no}</cbc:ID></cac:PartyIdentification>${adres(g.satici)}</cac:SignatoryParty>` +
    "<cac:DigitalSignatureAttachment><cac:ExternalReference><cbc:URI>#Signature</cbc:URI></cac:ExternalReference></cac:DigitalSignatureAttachment>" +
    "</cac:Signature>" +
    `<cac:AccountingSupplierParty>${taraf(g.satici)}</cac:AccountingSupplierParty>` +
    `<cac:AccountingCustomerParty>${taraf(g.alici)}</cac:AccountingCustomerParty>` +
    (pb !== "TRY" && g.kur
      ? `<cac:PricingExchangeRate>${e("cbc:SourceCurrencyCode", pb)}${e("cbc:TargetCurrencyCode", "TRY")}${e("cbc:CalculationRate", ondalik(g.kur, 6))}${e("cbc:Date", gun(g.tarih))}</cac:PricingExchangeRate>`
      : "") +
    vergiToplami(belgeVergileri, pb) +
    vergiToplami(tevkifatlar, pb, "cac:WithholdingTaxTotal") +
    "<cac:LegalMonetaryTotal>" +
    para("cbc:LineExtensionAmount", t.matrah, pb) +
    para("cbc:TaxExclusiveAmount", t.matrah, pb) +
    para("cbc:TaxInclusiveAmount", t.vergilerDahil, pb) +
    para("cbc:AllowanceTotalAmount", 0, pb) +
    para("cbc:PayableAmount", t.odenecek, pb) +
    "</cac:LegalMonetaryTotal>" +
    satirlar +
    "</Invoice>"
  );
}

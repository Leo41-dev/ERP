import { XMLParser } from "fast-xml-parser";
import { denemeMi } from "../deneme";
import { BelirsizSonuc, type BelgeDurumu, type EBelgeSaglayici, type GelenFatura, type GonderilenBelge, type GonderimGirdisi, type GonderimSonucu, type HesapBilgisi, type MukellefBilgisi } from "./saglayici";

/**
 * Uyumsoft özel entegratör bağlantısı (SOAP, WS-Security kullanıcı adı/şifre).
 * Servis tanımı: https://efatura-test.uyumsoft.com.tr/Services/Integration?singleWsdl (canlıda efatura.uyumsoft.com.tr).
 * Fatura, UBL-TR Invoice elemanı olarak SOAP gövdesine olduğu gibi gömülür.
 */

/** Uyumsoft'un herkese açık deneme kullanıcısı; yalnız test sunucusunda geçerlidir ve gönderilenleri başkaları da görür */
export const UYUMSOFT_TEST_KULLANICI = { kullanici: "Uyumsoft", sifre: "Uyumsoft" };

export const UYUMSOFT_ADRES = {
  TEST: "https://efatura-test.uyumsoft.com.tr/Services/Integration",
  CANLI: "https://efatura.uyumsoft.com.tr/Services/Integration",
} as const;

const NS = "http://tempuri.org/";
export const kac = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ayristirici = new XMLParser({ removeNSPrefix: true, ignoreAttributes: false, attributeNamePrefix: "@", parseTagValue: false, isArray: (ad) => ["Value", "ReceiverboxAliases", "DespatchReceiverboxAliases", "Items"].includes(ad) });
export type D = Record<string, unknown>;
export const dizi = (x: unknown): D[] => (x === undefined || x === null ? [] : ((Array.isArray(x) ? x : [x]) as D[]));

/** SOAP zarfı: WS-Security UsernameToken + zaman damgası (servis politikası bunu ister) */
export function uyumsoftZarf(islem: string, govde: string, kullanici: string, sifre: string, simdi = new Date()) {
  const bitis = new Date(simdi.getTime() + 5 * 60_000);
  return (
    '<?xml version="1.0" encoding="utf-8"?>' +
    '<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" xmlns:u="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">' +
    '<s:Header><o:Security s:mustUnderstand="1" xmlns:o="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">' +
    `<u:Timestamp u:Id="_0"><u:Created>${simdi.toISOString()}</u:Created><u:Expires>${bitis.toISOString()}</u:Expires></u:Timestamp>` +
    `<o:UsernameToken u:Id="uuid-1"><o:Username>${kac(kullanici)}</o:Username><o:Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText">${kac(sifre)}</o:Password></o:UsernameToken>` +
    "</o:Security></s:Header>" +
    `<s:Body><${islem} xmlns="${NS}">${govde}</${islem}></s:Body></s:Envelope>`
  );
}

/**
 * Kendi ürettiğimiz faturayı SOAP gövdesine gömer: XML bildirimi atılır, kök eleman servisin ad alanına alınır
 * (servis kökü kendi ad alanında bekler; içerideki cac/cbc elemanları UBL ad alanında kalır).
 */
export const faturaGom = (xml: string, kokAdi = "Invoice") => belgeGom(xml, "Invoice", kokAdi);
export function belgeGom(xml: string, belge: "Invoice" | "DespatchAdvice", kokAdi: string = belge) {
  const govde = xml.replace(/^\s*<\?xml[^>]*\?>/, "").trim();
  const ac = new RegExp(`^<${belge}\\b([^>]*)>`).exec(govde), kapa = `</${belge}>`;
  if (!ac || !govde.endsWith(kapa)) throw new Error(`Belge XML'i <${belge}> ile başlayıp bitmeli.`);
  const nitelikler = ac[1].replace(/\sxmlns="[^"]*"/, "");
  return `<${kokAdi} xmlns="${NS}"${nitelikler}>${govde.slice(ac[0].length, -kapa.length)}</${kokAdi}>`;
}

/** Uyumsoft mesajlarındaki satır sonu kodlarını ve sunucu etiketini temizler */
export const mesajTemizle = (m: string) =>
  m.replace(/&#x?[dDaA];|&#1[03];/g, "\n").replace(/\.?EFT-[A-Z]+\s*$/gm, "").split("\n").map((x) => x.trim()).filter((x, i, a) => x && a.indexOf(x) === i).join("\n");

export type UyumsoftYanit = { basarili: boolean; mesaj: string; sonuc: D };

/** Yanıttaki <İşlemResult> düğümü; IsSucceded=false ise mesajla hata */
export function uyumsoftYanitOku(islem: string, xml: string): UyumsoftYanit {
  const doc = ayristirici.parse(xml) as D;
  const govde = (doc.Envelope as D | undefined)?.Body as D | undefined;
  if (!govde) throw new Error("Uyumsoft'tan anlaşılmayan yanıt geldi.");
  if (govde.Fault) {
    const f = govde.Fault as D;
    const neden = (f.faultstring as string | D | undefined) ?? (f.Reason as D | undefined)?.Text ?? "";
    throw new Error(`Uyumsoft hatası: ${typeof neden === "object" ? String((neden as D)["#text"] ?? "") : String(neden)}`.trim());
  }
  const sonuc = ((govde[`${islem}Response`] as D | undefined)?.[`${islem}Result`] ?? {}) as D;
  return { basarili: String(sonuc["@IsSucceded"]) === "true", mesaj: mesajTemizle(String(sonuc["@Message"] ?? "")), sonuc };
}

/** Bağlantı hiç kurulamadıysa istek karşıya ulaşmamıştır */
const ULASMADI = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT", "CERT_HAS_EXPIRED", "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "ERR_TLS_CERT_ALTNAME_INVALID"]);
function ulasmadiMi(e: unknown): boolean {
  const n = (e as { cause?: { code?: string; errors?: { code?: string }[] } }).cause;
  if (n?.errors?.length) return n.errors.every((x) => ULASMADI.has(x.code ?? ""));
  return ULASMADI.has(n?.code ?? "");
}
export const BOS = (ad: string) => `<${ad} xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>`;
const durumCevir = (kod: unknown, mesaj: unknown): BelgeDurumu => ({ durum: DURUM[String(kod)] ?? "BEKLIYOR", aciklama: mesajTemizle(String(mesaj ?? "")) });

const DURUM: Record<string, BelgeDurumu["durum"]> = {
  Draft: "BEKLIYOR", Queued: "BEKLIYOR", Processing: "BEKLIYOR", NotPrepared: "BEKLIYOR", NotSend: "BEKLIYOR", WaitingForAprovement: "ILETILDI",
  SentToGib: "ILETILDI", Approved: "KABUL", Declined: "RED", Return: "RED", Canceled: "IPTAL", EArchivedCanceled: "IPTAL", Error: "HATA",
};

/** Servise istek: yanıt alınamazsa BelirsizSonuc, bağlantı hiç kurulamadıysa düz hata */
export async function uyumsoftCagir(o: { adres: string; arayuz: "IIntegration" | "IDespatchIntegration"; kullanici: string; sifre: string; fetch?: typeof fetch }, islem: string, govde = ""): Promise<UyumsoftYanit> {
  if (denemeMi()) throw new Error("Deneme programında Uyumsoft'a bağlanılmaz.");
  const f = o.fetch ?? fetch;
  let yanit: Response;
  try {
    yanit = await f(o.adres, {
      method: "POST",
      headers: { "Content-Type": "text/xml; charset=utf-8", SOAPAction: `"${NS}${o.arayuz}/${islem}"` },
      body: uyumsoftZarf(islem, govde, o.kullanici, o.sifre),
      signal: AbortSignal.timeout(60_000),
    });
  } catch (e) {
    const m = `Uyumsoft'a bağlanılamadı: ${(e as Error).message}`;
    throw ulasmadiMi(e) ? new Error(m) : new BelirsizSonuc(m);
  }
  let metin: string;
  try {
    metin = await yanit.text();
  } catch (e) {
    throw new BelirsizSonuc(`Uyumsoft yanıtı yarıda kesildi: ${(e as Error).message}`);
  }
  if (!metin.includes("Envelope")) throw new BelirsizSonuc(`Uyumsoft yanıtı okunamadı (HTTP ${yanit.status}).`);
  return uyumsoftYanitOku(islem, metin);
}

export class UyumsoftSaglayici implements EBelgeSaglayici {
  readonly ad = "Uyumsoft";
  readonly test: boolean;
  private readonly adres: string;
  constructor(private readonly o: { ortam: "TEST" | "CANLI"; kullanici: string; sifre: string; fetch?: typeof fetch }) {
    this.test = o.ortam === "TEST";
    this.adres = UYUMSOFT_ADRES[o.ortam];
    if (!o.kullanici || !o.sifre) throw new Error("Uyumsoft web servis kullanıcı adı ve şifresi girilmemiş (Ayarlar → E-fatura).");
  }

  private cagir(islem: string, govde = "") {
    return uyumsoftCagir({ ...this.o, adres: this.adres, arayuz: "IIntegration" }, islem, govde);
  }

  private async basarili(islem: string, govde = "") {
    const y = await this.cagir(islem, govde);
    if (!y.basarili) throw new Error(`Uyumsoft: ${y.mesaj || "işlem başarısız"}`);
    return y.sonuc;
  }

  async hesapBilgisi(): Promise<HesapBilgisi> {
    const m = (dizi((await this.basarili("WhoAmI")).Value)[0]?.Customer as D | undefined) ?? {};
    return { unvan: String(m.Name ?? ""), vkn: String(m.VkTckNo ?? ""), vergiDairesi: m.TaxOffice ? String(m.TaxOffice) : null };
  }

  async mukellefSorgula(vknTckn: string): Promise<MukellefBilgisi> {
    const no = vknTckn.replace(/\D/g, "");
    const kayitli = await this.basarili("IsEInvoiceUser", `<vknTckn>${no}</vknTckn><alias></alias>`);
    if (String(kayitli["@Value"]) !== "true") return { mukellef: false, etiketler: [] };
    const a = await this.cagir("GetUserAliasses", `<vknTckn>${no}</vknTckn>`);
    const v = dizi(a.sonuc.Value)[0] ?? {};
    const etiketler = dizi(v.ReceiverboxAliases).filter((x) => String(x["@Enabled"]) !== "false" && !x["@SystemDeleteDate"]).map((x) => String(x["@Alias"] ?? ""))
      .filter((x) => x.startsWith("urn:mail:"));
    return { mukellef: true, unvan: ((v.Definition as D | undefined)?.["@Title"] as string | undefined) ?? null, etiketler };
  }

  /** GİB şematron denetimi, göndermeden. Numarayı Uyumsoft vereceği için boş numara denetimde geçici değerle doldurulur. */
  async dogrula(xml: string): Promise<string[]> {
    if (!/<cbc:ProfileID>[^<]*<\/cbc:ProfileID><cbc:ID>/.test(xml)) xml = xml.replace("</cbc:ProfileID>", `</cbc:ProfileID><cbc:ID>ABC${new Date().getFullYear()}000000001</cbc:ID>`);
    const y = await this.cagir("ValidateInvoice", faturaGom(xml, "invoice"));
    if (y.basarili && String(y.sonuc["@Value"]) !== "false") return [];
    const satirlar = y.mesaj.split("\n").filter((m) => m && !/^SCHEMATRON KONTROL/i.test(m));
    return satirlar.length ? satirlar : [y.mesaj || "Fatura GİB denetiminden geçmedi."];
  }

  async faturaGonder(g: GonderimGirdisi): Promise<GonderimSonucu> {
    const hedef = g.eArsiv ? "" : `<TargetCustomer${g.aliciEtiket ? ` Alias="${kac(g.aliciEtiket)}"` : ""}/>`;
    const arsiv = g.eArsiv ? '<EArchiveInvoiceInfo DeliveryType="Electronic"/>' : "";
    const bildirim = g.eArsiv && g.aliciEposta ? `<Notification><Mailing EnableNotification="true" To="${kac(g.aliciEposta)}"/></Notification>` : "";
    const govde =
      `<invoices><InvoiceInfo LocalDocumentId="${kac(g.uuid)}">` +
      faturaGom(g.xml) +
      hedef +
      arsiv +
      `<Scenario>${g.eArsiv ? "eArchive" : "eInvoice"}</Scenario>` +
      bildirim +
      `<CreateDateUtc>${new Date().toISOString()}</CreateDateUtc>` +
      "</InvoiceInfo></invoices>";
    const s = await this.basarili("SendInvoice", govde);
    const k = dizi(s.Value)[0];
    if (!k) throw new BelirsizSonuc("Uyumsoft faturayı aldı ama numara dönmedi.");
    return { uuid: String(k["@Id"] ?? g.uuid), belgeNo: (k["@Number"] as string | undefined) ?? null, durum: "BEKLIYOR" };
  }

  async gonderilenBul(uuid: string): Promise<GonderilenBelge | null> {
    const sorgu =
      '<query PageIndex="0" PageSize="1" OnlyNewestInvoices="false">' +
      ["ExecutionStartDate", "ExecutionEndDate", "CreateStartDate", "CreateEndDate", "Status"].map(BOS).join("") +
      `<InvoiceIds>${kac(uuid)}</InvoiceIds>` +
      ["SortColumn", "SortMode", "IsArchived"].map(BOS).join("") +
      `<IncludeTagList>false</IncludeTagList>${BOS("Scenario")}</query>`;
    const v = dizi((await this.basarili("GetOutboxInvoiceList", sorgu)).Value)[0];
    // süzgeç yok sayılsa bile başka faturanın numarası alınmaz
    const x = dizi(v?.Items).find((i) => String(i.DocumentId ?? "").toUpperCase() === uuid.toUpperCase());
    return x ? { ...durumCevir(x.Status, x.Message), belgeNo: x.InvoiceId ? String(x.InvoiceId) : null } : null;
  }

  async durumlar(uuidler: string[]): Promise<Map<string, BelgeDurumu>> {
    if (!uuidler.length) return new Map();
    const s = await this.basarili("QueryOutboxInvoiceStatus", `<invoiceIds>${uuidler.map((x) => `<string>${kac(x)}</string>`).join("")}</invoiceIds>`);
    return new Map(dizi(s.Value).map((v) => [String(v["@InvoiceId"] ?? "").toUpperCase(), durumCevir(v["@Status"], v["@Message"])]));
  }

  async arsivIptal(uuid: string, tarih: Date): Promise<void> {
    const y = await this.cagir("CancelEArchiveInvoice", `<request InvoiceId="${kac(uuid)}" CancelDate="${tarih.toISOString()}"/>`);
    // Uyumsoft iptal etmediğinde de IsSucceded=true döner; sonuç Value'dadır
    if (!y.basarili || String(y.sonuc["@Value"]) !== "true") throw new Error(`Uyumsoft: ${y.mesaj || "fatura iptal edilmedi"}`);
  }

  async pdfAl(uuid: string): Promise<Uint8Array> {
    const s = await this.basarili("GetOutboxInvoicePdf", `<invoiceId>${kac(uuid)}</invoiceId>`);
    const veri = (dizi(s.Value)[0]?.Data as string | undefined) ?? "";
    if (!veri) throw new Error("PDF henüz hazır değil.");
    return Uint8Array.from(Buffer.from(veri, "base64"));
  }

  async gelenFaturalar(baslangic: Date, bitis: Date): Promise<GelenFatura[]> {
    const sonuc: GelenFatura[] = [];
    for (let sayfa = 0; sayfa < 50; sayfa++) {
      const sorgu =
        `<query PageIndex="${sayfa}" PageSize="100" OnlyNewestInvoices="false">` +
        `<ExecutionStartDate xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/><ExecutionEndDate xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>` +
        `<CreateStartDate>${baslangic.toISOString()}</CreateStartDate><CreateEndDate>${bitis.toISOString()}</CreateEndDate>` +
        `<Status xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/><SortColumn xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/><SortMode xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/><IsArchived xsi:nil="true" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>` +
        "<IncludeTagList>false</IncludeTagList></query>";
      const s = await this.basarili("GetInboxInvoiceList", sorgu);
      const v = dizi(s.Value)[0] ?? {};
      for (const x of dizi(v.Items))
        sonuc.push({
          uuid: String(x.DocumentId ?? ""), // Uyumsoft'ta InvoiceId fatura numarası, DocumentId ETTN
          belgeNo: String(x.InvoiceId ?? ""),
          gonderenVkn: String(x.TargetTcknVkn ?? ""),
          gonderenUnvan: String(x.TargetTitle ?? ""),
          tarih: String(x.ExecutionDate ?? x.CreateDateUtc ?? "").slice(0, 10),
          tutar: x.PayableAmount !== undefined ? Number(x.PayableAmount) : null,
          paraBirimi: (x.DocumentCurrencyCode as string | undefined) ?? null,
        });
      if (sayfa + 1 >= Number(v["@TotalPages"] ?? 0)) break;
    }
    return sonuc;
  }

  async gelenFaturaXml(uuid: string): Promise<string> {
    const s = await this.basarili("GetInboxInvoiceData", `<invoiceId>${kac(uuid)}</invoiceId>`);
    const veri = (dizi(s.Value)[0]?.Data as string | undefined) ?? "";
    if (!veri) throw new Error("Fatura içeriği alınamadı.");
    return Buffer.from(veri, "base64").toString("utf8");
  }
}

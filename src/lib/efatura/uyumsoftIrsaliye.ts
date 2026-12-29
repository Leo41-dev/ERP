import { BelirsizSonuc, type BelgeDurumu, type EIrsaliyeSaglayici, type GonderilenBelge, type GonderimSonucu, type IrsaliyeGonderimi, type MukellefBilgisi } from "./saglayici";
import { belgeGom, BOS, dizi, kac, mesajTemizle, uyumsoftCagir, type D } from "./uyumsoft";

/** Uyumsoft e-irsaliye servisi (DespatchIntegration). Kullanıcı bilgisi ve zarf e-faturayla aynıdır. */
export const UYUMSOFT_IRSALIYE_ADRES = {
  TEST: "https://efatura-test.uyumsoft.com.tr/Services/DespatchIntegration",
  CANLI: "https://efatura.uyumsoft.com.tr/Services/DespatchIntegration",
} as const;

const DURUM: Record<string, BelgeDurumu["durum"]> = {
  Draft: "BEKLIYOR", Queued: "BEKLIYOR", Processing: "BEKLIYOR", SentToGib: "ILETILDI", WaitingForApprovement: "ILETILDI",
  Approved: "KABUL", PartialApproved: "KABUL", Canceled: "IPTAL", Deleted: "IPTAL", Error: "HATA",
};
const durumCevir = (kod: unknown, mesaj: unknown): BelgeDurumu => {
  const m = mesajTemizle(String(mesaj ?? ""));
  return { durum: DURUM[String(kod)] ?? "BEKLIYOR", aciklama: String(kod) === "PartialApproved" ? ["Alıcı malın bir kısmını kabul etti.", m].filter(Boolean).join("\n") : m };
};

export class UyumsoftIrsaliye implements EIrsaliyeSaglayici {
  readonly ad = "Uyumsoft";
  readonly test: boolean;
  constructor(private readonly o: { ortam: "TEST" | "CANLI"; kullanici: string; sifre: string; fetch?: typeof fetch }) {
    this.test = o.ortam === "TEST";
    if (!o.kullanici || !o.sifre) throw new Error("Uyumsoft web servis kullanıcı adı ve şifresi girilmemiş (Ayarlar → E-fatura).");
  }

  private cagir(islem: string, govde: string) {
    return uyumsoftCagir({ ...this.o, adres: UYUMSOFT_IRSALIYE_ADRES[this.o.ortam], arayuz: "IDespatchIntegration" }, islem, govde);
  }
  private async basarili(islem: string, govde: string) {
    const y = await this.cagir(islem, govde);
    if (!y.basarili) throw new Error(`Uyumsoft: ${y.mesaj || "işlem başarısız"}`);
    return y.sonuc;
  }

  async mukellefSorgula(vknTckn: string): Promise<MukellefBilgisi> {
    const no = vknTckn.replace(/\D/g, "");
    const kayitli = await this.basarili("IsEDespatchUser", `<vknTckn>${no}</vknTckn><alias></alias>`);
    if (String(kayitli["@Value"]) !== "true") return { mukellef: false, etiketler: [] };
    const v = dizi((await this.basarili("GetUserAliasses", `<vknTckn>${no}</vknTckn>`)).Value)[0] ?? {};
    const etiketler = dizi(v.DespatchReceiverboxAliases).filter((x) => String(x["@Enabled"]) !== "false" && !x["@SystemDeleteDate"]).map((x) => String(x["@Alias"] ?? "")).filter((x) => x.startsWith("urn:mail:"));
    return { mukellef: true, unvan: ((v.Definition as D | undefined)?.["@Title"] as string | undefined) ?? null, etiketler };
  }

  /** Göndermeden GİB denetimi. Servisteki işlemin adı "ValidateDespath" diye yazılmıştır. */
  async dogrula(xml: string): Promise<string[]> {
    if (!/<cbc:ProfileID>[^<]*<\/cbc:ProfileID><cbc:ID>/.test(xml)) xml = xml.replace("</cbc:ProfileID>", `</cbc:ProfileID><cbc:ID>ABC${new Date().getFullYear()}000000001</cbc:ID>`);
    const y = await this.cagir("ValidateDespath", belgeGom(xml, "DespatchAdvice", "despatch"));
    if (y.basarili && String(y.sonuc["@Value"]) !== "false") return [];
    const satirlar = y.mesaj.split("\n").filter((m) => m && !/^SCHEMATRON KONTROL/i.test(m));
    return satirlar.length ? satirlar : [y.mesaj || "İrsaliye GİB denetiminden geçmedi."];
  }

  async irsaliyeGonder(g: IrsaliyeGonderimi): Promise<GonderimSonucu> {
    const govde =
      `<despatches><DespatchInfo LocalDocumentId="${kac(g.uuid)}">` +
      belgeGom(g.xml, "DespatchAdvice") +
      `<TargetCustomer VknTckn="${kac(g.alici.no)}" Alias="${kac(g.alici.etiket)}" Title="${kac(g.alici.unvan)}"/>` +
      (g.aliciEposta ? `<Notification><Mailing EnableNotification="true" To="${kac(g.aliciEposta)}"/></Notification>` : "") +
      "</DespatchInfo></despatches>";
    const k = dizi((await this.basarili("SendDespatch", govde)).Value)[0];
    if (!k) throw new BelirsizSonuc("Uyumsoft irsaliyeyi aldı ama numara dönmedi.");
    return { uuid: String(k["@Id"] ?? g.uuid), belgeNo: (k["@Number"] as string | undefined) ?? null, durum: "BEKLIYOR" };
  }

  async gonderilenBul(uuid: string): Promise<GonderilenBelge | null> {
    const sorgu =
      '<query PageIndex="0" PageSize="1" IsOnlyNewReceiptAdvice="false">' +
      ["ExecutionStartDate", "ExecutionEndDate", "ActualDespatchStartDate", "ActualDespatchEndDate", "CreateStartDate", "CreateEndDate"].map(BOS).join("") +
      `<DespatchIds>${kac(uuid)}</DespatchIds>` +
      ["SortColumn", "SortMode", "IsArchived", "ReceiptAdviceStartDate", "ReceiptAdviceEndDate"].map(BOS).join("") +
      "</query>";
    const v = dizi((await this.basarili("GetOutboxDespatchList", sorgu)).Value)[0];
    // süzgeç yok sayılsa bile başka irsaliyenin numarası alınmaz
    const x = dizi(v?.Items).find((i) => String(i.DespatchId ?? "").toUpperCase() === uuid.toUpperCase());
    return x ? { ...durumCevir(x.StatusEnum, x.Message), belgeNo: x.DespatchNumber ? String(x.DespatchNumber) : null } : null;
  }

  async durumlar(uuidler: string[]): Promise<Map<string, BelgeDurumu>> {
    if (!uuidler.length) return new Map();
    const s = await this.basarili("QueryOutboxDespatchStatus", `<despatchIds>${uuidler.map((x) => `<string>${kac(x)}</string>`).join("")}</despatchIds>`);
    return new Map(dizi(s.Value).map((v) => [String(v["@DespatchId"] ?? "").toUpperCase(), durumCevir(v["@StatusEnum"], v["@Message"])]));
  }

  async pdfAl(uuid: string): Promise<Uint8Array> {
    const veri = (dizi((await this.basarili("GetOutboxDespatchPdf", `<despatchId>${kac(uuid)}</despatchId>`)).Value)[0]?.Data as string | undefined) ?? "";
    if (!veri) throw new Error("PDF henüz hazır değil.");
    return Uint8Array.from(Buffer.from(veri, "base64"));
  }
}

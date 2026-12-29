import { adres, adSoyadAyir, e, kac, kimlik, NIHAI_TUKETICI_TCKN, ondalik, taraf, type Taraf } from "./ubl";

/**
 * UBL-TR 2.1 e-İrsaliye (DespatchAdvice) XML'i. Saf. Kurallar: GİB e-İrsaliye Uygulama Kılavuzu v1.1 (16.07.2020).
 * Eleman sırası şemadaki sıradır.
 */

/** e-İrsaliyeye kayıtlı olmayan alıcının irsaliyesi GİB'in bu alıcısına iletilir; belgede gerçek alıcı yazar */
export const SANAL_ALICI_VKN = "3900892152";

export type IrsaliyeGirdisi = {
  uuid: string;
  belgeNo?: string | null; // boşsa entegratör verir
  duzenleme: Date;
  sevk: Date;
  gonderen: Taraf;
  alici: Taraf;
  teslim: { adres: string; il: string; ilce: string | null; postaKodu: string | null };
  plaka: string | null;
  sofor: { ad: string; tckn: string | null } | null;
  tasiyici: { unvan: string; vkn: string | null } | null;
  satirlar: { aciklama: string; miktar: number; birim: string; kod?: string | null; sase?: string | null; motorNo?: string | null }[];
  notlar?: string[];
  fatura?: { no: string; tarih: Date } | null; // faturası sevkten önce kesildiyse
};

/** UN/ECE Rec 20 birim kodları */
const BIRIM_KODU: Record<string, string> = { Adet: "C62", Takım: "SET", Çift: "PR", Litre: "LTR", Kg: "KGM", Metre: "MTR", Paket: "PA", Saat: "HUR" };
// belge saati bilgisayarın saat diliminden bağımsız, Türkiye saatidir
const tr = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString();
const gun = (d: Date) => tr(d).slice(0, 10);
const saat = (d: Date) => tr(d).slice(11, 19);

/** Gönderimden önce denetim: boş liste = gönderilebilir */
export function irsaliyeDenetle(g: IrsaliyeGirdisi): string[] {
  const h: string[] = [];
  if (kimlik(g.gonderen).no === NIHAI_TUKETICI_TCKN) h.push("Firmanın VKN/TCKN'si eksik (Ayarlar → Genel → Firma).");
  if (!g.gonderen.vergiDairesi) h.push("Firmanın vergi dairesi eksik.");
  if (!g.gonderen.il || !g.gonderen.ilce) h.push("Firmanın il ve ilçesi eksik (Ayarlar → E-fatura).");
  if (kimlik(g.alici).no === NIHAI_TUKETICI_TCKN) h.push("Alıcının VKN veya TCKN'si eksik (müşteri kartı).");
  if (!g.alici.il || !g.alici.ilce) h.push("Alıcının il ve ilçesi eksik (müşteri kartı).");
  if (!g.teslim.ilce) h.push("Teslim adresinin ilçesi eksik (Sevk bilgilerini düzelt).");
  if (!g.teslim.postaKodu) h.push("Teslim adresinin posta kodu eksik; e-irsaliyede zorunlu (Sevk bilgilerini düzelt).");
  if (!g.satirlar.length) h.push("İrsaliyede satır yok.");
  if (g.sevk < g.duzenleme) h.push("Fiili sevk zamanı geçmiş; e-irsaliye mal yola çıkmadan gönderilir. Mal çıkmadıysa sevk zamanını düzeltin.");
  if (!g.tasiyici?.vkn && !(g.plaka && g.sofor?.tckn)) h.push("Taşıyan bilgisi eksik: ya plaka, şoförün adı ve TCKN'si ya da kargo / nakliye firmasının unvanı ve VKN'si yazılmalı.");
  return h;
}

export function irsaliyeXml(g: IrsaliyeGirdisi): string {
  const gk = kimlik(g.gonderen);
  const sofor = g.sofor?.tckn ? adSoyadAyir(g.sofor.ad) : null;
  const tasima =
    (g.plaka ? `<cac:TransportMeans><cac:RoadTransport><cbc:LicensePlateID schemeID="PLAKA">${kac(g.plaka)}</cbc:LicensePlateID></cac:RoadTransport></cac:TransportMeans>` : "") +
    (sofor ? `<cac:DriverPerson>${e("cbc:FirstName", sofor.ad)}${e("cbc:FamilyName", sofor.soyad)}${e("cbc:Title", "Şoför")}${e("cbc:NationalityID", g.sofor!.tckn)}</cac:DriverPerson>` : "");
  const tk = g.tasiyici?.vkn ?? "";
  const tasiyici = tk ? taraf({ unvan: g.tasiyici!.unvan, vkn: tk.length === 10 ? tk : null, tckn: tk.length === 11 ? tk : null, il: g.gonderen.il, ilce: g.gonderen.ilce }).replace(/^<cac:Party>/, "<cac:CarrierParty>").replace(/<\/cac:Party>$/, "</cac:CarrierParty>") : "";
  const teslim: Taraf = { unvan: "", adres: g.teslim.adres, il: g.teslim.il, ilce: g.teslim.ilce, postaKodu: g.teslim.postaKodu };
  const satirlar = g.satirlar.map((s, i) => {
    const arac = [s.sase ? `ŞASİ NO: ${s.sase}` : "", s.motorNo ? `MOTOR NO: ${s.motorNo}` : ""].filter(Boolean).join(" ");
    return (
      "<cac:DespatchLine>" +
      e("cbc:ID", i + 1) +
      e("cbc:Note", arac) +
      `<cbc:DeliveredQuantity unitCode="${BIRIM_KODU[s.birim] ?? "C62"}">${ondalik(s.miktar, 3)}</cbc:DeliveredQuantity>` +
      `<cac:OrderLineReference>${e("cbc:LineID", i + 1)}</cac:OrderLineReference>` +
      "<cac:Item>" +
      e("cbc:Description", arac) +
      e("cbc:Name", s.aciklama) +
      (s.kod ? `<cac:SellersItemIdentification>${e("cbc:ID", s.kod)}</cac:SellersItemIdentification>` : "") +
      (s.sase || s.motorNo ? `<cac:ItemInstance>${e("cbc:ProductTraceID", s.motorNo)}${e("cbc:SerialID", s.sase)}</cac:ItemInstance>` : "") +
      "</cac:Item></cac:DespatchLine>"
    );
  }).join("");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<DespatchAdvice xmlns="urn:oasis:names:specification:ubl:schema:xsd:DespatchAdvice-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2" xmlns:ext="urn:oasis:names:specification:ubl:schema:xsd:CommonExtensionComponents-2">' +
    "<ext:UBLExtensions><ext:UBLExtension><ext:ExtensionContent/></ext:UBLExtension></ext:UBLExtensions>" +
    "<cbc:UBLVersionID>2.1</cbc:UBLVersionID>" +
    "<cbc:CustomizationID>TR1.2.1</cbc:CustomizationID>" +
    "<cbc:ProfileID>TEMELIRSALIYE</cbc:ProfileID>" +
    e("cbc:ID", g.belgeNo) +
    "<cbc:CopyIndicator>false</cbc:CopyIndicator>" +
    e("cbc:UUID", g.uuid.toUpperCase()) +
    e("cbc:IssueDate", gun(g.duzenleme)) +
    e("cbc:IssueTime", saat(g.duzenleme)) +
    e("cbc:DespatchAdviceTypeCode", "SEVK") +
    (g.notlar ?? []).filter((n) => n.trim()).map((n) => e("cbc:Note", n)).join("") +
    e("cbc:LineCountNumeric", g.satirlar.length) +
    (g.fatura ? `<cac:AdditionalDocumentReference>${e("cbc:ID", g.fatura.no)}${e("cbc:IssueDate", gun(g.fatura.tarih))}${e("cbc:DocumentType", "FATURA")}</cac:AdditionalDocumentReference>` : "") +
    "<cac:Signature>" +
    `<cbc:ID schemeID="VKN_TCKN">${gk.no}</cbc:ID>` +
    `<cac:SignatoryParty><cac:PartyIdentification><cbc:ID schemeID="${gk.sema}">${gk.no}</cbc:ID></cac:PartyIdentification>${adres(g.gonderen)}</cac:SignatoryParty>` +
    "<cac:DigitalSignatureAttachment><cac:ExternalReference><cbc:URI>#Signature</cbc:URI></cac:ExternalReference></cac:DigitalSignatureAttachment>" +
    "</cac:Signature>" +
    `<cac:DespatchSupplierParty>${taraf(g.gonderen)}</cac:DespatchSupplierParty>` +
    `<cac:DeliveryCustomerParty>${taraf(g.alici)}</cac:DeliveryCustomerParty>` +
    "<cac:Shipment><cbc:ID>1</cbc:ID>" +
    '<cac:GoodsItem><cbc:ValueAmount currencyID="TRY">0</cbc:ValueAmount></cac:GoodsItem>' +
    (tasima ? `<cac:ShipmentStage>${tasima}</cac:ShipmentStage>` : "") +
    `<cac:Delivery>${adres(teslim).replace("<cac:PostalAddress>", "<cac:DeliveryAddress>").replace("</cac:PostalAddress>", "</cac:DeliveryAddress>")}${tasiyici}` +
    `<cac:Despatch>${e("cbc:ActualDespatchDate", gun(g.sevk))}${e("cbc:ActualDespatchTime", saat(g.sevk))}</cac:Despatch></cac:Delivery>` +
    "</cac:Shipment>" +
    satirlar +
    "</DespatchAdvice>"
  );
}

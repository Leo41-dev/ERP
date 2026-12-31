import { describe, expect, it } from "vitest";
import { XMLParser } from "fast-xml-parser";
import { irsaliyeSatirlari, serbestTur, sevkDogrula } from "../src/lib/dogrulama/irsaliye";
import { irsaliyeDenetle, irsaliyeXml, type IrsaliyeGirdisi } from "../src/lib/efatura/irsaliyeUbl";
import { EFATURA_AYAR_VARSAYILAN, satistanFatura } from "../src/lib/efatura/satistan";
import { faturaXml } from "../src/lib/efatura/ubl";
import { UyumsoftIrsaliye } from "../src/lib/efatura/uyumsoftIrsaliye";
import { donenMiktarlar, faturayaKalan, sevkKalani, sonFaturaGunu, trYerel, trZamani, urunToplami } from "../src/lib/irsaliyeHesap";
import { ROL_YETKILERI } from "../src/lib/yetki";

const UUID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const form = (l: Record<string, string | string[]>) => {
  const f = new FormData();
  for (const [a, d] of Object.entries(l)) for (const x of [d].flat()) f.append(a, x);
  return f;
};

describe("irsaliye kuralları", () => {
  it("zaman Türkiye saatiyle okunur, olmayan gün kabul edilmez", () => {
    const d = trZamani("2026-12-29T01:30")!;
    expect(d.toISOString()).toBe("2026-12-28T22:30:00.000Z");
    expect(trYerel(d)).toBe("2026-12-29T01:30");
    expect(trZamani("2026-02-31T10:00")).toBeNull();
    expect(trZamani("29.12.2026")).toBeNull();
  });
  it("fatura için son gün sevkten 7 gün sonradır, Türkiye gününe göre", () => {
    const sevk = trZamani("2026-12-01T00:10")!; // UTC'de önceki gün
    expect(sonFaturaGunu(sevk).toISOString().slice(0, 10)).toBe("2026-12-08");
    expect(faturayaKalan(sevk, trZamani("2026-12-08T23:50")!)).toBe(0);
    expect(faturayaKalan(sevk, trZamani("2026-12-09T00:05")!)).toBe(-1);
  });
  it("satıştan sevk edilebilecek kalan eksiye düşmez", () => {
    expect(sevkKalani({ miktar: 5, iade: 1, giden: 2.5 })).toBe(1.5);
    expect(sevkKalani({ miktar: 5, iade: 4, giden: 2 })).toBe(0);
  });
  it("satışa yazılmayan miktar geri gelmiş sayılır; satılan birkaç irsaliyeye sırayla dağılır", () => {
    const giden = [{ id: 1, urunId: 7, aracId: null, miktar: 3 }, { id: 2, urunId: 7, aracId: null, miktar: 4 }, { id: 3, urunId: null, aracId: 9, miktar: 1 }, { id: 4, urunId: null, aracId: null, miktar: 2 }];
    const d = donenMiktarlar(giden, [{ urunId: 7, aracId: null, miktar: 2 }, { urunId: 7, aracId: null, miktar: 3 }]);
    expect([...d]).toEqual([[1, 0], [2, 2], [3, 1], [4, 0]]);
    expect([...urunToplami(giden)]).toEqual([[7, 7]]);
  });
  it("varsayılan yetkiler: satış hazırlar, depo iptal de eder, servis göremez", () => {
    expect(ROL_YETKILERI.SATIS).toContain("irsaliye");
    expect(ROL_YETKILERI.SATIS).not.toContain("irsaliye.iptal");
    expect(ROL_YETKILERI.DEPO).toEqual(expect.arrayContaining(["irsaliye", "irsaliye.iptal"]));
    expect(ROL_YETKILERI.DEPO).not.toContain("irsaliye.gonder");
    expect(ROL_YETKILERI.SERVIS).not.toContain("irsaliye");
  });
});

describe("irsaliye formu", () => {
  const simdi = trZamani("2026-12-29T14:00")!;
  const tam = { teslimAdresi: "Atatürk Cd. 1", teslimIl: "Kocaeli", plaka: "41 abc 123" };
  it("tarih boşsa o andır; plaka ve metin düzenlenir", () => {
    const { veri, hatalar } = sevkDogrula(form(tam), { simdi });
    expect(hatalar).toEqual({});
    expect(veri).toMatchObject({ duzenleme: simdi, sevk: simdi, gecmis: false, teslimAdresi: "ATATÜRK CD. 1", plaka: "41ABC123", soforAd: null });
  });
  it("sevk düzenlemeden önce, düzenleme ileri olamaz", () => {
    expect(sevkDogrula(form({ ...tam, sevk: "2026-12-29T13:00" }), { simdi }).hatalar).toHaveProperty("sevk");
    expect(sevkDogrula(form({ ...tam, duzenleme: "2026-12-30T10:00" }), { simdi }).hatalar).toHaveProperty("duzenleme");
    expect(sevkDogrula(form({ ...tam, duzenleme: "2026-12-28T23:59" }), { simdi }).veri.gecmis).toBe(true);
  });
  it("adres zorunlu, kimlik ve posta kodu biçimi denetlenir", () => {
    expect(Object.keys(sevkDogrula(form({ soforTckn: "123", tasiyiciVkn: "12", teslimPosta: "41" }), { simdi }).hatalar).sort()).toEqual(["soforTckn", "tasiyiciVkn", "teslimAdresi", "teslimIl", "teslimPosta"]);
  });
  it("satıştan: miktarı boş satır bu sevkte gitmez, hepsi boşsa kaydedilmez", () => {
    expect(irsaliyeSatirlari(form({ s_kalem: ["11", "12"], s_miktar: ["1,5", ""] }), true)).toMatchObject({ satirlar: [{ satisKalemiId: 11, miktar: 1.5 }], hata: undefined });
    expect(irsaliyeSatirlari(form({ s_kalem: ["11"], s_miktar: ["0"] }), true).hata).toBeTruthy();
    expect(irsaliyeSatirlari(form({ s_kalem: ["11"], s_miktar: ["-1"] }), true).hata).toMatch(/geçersiz/);
  });
  it("tek başına: araç hep bir adettir, aynı ürün iki kez yazılamaz", () => {
    const f = (urun: string[], arac: string[], ad: string[], m: string[]) => form({ s_urun: urun, s_arac: arac, s_ad: ad, s_birim: ad.map(() => "Adet"), s_miktar: m });
    expect(irsaliyeSatirlari(f(["5", ""], ["", "8"], ["", ""], ["2", "7"]), false).satirlar).toMatchObject([{ urunId: 5, miktar: 2 }, { aracId: 8, miktar: 1 }]);
    expect(irsaliyeSatirlari(f(["5", "5"], ["", ""], ["", ""], ["1", "1"]), false).hata).toMatch(/zaten var/);
  });
  it("alış iadesi türü elle seçilemez", () => {
    expect(serbestTur("NAKIL")).toBe("NAKIL");
    expect(serbestTur("ALIS_IADE")).toBeNull();
    expect(serbestTur("toString")).toBeNull();
  });
});

const girdi: IrsaliyeGirdisi = {
  uuid: UUID, duzenleme: trZamani("2026-12-29T00:30")!, sevk: trZamani("2026-12-29T09:15")!,
  gonderen: { unvan: "ÖRNEK MOTORLU ARAÇLAR LTD. ŞTİ.", vkn: "1234567890", vergiDairesi: "Tepecik", adres: "Sanayi Cd. 1", il: "Kocaeli", ilce: "Başiskele" },
  alici: { unvan: "Ayşe Nur Kaya", tckn: "10000000146", adres: "Cumhuriyet Mh.", il: "Kocaeli", ilce: "İzmit" },
  teslim: { adres: "Depo & Şube", il: "Kocaeli", ilce: "İzmit", postaKodu: "41100" },
  plaka: "41ABC123", sofor: { ad: "Mehmet Ali Demir", tckn: "10000000146" }, tasiyici: null,
  satirlar: [{ aciklama: "CFORCE 625", miktar: 1, birim: "Adet", sase: "LCELDTZ48T6000123" }, { aciklama: "Yağ", miktar: 2.5, birim: "Litre", kod: "YAG1" }],
};

describe("e-irsaliye XML", () => {
  it("tarih ve saat Türkiye saatidir; araç, şoför, satırlar ve teslim adresi yazılır", () => {
    const x = new XMLParser({ removeNSPrefix: true, ignoreAttributes: false, attributeNamePrefix: "@", parseTagValue: false }).parse(irsaliyeXml(girdi)).DespatchAdvice;
    expect(x).toMatchObject({ ProfileID: "TEMELIRSALIYE", IssueDate: "2026-12-29", IssueTime: "00:30:00", DespatchAdviceTypeCode: "SEVK", LineCountNumeric: "2" });
    expect(x.Shipment.ShipmentStage.TransportMeans.RoadTransport.LicensePlateID["#text"]).toBe("41ABC123");
    expect(x.Shipment.ShipmentStage.DriverPerson).toMatchObject({ FirstName: "Mehmet Ali", FamilyName: "Demir", NationalityID: "10000000146" });
    expect(x.Shipment.Delivery.DeliveryAddress.PostalZone).toBe("41100");
    expect(x.Shipment.Delivery.Despatch).toEqual({ ActualDespatchDate: "2026-12-29", ActualDespatchTime: "09:15:00" });
    expect(x.DespatchLine.map((s: { DeliveredQuantity: Record<string, string> }) => [s.DeliveredQuantity["@unitCode"], Number(s.DeliveredQuantity["#text"])])).toEqual([["C62", 1], ["LTR", 2.5]]);
    expect(x.DespatchLine[0].Item.ItemInstance.SerialID).toBe("LCELDTZ48T6000123");
  });
  it("eksikler gönderimden önce bulunur; taşıyan ya araç ve şoför ya da firmadır", () => {
    expect(irsaliyeDenetle(girdi)).toEqual([]);
    expect(irsaliyeDenetle({ ...girdi, plaka: null, sofor: null, tasiyici: { unvan: "KARGO", vkn: "1234567890" } })).toEqual([]);
    expect(irsaliyeDenetle({ ...girdi, sofor: { ad: "X", tckn: null } })[0]).toMatch(/Taşıyan/);
    expect(irsaliyeDenetle({ ...girdi, sevk: trZamani("2026-12-28T10:00")!, teslim: { ...girdi.teslim, postaKodu: null } })).toHaveLength(2);
  });
  it("faturaya irsaliye numarası ve tarihi yazılır", () => {
    const { girdi: f } = satistanFatura({
      belgeNo: "STS1", tarih: new Date(2026, 11, 29, 12), paraBirimi: "TRY", kur: 1, genelToplam: 120, firma: { unvan: "ÖRNEK", vkn: "1234567890", vergiDairesi: "Tepecik", adres: "A", telefon: null, eposta: null },
      cari: { unvan: "Ayşe Kaya", tckn: "10000000146", vkn: null, vergiDairesi: null, il: "Kocaeli", ilce: "İzmit", acikAdres: "B", telefon: null, eposta: null },
      kalemler: [{ aciklama: "Kask", miktar: 1, tutar: 120, kdvOrani: 0.2, otvOrani: 0, vergiler: [], arac: null }], irsaliyeler: [{ no: "IRS2026000000007", tarih: girdi.sevk }],
    }, { ...EFATURA_AYAR_VARSAYILAN, il: "Kocaeli", ilce: "Başiskele" }, { uuid: UUID, aliciMukellef: false });
    expect(faturaXml(f)).toContain("<cac:DespatchDocumentReference><cbc:ID>IRS2026000000007</cbc:ID><cbc:IssueDate>2026-12-29</cbc:IssueDate></cac:DespatchDocumentReference>");
  });
});

describe("Uyumsoft e-irsaliye", () => {
  const ac = (yanitlar: Record<string, string>, istekler: { adres: string; govde: string }[] = []) => new UyumsoftIrsaliye({
    ortam: "TEST", kullanici: "a&b", sifre: "x",
    fetch: (async (adres: string, o: { headers: Record<string, string>; body: string }) => {
      istekler.push({ adres, govde: o.body });
      const i = /IDespatchIntegration\/(\w+)/.exec(o.headers.SOAPAction)![1];
      return new Response(`<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><${i}Response xmlns="http://tempuri.org/"><${i}Result ${yanitlar[i]}</${i}Result></${i}Response></s:Body></s:Envelope>`);
    }) as unknown as typeof fetch,
  });
  const alici = { no: "3900892152", etiket: "urn:mail:irsaliyepk@gib.gov.tr", unvan: "Ayşe & Kaya" };
  it("irsaliyeyi alıcının etiketiyle test adresine gönderir, numarayı okur", async () => {
    const istekler: { adres: string; govde: string }[] = [];
    const s = await ac({ SendDespatch: `IsSucceded="true"><Value Id="${UUID}" Number="IRS2026000000001"/>` }, istekler).irsaliyeGonder({ xml: irsaliyeXml(girdi), uuid: UUID, alici });
    expect(s).toMatchObject({ uuid: UUID, belgeNo: "IRS2026000000001" });
    expect(istekler[0].adres).toContain("efatura-test.uyumsoft.com.tr");
    expect(istekler[0].govde).toContain('Alias="urn:mail:irsaliyepk@gib.gov.tr"');
    expect(() => new XMLParser().parse(istekler[0].govde, true)).not.toThrow();
  });
  it("numara dönmezse sonucu bilinmiyor sayılır, yeniden gönderilmez", async () => {
    await expect(ac({ SendDespatch: 'IsSucceded="true">' }).irsaliyeGonder({ xml: irsaliyeXml(girdi), uuid: UUID, alici })).rejects.toThrow(/numara dönmedi/);
  });
  it("başka irsaliyenin kaydı bu irsaliye sanılmaz", async () => {
    const liste = (id: string) => `IsSucceded="true"><Value><Items><DespatchId>${id}</DespatchId><DespatchNumber>IRS1</DespatchNumber><StatusEnum>Approved</StatusEnum></Items></Value>`;
    expect(await ac({ GetOutboxDespatchList: liste("baska") }).gonderilenBul(UUID)).toBeNull();
    expect(await ac({ GetOutboxDespatchList: liste(UUID.toUpperCase()) }).gonderilenBul(UUID)).toMatchObject({ durum: "KABUL", belgeNo: "IRS1" });
  });
});

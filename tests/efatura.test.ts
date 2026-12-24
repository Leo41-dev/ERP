import { describe, expect, it } from "vitest";
import { XMLParser } from "fast-xml-parser";
import { faturaOku } from "../src/lib/fatura/oku";
import { alisIadesinden, EFATURA_AYAR_VARSAYILAN, satistanFatura, testIcinMaskele, type AlisIadeKaynagi, type SatisKaynagi } from "../src/lib/efatura/satistan";
import { bulunamayan, dusurmeYolu, sonucSorulabilir } from "../src/lib/efatura/durum";
import { BelirsizSonuc } from "../src/lib/efatura/saglayici";
import { UyumsoftSaglayici } from "../src/lib/efatura/uyumsoft";
import { adSoyadAyir, faturaDenetle, faturaToplamlari, faturaXml, gibFaturaNo } from "../src/lib/efatura/ubl";

const UUID = "3f2504e0-4f89-41d3-9a0c-0305e82c3301";
const ayar = { ...EFATURA_AYAR_VARSAYILAN, il: "Kocaeli", ilce: "Başiskele" };
const firma = { unvan: "ÖRNEK MOTORLU ARAÇLAR LTD. ŞTİ.", vkn: "1234567890", vergiDairesi: "Tepecik", adres: "Sanayi Cd. No:1", telefon: "02620000000", eposta: "info@ornek.com" };
const bireysel = { unvan: "Ayşe Nur Kaya", tckn: "10000000146", vkn: null, vergiDairesi: null, il: "Kocaeli", ilce: "İzmit", acikAdres: "Cumhuriyet Mh.", telefon: "5321234567", eposta: null };

const aracSatisi = (genelToplam = 1_296_000): SatisKaynagi => ({
  belgeNo: "STS2026000042",
  tarih: new Date(2026, 11, 23, 14, 5, 0),
  paraBirimi: "TRY",
  kur: 1,
  genelToplam,
  firma,
  cari: bireysel,
  kalemler: [
    {
      aciklama: "CFMOTO CFORCE 625",
      miktar: 1,
      tutar: genelToplam,
      kdvOrani: 0.2,
      otvOrani: 0.08,
      vergiler: [],
      arac: { sase: "LCELDTZ48T6000123", motorNo: "191R123456", marka: "CFMOTO", model: "CFORCE 625" },
    },
  ],
});

const xmlOku = (xml: string) => new XMLParser({ removeNSPrefix: true, ignoreAttributes: false, attributeNamePrefix: "@", parseTagValue: false }).parse(xml).Invoice;

describe("e-fatura: satıştan UBL-TR", () => {
  it("ÖTV'li araç: 9077 kodu, ÖTV KDV matrahına girer, toplam satışa eşit", () => {
    const { girdi, uyarilar } = satistanFatura(aracSatisi(), ayar, { uuid: UUID, aliciMukellef: false });
    expect(uyarilar).toEqual([]);
    expect(girdi.profil).toBe("EARSIVFATURA");
    const s = girdi.satirlar[0];
    // 1.296.000 = M · 1,08 · 1,20 → M = 1.000.000, ÖTV 80.000, KDV 216.000
    expect(s.matrah).toBe(1_000_000);
    expect(s.vergiler).toEqual([expect.objectContaining({ kod: "9077", oran: 0.08, tutar: 80_000 })]);
    expect(s.kdv).toBe(216_000);
    expect(faturaToplamlari(girdi)).toMatchObject({ matrah: 1_000_000, vergilerDahil: 1_296_000, odenecek: 1_296_000 });

    const x = xmlOku(faturaXml(girdi));
    expect(x.ProfileID).toBe("EARSIVFATURA");
    expect(x.UUID).toBe(UUID.toUpperCase());
    expect(x.IssueDate).toBe("2026-12-23");
    expect(x.LegalMonetaryTotal.PayableAmount["#text"]).toBe("1296000.00");
    const kdv = x.TaxTotal.TaxSubtotal.find((t: { TaxCategory: { TaxScheme: { TaxTypeCode: string } } }) => t.TaxCategory.TaxScheme.TaxTypeCode === "0015");
    expect(kdv.TaxableAmount["#text"]).toBe("1080000.00");
    expect(x.AccountingCustomerParty.Party.Person).toEqual({ FirstName: "Ayşe Nur", FamilyName: "Kaya" });
  });

  it("alıcı mükellefse ayardaki senaryo", () => {
    const k = aracSatisi();
    k.cari = { ...bireysel, unvan: "ABC TURİZM A.Ş.", tckn: null, vkn: "9876543210", vergiDairesi: "Kocaeli" };
    const { girdi } = satistanFatura(k, { ...ayar, senaryo: "TICARIFATURA" }, { uuid: UUID, aliciMukellef: true });
    expect(girdi.profil).toBe("TICARIFATURA");
    expect(girdi.satirlar[0].vergiler?.[0].kod).toBe("9077");
    const x = xmlOku(faturaXml(girdi));
    expect(x.AccountingCustomerParty.Party.PartyName.Name).toBe("ABC TURİZM A.Ş.");
    expect(x.AccountingCustomerParty.Party.Person).toBeUndefined();
  });

  it("üretilen fatura kendi fatura okuyucumuzla okunur (şase, motor, KDV, ÖTV)", () => {
    const { girdi } = satistanFatura(aracSatisi(), ayar, { uuid: UUID, aliciMukellef: true, belgeNo: gibFaturaNo("KRT", 2026, 7) });
    const o = faturaOku(faturaXml(girdi));
    if (!o.ok) throw new Error(o.hata);
    expect(o.faturaNo).toBe("KRT2026000000007");
    expect(o.saticiVkn).toBe("1234567890");
    expect(o.araclar).toHaveLength(1);
    expect(o.araclar[0]).toMatchObject({ sase: "LCELDTZ48T6000123", kdvOrani: 0.2, otvOrani: 0.08, birimFiyat: 1_000_000 });
  });

  it("KDV tevkifatı: TEVKIFAT tipi, ödenecek tutardan düşer", () => {
    const k = aracSatisi(12_000);
    k.kalemler = [
      {
        aciklama: "Bakım işçiliği",
        miktar: 1,
        tutar: 12_000,
        kdvOrani: 0.2,
        otvOrani: 0,
        urunKodu: "ISC-01",
        vergiler: [{ ad: "KDV tevkifatı 5/10", kod: "616", hesap: "KDV_TEVKIFAT", deger: 0.5, kdvMatrahina: false, kesinti: true }],
      },
    ];
    k.cari = { ...bireysel, unvan: "ABC TURİZM A.Ş.", tckn: null, vkn: "9876543210" };
    const { girdi, uyarilar } = satistanFatura(k, ayar, { uuid: UUID, aliciMukellef: true });
    expect(uyarilar).toEqual([]);
    expect(girdi.tip).toBe("TEVKIFAT");
    expect(faturaToplamlari(girdi)).toMatchObject({ matrah: 10_000, vergilerDahil: 12_000, tevkifat: 1_000, odenecek: 11_000 });
    const x = xmlOku(faturaXml(girdi));
    expect(x.WithholdingTaxTotal.TaxSubtotal.TaxCategory.TaxScheme.TaxTypeCode).toBe("616");
    expect(x.LegalMonetaryTotal.PayableAmount["#text"]).toBe("11000.00");
  });

  it("eksikler gönderimden önce yakalanır", () => {
    const k = aracSatisi();
    k.firma = null;
    k.cari = { ...bireysel, tckn: null, il: null };
    k.kalemler[0].kdvOrani = 0;
    k.kalemler[0].vergiler = [{ ad: "Damga", kod: null, hesap: "YUZDE", deger: 0.00948, kdvMatrahina: false, kesinti: false }];
    const { uyarilar } = satistanFatura(k, { ...ayar, il: "" }, { uuid: "yanlis", aliciMukellef: false });
    const metin = uyarilar.join("\n");
    expect(metin).toContain("ETTN");
    expect(metin).toContain("VKN/TCKN");
    expect(metin).toContain("il ve ilçesi");
    expect(metin).toContain("Araç faturasında alıcının TCKN");
    expect(metin).toContain("Alıcının ili");
    expect(metin).toContain("GİB vergi kodu eksik");
    expect(metin).toContain("Varsayılan firma");
  });

  it("kimliksiz perakende alıcı engel değil, onay ister; araçta engeldir", () => {
    const k = aracSatisi(1200);
    k.cari = { ...bireysel, unvan: "PERAKENDE MÜŞTERİ", tckn: null, il: null, ilce: null, acikAdres: null };
    const arac = satistanFatura(k, ayar, { uuid: UUID, aliciMukellef: false });
    expect(arac.uyarilar).toHaveLength(2);
    expect(arac.dikkat).toEqual([]);
    k.kalemler = [{ aciklama: "Eldiven", miktar: 1, tutar: 1200, kdvOrani: 0.2, otvOrani: 0, vergiler: [] }];
    const parca = satistanFatura(k, ayar, { uuid: UUID, aliciMukellef: false });
    expect(parca.uyarilar).toEqual([]);
    expect(parca.dikkat.join()).toContain("11111111111");
  });

  it("tedarikçiye iade: temel senaryoda IADE tipi ve iade edilen faturanın numarası", () => {
    const kaynak: AlisIadeKaynagi = {
      belgeNo: "AIF2026000000001", genelToplam: 1200, alisFaturasi: { no: "TED2026000000007", tarih: new Date(2026, 11, 1) }, firma,
      cari: { ...bireysel, unvan: "TEDARİKÇİ A.Ş.", tckn: null, vkn: "9876543210" },
      kalemler: [{ aciklama: "Balata", urunKodu: "BLT-1", miktar: 4, tutar: 1000, kdvOrani: 0.2 }],
    };
    const { girdi, uyarilar } = alisIadesinden(kaynak, { ...ayar, senaryo: "TICARIFATURA" }, { uuid: UUID, aliciMukellef: true, tarih: new Date() });
    expect(uyarilar).toEqual([]);
    expect([girdi.profil, girdi.tip]).toEqual(["TEMELFATURA", "IADE"]);
    expect(xmlOku(faturaXml(girdi)).BillingReference.InvoiceDocumentReference).toMatchObject({ ID: "TED2026000000007", IssueDate: "2026-12-01", DocumentTypeCode: "IADE" });
    const nosuz = alisIadesinden({ ...kaynak, alisFaturasi: { no: null, tarih: new Date() } }, ayar, { uuid: UUID, aliciMukellef: true, tarih: new Date() });
    expect(nosuz.uyarilar.join()).toContain("iade edilen faturanın numarası");
    const eksik = alisIadesinden({ ...kaynak, alisFaturasi: { no: "A-123", tarih: new Date() }, cari: { ...kaynak.cari, vkn: null } }, ayar, { uuid: UUID, aliciMukellef: false, tarih: new Date() });
    expect(eksik.uyarilar.join()).toMatch(/tedarikçinin VKN.*16 haneli/);
  });

  it("KDV sıfır satırda istisna kodu yazılır", () => {
    const k = aracSatisi(100);
    k.kalemler = [{ aciklama: "Bağış", miktar: 1, tutar: 100, kdvOrani: 0, otvOrani: 0, vergiler: [] }];
    const { girdi, uyarilar } = satistanFatura(k, ayar, { uuid: UUID, aliciMukellef: false });
    expect(uyarilar).toEqual([]);
    expect(faturaXml(girdi)).toContain("<cbc:TaxExemptionReasonCode>351</cbc:TaxExemptionReasonCode>");
  });

  it("özel karakterler kaçırılır, numara biçimi denetlenir", () => {
    const k = aracSatisi();
    k.kalemler[0].aciklama = 'A&B <"ATV">';
    const { girdi } = satistanFatura(k, ayar, { uuid: UUID, aliciMukellef: false });
    const xml = faturaXml(girdi);
    expect(xml).toContain("A&amp;B &lt;&quot;ATV&quot;&gt;");
    expect(() => xmlOku(xml)).not.toThrow();
    expect(faturaDenetle({ ...girdi, belgeNo: "KRT26-1" })).toContain("Fatura numarası GİB biçiminde değil: KRT26-1 (ör. KRT2026000000001).");
    expect(() => gibFaturaNo("KR", 2026, 1)).toThrow();
    expect(adSoyadAyir("Mehmet")).toEqual({ ad: "Mehmet", soyad: "Mehmet" });
  });
});

describe("Uyumsoft bağlantısı", () => {
  const yanit = (islem: string, ic: string) => `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><${islem}Response xmlns="http://tempuri.org/"><${islem}Result ${ic}</${islem}Result></${islem}Response></s:Body></s:Envelope>`;
  const sahte = (yanitlar: Record<string, string>, istekler: { adres: string; govde: string }[] = []) =>
    (async (adres: string, o: { headers: Record<string, string>; body: string }) => {
      istekler.push({ adres, govde: o.body });
      const islem = /IIntegration\/(\w+)/.exec(o.headers.SOAPAction)![1];
      return new Response(yanit(islem, yanitlar[islem]));
    }) as unknown as typeof fetch;
  const ac = (f: typeof fetch) => new UyumsoftSaglayici({ ortam: "TEST", kullanici: "a&b", sifre: "<gizli>", fetch: f });

  it("faturayı test adresine, servisin ad alanında ve e-Arşiv olarak gönderir", async () => {
    const istekler: { adres: string; govde: string }[] = [];
    const { girdi } = satistanFatura(aracSatisi(), ayar, { uuid: UUID, aliciMukellef: false });
    const s = await ac(sahte({ SendInvoice: `IsSucceded="true"><Value Id="${UUID}" Number="OGS2026000000001" InvoiceScenario="eArchive"/>` }, istekler)).faturaGonder({ xml: faturaXml(girdi), uuid: UUID, eArsiv: true });
    expect(s).toMatchObject({ uuid: UUID, belgeNo: "OGS2026000000001" });
    expect(istekler[0].adres).toContain("efatura-test.uyumsoft.com.tr");
    expect(istekler[0].govde).toContain('<Invoice xmlns="http://tempuri.org/"');
    expect(istekler[0].govde).toContain("<Scenario>eArchive</Scenario>");
    expect(istekler[0].govde).toContain("<o:Username>a&amp;b</o:Username>");
    expect(() => new XMLParser().parse(istekler[0].govde, true)).not.toThrow();
  });

  it("servis hatası okunur mesajla gelir", async () => {
    const s = ac(sahte({ SendInvoice: 'IsSucceded="false" Message="Fatura bilgisi yok.EFT-TESTPORTAL&#xD;&#xA;">', ValidateInvoice: 'IsSucceded="false" Value="false" Message="SCHEMATRON KONTROL SONUCU HATALI&#xD;&#xA;Geçersiz vergi kodu.&#xD;&#xA;Geçersiz vergi kodu.">' }));
    const xml = "<Invoice><cbc:ProfileID>EARSIVFATURA</cbc:ProfileID></Invoice>";
    await expect(s.faturaGonder({ xml, uuid: UUID, eArsiv: true })).rejects.toThrow(/^Uyumsoft: Fatura bilgisi yok$/);
    expect(await s.dogrula(xml)).toEqual(["Geçersiz vergi kodu."]);
  });

  it("gelen faturalar tüm sayfalardan okunur; numara ve ETTN karışmaz", async () => {
    const sayfa = (n: number) => `IsSucceded="true"><Value PageIndex="${n}" PageSize="100" TotalCount="2" TotalPages="2"><Items><InvoiceId>ABC202600000000${n}</InvoiceId><DocumentId>${UUID}</DocumentId><TargetTcknVkn>0123456789</TargetTcknVkn><TargetTitle>TEDARİKÇİ A.Ş.</TargetTitle><ExecutionDate>2026-12-1${n}T00:00:00</ExecutionDate><PayableAmount>330.50</PayableAmount><DocumentCurrencyCode>TRY</DocumentCurrencyCode></Items></Value>`;
    let n = 0;
    const f = (async () => new Response(yanit("GetInboxInvoiceList", sayfa(n++)))) as unknown as typeof fetch;
    const l = await ac(f).gelenFaturalar(new Date("2026-12-01"), new Date("2026-12-20"));
    expect(l.map((x) => x.belgeNo)).toEqual(["ABC2026000000000", "ABC2026000000001"]);
    expect(l[0]).toEqual({ uuid: UUID, belgeNo: "ABC2026000000000", gonderenVkn: "0123456789", gonderenUnvan: "TEDARİKÇİ A.Ş.", tarih: "2026-12-10", tutar: 330.5, paraBirimi: "TRY" });
  });

  it("test belgesinde kişisel veri kalmaz, tutarlar değişmez", () => {
    const { girdi } = satistanFatura(aracSatisi(), ayar, { uuid: UUID, aliciMukellef: false });
    const m = testIcinMaskele(girdi, { unvan: "TEST HESABI", vkn: "9000068418", vergiDairesi: null });
    const xml = faturaXml(m);
    for (const gizli of ["Ayşe", "Kaya", "Cumhuriyet", "5321234567", "LCELDTZ48T6000123", "191R123456", "ÖRNEK MOTORLU", "1234567890", "STS2026000042"]) expect(xml).not.toContain(gizli);
    expect(faturaToplamlari(m)).toEqual(faturaToplamlari(girdi));
  });
});

describe("gönderim sonucu ve iptal", () => {
  const zarf = (islem: string, nitelik: string, ic = "") => `<s:Envelope xmlns:s="x"><s:Body><${islem}Response><${islem}Result ${nitelik}>${ic}</${islem}Result></${islem}Response></s:Body></s:Envelope>`;
  const ac = (f: () => Promise<Response>) => new UyumsoftSaglayici({ ortam: "CANLI", kullanici: "a", sifre: "b", fetch: f as unknown as typeof fetch });
  const xml = '<Invoice xmlns="u"><cbc:ID>1</cbc:ID></Invoice>';
  const hata = (f: () => Promise<Response>) => ac(f).faturaGonder({ xml, uuid: UUID, eArsiv: true }).then(() => null, (e: Error) => e);
  const agHatasi = (code: string) => async () => { throw Object.assign(new TypeError("fetch failed"), { cause: { code } }); };

  it("yanıt alınamadıysa belirsiz, karşıya ulaşmadıysa ya da reddedildiyse kesin hatadır", async () => {
    expect(await hata(agHatasi("ENOTFOUND"))).not.toBeInstanceOf(BelirsizSonuc);
    expect(await hata(agHatasi("ECONNRESET"))).toBeInstanceOf(BelirsizSonuc);
    expect(await hata(async () => { throw new DOMException("zaman aşımı", "TimeoutError"); })).toBeInstanceOf(BelirsizSonuc);
    expect(await hata(async () => new Response("Bad gateway", { status: 502 }))).toBeInstanceOf(BelirsizSonuc);
    expect(await hata(async () => new Response(zarf("SendInvoice", 'IsSucceded="true"')))).toBeInstanceOf(BelirsizSonuc);
    const red = await hata(async () => new Response(zarf("SendInvoice", 'IsSucceded="false" Message="Kontör yok"')));
    expect(red).toBeInstanceOf(Error);
    expect(red).not.toBeInstanceOf(BelirsizSonuc);
  });

  it("belge yalnız kendi ETTN'siyle bulunur", async () => {
    const liste = (uuid: string) => ac(async () => new Response(zarf("GetOutboxInvoiceList", 'IsSucceded="true"', `<Value><Items><InvoiceId>KRT2026000000009</InvoiceId><DocumentId>${uuid}</DocumentId><Status>Approved</Status></Items></Value>`))).gonderilenBul(UUID);
    expect(await liste(UUID.toUpperCase())).toEqual({ belgeNo: "KRT2026000000009", durum: "KABUL", aciklama: "" });
    expect(await liste("00000000-0000-0000-0000-000000000000")).toBeNull();
  });

  it("e-Arşiv iptali: IsSucceded true olsa da Value false ise iptal edilmemiştir", async () => {
    const iptal = (v: string) => ac(async () => new Response(zarf("CancelEArchiveInvoice", `IsSucceded="true" Value="${v}" Message="Faturanın durumu iptal edilmeye uygun değil"`))).arsivIptal(UUID, new Date());
    await expect(iptal("true")).resolves.toBeUndefined();
    await expect(iptal("false")).rejects.toThrow("uygun değil");
  });

  it("sonucu bilinmeyen gönderim 10 dakika geçmeden yok sayılmaz", () => {
    const simdi = new Date(2026, 11, 24, 12, 0);
    const once = (dk: number) => new Date(simdi.getTime() - dk * 60_000);
    expect(bulunamayan({ durum: "BELIRSIZ", gonderim: once(3) }, simdi)).toEqual({ kesin: false, dakika: 7 });
    expect(bulunamayan({ durum: "BELIRSIZ", gonderim: once(10) }, simdi)).toEqual({ kesin: true });
    expect(sonucSorulabilir({ durum: "GONDERILIYOR", gonderim: once(1) }, simdi)).toBe(false);
    expect(sonucSorulabilir({ durum: "GONDERILIYOR", gonderim: once(3) }, simdi)).toBe(true);
    expect([dusurmeYolu({ durum: "BELIRSIZ", eArsiv: true }), dusurmeYolu({ durum: "KABUL", eArsiv: true }), dusurmeYolu({ durum: "KABUL", eArsiv: false }), dusurmeYolu({ durum: "RED", eArsiv: false })]).toEqual([null, "ARSIV_IPTAL", "PORTAL", "KAPAT"]);
  });
});

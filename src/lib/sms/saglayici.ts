/**
 * SMS firmasından bağımsız arayüz. Yeni firma: bu arayüzü uygulayan bir sınıf + ayar.ts içinde SMS_FIRMALARI ve firmaAc.
 * gonder() başarıda döner; başarısızlıkta aşağıdaki hatalardan birini atar. Kuyruk davranışı hatanın türüne bağlıdır.
 */
export type SmsGirdisi = { telefon: string; metin: string; turkce: boolean };
export type SmsSonucu = { disNo: string | null };

export interface SmsSaglayici {
  /** false ise hiçbir yere istek atmaz */
  readonly gercek: boolean;
  gonder(g: SmsGirdisi): Promise<SmsSonucu>;
  /** Hesabı denetler ve ekranda gösterilecek metni döner (ör. kalan kredi); SMS göndermez */
  hesap(): Promise<string>;
}

/** Mesaj kesinlikle gitmedi, sonra yeniden denenebilir (internet yok, kredi bitti, şifre yanlış). beklemeDk: hesap düzeltilene dek seyrek dene */
export class GeciciHata extends Error {
  constructor(mesaj: string, readonly beklemeDk?: number) { super(mesaj); }
}
/** Mesaj kesinlikle gitmedi ve aynı haliyle hiç gitmez (numara ya da metin kabul edilmedi) */
export class KaliciHata extends Error {}
/** İstek gitti ama yanıt alınamadı: mesaj gitmiş olabilir. İki kez gitmesin diye kendiliğinden yeniden denenmez. */
export class BelirsizHata extends Error {}

const BAGLANAMADI = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "ENETDOWN", "UND_ERR_CONNECT_TIMEOUT"]);

/** fetch hatasını sınıflar: bağlantı hiç kurulmadıysa geçici, kurulduktan sonra koptuysa belirsiz */
export function agHatasi(e: unknown): Error {
  const kodlar: string[] = [];
  for (let x = e as { code?: string; cause?: unknown; errors?: { code?: string }[] } | undefined, i = 0; x && i < 5; x = x.cause as typeof x, i++) kodlar.push(...[x.code, ...(x.errors ?? []).map((y) => y.code)].filter((k): k is string => !!k));
  return kodlar.length && kodlar.every((k) => BAGLANAMADI.has(k)) ? new GeciciHata("SMS firmasına bağlanılamadı (internet yok ya da firma kapalı).") : new BelirsizHata("SMS firmasından yanıt alınamadı.");
}

/** Deneme programında ve bağlantısız denemelerde kullanılır; hiçbir yere istek atmaz */
export class SahteSaglayici implements SmsSaglayici {
  readonly gercek = false;
  async gonder(): Promise<SmsSonucu> { return { disNo: null }; }
  async hesap() { return "Deneme: gerçek SMS gitmez."; }
}

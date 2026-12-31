import { Suspense, type ComponentType } from "react";
import { RotaPenceresi, TamSayfaIsi, type PencereGenislik } from "./Pencere";

/**
 * Var olan bir form sayfasını açılır pencereye çevirir. Kullanım: src/app/(panel)/@pencere altındaki
 * `(.)yol/page.tsx` dosyası, asıl sayfayı bununla sararak dışa verir. Uygulama içinden bağlantıya tıklanınca
 * pencere açılır; adres doğrudan yazılırsa ya da yeni sekmede açılırsa asıl sayfa tam ekran gelir.
 */
export function pencereli<P extends object>(Sayfa: ComponentType<P> | ((p: P) => Promise<React.ReactNode>), genislik?: PencereGenislik) {
  const S = Sayfa as ComponentType<P>;
  return function PencereSayfasi(props: P) {
    return (
      <RotaPenceresi genislik={genislik}>
        <Suspense fallback={<p className="py-16 text-center text-sm text-zinc-500">Yükleniyor...</p>}>
          <S {...props} />
        </Suspense>
      </RotaPenceresi>
    );
  };
}

/** Pencerede değil tam sayfada açılan uzun form: başka ekrana geçince silinmez, üstteki "Açık işler" satırından geri açılır. */
export function korunan<P extends object>(Sayfa: (p: P) => Promise<React.ReactNode>) {
  const S = Sayfa as unknown as ComponentType<P>;
  return function KorunanSayfa(props: P) {
    return <TamSayfaIsi><S {...props} /></TamSayfaIsi>;
  };
}

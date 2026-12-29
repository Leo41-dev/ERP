import { SilButonu } from "@/components/SilButonu";
import { notFound } from "next/navigation";
import { SayfaBaslik } from "@/components/ui";
import { db } from "@/lib/db";
import { kullaniciDepolari } from "@/lib/depo";
import { yetkiIste } from "@/lib/oturum";
import { duzenlemeEngeli, gecerliYetkiler, verilebilir } from "@/lib/yetki";
import { kullaniciKaydet } from "../../eylem";
import { KullaniciFormu } from "../KullaniciFormu";

export default async function KullaniciDuzenle({ params }: { params: Promise<{ id: string }> }) {
  const ben = await yetkiIste("kullanici.yonet");
  const id = Number((await params).id);
  const k = Number.isInteger(id) ? await db.kullanici.findUnique({ where: { id } }) : null;
  if (!k) notFound();
  const engel = duzenlemeEngeli(ben, k);
  return (
    <>
      <SayfaBaslik baslik={k.adSoyad} aciklama={engel ? "Kullanıcı bilgileri" : "Bilgileri ve yetkileri düzenle"} sag={ben.id !== k.id && !engel && <SilButonu tur="kullanici" id={k.id} ad={k.adSoyad} />} />
      {engel ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">{engel}</p>
      ) : (
        <KullaniciFormu
          eylem={kullaniciKaydet.bind(null, k.id)}
          k={{ kullaniciAdi: k.kullaniciAdi, adSoyad: k.adSoyad, eposta: k.eposta, rol: k.rol, aktif: k.aktif, yetkiler: gecerliYetkiler(k), depoId: k.depoId }}
          depolar={await kullaniciDepolari()} verebilir={verilebilir(ben)}
          yonetici={ben.rol === "YONETICI"}
          kendisi={ben.id === k.id}
        />
      )}
    </>
  );
}

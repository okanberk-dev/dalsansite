"""Vercel dışında (Coolify / Docker) canlı sunucu.

python3 sunucu.py -> 0.0.0.0:3000 (PORT ortam değişkeniyle değişir)

yerel_sunucu.py'nin Vercel taklidini aynen kullanır: /api/<ad> isteği
api/<ad>.py'deki `handler`'a gider, öbür adresler public/'ten sunulur
(cleanUrls, /demo -> pano, vercel.json'daki güvenlik başlıkları). Farkları:

- Bütün arayüzlere bağlanır (kapsayıcının dışından, Traefik'ten erişilsin).
- Depo Upstash'tir; bellekteki deneme deposu KULLANILMAZ (veriler kalıcıdır).
- Deneme şifresi ya da anahtarı YOKTUR: PANO_SIFRESI, RAPOR_ANAHTARI ve
  Upstash bağlantısı tanımlı değilse sunucu hiç açılmaz, eksikleri yazar.
"""

from __future__ import annotations

import os
import sys
from http.server import ThreadingHTTPServer

import yerel_sunucu
from yerel_sunucu import _pano


def eksik_ayarlar(ayar: _pano.Ayar) -> list[str]:
    """Canlı sunucunun açılması için şart olan ayarlardan boş kalanlar."""
    gerekli = {
        "PANO_SIFRESI": ayar.pano_sifresi,
        "RAPOR_ANAHTARI": ayar.rapor_anahtari,
        "UPSTASH_REDIS_REST_URL": ayar.redis_adresi,
        "UPSTASH_REDIS_REST_TOKEN": ayar.redis_jetonu,
    }
    return [ad for ad, deger in gerekli.items() if not deger]


def sunucu_olustur(port: int) -> ThreadingHTTPServer:
    """Sunucuyu kurar (başlatmaz). Depo her istekte ayardan (Upstash) alınır."""
    _pano.DEPO = None
    sunucu = ThreadingHTTPServer(("0.0.0.0", port), yerel_sunucu.YerelIsleyici)
    sunucu.daemon_threads = True
    return sunucu


def main() -> None:
    eksik = eksik_ayarlar(_pano.ayar_oku())
    if eksik:
        print("Açılmadı; tanımlı olmayan ayar: " + ", ".join(eksik), file=sys.stderr)
        sys.exit(1)
    port = int(os.environ.get("PORT") or 3000)
    sunucu = sunucu_olustur(port)
    print(f"DALSAN pano açık: 0.0.0.0:{port} (depo: Upstash)", flush=True)
    try:
        sunucu.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

"""Vercel dışında (Coolify / Docker) canlı sunucu.

python3 sunucu.py                 -> 0.0.0.0:3000 (PORT ortam değişkeniyle değişir)
python3 sunucu.py yedekle         -> depo yedeği; öbür alt komutlar tasima.py'de

yerel_sunucu.py'nin Vercel taklidini aynen kullanır: /api/<ad> isteği
api/<ad>.py'deki `handler`'a gider, öbür adresler public/'ten sunulur
(cleanUrls, /demo -> pano, vercel.json'daki güvenlik başlıkları). Farkları:

- Bütün arayüzlere bağlanır (kapsayıcının dışından, Traefik'ten erişilsin).
- Depo sunucudaki Redis'tir (REDIS_URL; docker-compose.yaml ile gelir). REDIS_URL
  yoksa Upstash kullanılır. Bellekteki deneme deposu KULLANILMAZ: veriler kalıcıdır.
- Deneme şifresi ya da anahtarı YOKTUR: PANO_SIFRESI, RAPOR_ANAHTARI ve bir depo
  tanımlı değilse sunucu hiç açılmaz, eksikleri yazar.
"""

from __future__ import annotations

import os
import sys
import time
from http.server import ThreadingHTTPServer

import tasima
import yerel_sunucu
from yerel_sunucu import _pano

REDIS_BEKLEME_SN = 60


def eksik_ayarlar(ayar: _pano.Ayar) -> list[str]:
    """Canlı sunucunun açılması için şart olan ayarlardan boş kalanlar."""
    eksik = [
        ad
        for ad, deger in (
            ("PANO_SIFRESI", ayar.pano_sifresi),
            ("RAPOR_ANAHTARI", ayar.rapor_anahtari),
        )
        if not deger
    ]
    if not (ayar.redis_url or (ayar.redis_adresi and ayar.redis_jetonu)):
        eksik.append("REDIS_URL")
    return eksik


def redisi_bekle(ayar: _pano.Ayar, sure_sn: float = REDIS_BEKLEME_SN) -> None:
    """Sunucudaki Redis cevap verene kadar bekler (kapsayıcılar birlikte açılırken
    Redis birkaç saniye geç kalabilir). Süre dolarsa DepoHatasi."""
    if not ayar.redis_url:
        return
    depo = _pano.RedisDepo(ayar.redis_url, zaman_asimi=3.0)
    son = time.monotonic() + sure_sn
    while True:
        try:
            depo.komut("PING")
            return
        except _pano.DepoHatasi:
            if time.monotonic() >= son:
                raise
            time.sleep(2)


def sunucu_olustur(port: int) -> ThreadingHTTPServer:
    """Sunucuyu kurar (başlatmaz). Depo her istekte ayardan alınır."""
    _pano.DEPO = None
    sunucu = ThreadingHTTPServer(("0.0.0.0", port), yerel_sunucu.YerelIsleyici)
    sunucu.daemon_threads = True
    return sunucu


def main() -> None:
    if len(sys.argv) > 1:
        sys.exit(tasima.calistir(sys.argv[1:]))
    ayar = _pano.ayar_oku()
    eksik = eksik_ayarlar(ayar)
    if eksik:
        print("Açılmadı; tanımlı olmayan ayar: " + ", ".join(eksik), file=sys.stderr)
        sys.exit(1)
    try:
        redisi_bekle(ayar)
    except _pano.DepoHatasi as hata:
        print(f"Açılmadı: {hata}", file=sys.stderr)
        sys.exit(1)
    port = int(os.environ.get("PORT") or 3000)
    sunucu = sunucu_olustur(port)
    depo = "sunucudaki Redis" if ayar.redis_url else "Upstash"
    print(f"DALSAN pano açık: 0.0.0.0:{port} (depo: {depo})", flush=True)
    try:
        sunucu.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()

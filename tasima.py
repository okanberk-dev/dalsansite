"""Depoyu taşıma ve yedekleme (Upstash -> sunucudaki Redis, Redis <-> dosya).

python3 sunucu.py upstashtan-tasi        Upstash'teki her şeyi REDIS_URL'deki Redis'e kopyalar
python3 sunucu.py yedekle [klasör]       Redis'in tamamını tarihli bir .jsonl.gz dosyasına yazar
python3 sunucu.py geri-yukle <dosya>     Yedek dosyasını REDIS_URL'deki Redis'e yükler

Kopyalama ve geri yükleme hedefte zaten olan anahtarı ATLAR: yeniden çalıştırmak
güvenlidir, yeni veri eskisiyle ezilmez. `--uzerine-yaz` ile ezilir.
Süreli anahtarlar kalan süreleriyle taşınır; yedek dosyasında bitiş anı saklanır,
yüklerken süresi dolmuş olanlar atlanır. Site dize, liste ve sıralı küme kullanır;
karma (hash) ve küme (set) de taşınır.

Yedek dosyası sunucudan bağımsızdır: başka bir sunucuya taşırken eski sunucuda
`yedekle`, yenisinde `geri-yukle` yeter (README.md "Başka sunucuya taşıma").
"""

from __future__ import annotations

import gzip
import json
import os
import sys
import time
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "api"))

import _pano  # noqa: E402

PARCA = 500  # bir yazma komutunda en çok bu kadar öğe
YEDEK_ONEKI = "dalsan-"
YEDEK_UZANTISI = ".jsonl.gz"
YEDEK_SURUMU = 1


def anahtarlar(depo: _pano._OrtakDepo) -> Iterator[str]:
    """Depodaki bütün anahtarlar (SCAN; aynı anahtar iki kez gelebilir)."""
    imlec = "0"
    while True:
        cevap = depo.komut("SCAN", imlec, "COUNT", str(PARCA))
        if not (isinstance(cevap, list) and len(cevap) == 2 and isinstance(cevap[1], list)):
            raise _pano.DepoHatasi(f"SCAN beklenmeyen cevap verdi: {cevap!r:.200}")
        imlec = str(cevap[0])
        yield from (anahtar for anahtar in cevap[1] if isinstance(anahtar, str))
        if imlec == "0":
            return


def _ciftler(duz: list) -> list[list]:
    return [[duz[i], duz[i + 1]] for i in range(0, len(duz) - 1, 2)]


def oku(depo: _pano._OrtakDepo, anahtar: str, simdi_ms: int | None = None) -> dict | None:
    """Bir anahtarın türü, değeri ve (süreliyse) bitiş anı; arada silinmişse None."""
    tur, kalan_ms = depo.boru_hatti([["TYPE", anahtar], ["PTTL", anahtar]])
    if tur == "string":
        deger = depo.komut("GET", anahtar)
    elif tur == "list":
        deger = depo.komut("LRANGE", anahtar, "0", "-1")
    elif tur == "zset":
        deger = _ciftler(depo.komut("ZRANGE", anahtar, "0", "-1", "WITHSCORES") or [])
    elif tur == "hash":
        deger = dict(_ciftler(depo.komut("HGETALL", anahtar) or []))
    elif tur == "set":
        deger = depo.komut("SMEMBERS", anahtar)
    elif tur == "none":
        return None
    else:
        raise _pano.DepoHatasi(f"{anahtar}: taşınamayan tür {tur!r}")
    if deger is None or deger in ([], {}):
        return None
    simdi_ms = int(time.time() * 1000) if simdi_ms is None else simdi_ms
    bitis = simdi_ms + kalan_ms if isinstance(kalan_ms, int) and kalan_ms > 0 else None
    return {"k": anahtar, "t": tur, "v": deger, "bitis_ms": bitis}


def _parcala(ogeler: list) -> Iterator[list]:
    for i in range(0, len(ogeler), PARCA):
        yield ogeler[i : i + PARCA]


def yaz(
    depo: _pano._OrtakDepo, kayit: dict, uzerine_yaz: bool = False, simdi_ms: int | None = None
) -> bool:
    """Kaydı depoya yazar; atlandıysa (zaten var ya da süresi dolmuş) False."""
    anahtar, tur, deger, bitis = kayit["k"], kayit["t"], kayit["v"], kayit.get("bitis_ms")
    simdi_ms = int(time.time() * 1000) if simdi_ms is None else simdi_ms
    kalan = None
    if bitis is not None:
        kalan = int(bitis) - simdi_ms
        if kalan <= 0:
            return False
    if not uzerine_yaz and depo.komut("EXISTS", anahtar):
        return False
    komutlar: list[list[str]] = [["DEL", anahtar]]
    if tur == "string":
        komutlar.append(["SET", anahtar, deger])
    elif tur == "list":
        komutlar += [["RPUSH", anahtar, *parca] for parca in _parcala(deger)]
    elif tur == "zset":
        for parca in _parcala(deger):
            komutlar.append(["ZADD", anahtar, *[x for uye, puan in parca for x in (puan, uye)]])
    elif tur == "hash":
        for parca in _parcala(list(deger.items())):
            komutlar.append(["HSET", anahtar, *[x for alan, d in parca for x in (alan, d)]])
    elif tur == "set":
        komutlar += [["SADD", anahtar, *parca] for parca in _parcala(deger)]
    else:
        raise _pano.DepoHatasi(f"{anahtar}: yazılamayan tür {tur!r}")
    if kalan is not None:
        komutlar.append(["PEXPIRE", anahtar, str(kalan)])
    depo.boru_hatti(komutlar)
    return True


def kopyala(
    kaynak: _pano._OrtakDepo, hedef: _pano._OrtakDepo, uzerine_yaz: bool = False
) -> dict[str, int]:
    sayac = {"kopyalanan": 0, "atlanan": 0}
    for anahtar in sorted(set(anahtarlar(kaynak))):
        kayit = oku(kaynak, anahtar)
        if kayit is not None and yaz(hedef, kayit, uzerine_yaz):
            sayac["kopyalanan"] += 1
        else:
            sayac["atlanan"] += 1
    return sayac


def disa_aktar(depo: _pano._OrtakDepo, dosya: Path) -> int:
    """Depoyu gzip'li JSON satırlarına yazar (önce geçici dosyaya, sonra yerine)."""
    gecici = dosya.with_name(dosya.name + ".yaziliyor")
    sayi = 0
    with gzip.open(gecici, "wt", encoding="utf-8") as cikti:
        baslik = {"dalsan_yedek": YEDEK_SURUMU, "tarih": datetime.now(UTC).isoformat()}
        cikti.write(json.dumps(baslik) + "\n")
        for anahtar in sorted(set(anahtarlar(depo))):
            kayit = oku(depo, anahtar)
            if kayit is not None:
                cikti.write(json.dumps(kayit, ensure_ascii=False) + "\n")
                sayi += 1
    gecici.replace(dosya)
    return sayi


def ice_aktar(depo: _pano._OrtakDepo, dosya: Path, uzerine_yaz: bool = False) -> dict[str, int]:
    sayac = {"yuklenen": 0, "atlanan": 0}
    with gzip.open(dosya, "rt", encoding="utf-8") as girdi:
        baslik = json.loads(girdi.readline() or "{}")
        if baslik.get("dalsan_yedek") != YEDEK_SURUMU:
            raise _pano.DepoHatasi(f"{dosya.name} bir DALSAN yedeği değil.")
        for satir in girdi:
            if satir.strip():
                if yaz(depo, json.loads(satir), uzerine_yaz):
                    sayac["yuklenen"] += 1
                else:
                    sayac["atlanan"] += 1
    return sayac


def eski_yedekleri_sil(klasor: Path, tut: int) -> list[Path]:
    yedekler = sorted(klasor.glob(f"{YEDEK_ONEKI}*{YEDEK_UZANTISI}"))
    silinecek = yedekler[:-tut] if tut > 0 else []
    for dosya in silinecek:
        dosya.unlink()
    return silinecek


def _sunucu_redisi(ayar: _pano.Ayar) -> _pano.RedisDepo:
    if not ayar.redis_url:
        raise _pano.DepoHatasi("REDIS_URL tanımlı değil.")
    return _pano.RedisDepo(ayar.redis_url, zaman_asimi=30.0)


def calistir(argumanlar: list[str]) -> int:
    """sunucu.py'nin alt komutları; çıkış kodu döner."""
    uzerine_yaz = "--uzerine-yaz" in argumanlar
    argumanlar = [a for a in argumanlar if a != "--uzerine-yaz"]
    komut, ek = argumanlar[0], argumanlar[1:]
    ayar = _pano.ayar_oku()
    try:
        if komut == "upstashtan-tasi":
            if not (ayar.redis_adresi and ayar.redis_jetonu):
                raise _pano.DepoHatasi("UPSTASH_REDIS_REST_URL ve _TOKEN tanımlı değil.")
            kaynak = _pano.UpstashDepo(ayar.redis_adresi, ayar.redis_jetonu, zaman_asimi=30.0)
            sayac = kopyala(kaynak, _sunucu_redisi(ayar), uzerine_yaz)
            print(
                f"Upstash -> Redis: {sayac['kopyalanan']} anahtar kopyalandı, "
                f"{sayac['atlanan']} atlandı (zaten vardı ya da süresi dolmuştu)."
            )
        elif komut == "yedekle":
            klasor = Path(ek[0] if ek else os.environ.get("YEDEK_KLASORU") or "/yedek")
            klasor.mkdir(parents=True, exist_ok=True)
            damga = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
            dosya = klasor / f"{YEDEK_ONEKI}{damga}{YEDEK_UZANTISI}"
            sayi = disa_aktar(_sunucu_redisi(ayar), dosya)
            tut = int(os.environ.get("YEDEK_SAYISI") or 14)
            silinen = eski_yedekleri_sil(klasor, tut)
            print(f"Yedek: {dosya} ({sayi} anahtar); {len(silinen)} eski yedek silindi.")
        elif komut == "geri-yukle":
            if not ek:
                print("Kullanım: python3 sunucu.py geri-yukle <dosya> [--uzerine-yaz]")
                return 2
            sayac = ice_aktar(_sunucu_redisi(ayar), Path(ek[0]), uzerine_yaz)
            print(
                f"Geri yükleme: {sayac['yuklenen']} anahtar yüklendi, {sayac['atlanan']} atlandı."
            )
        else:
            print(f"Bilinmeyen komut: {komut} (upstashtan-tasi | yedekle | geri-yukle)")
            return 2
    except _pano.DepoHatasi as hata:
        print(f"Olmadı: {hata}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(calistir(sys.argv[1:]) if len(sys.argv) > 1 else 2)

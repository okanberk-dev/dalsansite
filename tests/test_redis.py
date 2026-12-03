"""RedisDepo (sunucudaki Redis) ve tasima.py: gerçek bir Redis ile.

Redis, REDIS_TEST_URL'deyse oradakiyle (CI'da servis olarak gelir), yoksa bu
bilgisayardaki `redis-server` boş bir portta açılarak sınanır; ikisi de yoksa
bu dosyanın testleri atlanır. Her test kendi veritabanını boşaltarak başlar.

Uçtan uca testler (test_uctan_uca.py) burada bir kez daha, depo Redis'ken
çalışır: site bellek deposunda ne yapıyorsa Redis'te de aynısını yapmalı.
"""

import gzip
import json
import os
import shutil
import socket
import subprocess
import time
import urllib.parse

import _pano
import pytest
import test_uctan_uca as uu

import sunucu
import tasima
import yerel_sunucu

SIFRE = "redis-test-sifresi"


def _bos_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@pytest.fixture(scope="module")
def redis_kok(tmp_path_factory):
    """Şifreli bir Redis'in adresi (vt numarası olmadan)."""
    hazir = os.environ.get("REDIS_TEST_URL")
    if hazir:
        yield hazir.rsplit("/", 1)[0] if hazir.count("/") > 2 else hazir
        return
    ikili = shutil.which("redis-server")
    if not ikili:
        pytest.skip("Redis yok (REDIS_TEST_URL ya da redis-server)")
    port = _bos_port()
    klasor = tmp_path_factory.mktemp("redis")
    surec = subprocess.Popen(
        [ikili, "--port", str(port), "--bind", "127.0.0.1", "--requirepass", SIFRE,
         "--save", "", "--appendonly", "no", "--dir", str(klasor)],
        stdout=subprocess.DEVNULL,
    )  # fmt: skip
    kok = f"redis://:{SIFRE}@127.0.0.1:{port}"
    son = time.monotonic() + 10
    while True:
        try:
            _pano.RedisDepo(kok).komut("PING")
            break
        except _pano.DepoHatasi:
            if time.monotonic() > son:
                surec.kill()
                raise
            time.sleep(0.05)
    yield kok
    surec.terminate()
    surec.wait(5)


def _depo(kok: str, vt: int) -> _pano.RedisDepo:
    depo = _pano.RedisDepo(f"{kok}/{vt}")
    depo.komut("FLUSHDB")
    return depo


@pytest.fixture
def redis(redis_kok):
    return _depo(redis_kok, 9)


# ------------------------------------------------------------------ RedisDepo


def test_yaz_oku_sil_ve_sureli_kayit(redis):
    assert redis.komut("SET", "a", "değer ğüşiöç\r\nikinci satır") == "OK"
    assert redis.komut("GET", "a") == "değer ğüşiöç\r\nikinci satır"
    assert redis.komut("GET", "yok") is None
    redis.yaz_coklu([("b", "1", 60), ("c", "2", None)])
    assert redis.al_coklu(["a", "b", "yok", "c"])[1:] == ["1", None, "2"]
    assert 0 < redis.komut("TTL", "b") <= 60
    assert redis.komut("TTL", "c") == -1
    redis.sil("a")
    assert redis.komut("GET", "a") is None


def test_buyuk_deger_bozulmadan_gider_gelir(redis):
    buyuk = "ç" * 600_000 + "son"
    redis.komut("SET", "foto", buyuk)
    assert redis.komut("GET", "foto") == buyuk


def test_sayac_ilk_denemede_sureli_kurulur_sonra_artar(redis):
    assert redis.say("sayac", 300) == 1
    assert redis.say("sayac", 300) == 2
    assert 0 < redis.komut("TTL", "sayac") <= 300


def test_bellek_deposuyla_ayni_cevaplar(redis):
    # Site BellekDepo'yu Upstash'in cevap biçimine göre yazdı; Redis de aynısını vermeli.
    komutlar = [
        ["SET", "k", "v"], ["SET", "k", "w", "NX"], ["SET", "n", "0", "EX", "60", "NX"],
        ["INCR", "n"], ["DECR", "n"], ["GET", "n"], ["MGET", "k", "yok", "n"],
        ["RPUSH", "l", "a", "b", "c"], ["LPUSH", "l", "z"], ["LRANGE", "l", "0", "-1"],
        ["LTRIM", "l", "0", "2"], ["LLEN", "l"], ["LREM", "l", "0", "a"], ["LPOP", "l"],
        ["LPOP", "bos"], ["ZADD", "z", "1", "x", "2", "y", "3", "q"], ["ZCARD", "z"],
        ["ZREM", "z", "x"], ["ZREMRANGEBYSCORE", "z", "-inf", "2"],
        ["ZREMRANGEBYRANK", "z", "0", "0"], ["EXPIRE", "k", "100"], ["TTL", "yok"],
        ["DEL", "k", "l"],
    ]  # fmt: skip
    bellek = _pano.BellekDepo()
    for komut in komutlar:
        assert redis.komut(*komut) == bellek.komut(*komut), komut


def test_boru_hatti_sirayla_calisir_ve_hata_baglantiyi_bozmaz(redis):
    assert redis.boru_hatti([["SET", "a", "1"], ["INCR", "a"], ["GET", "a"]]) == ["OK", 2, "2"]
    with pytest.raises(_pano.DepoHatasi, match="Redis hatası"):
        redis.boru_hatti([["SET", "a", "x"], ["INCR", "a"]])
    assert redis.komut("GET", "a") == "x"
    assert redis.boru_hatti([]) == []


def test_vt_numarasi_secilir(redis_kok):
    bir, iki = _depo(redis_kok, 3), _depo(redis_kok, 4)
    bir.komut("SET", "a", "3")
    assert iki.komut("GET", "a") is None
    assert _pano.RedisDepo(f"{redis_kok}/3").komut("GET", "a") == "3"


def test_yanlis_sifre_depo_hatasi_olur_sifre_mesaja_girmez(redis_kok):
    parca = urllib.parse.urlsplit(redis_kok)
    yanlis = f"redis://:cok-gizli-yanlis@{parca.hostname}:{parca.port}"
    with pytest.raises(_pano.DepoHatasi) as hata:
        _pano.RedisDepo(yanlis).komut("PING")
    assert "cok-gizli-yanlis" not in str(hata.value)
    assert SIFRE not in str(hata.value)


def test_ulasilamayan_ve_gecersiz_adres_depo_hatasi_olur():
    with pytest.raises(_pano.DepoHatasi, match="ulaşılamadı"):
        _pano.RedisDepo(f"redis://127.0.0.1:{_bos_port()}", zaman_asimi=1).komut("PING")
    for adres in ("http://x:6379", "redis://", "redis://h:port"):
        with pytest.raises(_pano.DepoHatasi, match="REDIS_URL"):
            _pano.RedisDepo(adres)


def test_ayar_redis_url_okur_ve_upstashin_onune_gecer(monkeypatch):
    ortam = {"REDIS_URL": " redis://:s@redis:6379/0 ", "UPSTASH_REDIS_REST_URL": "https://u",
             "UPSTASH_REDIS_REST_TOKEN": "t"}  # fmt: skip
    ayar = _pano.ayar_oku(ortam)
    assert ayar.redis_url == "redis://:s@redis:6379/0"
    assert "redis://" not in repr(ayar)
    monkeypatch.setattr(_pano, "DEPO", None)
    assert isinstance(_pano.depo_al(ayar), _pano.RedisDepo)
    assert _pano.depo_tanimli(ayar)
    yalniz_upstash = _pano.ayar_oku({k: v for k, v in ortam.items() if k != "REDIS_URL"})
    assert isinstance(_pano.depo_al(yalniz_upstash), _pano.UpstashDepo)
    assert not _pano.depo_tanimli(_pano.ayar_oku({}))


# ---------------------------------------------------------------- sunucu.py


def test_canli_sunucu_redis_ya_da_upstash_ister():
    tam = _pano.ayar_oku({"PANO_SIFRESI": "x" * 12, "RAPOR_ANAHTARI": "a" * 40})
    assert sunucu.eksik_ayarlar(tam) == ["REDIS_URL"]
    redisli = _pano.ayar_oku({"PANO_SIFRESI": "x", "RAPOR_ANAHTARI": "a", "REDIS_URL": "redis://h"})
    assert sunucu.eksik_ayarlar(redisli) == []
    assert sunucu.eksik_ayarlar(_pano.ayar_oku({})) == [
        "PANO_SIFRESI",
        "RAPOR_ANAHTARI",
        "REDIS_URL",
    ]


def test_redis_beklenir_gelmezse_hata(redis_kok):
    sunucu.redisi_bekle(_pano.ayar_oku({"REDIS_URL": redis_kok}), sure_sn=1)
    olmayan = _pano.ayar_oku({"REDIS_URL": f"redis://127.0.0.1:{_bos_port()}"})
    with pytest.raises(_pano.DepoHatasi):
        sunucu.redisi_bekle(olmayan, sure_sn=0)


# ------------------------------------------------------------------ tasima.py


def _ornek_veri(depo):
    depo.boru_hatti([
        ["SET", "dalsan:durum", json.dumps({"ad": "Fabrika ğ"})],
        ["SET", "dalsan:sureli", "x", "EX", "300"],
        ["RPUSH", "dalsan:olaylar", *[f"olay-{i}" for i in range(1200)]],
        ["ZADD", "dalsan:z", "1.5", "a", "2", "b"],
        ["HSET", "dalsan:h", "alan", "değer"],
        ["SADD", "dalsan:s", "u1", "u2"],
    ])  # fmt: skip


def test_kopyala_her_turu_suresiyle_tasir(redis_kok):
    kaynak, hedef = _depo(redis_kok, 5), _depo(redis_kok, 6)
    _ornek_veri(kaynak)
    assert tasima.kopyala(kaynak, hedef) == {"kopyalanan": 6, "atlanan": 0}
    assert hedef.komut("GET", "dalsan:durum") == json.dumps({"ad": "Fabrika ğ"})
    assert hedef.komut("LRANGE", "dalsan:olaylar", "0", "-1") == [f"olay-{i}" for i in range(1200)]
    assert hedef.komut("ZRANGE", "dalsan:z", "0", "-1", "WITHSCORES") == ["a", "1.5", "b", "2"]
    assert hedef.komut("HGETALL", "dalsan:h") == ["alan", "değer"]
    assert sorted(hedef.komut("SMEMBERS", "dalsan:s")) == ["u1", "u2"]
    assert 290 < hedef.komut("TTL", "dalsan:sureli") <= 300
    assert hedef.komut("TTL", "dalsan:durum") == -1


def test_kopyala_hedefteki_yeni_veriyi_ezmez_istenirse_ezer(redis_kok):
    kaynak, hedef = _depo(redis_kok, 5), _depo(redis_kok, 6)
    _ornek_veri(kaynak)
    hedef.komut("SET", "dalsan:durum", "yeni")
    assert tasima.kopyala(kaynak, hedef) == {"kopyalanan": 5, "atlanan": 1}
    assert hedef.komut("GET", "dalsan:durum") == "yeni"
    assert tasima.kopyala(kaynak, hedef) == {"kopyalanan": 0, "atlanan": 6}
    assert tasima.kopyala(kaynak, hedef, uzerine_yaz=True)["kopyalanan"] == 6
    assert hedef.komut("LLEN", "dalsan:olaylar") == 1200  # ezerken çiftlenmez


def test_yedek_dosyasi_gidip_gelir_suresi_dolan_atlanir(redis_kok, tmp_path):
    kaynak, hedef = _depo(redis_kok, 5), _depo(redis_kok, 6)
    _ornek_veri(kaynak)
    dosya = tmp_path / "dalsan-20261203-000000.jsonl.gz"
    assert tasima.disa_aktar(kaynak, dosya) == 6
    satirlar = gzip.open(dosya, "rt", encoding="utf-8").read().splitlines()
    assert json.loads(satirlar[0])["dalsan_yedek"] == 1
    assert tasima.ice_aktar(hedef, dosya) == {"yuklenen": 6, "atlanan": 0}
    assert hedef.komut("LLEN", "dalsan:olaylar") == 1200
    # Bir saat sonra yüklenseydi 300 sn'lik kayıt gelmezdi
    gelecek = int(time.time() * 1000) + 3_600_000
    sureli = next(json.loads(s) for s in satirlar[1:] if json.loads(s)["k"] == "dalsan:sureli")
    assert tasima.yaz(_depo(redis_kok, 7), sureli, simdi_ms=gelecek) is False


def test_yedek_olmayan_dosya_reddedilir(redis, tmp_path):
    dosya = tmp_path / "x.jsonl.gz"
    with gzip.open(dosya, "wt") as f:
        f.write('{"baska": 1}\n')
    with pytest.raises(_pano.DepoHatasi, match="DALSAN yedeği değil"):
        tasima.ice_aktar(redis, dosya)


def test_eski_yedekler_silinir(tmp_path):
    for gun in range(1, 6):
        (tmp_path / f"dalsan-2026120{gun}-000000.jsonl.gz").write_bytes(b"")
    (tmp_path / "baska.txt").write_bytes(b"")
    silinen = tasima.eski_yedekleri_sil(tmp_path, 3)
    assert [d.name[:15] for d in silinen] == ["dalsan-20261201", "dalsan-20261202"]
    assert len(list(tmp_path.glob("dalsan-*"))) == 3
    assert (tmp_path / "baska.txt").exists()


def test_alt_komutlar_yedekler_ve_geri_yukler(redis_kok, tmp_path, monkeypatch, capsys):
    kaynak = _depo(redis_kok, 5)
    _ornek_veri(kaynak)
    monkeypatch.setenv("REDIS_URL", f"{redis_kok}/5")
    monkeypatch.setenv("YEDEK_SAYISI", "2")
    assert tasima.calistir(["yedekle", str(tmp_path)]) == 0
    dosya = next(tmp_path.glob("dalsan-*.jsonl.gz"))
    _depo(redis_kok, 6)
    monkeypatch.setenv("REDIS_URL", f"{redis_kok}/6")
    assert tasima.calistir(["geri-yukle", str(dosya)]) == 0
    assert "6 anahtar yüklendi" in capsys.readouterr().out
    assert _pano.RedisDepo(f"{redis_kok}/6").komut("LLEN", "dalsan:olaylar") == 1200
    monkeypatch.delenv("UPSTASH_REDIS_REST_URL", raising=False)
    assert tasima.calistir(["upstashtan-tasi"]) == 1
    assert tasima.calistir(["bilinmeyen"]) == 2


# ------------------------------------------- uçtan uca, depo sunucudaki Redis


@pytest.fixture
def site(redis_kok, monkeypatch):
    monkeypatch.setenv("PANO_SIFRESI", uu.SIFRE)
    monkeypatch.setenv("RAPOR_ANAHTARI", uu.ANAHTAR)
    monkeypatch.setenv("FABRIKA_ADRESI", "http://100.64.0.7:8080")
    sunucu_ = yerel_sunucu.sunucu_olustur(port=0, depo=_depo(redis_kok, 8))
    yerel_sunucu.arka_planda_baslat(sunucu_)
    yield f"http://127.0.0.1:{sunucu_.server_address[1]}"
    sunucu_.shutdown()
    sunucu_.server_close()
    _pano.DEPO = None


from test_uctan_uca import (  # noqa: E402, F401 - aynı testler, bu dosyanın `site`'ıyla
    test_cikis_cerezi_siler,
    test_imzasiz_ve_eski_rapor_reddedilir,
    test_rapor_giris_ve_pano_akisi,
    test_yanlis_anahtarla_rapor_reddedilir_ve_saklanmaz,
)

"""Kesintide biriken olayların aktarımı (sahibinin kararı 29.11.2026: "offline da
çalışsın, online olunca veri akışı olsun").

Program internet gelince kesintide biriken olayları POST /api/olaylar'a sayfa sayfa
(en eskiden yeniye, en çok 50) gönderir; istek raporla aynı imzayı taşır. Site onları
mevcut olay arşivine raporla AYNI üye olarak yazar: olay kimliği + zamanı başına tek
üye, durumu değişen olay (fabrikada incelendi, bitti) eskisinin yerine geçer. Rapor
cevabı `olaylar.al` ile arşivin yazıldığını, `foto.iste` ile biriken ihlallerin hangi
kanıt fotoğraflarının istendiğini söyler (60 fotoğraf ve 7 gün sınırı aynen). Raporun
isteğe bağlı `birikim` alanı panoda bant olur. Eski program ucu hiç çağırmaz ve
raporu bugünkü gibi işlenir."""

import json
import re
import shutil
import subprocess
import time
from datetime import datetime
from pathlib import Path

import _pano
import pytest
from test_arsiv import _arsiv, _olay, _rapor
from test_cekirdek import Saat, _ayar
from test_filo import KayitliDepo
from test_goruntu import JPEG, _b64, _imzali
from test_uctan_uca import (  # noqa: F401
    ANAHTAR,
    _cerez,
    _giris,
    _istek,
    _rapor_gonder,
    imza_damgasi,
    site,
)

KOK = Path(__file__).resolve().parents[1]
SOZLESME = KOK / "tests" / "sozlesme"
PANO_JS = (KOK / "public" / "pano.js").read_text(encoding="utf-8")
PANO_HTML = (KOK / "public" / "pano.html").read_text(encoding="utf-8")
PANO_CSS = (KOK / "public" / "pano.css").read_text(encoding="utf-8")
DEMO_JS = (KOK / "public" / "demo.js").read_text(encoding="utf-8")
README = (KOK / "README.md").read_text(encoding="utf-8")
T0 = 1_800_000_000.0  # 2027-01-15 08:00 UTC
GUN = 86400
ARSIV = "dalsan:olay:arsiv"
ISTENEN = "dalsan:fotolar:istenen"
ARSIVE_YAZAN = {"ZADD", "ZREM", "ZREMRANGEBYSCORE", "ZREMRANGEBYRANK", "EXPIRE"}


class _HerAn:
    """Cevaptaki alındı zamanı: isteğin işlendiği an (testte iki saniye pay)."""

    def __eq__(self, diger):
        if not isinstance(diger, str):
            return False
        return abs(time.time() - datetime.fromisoformat(diger).timestamp()) <= 2

    def __repr__(self):
        return "<şimdiki an>"


_ALINDI = _HerAn()


def _sayfa(olaylar, **ek):
    return {"surum": 1, "olaylar": olaylar, **ek}


def _kaydet(depo, olaylar, simdi=T0, ayar=None, **ek):
    return _pano.olaylari_kaydet(depo, ayar or _ayar(), _sayfa(olaylar, **ek), simdi)


def _arsive_yazan(depo):
    """KayitliDepo'nun arşivi değiştiren komutları (okuma ve fotoğraf listesi hariç)."""
    return [k[0] for cagri in depo.cagrilar for k in cagri if k[0] in ARSIVE_YAZAN]


def _istenen(depo, simdi=T0):
    (ham,) = depo.al_coklu([ISTENEN])
    return [kimlik for kimlik, _ in _pano.foto_listesi(ham, simdi)]


def _fotolu(depo, kimlikler, simdi=T0):
    """Bu olayların kanıt fotoğrafı sitede var (foto_al'ın yazdığı liste)."""
    liste = [[kimlik, int(simdi)] for kimlik in kimlikler]
    depo.boru_hatti([["SET", _pano.FOTO_LISTESI_ANAHTARI, json.dumps(liste)]])


def _aktar(site, olaylar, **ek):  # noqa: F811
    kod, _, govde = _imzali(site, "/api/olaylar", _sayfa(olaylar, **ek))
    return kod, json.loads(govde)


# ------------------------------------------------------------ arşive yazım


def test_olaylar_arsive_tek_tek_yazilir_ayni_sayfa_cift_birakmaz():
    depo = KayitliDepo(Saat(T0))
    olaylar = [_olay(k, (10 - k) * 60) for k in range(1, 6)]  # en eskiden yeniye
    assert _kaydet(depo, olaylar) == {"islenen": 5}
    # Sayfa başına tek okuma ve tek yazma boru hattı: okuma fotoğraf listelerini
    # tek MGET'te ve her ayrı olay anının arşiv üyelerini alır; yazma ekler, 90 gün
    # ve 5.000 ile kırpar, süreyi tazeler ve istenen fotoğrafları yazar
    okuma, yazma = depo.cagrilar
    assert okuma[0] == ["MGET", _pano.FOTO_LISTESI_ANAHTARI, ISTENEN]
    assert [k[0] for k in okuma[1:]] == ["ZREVRANGEBYSCORE"] * 5
    assert [k[0] for k in yazma] == ["ZADD", "ZREMRANGEBYSCORE", "ZREMRANGEBYRANK", "EXPIRE", "SET"]
    assert yazma[-1][1] == ISTENEN
    # İz anahtarına dokunulmaz: o yalnız son raporun olaylarıdır
    assert depo.komut("GET", _pano.ARSIV_IZ_ANAHTARI) is None
    assert [o["id"] for o in _arsiv(depo)] == [5, 4, 3, 2, 1]
    # Cevap kaybolunca program aynı sayfayı yeniden gönderir: çift üye olmaz,
    # yazma boru hattı hiç gitmez
    depo.cagrilar.clear()
    assert _kaydet(depo, olaylar, T0 + 1) == {"islenen": 5}
    assert len(depo.cagrilar) == 1 and depo.komut("ZCARD", ARSIV) == 5


def test_raporla_ve_aktarimla_gelen_ayni_olay_tek_uyedir():
    """Rapor ve aktarım aynı üyeyi kurar (ortak kural): biri öbürünün yazdığını
    yeniden yazmaz, tesisli raporda da."""
    for tesis, ayar in (("", _ayar()), ("gebze", _ayar(ana_tesis="gebze"))):
        depo = KayitliDepo(Saat(T0))
        olaylar = [
            _olay(2, 8 * GUN),  # fotoğrafı istenmeyecek kadar eski ihlal
            _olay(1, 9 * GUN, tur="sistem", durum="", durum_adi="", ayrinti="Kamera koptu"),
        ]
        ek = {"tesis": {"id": tesis, "ad": "Gebze"}} if tesis else {}
        _pano.rapor_kaydet(depo, _rapor(olaylar, **ek), T0, ayar)
        depo.cagrilar.clear()
        sayfa_eki = {"tesis": tesis} if tesis else {}
        cevap = _kaydet(depo, olaylar, T0 + 30, ayar, **sayfa_eki)
        assert cevap["islenen"] == 2 and _arsive_yazan(depo) == [], tesis
        assert depo.komut("ZCARD", ARSIV) == 2
        assert {o["tesis"] for o in _arsiv(depo)} == {tesis}


def test_durumu_degisen_olay_eskisinin_yerine_gecer():
    """Olay güncellemesi (programda olay güncelleme kuyruğu) da bu uçtan gelir: son
    20'den çıkmış olay fabrikada incelenince ya da bitince arşivdeki eski üye
    çıkar, yenisi girer. Kırpma yapılmaz (küme büyümedi)."""
    depo = KayitliDepo(Saat(T0))
    eski = _olay(7, 3 * GUN, suruyor=True, sure="5 sn")
    _pano.rapor_kaydet(depo, _rapor([_olay(8, 60), eski]), T0)
    # 7 son olaylardan çıktı (yeni olaylar geldi), sonra fabrikada incelendi
    _pano.rapor_kaydet(depo, _rapor([_olay(9, 30, T0 + 600), _olay(8, 60)]), T0 + 600)
    yeni = _olay(7, 3 * GUN, durum="reviewed", durum_adi="incelendi", sure="41 sn")
    depo.cagrilar.clear()
    assert _kaydet(depo, [yeni], T0 + 900) == {"islenen": 1}
    assert _arsive_yazan(depo) == ["ZREM", "ZADD"]
    yedi = [o for o in _arsiv(depo) if o["id"] == 7]
    assert len(yedi) == 1 and depo.komut("ZCARD", ARSIV) == 3
    assert (yedi[0]["durum"], yedi[0]["sure"], yedi[0]["suruyor"]) == ("reviewed", "41 sn", False)
    # Aynı güncelleme yeniden gelirse hiçbir şey yazılmaz; sonraki rapor 7'yi
    # geri getirmez (iz yalnız son raporun olaylarıdır)
    depo.cagrilar.clear()
    _kaydet(depo, [yeni], T0 + 901)
    _pano.rapor_kaydet(depo, _rapor([_olay(9, 30, T0 + 600), _olay(8, 60)]), T0 + 930)
    assert _arsive_yazan(depo) == []
    assert [(o["id"], o["durum"]) for o in _arsiv(depo) if o["id"] == 7] == [(7, "reviewed")]


def test_yarim_yazimdan_kalan_cift_uye_temizlenir():
    """Arşivde aynı olayın iki üyesi kaldıysa (iz kayboldu) gelen sürüm tek kalır."""
    depo = _pano.BellekDepo(Saat(T0))
    _pano.rapor_kaydet(depo, _rapor([_olay(3, 600)]), T0)
    depo.sil(_pano.ARSIV_IZ_ANAHTARI)
    _pano.rapor_kaydet(depo, _rapor([_olay(3, 600, durum="false_alarm")]), T0 + 30)
    assert depo.komut("ZCARD", ARSIV) == 2
    _kaydet(depo, [_olay(3, 600, durum="false_alarm")], T0 + 60)
    assert depo.komut("ZCARD", ARSIV) == 1
    assert [(o["id"], o["durum"]) for o in _arsiv(depo)] == [(3, "false_alarm")]


def test_en_cok_elli_olay_islenir():
    depo = _pano.BellekDepo(Saat(T0))
    olaylar = [_olay(k, (100 - k) * 60) for k in range(1, 61)]
    assert _kaydet(depo, olaylar) == {"islenen": 50}
    assert sorted(o["id"] for o in _arsiv(depo)) == list(range(1, 51))


def test_bozuk_olay_atlanir_ama_sayilir():
    depo = _pano.BellekDepo(Saat(T0))
    olaylar = [
        "bozuk",
        7,
        None,
        {**_olay(1), "id": None},
        {**_olay(2), "id": True},
        {**_olay(3), "zaman": "dün"},
        {**_olay(4), "zaman": "2027-01-15T07:00:00"},  # saat dilimsiz
        _olay(5, 30, ayrinti="Kamera 10.0.0.5 adresinde", tur="sistem"),
    ]
    assert _kaydet(depo, olaylar) == {"islenen": 8}
    olay = _arsiv(depo)
    assert [o["id"] for o in olay] == [5]
    assert olay[0]["ayrinti"] == "Kamera (adres) adresinde"  # site de süzer


@pytest.mark.parametrize(
    "ham",
    [
        [],
        "metin",
        {"surum": 2, "olaylar": []},
        {"olaylar": []},
        {"surum": 1},
        {"surum": 1, "olaylar": {"id": 1}},
    ],
)
def test_bicimi_taninmayan_sayfa_reddedilir(ham):
    with pytest.raises(_pano.PanoHatasi) as hata:
        _pano.olaylari_kaydet(_pano.BellekDepo(Saat(T0)), _ayar(), ham, T0)
    assert (hata.value.kod, hata.value.hata) == (400, "bicim")


def test_bos_sayfa_depoya_dokunmaz():
    depo = KayitliDepo(Saat(T0))
    assert _kaydet(depo, []) == {"islenen": 0}
    assert _kaydet(depo, ["bozuk", {"id": None}]) == {"islenen": 2}
    assert depo.cagrilar == []


def test_doksan_gun_ve_en_cok_kirpilir(monkeypatch):
    monkeypatch.setattr(_pano, "ARSIV_EN_COK", 3)
    depo = KayitliDepo(Saat(T0))
    # 95 gün önceki olay hiç okunmaz ve yazılmaz; kalanlar en çok 3
    olaylar = [_olay(1, 95 * GUN)] + [_olay(k, (10 - k) * 60) for k in range(2, 7)]
    assert _kaydet(depo, olaylar) == {"islenen": 6}
    assert [o["id"] for o in _arsiv(depo)] == [6, 5, 4]
    assert [k[0] for k in depo.cagrilar[0]].count("ZREVRANGEBYSCORE") == 5
    assert depo.komut("TTL", ARSIV) == _pano.ARSIV_SAKLAMA_SN


# ------------------------------------------------------------------ tesis


def test_ana_olmayan_tesis_yazmaz_ana_tesis_tesisle_yazar():
    depo = KayitliDepo(Saat(T0))
    ayar = _ayar(ana_tesis="gebze")
    # ANA_TESIS başka bir tesis: hiçbir şey okunmaz, yazılmaz
    assert _kaydet(depo, [_olay(1)], T0, ayar, tesis="izmir") == {
        "islenen": 0,
        "filo": {"ana": False},
    }
    assert depo.cagrilar == []
    assert _kaydet(depo, [_olay(1)], T0, ayar, tesis={"id": "gebze", "ad": "Gebze"}) == {
        "islenen": 1,
        "filo": {"ana": True},
    }
    assert [(o["id"], o["tesis"]) for o in _arsiv(depo)] == [(1, "gebze")]
    # Okuma yine tek boru hattıdır: eski program denetimi aynı MGET'te
    assert depo.cagrilar[0][0] == [
        "MGET",
        _pano.FOTO_LISTESI_ANAHTARI,
        ISTENEN,
        _pano.DURUM_ANAHTARI,
        _pano.SON_RAPOR_ANAHTARI,
    ]


def test_tesis_isaretle_ana_olur_eski_program_canliyken_olmaz():
    depo = _pano.BellekDepo(Saat(T0))
    tesisli = _rapor([], tesis={"id": "gebze", "ad": "Gebze"})
    assert _pano.rapor_kaydet(depo, tesisli, T0, _ayar())["filo"] == {"ana": True}
    assert _kaydet(depo, [_olay(1)], T0 + 5, tesis="izmir")["filo"] == {"ana": False}
    assert _kaydet(depo, [_olay(1)], T0 + 5, tesis="gebze")["filo"] == {"ana": True}
    # Kimliksiz (eski) program canlı rapor gönderiyor: hiçbir tesis ana değildir
    _pano.rapor_kaydet(depo, _rapor([]), T0 + 10, _ayar())
    assert _kaydet(depo, [_olay(2)], T0 + 20, tesis="gebze") == {
        "islenen": 0,
        "filo": {"ana": False},
    }
    assert [o["id"] for o in _arsiv(depo)] == [1]
    with pytest.raises(_pano.PanoHatasi) as hata:
        _kaydet(depo, [_olay(2)], T0 + 20, tesis="İzmir")
    assert hata.value.hata == "tesis"


# ------------------------------------------------------- rapor ve cevabı


def test_rapor_cevabi_olaylar_al_tasir():
    depo = _pano.BellekDepo(Saat(T0))
    cevap = _pano.rapor_kaydet(depo, _rapor([_olay(1)]), T0)
    assert cevap["olaylar"] == {"al": True}
    tesisli = _rapor([_olay(2)], tesis={"id": "gebze", "ad": "Gebze"})
    cevap = _pano.rapor_kaydet(depo, tesisli, T0 + 600, _ayar(ana_tesis="gebze"))
    assert cevap["olaylar"] == {"al": True} and cevap["filo"] == {"ana": True}
    # Ana olmayan tesis: yalnız filo (program aktarmaz)
    izmir = _rapor([_olay(3)], tesis={"id": "izmir", "ad": "İzmir"})
    assert _pano.rapor_kaydet(depo, izmir, T0 + 630, _ayar(ana_tesis="gebze")) == {
        "filo": {"ana": False}
    }


def test_rapor_okumasi_bozuksa_olaylar_al_yanlis():
    """MGET okunamadıysa arşiv yazılmaz (iz bilinmeden çift üye kalırdı): program
    imleci ilerletmemeli."""

    class BozukOkuma(_pano.BellekDepo):
        def boru_hatti(self, komutlar):
            sonuc = super().boru_hatti(komutlar)
            return [None if k[0] == "MGET" else s for k, s in zip(komutlar, sonuc, strict=True)]

    depo = BozukOkuma(Saat(T0))
    cevap = _pano.rapor_kaydet(depo, _rapor([_olay(1)]), T0)
    assert cevap["olaylar"] == {"al": False}
    assert _arsiv(depo) == []


def test_eski_programin_raporu_bugunku_gibi_islenir():
    """Ucu hiç çağırmayan (eski) program: rapor birikim taşımaz, cevapta istenen
    fotoğraf yoktur, istekleri ve arşiv yazımı bugünkü gibidir."""
    for ad in ("rapor.json", "rapor-eski.json"):
        ham = json.loads((SOZLESME / ad).read_text(encoding="utf-8"))["rapor"]
        temiz = _pano.rapor_temizle(ham)
        assert "birikim" not in temiz, ad
        depo = KayitliDepo(Saat(T0))
        cevap = _pano.rapor_kaydet(depo, temiz, T0, _ayar())
        assert set(cevap) == {"komut", "kare", "foto", "olaylar"}, ad
        assert cevap["foto"] == {"var": []} and cevap["olaylar"] == {"al": True}, ad
        # Rapor boru hattı ve (yeni olaylar) arşiv yazımı: iki istek, bugünkü komutlar
        assert len(depo.cagrilar) == 2, ad
        assert [k[0] for k in depo.cagrilar[0]] == ["SET", "SET", "MGET"], ad
        assert [k[0] for k in depo.cagrilar[1]] == [
            "ZADD", "ZREMRANGEBYSCORE", "ZREMRANGEBYRANK", "EXPIRE", "SET",
        ], ad  # fmt: skip
        assert depo.komut("GET", ISTENEN) is None, ad


@pytest.mark.parametrize(
    ("ham", "beklenen"),
    [
        ({"olay": 37}, {"olay": 37}),
        ({"olay": 37, "fazla": "x", "foto": 5}, {"olay": 37}),
        ({"olay": 10**9}, {"olay": 10**7}),
        ({"olay": 0}, None),
        ({"olay": -3}, None),
        ({"olay": "37"}, None),
        ({"olay": True}, None),
        ({"olay": 3.5}, None),
        ({}, None),
        (37, None),
        ("37", None),
        ([37], None),
        (None, None),
    ],
)
def test_birikim_alani_temizlenir_yoksa_anahtar_hic_girmez(ham, beklenen):
    rapor = {"surum": 1, "son_olaylar": [], "birikim": ham}
    temiz = _pano.rapor_temizle(rapor)
    assert temiz.get("birikim") == beklenen
    assert ("birikim" in temiz) is (beklenen is not None)


# --------------------------------------------------------------- fotoğraflar


def test_biriken_ihlallerin_en_yeni_yirmisinin_fotografi_istenir():
    depo = _pano.BellekDepo(Saat(T0))
    _fotolu(depo, [24])  # 24'ün fotoğrafı sitede zaten var
    eski_ihlal = _olay(90, 8 * GUN)  # fotoğrafı 7 günden eski: istenmez
    sistem = _olay(91, 30, tur="sistem", durum="", durum_adi="")
    # İki sayfa: önce en eski 15, sonra en yeni 10 (program en eskiden gönderir)
    olaylar = [_olay(k, (30 - k) * 60) for k in range(1, 26)]
    _kaydet(depo, [eski_ihlal] + olaylar[:15])
    assert _istenen(depo) == list(range(15, 0, -1))
    _kaydet(depo, olaylar[15:] + [sistem])
    beklenen = [k for k in range(25, 0, -1) if k != 24][:20]
    assert _istenen(depo) == beklenen
    assert depo.komut("TTL", ISTENEN) == _pano.FOTO_SAKLAMA_SN
    # Rapor cevabı istenenleri en yeniden eskiye söyler; raporun kendi olayları foto.var'da
    cevap = _pano.rapor_kaydet(depo, _rapor([_olay(100, 10), _olay(24, 6 * 60)]), T0 + 30)
    assert cevap["foto"] == {"var": [24], "iste": beklenen}
    # Program hâlâ aktarıyorsa (raporda birikim) istenmez: önce olaylar gitsin
    birikimli = _rapor([_olay(100, 10)], birikim={"olay": 12})
    assert "iste" not in _pano.rapor_kaydet(depo, birikimli, T0 + 60)["foto"]


def test_fotografi_gelip_listeden_dusen_ihlal_guncellemeyle_yeniden_istenmez():
    """İhlal başına bir kez (DALSAN AGENTS.md §4): 7'nin fotoğrafı raporla geldi, sonra
    60'lık listeden düştü. 7 fabrikada incelenip güncellemesi bu uçtan gelince
    istenen listesine yeniden girmez; yalnız arşive ilk kez giren olay adaydır."""
    depo = _pano.BellekDepo(Saat(T0))
    _pano.rapor_kaydet(depo, _rapor([_olay(7, 3600)]), T0)
    _fotolu(depo, [7])
    assert _pano.rapor_kaydet(depo, _rapor([_olay(7, 3600)]), T0 + 30)["foto"] == {"var": [7]}
    # Bir günde 60 yeni fotoğraf geldi: 7'ninki listeden taştı (foto_al taşanı siler)
    liste = [[1000 + k, int(T0 + GUN - k)] for k in range(60)]
    depo.boru_hatti([["SET", _pano.FOTO_LISTESI_ANAHTARI, json.dumps(liste)]])
    guncel = _olay(7, 3600, durum="reviewed", durum_adi="incelendi")
    assert _kaydet(depo, [guncel], T0 + GUN) == {"islenen": 1}
    assert [(o["id"], o["durum"]) for o in _arsiv(depo)] == [(7, "reviewed")]
    assert _istenen(depo, T0 + GUN) == []
    cevap = _pano.rapor_kaydet(depo, _rapor([_olay(2000, 10, T0 + GUN)]), T0 + GUN + 30)
    assert "iste" not in cevap["foto"]


def test_yeniden_gonderilen_sayfa_gelmis_fotografi_yeniden_istemez():
    """Cevabı kaybolan sayfa yeniden gelir; arada fotoğrafı gelip istenenlerden çıkan
    ihlal (sonra listeden de düşse) yeniden istenmez."""
    depo = _pano.BellekDepo(Saat(T0))
    olaylar = [_olay(k, (10 - k) * 60) for k in (1, 2, 3)]
    _kaydet(depo, olaylar)
    assert _istenen(depo) == [3, 2, 1]
    # 2'nin fotoğrafı geldi (foto_al istenenden çıkarır), sonra 60'lık listeden düştü
    depo.boru_hatti([["SET", ISTENEN, json.dumps([[3, int(T0 - 7 * 60)], [1, int(T0 - 9 * 60)]])]])
    _kaydet(depo, olaylar, T0 + 5)
    assert _istenen(depo) == [3, 1]


def test_gelen_fotograf_istenenlerden_cikar(site):  # noqa: F811
    _pano.DEPO = KayitliDepo(time.time)
    simdi = time.time()
    olaylar = [_olay(k, (10 - k) * 60, simdi) for k in (1, 2, 3)]
    assert _aktar(site, olaylar) == (200, {"tamam": True, "alindi": _ALINDI, "islenen": 3})
    assert _istenen(_pano.DEPO, simdi) == [3, 2, 1]
    _pano.DEPO.cagrilar.clear()
    kod, _, govde = _imzali(site, "/api/foto", {"surum": 1, "olay_id": 2, "jpeg": _b64(JPEG)})
    assert kod == 200, govde
    assert _istenen(_pano.DEPO, simdi) == [3, 1]
    # Fotoğraf yolu yine tek okuma ve tek yazma (imza tekrarı denetiminden sonra)
    okuma, yazma = _pano.DEPO.cagrilar[1:3]
    assert okuma == [["MGET", _pano.FOTO_LISTESI_ANAHTARI, ISTENEN]]
    assert [k[:2] for k in yazma][-1] == ["SET", ISTENEN]
    kod, _, govde = _rapor_gonder(site, {"surum": 1, "son_olaylar": [_olay(9, 5, simdi)]})
    assert json.loads(govde)["foto"] == {"var": [], "iste": [3, 1]}
    for kimlik in (3, 1):
        govde = {"surum": 1, "olay_id": kimlik, "jpeg": _b64(JPEG)}
        assert _imzali(site, "/api/foto", govde)[0] == 200
    assert _pano.DEPO.komut("GET", ISTENEN) is None  # son istenen gelince anahtar silinir
    kod, _, govde = _rapor_gonder(site, {"surum": 1, "son_olaylar": [_olay(9, 5, simdi)]})
    assert json.loads(govde)["foto"] == {"var": []}


# ------------------------------------------------------------- HTTP ucu


def test_aktarilan_olaylar_arsiv_ekraninda_tek_tek_gorunur(site):  # noqa: F811
    simdi = time.time()
    assert _rapor_gonder(site, {"surum": 1, "son_olaylar": [_olay(30, 60, simdi)]})[0] == 200
    olaylar = [_olay(k, (40 - k) * 60, simdi) for k in range(10, 29)]
    kod, cevap = _aktar(site, olaylar)
    assert kod == 200 and cevap == {"tamam": True, "alindi": _ALINDI, "islenen": 19}
    cerez = _cerez(_giris(site)[1])
    kod, _, govde = _istek(f"{site}/api/durum?arsiv=1", basliklar={"Cookie": cerez})
    arsiv = json.loads(govde)["arsiv"]
    assert arsiv["toplam"] == 20
    assert [o["id"] for o in arsiv["olaylar"]] == [30, *range(28, 9, -1)]


def test_uc_yalniz_imzali_ve_bir_kez_kabul_eder(site):  # noqa: F811
    govde = json.dumps(_sayfa([_olay(1, 60, time.time())])).encode()
    basliklar = {"Content-Type": "application/json"}
    assert _istek(f"{site}/api/olaylar", "POST", govde, basliklar)[0] == 401
    zaman = imza_damgasi(govde)
    yanlis = {
        **basliklar,
        _pano.ZAMAN_BASLIGI: zaman,
        _pano.IMZA_BASLIGI: _pano.imza_hesapla("b" * 40, zaman, govde),
    }
    assert _istek(f"{site}/api/olaylar", "POST", govde, yanlis)[0] == 401
    dogru = {**yanlis, _pano.IMZA_BASLIGI: _pano.imza_hesapla(ANAHTAR, zaman, govde)}
    assert _istek(f"{site}/api/olaylar", "POST", govde, dogru)[0] == 200
    kod, _, cevap = _istek(f"{site}/api/olaylar", "POST", govde, dogru)
    assert kod == 409 and json.loads(cevap)["hata"] == "tekrar"
    assert _pano.DEPO.komut("ZCARD", ARSIV) == 1
    # Pano bu adresi okuyamaz
    assert _istek(f"{site}/api/olaylar")[0] == 405


def test_altmis_dort_kbtan_buyuk_govde_413(site):  # noqa: F811
    dolgu = {"surum": 1, "olaylar": [_olay(1, 60, time.time())], "dolgu": "x" * (64 * 1024)}
    kod, _, govde = _imzali(site, "/api/olaylar", dolgu)
    assert kod == 413 and json.loads(govde)["hata"] == "cok_buyuk"
    assert _pano.DEPO.komut("ZCARD", ARSIV) == 0
    # Elli olaylık gerçekçi sayfa sınırın içinde kalır (program 48 KB'ta böler)
    uzun = [
        _olay(k, 600 - k, time.time(), baslik="Araç-yaya yakınlığı - 1,85 m", yer="Ğ" * 80)
        for k in range(1, 51)
    ]
    assert len(json.dumps(_sayfa(uzun)).encode()) > 32 * 1024
    assert _aktar(site, uzun)[1]["islenen"] == 50


def test_ana_olmayan_tesisin_sayfasi_bos_cevap_alir(site, monkeypatch):  # noqa: F811
    monkeypatch.setenv("ANA_TESIS", "gebze")
    kod, cevap = _aktar(site, [_olay(1, 60, time.time())], tesis="izmir")
    assert kod == 200
    assert cevap == {"tamam": True, "alindi": _ALINDI, "islenen": 0, "filo": {"ana": False}}
    assert _pano.DEPO.komut("ZCARD", ARSIV) == 0


def test_vercel_islevi_tek_dosya_ve_sinirda():
    islevler = sorted(p.name for p in (KOK / "api").glob("*.py") if not p.name.startswith("_"))
    assert "olaylar.py" in islevler and len(islevler) <= 12
    kaynak = (KOK / "api" / "olaylar.py").read_text(encoding="utf-8")
    assert "from _pano import Isleyici, olaylar_al" in kaynak
    assert "def do_POST(self)" in kaynak and "def do_GET" not in kaynak


# ------------------------------------------------------------- pano bandı


def test_pano_bandi_kablolu_ve_demoda_gorunur():
    assert re.search(
        r'<p id="birikim-bandi" class="pano-bandi birikim-bandi" role="status" hidden></p>',
        PANO_HTML,
    )
    ciz = re.search(r"function birikimBandiniCiz\(veri\) \{.*?\n  \}", PANO_JS, re.S).group(0)
    assert "veri.rapor.birikim" in ciz and 'baglantiDurumu(veri) === "canli"' in ciz
    # Metin nötrdür: birikim kesinti olmadan da olur (iki rapor arasında 20'den çok olay)
    assert '"Biriken " + sayiMetni(sayi) + " olay aktarılıyor' in ciz and "Kesinti" not in ciz
    assert " olay aktarılıyor; Olaylar > Arşiv'de tek tek görünecek." in ciz
    # Her tazelemede ve "x saniye önce" adımında durum bandıyla birlikte çizilir
    durum = re.search(r"function durumBandiniCiz\(veri\) \{.*?\n  \}", PANO_JS, re.S).group(0)
    assert "birikimBandiniCiz(veri);" in durum
    assert re.search(r"\.birikim-bandi\s*\{[^}]*var\(--bilgi-acik\)[^}]*var\(--bilgi\)", PANO_CSS)
    # Demo: "Kesintiden dönüyor" seçilince rapor birikim taşır ve sayı azalır
    assert '["donus", "Kesintiden dönüyor"]' in DEMO_JS
    assert "r.birikim = { olay: kalan };" in DEMO_JS


@pytest.mark.skipif(shutil.which("node") is None, reason="node yok")
def test_pano_bandi_yalniz_canliyken_ve_sayiyla():
    """pano.js'teki birikimBandiniCiz node ile çalıştırılır."""
    islev = re.search(r"function birikimBandiniCiz\(veri\) \{.*?\n  \}", PANO_JS, re.S).group(0)
    sayi = re.search(r"function sayiMetni\(n\) \{.*?\n  \}", PANO_JS, re.S).group(0)
    betik = (
        """
const bant = { hidden: true, textContent: "" };
function $(kimlik) { if (kimlik !== "birikim-bandi") throw new Error(kimlik); return bant; }
function yaz(kutu, metin) { kutu.textContent = metin; }
let durum = "canli";
function baglantiDurumu() { return durum; }
"""
        + sayi
        + islev
        + """
function dene(rapor) {
  birikimBandiniCiz({ rapor: rapor });
  console.log(bant.hidden ? "gizli" : bant.textContent);
}
dene({ birikim: { olay: 37 } });
dene({ birikim: { olay: 1234 } });
dene({});
dene(null);
durum = "yok";
dene({ birikim: { olay: 37 } });
"""
    )
    cikti = subprocess.run(
        ["node", "-e", betik], capture_output=True, text=True, timeout=20, check=True
    ).stdout.splitlines()
    assert cikti == [
        "Biriken 37 olay aktarılıyor; Olaylar > Arşiv'de tek tek görünecek.",
        "Biriken 1.234 olay aktarılıyor; Olaylar > Arşiv'de tek tek görünecek.",
        "gizli",
        "gizli",
        "gizli",
    ]


def test_readme_ucu_ve_sinirlari_anlatir():
    assert "POST /api/olaylar" in README or "`/api/olaylar`" in README
    for parca in ("`olaylar.al`", "`foto.iste`", "`birikim`", "tests/sozlesme/olaylar.json"):
        assert parca in README, parca
    assert "site 11 kullanır" in README
    # Bandın metni README'de de nötr (birikim kesintisiz de olur)
    assert "Biriken 37 olay aktarılıyor; Olaylar > Arşiv'de tek tek görünecek." in README
    assert "Kesintide biriken 37 olay" not in README and "Kesintide biriken n olay" not in README
    assert "Kesintide biriken N olay" not in README

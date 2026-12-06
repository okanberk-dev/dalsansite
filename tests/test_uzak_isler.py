"""Üç sabit iş (sahibinin kararı 29.11.2026, G70; DALSAN docs/19 §4.11).

* `olay_dondur` (müdahale, Operatör): son rapordaki bir ihlali fabrikada kalıcı
  saklamaya alır. Fabrikaya olay_id ve olay_zaman gider (zamanı site kendi son
  raporundan koyar).
* `kamera_yeniden_bagla` (yönetim, yalnız Yönetici): kameranın görüntü
  bağlantısını kapatıp hemen yeniden açar. Fabrikaya yalnız kamera_id gider.
* `yedek_al` (yönetim, yalnız Yönetici): fabrikada veritabanı yedeği alır.
  Türünden başka alan gitmez; adını program saatten kurar.

Üçü de onay şifresi ister ama ağır iş değildir: tek ağır iş kilidini almaz, saatte
3 ağır iş penceresine girmez; her birinin kendi saatlik sınırı vardır (saklama 10,
kamera 6, yedek 2). Eski program (isler'de yeni işler yok) bugünkü gibi işlenir:
istek 409 is_desteklenmiyor.
"""

import json
import re
import shutil
import subprocess
from pathlib import Path

import _pano
import pytest
from _pano import PanoHatasi
from test_hesap import _hazir_cerez, _kurucu, _post
from test_uctan_uca import (  # noqa: F401
    ANAHTAR,
    RAPOR,
    SIFRE,
    _istek,
    _rapor_gonder,
    imza_damgasi,
    site,
)
from test_yetki import _yetki_yaz

YENI_ISLER = ("olay_dondur", "kamera_yeniden_bagla", "yedek_al")
YON = {"ad": "kurucu", "rol": "yonetici"}
OLAYLAR = [
    {
        "id": 1234,
        "tur": "ihlal",
        "baslik": "Baret yok",
        "yer": "Rampa",
        "zaman": "2026-10-31T09:15:02+00:00",
        "durum": "new",
    },
    {
        "id": 1200,
        "tur": "ihlal",
        "baslik": "Yasak bölge",
        "yer": "Depo",
        "zaman": "2026-10-31T08:00:00+00:00",
        "durum": "reviewed",
    },
    {"id": 1100, "tur": "sistem", "baslik": "Kamera çevrimdışı", "durum": ""},
]
KAMERALAR = [
    {"id": 4, "ad": "Rampa", "bolum": "Sevkiyat", "durum": "offline"},
    {"id": 5, "ad": "Kazan Dairesi", "bolum": "Bakım", "durum": "pasif"},
    {"ad": "Kimliksiz kamera", "durum": "online"},
]
MUDAHALE_ESKI_ISLER = ["anons", "ses_dene", "olay_incele"]
MUDAHALE_YENI_ISLER = [*MUDAHALE_ESKI_ISLER, "olay_dondur"]
YONETIM_ESKI_ISLER = ["teshis", "yeniden_baslat", "guncelle", "bilgisayari_yeniden_baslat"]
YONETIM_YENI_ISLER = [*YONETIM_ESKI_ISLER, "kamera_yeniden_bagla", "yedek_al"]


def _yonetim(isler=YONETIM_YENI_ISLER, acik=True):
    return {
        "acik": acik,
        "isler": list(isler),
        "kurulum": "paket",
        "yeniden_baslatma": {"mumkun": True, "sebep": ""},
        "guncelleme": {"mumkun": True, "sebep": ""},
        "bilgisayar_yeniden_baslatma": {"mumkun": True, "sebep": ""},
    }


def _veri(mudahale_isler=MUDAHALE_YENI_ISLER, yonetim=None, mudahale_acik=True):
    return {
        "baglanti": "canli",
        "rapor": {
            "mudahale": {
                "acik": mudahale_acik,
                "isler": list(mudahale_isler),
                "mesajlar": [],
                "kanallar": [],
            },
            "son_olaylar": OLAYLAR,
            "kameralar": KAMERALAR,
            "yonetim": yonetim if yonetim is not None else _yonetim(),
        },
    }


def _hata(veri, istek, kim=YON, depo=None):
    depo = depo or _pano.BellekDepo(lambda: 1000.0)
    with pytest.raises(PanoHatasi) as e:
        _pano.komut_olustur(depo, veri, istek, 1000, kim)
    assert depo.komut("LLEN", _pano.KOMUT_SIRA_ANAHTARI) == 0  # kuyruğa hiçbir şey girmez
    return e.value


def _teslim(depo, simdi=1001):
    teslim, _ = _pano.komutlari_teslim_et(depo, simdi)
    return teslim


# ------------------------------------------------------------------ tablolar


def test_uc_is_komut_turlerinin_sonuna_eklenir_sira_korunur():
    assert _pano.KOMUT_TURLERI == (
        "anons",
        "ses_dene",
        "olay_incele",
        "teshis",
        "yeniden_baslat",
        "guncelle",
        "bilgisayari_yeniden_baslat",
        *YENI_ISLER,
        # Uzak masaüstünün iki işi (30.11.2026, G77) sona eklendi: tests/test_uzak_masaustu.py
        "uzak_masaustu_ac",
        "uzak_masaustu_kapat",
    )


def test_roller_ve_is_listeleri():
    assert _pano.KOMUT_EN_AZ_ROL["olay_dondur"] == "operator"
    assert _pano.KOMUT_EN_AZ_ROL["kamera_yeniden_bagla"] == "yonetici"
    assert _pano.KOMUT_EN_AZ_ROL["yedek_al"] == "yonetici"
    assert _pano.MUDAHALE_ISLERI == tuple(MUDAHALE_YENI_ISLER)
    # G77 (30.11.2026): uzak masaüstünün iki işi yönetim listesinin sonunda
    assert _pano.YONETIM_TURLERI == (
        *YONETIM_YENI_ISLER,
        "uzak_masaustu_ac",
        "uzak_masaustu_kapat",
    )
    # Ağır işler değişmez; onay şifresi yalnız Yönetim ekranındakilerde: ağır işler,
    # yedek alma ve uzak masaüstünü açma (04.12.2026: kalıcı saklama ve kamerayı
    # yeniden bağlama şifresiz)
    assert _pano.AGIR_TURLERI == ("yeniden_baslat", "guncelle", "bilgisayari_yeniden_baslat")
    assert _pano.ONAYLI_TURLER == (*_pano.AGIR_TURLERI, "yedek_al", "uzak_masaustu_ac")
    assert "olay_dondur" not in _pano.ONAYLI_TURLER
    assert "kamera_yeniden_bagla" not in _pano.ONAYLI_TURLER


def test_agir_olmayan_her_tur_bir_sinir_grubunda():
    """Eşlemesi olmayan tür sınırlanmaz (_grup_siniri sessizce geçer): ağır
    olmayan yeni bir iş gruba yazılmadan eklenirse bu test kırmızı olur."""
    for tur in _pano.KOMUT_TURLERI:
        if tur not in _pano.AGIR_TURLERI:
            assert tur in _pano.KOMUT_GRUPLARI, tur
    assert set(_pano.KOMUT_GRUPLARI.values()) == set(_pano.KOMUT_GRUP_SINIRLARI)
    assert _pano.KOMUT_GRUPLARI["olay_dondur"] == "saklama"
    assert _pano.KOMUT_GRUPLARI["kamera_yeniden_bagla"] == "kamera"
    assert _pano.KOMUT_GRUPLARI["yedek_al"] == "yedek"
    sinir = {g: _pano.KOMUT_GRUP_SINIRLARI[g] for g in ("saklama", "kamera", "yedek")}
    assert sinir == {"saklama": 10, "kamera": 6, "yedek": 2}
    # G77 (30.11.2026): uzak masaüstünün iki grubu da saatlik
    assert _pano.KOMUT_GRUP_PENCERELERI == {
        "saklama": 3600,
        "kamera": 3600,
        "yedek": 3600,
        "uzak_masaustu": 3600,
        "uzak_masaustu_kapat": 3600,
    }
    # Bugünkü gruplar 5 dakikada kalır
    for grup in ("ses", "inceleme", "teshis"):
        assert grup not in _pano.KOMUT_GRUP_PENCERELERI
    assert _pano.KOMUT_SINIR_PENCERESI_SN == 300


def test_yetki_katalogu_yeni_isleri_tasir():
    y = list(_pano.YETKILER)
    assert y.index("komut.olay_dondur") == y.index("komut.olay_incele") + 1
    assert y.index("komut.guncelle") < y.index("komut.kamera_yeniden_bagla")
    assert y.index("komut.kamera_yeniden_bagla") + 1 == y.index("komut.yedek_al")
    assert y.index("komut.yedek_al") < y.index("ekran.tesisler")
    assert _pano.YETKI_ADLARI["komut.olay_dondur"] == "Olayı kalıcı saklamaya alma"
    assert _pano.YETKI_ADLARI["komut.kamera_yeniden_bagla"] == "Kamerayı yeniden bağlama"
    assert _pano.YETKI_ADLARI["komut.yedek_al"] == "Veritabanı yedeği alma"
    gruplar = dict(_pano.YETKI_GRUPLARI)
    assert gruplar["Müdahale"][-1] == "komut.olay_dondur"
    # G77 (30.11.2026): uzak masaüstünün iki yetkisi yedekten sonra, yalnız yöneticide
    assert gruplar["Yönetim"][-4:-2] == ("komut.kamera_yeniden_bagla", "komut.yedek_al")
    assert _pano.YALNIZ_YONETICI_YETKILERI == frozenset(
        {
            "komut.bilgisayari_yeniden_baslat",
            "komut.kamera_yeniden_bagla",
            "komut.yedek_al",
            "komut.uzak_masaustu_ac",
            "komut.uzak_masaustu_kapat",
        }
    )


def test_varsayilan_yetkiler_ve_yalniz_yonetici():
    v = _pano.VARSAYILAN_YETKILER
    assert "komut.olay_dondur" in v["operator"] and "komut.olay_dondur" in v["yonetici"]
    for yetki in ("komut.kamera_yeniden_bagla", "komut.yedek_al"):
        assert yetki in v["yonetici"]
        assert yetki not in v["operator"] and yetki not in v["izleyici"]
        # Kurucu yöneticiden alabilir ama başka role veremez
        assert yetki not in _pano.yetki_kumesi_duzelt([yetki, "komut.anons"], "operator")
        assert yetki not in _pano.yetki_kumesi_duzelt([yetki], "izleyici")
        assert yetki not in _pano.yetki_kumesi_duzelt(["komut.teshis"], "yonetici")
    # Kalıcı saklama operatörden alınabilir, izleyiciye verilebilir (yalnız yönetici değil)
    assert "komut.olay_dondur" in _pano.yetki_kumesi_duzelt(["komut.olay_dondur"], "izleyici")


# ------------------------------------------------------------- olay_dondur


def test_olay_dondur_kuyruga_girer_olay_zamanini_son_rapordan_tasir():
    depo = _pano.BellekDepo(lambda: 1000.0)
    istek = {"tur": "olay_dondur", "olay_id": 1234, "olay_zaman": "1999-01-01T00:00:00+00:00"}
    komut = _pano.komut_olustur(depo, _veri(), istek, 1000, YON)
    assert komut["tur"] == "olay_dondur" and komut["durum"] == "bekliyor"
    assert komut["ozet"] == "Kalıcı saklama: “Baret yok” · Rampa"
    (yuk,) = _teslim(depo)
    assert yuk == {
        "id": komut["id"],
        "tur": "olay_dondur",
        "son_gecerlilik": 1000 + _pano.KOMUT_GECERLILIK_SN,
        "kim": {"ad": "kurucu", "rol": "yonetici"},
        "olay_id": 1234,
        # panonun gönderdiği zaman değil, sitenin son raporundaki zaman
        "olay_zaman": "2026-10-31T09:15:02+00:00",
        "kalan_sn": _pano.KOMUT_GECERLILIK_SN - 1,
    }


def test_olay_dondur_incelenmis_ihlalde_de_yapilir():
    """Durum serbest: İncelendi işaretlenmiş ihlal de kalıcı saklamaya alınır."""
    depo = _pano.BellekDepo(lambda: 1000.0)
    komut = _pano.komut_olustur(depo, _veri(), {"tur": "olay_dondur", "olay_id": 1200}, 1000, YON)
    assert komut["ozet"] == "Kalıcı saklama: “Yasak bölge” · Depo"


@pytest.mark.parametrize(
    ("veri", "istek", "kod", "hata"),
    [
        (_veri(mudahale_acik=False), {"olay_id": 1234}, 409, "mudahale_kapali"),
        (_veri(mudahale_isler=MUDAHALE_ESKI_ISLER), {"olay_id": 1234}, 409, "is_desteklenmiyor"),
        (_veri(), {"olay_id": 9999}, 400, "olay"),
        (_veri(), {"olay_id": 1100}, 400, "olay"),  # sistem olayı
        (_veri(), {"olay_id": "1234"}, 400, "olay"),
        (_veri(), {"olay_id": True}, 400, "olay"),
        (_veri(), {}, 400, "olay"),
    ],
)
def test_olay_dondur_hatalari(veri, istek, kod, hata):
    h = _hata(veri, {"tur": "olay_dondur", **istek})
    assert (h.kod, h.hata) == (kod, hata)
    if hata == "olay":
        assert (
            h.mesaj == "Bu olay fabrikanın son raporunda yok ya da ihlal değil; sayfayı yenileyin."
        )
    if hata == "is_desteklenmiyor":
        assert h.mesaj == "Fabrika programı bu işi bilmiyor; programı güncelleyin."


# ---------------------------------------------------- kamera_yeniden_bagla


def test_kamera_yeniden_bagla_kuyruga_girer_yalniz_kamera_id_tasir():
    depo = _pano.BellekDepo(lambda: 1000.0)
    istek = {"tur": "kamera_yeniden_bagla", "kamera_id": 4, "adres": "rtsp://x", "komut": "ls"}
    komut = _pano.komut_olustur(depo, _veri(), istek, 1000, YON)
    assert komut["ozet"] == "Kamerayı yeniden bağla · Rampa"
    (yuk,) = _teslim(depo)
    assert {k: v for k, v in yuk.items() if k not in ("id", "son_gecerlilik", "kalan_sn")} == {
        "tur": "kamera_yeniden_bagla",
        "kim": {"ad": "kurucu", "rol": "yonetici"},
        "kamera_id": 4,
    }


@pytest.mark.parametrize(
    ("veri", "kamera_id", "kod", "hata"),
    [
        (_veri(yonetim=_yonetim(acik=False)), 4, 409, "yonetim_kapali"),
        (_veri(yonetim=_yonetim(isler=YONETIM_ESKI_ISLER)), 4, 409, "is_desteklenmiyor"),
        (_veri(), 99, 400, "kamera"),
        (_veri(), "4; shutdown", 400, "kamera"),
        (_veri(), "../veri", 400, "kamera"),
        (_veri(), True, 400, "kamera"),
        (_veri(), None, 400, "kamera"),
        (_veri(), 5, 409, "kamera_pasif"),
    ],
)
def test_kamera_yeniden_bagla_hatalari(veri, kamera_id, kod, hata):
    h = _hata(veri, {"tur": "kamera_yeniden_bagla", "kamera_id": kamera_id})
    assert (h.kod, h.hata) == (kod, hata)
    if hata == "kamera":
        assert h.mesaj == "Bu kamera fabrikanın son raporunda yok; sayfayı yenileyin."
    if hata == "kamera_pasif":
        assert h.mesaj == "Bu kamera fabrikada kapalı; yeniden bağlanamaz."


# ------------------------------------------------------------------ yedek_al


def test_yedek_al_kuyruga_girer_turunden_baska_alan_tasimaz():
    depo = _pano.BellekDepo(lambda: 1000.0)
    istek = {"tur": "yedek_al", "yol": "../veri", "ad": "dalsan.db"}
    komut = _pano.komut_olustur(depo, _veri(), istek, 1000, YON)
    assert komut["ozet"] == "Veritabanı yedeği"
    (yuk,) = _teslim(depo)
    assert set(yuk) == {"id", "tur", "son_gecerlilik", "kim", "kalan_sn"}


@pytest.mark.parametrize(
    ("yonetim", "hata"),
    [
        (_yonetim(acik=False), "yonetim_kapali"),
        (_yonetim(isler=YONETIM_ESKI_ISLER), "is_desteklenmiyor"),
    ],
)
def test_yedek_al_yonetim_kapisi(yonetim, hata):
    h = _hata(_veri(yonetim=yonetim), {"tur": "yedek_al"})
    assert (h.kod, h.hata) == (409, hata)


# ------------------------------------------------ ağır iş değildir, kendi sınırı


def test_uc_is_agir_kilidi_ve_agir_pencereyi_kullanmaz():
    depo = _pano.BellekDepo(lambda: 1000.0)
    # Süren bir güncelleme varken üç iş de kuyruğa girer (gerçek kararı program verir)
    _pano.komut_olustur(depo, _veri(), {"tur": "guncelle"}, 1000, YON)
    (kilit,) = depo.al_coklu([_pano.AGIR_KILIT_ANAHTARI])
    for istek in (
        {"tur": "olay_dondur", "olay_id": 1234},
        {"tur": "kamera_yeniden_bagla", "kamera_id": 4},
        {"tur": "yedek_al"},
    ):
        assert _pano.komut_olustur(depo, _veri(), istek, 1000, YON)["durum"] == "bekliyor"
    assert depo.al_coklu([_pano.AGIR_KILIT_ANAHTARI]) == [kilit]  # kilit aynı komutta
    (zamanlar,) = depo.al_coklu([_pano.AGIR_ZAMANLAR_ANAHTARI])
    assert len(json.loads(zamanlar)) == 1  # ağır pencerede yalnız güncelleme sayıldı


@pytest.mark.parametrize(
    ("istek", "sinir"),
    [
        ({"tur": "olay_dondur", "olay_id": 1234}, 10),
        ({"tur": "kamera_yeniden_bagla", "kamera_id": 4}, 6),
        ({"tur": "yedek_al"}, 2),
    ],
)
def test_saatlik_sinir(istek, sinir):
    saat = [1000.0]
    depo = _pano.BellekDepo(lambda: saat[0])
    for _ in range(sinir):
        _pano.komut_olustur(depo, _veri(), istek, saat[0], YON)
    saat[0] += _pano.KOMUT_SINIR_PENCERESI_SN + 1  # 5 dakika yetmez: pencere bir saat
    with pytest.raises(PanoHatasi) as e:
        _pano.komut_olustur(depo, _veri(), istek, saat[0], YON)
    assert (e.value.kod, e.value.hata) == (429, "cok_sik")
    assert e.value.mesaj == "Kısa sürede çok fazla komut gönderildi. 1 saat sonra yeniden deneyin."
    assert depo.komut("LLEN", _pano.KOMUT_SIRA_ANAHTARI) == sinir
    saat[0] = 1000.0 + 3600 + 1
    assert _pano.komut_olustur(depo, _veri(), istek, saat[0], YON)["durum"] == "bekliyor"


def test_bugunku_gruplarin_metni_bes_dakika_kalir():
    depo = _pano.BellekDepo(lambda: 1000.0)
    for _ in range(_pano.KOMUT_GRUP_SINIRLARI["teshis"]):
        _pano.komut_olustur(depo, _veri(), {"tur": "teshis"}, 1000, YON)
    with pytest.raises(PanoHatasi) as e:
        _pano.komut_olustur(depo, _veri(), {"tur": "teshis"}, 1000, YON)
    assert (
        e.value.mesaj == "Kısa sürede çok fazla komut gönderildi. 5 dakika sonra yeniden deneyin."
    )


def test_gruplar_birbirini_doldurmaz():
    depo = _pano.BellekDepo(lambda: 1000.0)
    for _ in range(2):
        _pano.komut_olustur(depo, _veri(), {"tur": "yedek_al"}, 1000, YON)
    with pytest.raises(PanoHatasi):
        _pano.komut_olustur(depo, _veri(), {"tur": "yedek_al"}, 1000, YON)
    # Yedek dolsa da kamera, saklama, teşhis ve inceleme bağımsızdır
    for istek in (
        {"tur": "kamera_yeniden_bagla", "kamera_id": 4},
        {"tur": "olay_dondur", "olay_id": 1234},
        {"tur": "teshis"},
        {"tur": "olay_incele", "olay_id": 1234, "karar": "reviewed"},
    ):
        assert _pano.komut_olustur(depo, _veri(), istek, 1000, YON)["durum"] == "bekliyor"


# ---------------------------------------------------------- görünürlük, kayıt


def test_operator_yalniz_saklama_komutlarini_gorur():
    depo = _pano.BellekDepo(lambda: 1000.0)
    for istek in (
        {"tur": "olay_dondur", "olay_id": 1234},
        {"tur": "kamera_yeniden_bagla", "kamera_id": 4},
        {"tur": "yedek_al"},
    ):
        _pano.komut_olustur(depo, _veri(), istek, 1000, YON)
    gor = _pano.mudahale_verisi
    opr = gor(depo, 1001, _pano.VARSAYILAN_YETKILER["operator"], izliyor=False)["komutlar"]
    yon = gor(depo, 1001, _pano.VARSAYILAN_YETKILER["yonetici"], izliyor=False)["komutlar"]
    assert [k["tur"] for k in opr] == ["olay_dondur"]
    assert sorted(k["tur"] for k in yon) == sorted(YENI_ISLER)


def test_yonetim_isinin_sonucu_islem_kaydina_saklamaninki_girmez():
    depo = _pano.BellekDepo(lambda: 1000.0)
    kimlikler = {}
    for istek in ({"tur": "olay_dondur", "olay_id": 1234}, {"tur": "yedek_al"}):
        kimlikler[istek["tur"]] = _pano.komut_olustur(depo, _veri(), istek, 1000, YON)["id"]
    _teslim(depo)
    sonuclar = [{"id": k, "durum": "yapildi", "mesaj": "tamam"} for k in kimlikler.values()]
    assert sorted(_pano.sonuclari_yaz(depo, sonuclar, 1002)) == sorted(kimlikler.values())
    sonuc_satirlari = [s for s in _pano._kayit_birlesik(depo) if s["is"] == "komut_sonuc"]
    assert [s["ozet"] for s in sonuc_satirlari] == ["Veritabanı yedeği"]


def test_eski_programin_raporu_yeni_isleri_suzer():
    """Eski program isler'de yeni işleri göndermez; site bilmediği bir işi de
    rapordan geçirmez (bugünkü süzgeç)."""
    eski = _pano.rapor_temizle(
        {
            **RAPOR,
            "mudahale": {"acik": True, "isler": MUDAHALE_ESKI_ISLER},
            "yonetim": _yonetim(isler=YONETIM_ESKI_ISLER),
        }
    )
    assert eski["mudahale"]["isler"] == MUDAHALE_ESKI_ISLER
    assert eski["yonetim"]["isler"] == YONETIM_ESKI_ISLER
    yeni = _pano.rapor_temizle(
        {
            **RAPOR,
            "mudahale": {"acik": True, "isler": [*MUDAHALE_YENI_ISLER, "kapat"]},
            "yonetim": _yonetim(isler=[*YONETIM_YENI_ISLER, "format"]),
        }
    )
    assert yeni["mudahale"]["isler"] == MUDAHALE_YENI_ISLER
    assert yeni["yonetim"]["isler"] == YONETIM_YENI_ISLER


# ----------------------------------------------------------------- HTTP yolu


def _tam_rapor(mudahale_isler=MUDAHALE_YENI_ISLER, yonetim=None):
    return {
        **RAPOR,
        "kameralar": KAMERALAR,
        "son_olaylar": OLAYLAR,
        "mudahale": {"acik": True, "isler": list(mudahale_isler), "mesajlar": [], "kanallar": []},
        "yonetim": yonetim if yonetim is not None else _yonetim(),
    }


ISTEKLER = (
    {"tur": "olay_dondur", "olay_id": 1234},
    {"tur": "kamera_yeniden_bagla", "kamera_id": 4},
    {"tur": "yedek_al"},
)


def _fabrika_yoklar(site):  # noqa: F811
    govde = json.dumps({"surum": 1, "nonce": "ab" * 16, "sonuclar": []}).encode()
    zaman = imza_damgasi(govde)
    kod, _, cevap = _istek(
        f"{site}/api/komut",
        "POST",
        govde,
        {
            "Content-Type": "application/json",
            _pano.ZAMAN_BASLIGI: zaman,
            _pano.IMZA_BASLIGI: _pano.imza_hesapla(ANAHTAR, zaman, govde),
        },
    )
    assert kod == 200, cevap
    return json.loads(cevap)["komutlar"]


def test_izleme_isleri_sifresiz_yedek_onay_sifresi_ister_ve_fabrikaya_gider(site):  # noqa: F811
    """04.12.2026 (sahibinin kararı): giriş yapmış hesap olayı kalıcı saklar ve
    kamerayı yeniden bağlar, şifre sorulmaz. Yönetim ekranındaki yedek alma
    onay şifresini ister: şifresiz ve yanlış şifreli istek kuyruğa girmez."""
    cerez = _kurucu(site)
    assert _rapor_gonder(site, _tam_rapor())[0] == 200
    yedek = ISTEKLER[2]
    for istek in (yedek, {**yedek, "sifre": "yanlis"}):
        kod, _, govde = _post(site, "/api/mudahale", istek, cerez, site)
        assert kod == 400 and json.loads(govde)["hata"] == "onay_sifresi", (istek, govde)
    assert _fabrika_yoklar(site) == []  # şifresiz yedek kuyruğa girmedi
    for istek in (ISTEKLER[0], ISTEKLER[1], {**yedek, "sifre": SIFRE}):
        kod, _, govde = _post(site, "/api/mudahale", istek, cerez, site)
        assert kod == 200, (istek, govde)
        assert json.loads(govde)["komut"]["tur"] == istek["tur"]
    komutlar = {k["tur"]: k for k in _fabrika_yoklar(site)}
    assert set(komutlar) == set(YENI_ISLER)
    assert komutlar["olay_dondur"]["olay_zaman"] == "2026-10-31T09:15:02+00:00"
    assert komutlar["kamera_yeniden_bagla"]["kamera_id"] == 4
    for komut in komutlar.values():
        assert "sifre" not in komut


def test_operator_kalici_saklar_kamera_ve_yedek_yapamaz(site):  # noqa: F811
    cerez = _kurucu(site)
    opr = _hazir_cerez(site, cerez, "opr", "operator", "parola-opr-123", "opr-yeni-1234")
    _rapor_gonder(site, _tam_rapor())
    sifre = {"sifre": "opr-yeni-1234"}
    kod, _, govde = _post(site, "/api/mudahale", {**ISTEKLER[0], **sifre}, opr, site)
    assert kod == 200, govde
    for istek in ISTEKLER[1:]:
        kod, _, govde = _post(site, "/api/mudahale", {**istek, **sifre}, opr, site)
        assert kod == 403 and json.loads(govde)["hata"] == "yetki", govde
    # Kurucu operatöre verse de iki yönetim işi yalnız yöneticide kalır
    varsayilan = sorted(_pano.VARSAYILAN_YETKILER["operator"])
    ek = ["ekran.yonetim", "komut.kamera_yeniden_bagla", "komut.yedek_al"]
    assert _yetki_yaz(site, cerez, {"operator": [*varsayilan, *ek]})[0] == 200
    for istek in ISTEKLER[1:]:
        kod, _, govde = _post(site, "/api/mudahale", {**istek, **sifre}, opr, site)
        assert kod == 403 and json.loads(govde)["hata"] == "yetki", govde


def test_eski_program_yeni_isleri_yaptiramaz(site):  # noqa: F811
    """Yeni işleri bilmeyen program (isler'de yok): doğru şifreyle de 409
    is_desteklenmiyor, kuyruğa hiçbir şey girmez."""
    cerez = _kurucu(site)
    eski = _tam_rapor(MUDAHALE_ESKI_ISLER, _yonetim(isler=YONETIM_ESKI_ISLER))
    _rapor_gonder(site, eski)
    for istek in ISTEKLER:
        kod, _, govde = _post(site, "/api/mudahale", {**istek, "sifre": SIFRE}, cerez, site)
        cevap = json.loads(govde)
        assert (kod, cevap["hata"]) == (409, "is_desteklenmiyor"), (istek, govde)
        assert cevap["mesaj"] == "Fabrika programı bu işi bilmiyor; programı güncelleyin."
    assert _fabrika_yoklar(site) == []


def test_eski_rapor_bugunku_gibi(site):  # noqa: F811
    """rapor-eski.json'un programı: müdahale açık ama isler yok (anons ve ses
    denemesi varsayılır), yönetim bloğu yok (kapalı). Kalıcı saklama 409
    is_desteklenmiyor, iki yönetim işi bugünkü bütün yönetim işleri gibi 409
    yonetim_kapali."""
    from test_sozlesme import _yukle

    cerez = _kurucu(site)
    rapor = _yukle("rapor-eski.json")["rapor"]
    assert _rapor_gonder(site, rapor)[0] == 200
    olay = next(o for o in rapor["son_olaylar"] if o.get("tur") == "ihlal")
    beklenen = {"olay_dondur": "is_desteklenmiyor"}
    istekler = [
        {"tur": "olay_dondur", "olay_id": olay["id"]},
        {"tur": "kamera_yeniden_bagla", "kamera_id": 1},
        {"tur": "yedek_al"},
    ]
    for istek in istekler:
        kod, _, govde = _post(site, "/api/mudahale", {**istek, "sifre": SIFRE}, cerez, site)
        hata = beklenen.get(istek["tur"], "yonetim_kapali")
        assert (kod, json.loads(govde)["hata"]) == (409, hata), (istek, govde)
    assert _fabrika_yoklar(site) == []


# =================================================================== ekranlar
# Olaylar: satırda ve fotoğraf penceresinde "Kalıcı sakla" (karardan sonra, çift
# dokunuşla, şifresiz); Kameralar: kutuya dokununca açılan pencerede "Yeniden
# bağla" (çift dokunuşla, şifresiz); Yönetim: "Yedek al" kartı (onay şifresi).
# Eski program işi bildirmezse denetim çıkmaz ya da kapalıdır.

PUBLIC = Path(__file__).resolve().parents[1] / "public"
PANO_HTML = (PUBLIC / "pano.html").read_text(encoding="utf-8")
PANO_JS = (PUBLIC / "pano.js").read_text(encoding="utf-8")
DEMO_JS_YOLU = PUBLIC / "demo.js"
DEMO_JS = DEMO_JS_YOLU.read_text(encoding="utf-8")
NODE_YOK = shutil.which("node") is None
YEDEK_METNI = (
    "Veritabanının anlık kopyası fabrikadaki bilgisayarda alınır ve doğrulanır; kanıt "
    "fotoğrafları dahil değildir. Siteden alınan son 3 yedek tutulur. Kameralar "
    "izlenmeye devam eder."
)
BILMIYOR = "Fabrika programı bu işi bilmiyor; programı güncelleyin."


def _js_dizisi(metin, ad):
    """`const <ad> = [ ... ];` dizisinin metin öğeleri."""
    bas = metin.index("const " + ad + " = [")
    return re.findall(r'"([a-z_.]+)"', metin[bas : metin.index("];", bas)])


def _islev(ad, metin=PANO_JS):
    """Bir fonksiyonun tamamı (iki boşluk girintili kapanışa kadar)."""
    eslesme = re.search(r"\n  (?:async )?function " + ad + r"\(.*?\n  \}\n", metin, re.S)
    assert eslesme, ad
    return eslesme.group(0)


def _node(betik):
    cikti = subprocess.run(
        ["node", "-e", betik], capture_output=True, text=True, timeout=60, check=True
    ).stdout
    return json.loads(cikti)


def test_pano_js_is_listeleri_arka_ucun_aynisi():
    assert _js_dizisi(PANO_JS, "MUDAHALE_TURLERI") == list(_pano.MUDAHALE_ISLERI)
    assert _js_dizisi(PANO_JS, "YONETIM_TURLERI") == list(_pano.YONETIM_TURLERI)
    assert _js_dizisi(PANO_JS, "AGIR_TURLERI") == list(_pano.AGIR_TURLERI)
    # Onay şifresi yalnız Yönetim ekranındakilerde (04.12.2026)
    assert 'const ONAYLI_TURLER = AGIR_TURLERI.concat(["yedek_al", "uzak_masaustu_ac"]);' in PANO_JS
    # Şifresiz onaylı iş sunucuya hiç gitmez (yanlış onay kilit sayacına girmesin)
    assert "ONAYLI_TURLER.includes(istek.tur) && !istek.sifre" in _islev("mudahaleGonder")


def test_komut_simgeleri_ve_durum_etiketleri():
    from test_yetki import _js_tablosu

    ikon = _js_tablosu("KOMUT_IKONU")
    assert (ikon["olay_dondur"], ikon["kamera_yeniden_bagla"], ikon["yedek_al"]) == (
        "i-kilit",
        "i-yenile",
        "i-kopyala",
    )
    etiket = _js_tablosu("ILETILDI_ETIKETI")
    assert (etiket["olay_dondur"], etiket["kamera_yeniden_bagla"], etiket["yedek_al"]) == (
        "Fabrikada",
        "Bağlanıyor",
        "Yedekleniyor",
    )
    for simge in ("i-kilit", "i-yenile", "i-kopyala"):
        assert f'<symbol id="{simge}"' in PANO_HTML, simge


def test_rol_aciklamalari_yeni_isleri_soyler():
    assert "Doğru alarm ya da Yanlış alarm diye işaretler, kalıcı saklamaya alır." in PANO_JS
    assert "kamerayı yeniden bağlar, yedek alır" in PANO_JS


# ---------------------------------------------------------------- Olaylar


def _sakla_betigi(durumlar):
    stub = (
        "let sonVeri = null; let yetkiler = []; let canli = true;\n"
        "function yetkili(y) { return yetkiler.includes(y); }\n"
        "function canliMi() { return canli; }\n"
    )
    return (
        stub
        + _islev("saklanabilir")
        + (
            f"\nconst sonuc = {json.dumps(durumlar)}.map(function (d) {{\n"
            "  sonVeri = d.veri; yetkiler = d.yetkiler; canli = d.canli;\n"
            "  return saklanabilir(d.olay);\n"
            "});\nconsole.log(JSON.stringify(sonuc));"
        )
    )


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_kalici_sakla_yalniz_yetkili_canli_ve_isi_bilen_programda():
    ihlal = {"id": 5, "tur": "ihlal", "durum": "new"}
    mudahale = {"acik": True, "isler": MUDAHALE_YENI_ISLER}
    tam = {"veri": {"rapor": {"mudahale": mudahale}}, "yetkiler": ["komut.olay_dondur"]}

    def d(olay=ihlal, veri=None, yetkiler=None, canli=True):
        return {
            "olay": olay,
            "veri": tam["veri"] if veri is None else veri,
            "yetkiler": tam["yetkiler"] if yetkiler is None else yetkiler,
            "canli": canli,
        }

    eski = {"rapor": {"mudahale": {"acik": True, "isler": MUDAHALE_ESKI_ISLER}}}
    durumlar = [
        (d(), True),
        (d(olay={**ihlal, "durum": "reviewed"}), True),  # durum serbest
        (d(olay={**ihlal, "durum": ""}), True),
        (d(olay={**ihlal, "tur": "sistem"}), False),
        (d(olay={**ihlal, "id": None}), False),
        (d(yetkiler=["komut.olay_incele"]), False),
        (d(canli=False), False),
        (d(veri=eski), False),  # eski program işi bildirmez: düğme çıkmaz
        (d(veri={"rapor": {"mudahale": {"acik": False, "isler": []}}}), False),
        (d(veri={"rapor": {"mudahale": {"acik": True}}}), False),
        (d(veri={"rapor": None}), False),
    ]
    assert _node(_sakla_betigi([g for g, _ in durumlar])) == [b for _, b in durumlar]


def test_olay_satirinda_ve_fotograf_penceresinde_kalici_sakla():
    satir = _islev("olaySatiri")
    arsiv = satir[satir.index("if (arsiv) {") : satir.index("return satir;\n    }")]
    # Arşivden gelen satırda da (06.12.2026: sunucu olayı arşivde kimlik ve zamanla bulur)
    assert "saklaKontrolu(o)" in arsiv and "inceleKontrolu(o)" in arsiv
    assert "saklaGosterilsin(o)" in satir and "saklaKontrolu(o)" in satir
    # Liste satırın gösterdiği bir şey değişince yeniden kurulur
    ciz = _islev("olaylariCiz")
    assert "saklaGosterilsin(o)" in ciz and "saklaGonderildi(o)" in ciz
    assert "saklaKutulari" in ciz  # kopan denetim önbellekten düşer
    # Önbellek: tazelemede aynı öğe geri takılır, açık onay silinmez
    kontrol = _islev("saklaKontrolu")
    assert "saklaKutulari.get(anahtar)" in kontrol and "saklaKutulari.set(anahtar" in kontrol
    # Fotoğraf penceresinde de; inceleme modunda yok
    pencere = _islev("fotoEylemiCiz")
    assert "saklaGosterilsin(o)" in pencere and "saklaKutusuKur(o)" in pencere
    assert "sakla" not in _islev("incelemeAlaniniCiz").lower()
    kur = _islev("saklaKutusuKur")
    assert '"olay_dondur"' in kur and "olay_id: o.id" in kur
    assert "Kalıcı sakla" in kur and "i-kilit" in kur and "ciftDokunusluEylem(" in kur
    assert "sifre" not in kur  # 04.12.2026: şifre sorulmaz


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_kalici_sakla_karardan_sonra_cikar():
    """Sade akış: bekleyen ihlalde önce Doğru alarm / Yanlış alarm, Kalıcı sakla
    karardan sonra. Karar veremeyen ama saklayabilen hesap bekleyende de görür."""
    durumlar = [
        ({"durum": "new"}, True, True, False),
        ({"durum": "reviewed"}, True, True, True),
        ({"durum": "false_alarm"}, True, True, True),
        ({"durum": "new"}, True, False, True),  # karar yetkisi yok
        ({"durum": "reviewed"}, False, True, False),  # saklanamaz
    ]
    betik = (
        "let saklanir = true; let inceler = true;\n"
        "function saklanabilir() { return saklanir; }\n"
        "function inceleyebilir() { return inceler; }\n"
        + _islev("saklaGosterilsin")
        + (
            f"\nconst sonuc = {json.dumps([list(d[:3]) for d in durumlar])}.map(function (d) {{\n"
            "  saklanir = d[1]; inceler = d[2];\n"
            "  return saklaGosterilsin(d[0]);\n"
            "});\nconsole.log(JSON.stringify(sonuc));"
        )
    )
    assert _node(betik) == [d[3] for d in durumlar]


def test_tek_dugmelik_eylem_cift_dokunuslu_sifresiz_ve_xss():
    eylem = _islev("ciftDokunusluEylem")
    assert 'ciftDokunus(dugme, "Emin misiniz?", kutu)' in eylem
    assert "password" not in eylem and "sifre" not in eylem
    assert "dugme.title = s.ipucu" in eylem
    assert "const SAKLA_IPUCU =" in PANO_JS and "const KAMERA_IPUCU =" in PANO_JS
    # Eski şifreli satır içi onay kalktı
    assert "sifreliOnayKur" not in PANO_JS and "Evet, kalıcı sakla" not in PANO_JS
    # Metinler textContent ile (el(...)); HTML olarak hiçbir şey yazılmaz
    for yasak in (".innerHTML", ".outerHTML", ".insertAdjacentHTML"):
        assert yasak not in PANO_JS, yasak


# --------------------------------------------------------------- Kameralar


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_kamera_yeniden_baglama_yuklemi():
    stub = (
        "let sonVeri = null; let yetkiler = []; let canli = true;\n"
        "function yetkili(y) { return yetkiler.includes(y); }\n"
        "function canliMi() { return canli; }\n"
    )
    yon = {"acik": True, "isler": YONETIM_YENI_ISLER}
    kamera = {"id": 4, "durum": "offline"}

    def d(k=kamera, y=yon, yetkiler=("komut.kamera_yeniden_bagla",), canli=True):
        return {
            "k": k,
            "veri": {"rapor": {"yonetim": y}},
            "yetkiler": list(yetkiler),
            "canli": canli,
        }

    durumlar = [
        (d(), True),
        (d(k={"id": 4, "durum": "online"}), True),
        (d(k={"id": 4, "durum": "connecting"}), True),
        (d(k={"id": 5, "durum": "pasif"}), False),
        (d(k={"id": None, "durum": "online"}), False),
        (d(yetkiler=("komut.teshis",)), False),
        (d(canli=False), False),
        (d(y={"acik": True, "isler": YONETIM_ESKI_ISLER}), False),  # eski program
        (d(y={"acik": False, "isler": []}), False),
        (d(y=None), False),  # yönetim bloğunu görmeyen hesap
    ]
    betik = (
        stub
        + _islev("kameraYenidenBaglanabilir")
        + (
            f"\nconst sonuc = {json.dumps([g for g, _ in durumlar])}.map(function (d) {{\n"
            "  sonVeri = d.veri; yetkiler = d.yetkiler; canli = d.canli;\n"
            "  return kameraYenidenBaglanabilir(d.k);\n"
            "});\nconsole.log(JSON.stringify(sonuc));"
        )
    )
    assert _node(betik) == [b for _, b in durumlar]


def test_kamera_eylemi_pencerede_kutunun_icinde_degil():
    kutu = _islev("kareKutusu")
    tik = kutu[kutu.index('kutu.dugme.addEventListener("click"') :]
    assert tik.index("fotoGoster(") < tik.index("kameraEylemiCiz(kutu.kamera)")
    # Kutu bir düğmedir: içine düğme konmaz; tazeleme pencerenin eylemini yeniden kurmaz
    assert "kameraEylemiCiz" not in _islev("kareKutusunuGuncelle")
    assert "sifreliOnayKur" not in kutu
    eylem = _islev("kameraEylemiCiz")
    assert '$("foto-eylem")' in eylem and "kameraYenidenBaglanabilir(k)" in eylem
    assert '"kamera_yeniden_bagla"' in eylem and "kamera_id: k.id" in eylem
    assert "Yeniden bağla" in eylem and "i-yenile" in eylem and "ciftDokunusluEylem(" in eylem
    assert "sifre" not in eylem  # 04.12.2026: şifre sorulmaz


# ----------------------------------------------------------------- Yönetim


def test_yedek_karti():
    for kimlik in (
        "yedek-karti",
        "yedek-dugmesi",
        "yedek-onayi",
        "yedek-sifre",
        "yedek-hatasi",
        "yedek-vazgec",
        "yedek-gonder",
        "yedek-sebep",
    ):
        assert f'id="{kimlik}"' in PANO_HTML, kimlik
    kart = PANO_HTML[PANO_HTML.index('<section id="yedek-karti"') :]
    kart = kart[: kart.index("</section>")]
    assert 'class="kart islem-karti"' in kart and " hidden>" in kart.split("\n")[0]
    assert '<use href="#i-kopyala"/>' in kart
    assert YEDEK_METNI in kart
    assert "Onaylamak için şifreniz" in kart and "Evet, yedek al" in kart
    assert PANO_HTML.index('id="guncelle-dugmesi"') < PANO_HTML.index('id="yedek-dugmesi"')


def test_yedek_onay_akisi_ve_eski_program():
    assert '"yedek-hatasi",\n    "yedek_al"' in PANO_JS
    assert "yedekOnayiniKapat();" in _islev("agirOnay")
    yon = _islev("yonetimiCiz")
    assert 'acik && !hal.agir && (y.isler || []).includes("yedek_al")' in yon
    assert 'yetkili("komut.yedek_al")' in yon
    assert '$("yedek-karti").hidden = !yedekYetkili;' in yon
    assert '$("yedek-dugmesi").disabled = !yedekVar;' in yon
    assert (
        'sebepGoster("yedek-sebep", hal.agir ? "" : yonetimSebep(acik, y, "yedek_al", null));'
        in yon
    )
    assert "if (!yedekVar) yedekOnayiniKapat();" in yon


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_yedek_sebebi_eski_programda_bilmiyor():
    betik = _islev("yonetimSebep") + (
        "\nconsole.log(JSON.stringify(["
        f'yonetimSebep(true, {{isler: {json.dumps(YONETIM_ESKI_ISLER)}}}, "yedek_al", null),'
        f'yonetimSebep(true, {{isler: {json.dumps(YONETIM_YENI_ISLER)}}}, "yedek_al", null),'
        'yonetimSebep(false, {isler: []}, "yedek_al", null)]));'
    )
    assert _node(betik) == [BILMIYOR, "", ""]


# -------------------------------------------------------------------- demo


def _demo(govde):
    """demo.js'i node'da /demo adresindeymiş gibi çalıştırır (DOM yok: bant
    kurulmaz) ve `govde`yi (async, `sonuc` döner) yürütür. Saat `ileri(ms)` ile
    ilerler: demo komutları birkaç saniyede sonuçlandırır."""
    betik = (
        'const fs = require("fs");\n'
        'globalThis.location = new URL("https://demo.local/demo");\n'
        "globalThis.window = globalThis;\n"
        'window.fetch = async function () { throw new Error("gerçek istek"); };\n'
        'globalThis.document = { readyState: "complete", getElementById: () => null,'
        " addEventListener() {} };\n"
        "let fark = 0; const gercekSimdi = Date.now;\n"
        "Date.now = function () { return gercekSimdi() + fark; };\n"
        "function ileri(ms) { fark += ms; }\n"
        f'(0, eval)(fs.readFileSync({json.dumps(str(DEMO_JS_YOLU))}, "utf8"));\n'
        "async function istek(yol, govde) {\n"
        "  const s = govde === undefined ? {} : { method: 'POST', body: JSON.stringify(govde) };\n"
        "  const y = await fetch(yol, s);\n"
        "  return { kod: y.status, veri: await y.json() };\n"
        "}\n"
        "(async function () {\n" + govde + "\n})().then(function (s) {"
        " console.log(JSON.stringify(s)); });\n"
    )
    return _node(betik)


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_demo_yetki_kopyasi_sunucunun_aynisi():
    sonuc = _demo('return (await istek("/api/hesap")).veri.yetki;')
    assert sonuc == _pano.yetki_gorunumu(_pano.BellekDepo())


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_demo_raporu_yeni_isleri_bildirir_ve_listeler_aynidir():
    sonuc = _demo('return (await istek("/api/durum?yonetim=1")).veri.rapor;')
    assert sonuc["mudahale"]["isler"] == list(_pano.MUDAHALE_ISLERI)
    assert sonuc["yonetim"]["isler"] == list(_pano.YONETIM_TURLERI)
    assert _js_dizisi(DEMO_JS, "MUDAHALE") == list(_pano.MUDAHALE_ISLERI)
    assert _js_dizisi(DEMO_JS, "YONETIM") == list(_pano.YONETIM_TURLERI)
    assert _js_dizisi(DEMO_JS, "AGIR") == list(_pano.AGIR_TURLERI)
    assert 'const ONAYLI = AGIR.concat(["yedek_al", "uzak_masaustu_ac"]);' in DEMO_JS


def _sablon(metin):
    return re.sub(r"Olay \d+", "Olay N", metin)


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_demo_uc_isi_sunucu_gibi_yurutur_metinler_programinki():
    from test_sozlesme import _yukle

    sonuc = _demo(
        """
        const r = {};
        const rapor = (await istek("/api/durum")).veri.rapor;
        const ihlal = rapor.son_olaylar.find((o) => o.tur === "ihlal");
        const kamera = rapor.kameralar.find((k) => k.durum !== "pasif");
        // Yalnız yedek alma onay şifresi ister (04.12.2026)
        r.sifresiz = (await istek("/api/mudahale", { tur: "yedek_al" })).veri.hata;
        const yok = { tur: "olay_dondur", olay_id: 999999, sifre: "x" };
        r.olay_yok = (await istek("/api/mudahale", yok)).veri.hata;
        const kyok = { tur: "kamera_yeniden_bagla", kamera_id: 999, sifre: "x" };
        r.kamera_yok = (await istek("/api/mudahale", kyok)).veri;
        const ozet = [];
        // Kalıcı saklama ve kamerayı yeniden bağlama şifresiz gider
        for (const g of [{ tur: "olay_dondur", olay_id: ihlal.id },
                         { tur: "kamera_yeniden_bagla", kamera_id: kamera.id },
                         { tur: "yedek_al", sifre: "x" }]) {
          const y = await istek("/api/mudahale", g);
          ozet.push([y.kod, y.veri.komut.tur, y.veri.komut.ozet]);
          ileri(30000);
        }
        r.ozet = ozet;
        await istek("/api/mudahale", { tur: "olay_dondur", olay_id: ihlal.id, sifre: "x" });
        ileri(30000);
        const komutlar = (await istek("/api/durum?yonetim=1")).veri.mudahale.komutlar;
        r.sonuclar = komutlar.slice(0, 4).map((k) => [k.tur, k.durum, k.mesaj]);
        r.ihlal = ihlal;
        r.kamera = kamera;
        r.giris = (await istek("/api/giris", { ad: "uretim.sefi", sifre: "x" })).kod;
        r.operator = [];
        for (const g of [{ tur: "olay_dondur", olay_id: ihlal.id, sifre: "x" },
                         { tur: "kamera_yeniden_bagla", kamera_id: kamera.id, sifre: "x" },
                         { tur: "yedek_al", sifre: "x" }]) {
          const y = await istek("/api/mudahale", g);
          r.operator.push([y.kod, y.veri.hata || ""]);
        }
        return r;
        """
    )
    assert sonuc["sifresiz"] == "onay_sifresi"
    assert sonuc["olay_yok"] == "olay"
    assert sonuc["kamera_yok"] == {
        "hata": "kamera",
        "mesaj": "Bu kamera fabrikanın son raporunda yok; sayfayı yenileyin.",
    }
    ihlal, kamera = sonuc["ihlal"], sonuc["kamera"]
    assert sonuc["ozet"] == [
        [200, "olay_dondur", f"Kalıcı saklama: “{ihlal['baslik']}” · {ihlal['yer']}"],
        [200, "kamera_yeniden_bagla", f"Kamerayı yeniden bağla · {kamera['ad']}"],
        [200, "yedek_al", "Veritabanı yedeği"],
    ]
    olay_id = ihlal["id"]
    assert sonuc["sonuclar"] == [
        ["olay_dondur", "yapildi", f"Olay {olay_id} zaten kalıcı saklamadaydı; değiştirilmedi."],
        ["yedek_al", "yapildi", sonuc["sonuclar"][1][2]],
        [
            "kamera_yeniden_bagla",
            "yapildi",
            "Kamera yeniden bağlanıyor; görüntü birkaç saniye içinde gelir.",
        ],
        [
            "olay_dondur",
            "yapildi",
            f"Olay {olay_id} kalıcı saklamaya alındı; saklama süresi dolsa da fabrikada silinmez.",
        ],
    ]
    # Demonun sonuç metinleri programın metinleri (sözleşme örneği)
    ornek = _yukle("uzak-isler.json")["sonuclar"]
    program = {_sablon(s["mesaj"]) for tur in YENI_ISLER for s in ornek[tur]}
    # Kamera ve yedek metni (örnek boyla) birebir programınki
    assert sonuc["sonuclar"][2][2] == ornek["kamera_yeniden_bagla"][0]["mesaj"]
    assert sonuc["sonuclar"][1][2] == ornek["yedek_al"][0]["mesaj"]
    for _, _, mesaj in sonuc["sonuclar"]:
        assert _sablon(mesaj) in program, mesaj
    # Operatör (iki adımsız örnek hesap) kalıcı saklar; iki yönetim işi yalnız yöneticide
    assert sonuc["giris"] == 200
    assert sonuc["operator"] == [[200, ""], [403, "yetki"], [403, "yetki"]]

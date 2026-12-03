"""KURUCU_GIRIS_ADI: kurucu "kurucu" yerine kendi seçtiği adla girer (03.12.2026)."""

import json

import _pano
from test_hesap import _ekle, _post
from test_uctan_uca import SIFRE, _cerez, _giris, _istek, site  # noqa: F401


def test_ayar_gecersiz_ya_da_ayrilmis_adi_yok_sayar():
    assert (
        _pano.ayar_oku({"KURUCU_GIRIS_ADI": " NextGenDalsan "}).kurucu_giris_adi == "nextgendalsan"
    )
    for ham in ("", "ab", "Ad Soyad", "kurucu", "sistem", None):
        assert (
            _pano.ayar_oku({"KURUCU_GIRIS_ADI": ham} if ham is not None else {}).kurucu_giris_adi
            == ""
        )


def test_kurucu_yeni_adla_girer_eski_ad_kapanir(site, monkeypatch):  # noqa: F811
    monkeypatch.setenv("KURUCU_GIRIS_ADI", "nextgendalsan")
    kod, basliklar, _ = _giris(site, ad="NextGenDalsan")
    assert kod == 200
    kod, _, govde = _istek(f"{site}/api/durum", basliklar={"Cookie": _cerez(basliklar)})
    assert kod == 200 and json.loads(govde)["oturum"]["kurucu"] is True
    kod, _, govde = _giris(site, ad="kurucu")
    assert kod == 401 and json.loads(govde)["hata"] == "giris_hatali"


def test_ayar_yokken_kurucu_adi_gecerli(site):  # noqa: F811
    assert _giris(site, ad="kurucu")[0] == 200
    assert _giris(site, ad="nextgendalsan")[0] == 401


def test_yeni_ad_hesap_olarak_acilamaz(site, monkeypatch):  # noqa: F811
    monkeypatch.setenv("KURUCU_GIRIS_ADI", "nextgendalsan")
    cerez = _cerez(_giris(site, ad="nextgendalsan")[1])
    kod, _, govde = _ekle(site, cerez, "nextgendalsan", "izleyici", "parola-1234")
    assert kod == 400 and json.loads(govde)["hata"] == "ad_ayrilmis"
    assert _post(site, "/api/hesap", {"eylem": "ekle"}, "")[0] == 401

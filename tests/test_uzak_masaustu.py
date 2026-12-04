"""Uzak masaüstü: isteğe bağlı RustDesk (sahibinin kararı 30.11.2026, G77; DALSAN
docs/19 §4.12).

* `uzak_masaustu_ac` (yönetim, yalnız Yönetici, onay şifresi): fabrika RustDesk'i
  o seferlik yeni bir şifreyle açar; kimliği ve şifreyi YALNIZ bu komutun `yapildi`
  sonucunda `baglanti: {kimlik, sifre, bitis}` olarak geri verir.
* `uzak_masaustu_kapat` (yönetim, yalnız Yönetici, şifresiz): erken kapatır.

Fabrikaya türünden başka alan gitmez. Site bağlantı bilgisini komut kaydına, işlem
kaydına ve günlüğe ASLA yazmaz; ayrı anahtarda (`dalsan:uzak_masaustu:<komut_id>`)
bitişe kadar tutar ve şifreyi yalnız isteyen yöneticiye BİR KEZ verir
(`GET /api/durum?yonetim=1`'in `uzak_masaustu_bilgi`'si). Rapor oturumun açık
olmadığını söyleyince ya da kapatmanın `yapildi` sonucu gelince bilgi silinir.
Sınırlar: açma saatte 3, kapatma saatte 10; ikisi de ağır iş değildir.
"""

import json
import re
import secrets
import shutil
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import _pano
import pytest
from _pano import PanoHatasi
from test_hesap import _hazir_cerez, _kurucu, _post
from test_uctan_uca import (  # noqa: F401
    ANAHTAR,
    RAPOR,
    SIFRE,
    _giris,
    _istek,
    _rapor_gonder,
    imza_damgasi,
    site,
)
from test_yetki import _js_tablosu, _yetki_yaz

SOZLESME = json.loads(
    (Path(__file__).resolve().parent / "sozlesme" / "uzak-masaustu.json").read_text(
        encoding="utf-8"
    )
)
IKI_IS = ("uzak_masaustu_ac", "uzak_masaustu_kapat")
ISLER = SOZLESME["yonetim"]["isler"]
G70_ISLER = ISLER[:-2]  # uzak masaüstünü bilmeyen program (eski)
DURUMLAR = SOZLESME["yonetim"]["uzak_masaustu"]
KURUCU = {"ad": "kurucu", "rol": "yonetici"}
MEHMET = {"ad": "mehmet.kaya", "rol": "yonetici"}
# Sözleşmenin örnek anı: komutun geçerliliği bitmeden sonuç gelir, bitiş 3600 sn sonra
T0 = SOZLESME["komutlar"]["uzak_masaustu_ac"]["son_gecerlilik"] - 120
BAGLANTI = {"kimlik": "123456789", "sifre": "Ab3dEf6hJk9mNp2q", "bitis": T0 + 3600}
ACILDI = SOZLESME["sonuclar"]["uzak_masaustu_ac"][0]["mesaj"]
KAPATILDI = SOZLESME["sonuclar"]["uzak_masaustu_kapat"][0]["mesaj"]
ACIK_METNI = SOZLESME["site_hatalari"]["uzak_masaustu_acik"]
BILMIYOR = "Fabrika programı bu işi bilmiyor; programı güncelleyin."


def _yonetim(uzak=None, isler=ISLER, acik=True):
    blok = {
        "acik": acik,
        "isler": list(isler),
        "kurulum": "paket",
        "yeniden_baslatma": {"mumkun": True, "sebep": ""},
        "guncelleme": {"mumkun": True, "sebep": ""},
        "bilgisayar_yeniden_baslatma": {"mumkun": True, "sebep": ""},
    }
    if uzak is not None:
        blok["uzak_masaustu"] = uzak
    return blok


def _veri(uzak=DURUMLAR["kapali"], isler=ISLER, acik=True):
    """komut_olustur'un gördüğü pano verisi (rapor süzgeçten geçmiş)."""
    rapor = _pano.rapor_temizle({**RAPOR, "yonetim": _yonetim(uzak, isler, acik)})
    return {"baglanti": "canli", "rapor": rapor}


def _hata(veri, istek, kim=KURUCU, depo=None):
    depo = depo or _pano.BellekDepo(lambda: float(T0))
    with pytest.raises(PanoHatasi) as e:
        _pano.komut_olustur(depo, veri, istek, T0, kim)
    assert depo.komut("LLEN", _pano.KOMUT_SIRA_ANAHTARI) == 0  # kuyruğa hiçbir şey girmez
    return e.value


def _oturum(ad="mehmet.kaya", rol="yonetici", yetkiler=None):
    """Oturum (pano isteğindeki); yetkiler verilmezse rolün varsayılanı."""
    if yetkiler is None:
        yetkiler = _pano.TUM_YETKILER if ad == "kurucu" else _pano.VARSAYILAN_YETKILER[rol]
    return _pano.Oturum(ad, rol, "k", 0, ad == "kurucu", False, "imza", 0, False, yetkiler)


def _depoda(depo, metin):
    """Depoda metni taşıyan anahtarlar (anahtarın kendisi, değeri, liste ve küme
    üyeleri). Süresi dolmuş ama silinmemiş değerler de aranır."""
    bulunan = []
    for anahtar, (deger, _) in depo._veri.items():
        parcalar = [anahtar]
        if isinstance(deger, str):
            parcalar.append(deger)
        elif isinstance(deger, list):
            parcalar += deger
        elif isinstance(deger, dict):
            parcalar += list(deger)
        if any(metin in parca for parca in parcalar):
            bulunan.append(anahtar)
    return sorted(bulunan)


def _bilgi_anahtari(komut_id):
    return _pano.UZAK_MASAUSTU_ONEKI + komut_id


def _ac(depo, simdi=T0, kim=MEHMET, veri=None):
    """Açma komutu kuyruğa girer; kaydın kimliği döner."""
    istek = {"tur": "uzak_masaustu_ac", "sifre": "onay"}
    return _pano.komut_olustur(depo, veri or _veri(), istek, simdi, kim)["id"]


def _sonuc(depo, komut_id, simdi=T0, durum="yapildi", mesaj=ACILDI, baglanti=BAGLANTI):
    oge = {"id": komut_id, "durum": durum, "mesaj": mesaj}
    if baglanti is not None:
        oge["baglanti"] = baglanti
    return _pano.sonuclari_yaz(depo, [oge], simdi)


def _kayit(depo, komut_id):
    (ham,) = depo.al_coklu([_pano.KOMUT_KAYIT_ONEKI + komut_id])
    return json.loads(ham)


def _acik_oturum(simdi=T0, kim=MEHMET):
    """Açılmış ve sonucu gelmiş bir oturum: (depo, saat, komut kimliği)."""
    saat = [float(simdi)]
    depo = _pano.BellekDepo(lambda: saat[0])
    komut_id = _ac(depo, simdi, kim)
    assert _sonuc(depo, komut_id, simdi) == [komut_id]
    return depo, saat, komut_id


def _bilgi(depo, oturum, simdi=T0):
    (gosterge,) = depo.al_coklu([_pano.UZAK_MASAUSTU_SON_ANAHTARI])
    return _pano.uzak_masaustu_bilgisi(depo, oturum, gosterge, simdi)


# ------------------------------------------------------------------ tablolar


def test_iki_is_tablolarin_sonuna_eklenir():
    assert _pano.KOMUT_TURLERI[-2:] == IKI_IS
    assert _pano.UZAK_MASAUSTU_TURLERI == IKI_IS
    assert _pano.YONETIM_TURLERI == tuple(ISLER)
    for tur in IKI_IS:
        assert _pano.KOMUT_EN_AZ_ROL[tur] == "yonetici"
        assert tur not in _pano.AGIR_TURLERI
    # Onay şifresi yalnız açmada: kapatmak güvenli yöndür
    assert _pano.ONAYLI_TURLER == (
        *_pano.AGIR_TURLERI,
        "olay_dondur",
        "kamera_yeniden_bagla",
        "yedek_al",
        "uzak_masaustu_ac",
    )
    assert "uzak_masaustu_kapat" not in _pano.ONAYLI_TURLER


def test_sinir_gruplari_saatlik():
    assert _pano.KOMUT_GRUPLARI["uzak_masaustu_ac"] == "uzak_masaustu"
    assert _pano.KOMUT_GRUPLARI["uzak_masaustu_kapat"] == "uzak_masaustu_kapat"
    assert _pano.KOMUT_GRUP_SINIRLARI["uzak_masaustu"] == 3
    assert _pano.KOMUT_GRUP_SINIRLARI["uzak_masaustu_kapat"] == 10
    assert _pano.KOMUT_GRUP_PENCERELERI["uzak_masaustu"] == 3600
    assert _pano.KOMUT_GRUP_PENCERELERI["uzak_masaustu_kapat"] == 3600
    # Sonuç beklemesi ötekilerinki (180 sn): ayrı sabit yok
    for tur in IKI_IS:
        assert tur not in _pano.SONUC_BEKLEME


def test_yetkiler_yalniz_yoneticide():
    y = list(_pano.YETKILER)
    assert y.index("komut.yedek_al") + 1 == y.index("komut.uzak_masaustu_ac")
    assert y.index("komut.uzak_masaustu_ac") + 1 == y.index("komut.uzak_masaustu_kapat")
    assert y.index("komut.uzak_masaustu_kapat") < y.index("ekran.tesisler")
    assert _pano.YETKI_ADLARI["komut.uzak_masaustu_ac"] == "Uzak masaüstünü açma"
    assert _pano.YETKI_ADLARI["komut.uzak_masaustu_kapat"] == "Uzak masaüstünü kapatma"
    assert dict(_pano.YETKI_GRUPLARI)["Yönetim"][-2:] == (
        "komut.uzak_masaustu_ac",
        "komut.uzak_masaustu_kapat",
    )
    v = _pano.VARSAYILAN_YETKILER
    for tur in IKI_IS:
        yetki = "komut." + tur
        assert yetki in _pano.YALNIZ_YONETICI_YETKILERI
        assert yetki in v["yonetici"] and yetki in _pano.TUM_YETKILER
        assert yetki not in v["operator"] and yetki not in v["izleyici"]
        # Kurucu operatöre ya da izleyiciye veremez; yöneticiden alabilir
        assert yetki not in _pano.yetki_kumesi_duzelt([yetki, "komut.anons"], "operator")
        assert yetki not in _pano.yetki_kumesi_duzelt([yetki, "ekran.yonetim"], "izleyici")
        assert yetki in _pano.yetki_kumesi_duzelt([yetki], "yonetici")
        assert yetki not in _pano.yetki_kumesi_duzelt(["komut.teshis"], "yonetici")


# ------------------------------------------------------------ komut ve kapılar


@pytest.mark.parametrize(
    ("tur", "ozet"),
    [("uzak_masaustu_ac", "Uzak masaüstü aç"), ("uzak_masaustu_kapat", "Uzak masaüstünü kapat")],
)
def test_komut_turunden_baska_alan_tasimaz(tur, ozet):
    """Panonun gönderdiği hiçbir değer (onay şifresi dahil) fabrikaya gitmez:
    şifreyi program kendisi üretir."""
    depo = _pano.BellekDepo(lambda: float(T0))
    istek = {"tur": tur, "sifre": "onay-sifresi", "kimlik": "1", "komut": "cmd.exe", "yol": "../x"}
    komut = _pano.komut_olustur(depo, _veri(), istek, T0, KURUCU)
    assert (komut["tur"], komut["ozet"], komut["durum"]) == (tur, ozet, "bekliyor")
    teslim, _ = _pano.komutlari_teslim_et(depo, T0 + 1)
    assert teslim == [
        {
            "id": komut["id"],
            "tur": tur,
            "son_gecerlilik": T0 + _pano.KOMUT_GECERLILIK_SN,
            "kim": KURUCU,
            "kalan_sn": _pano.KOMUT_GECERLILIK_SN - 1,
        }
    ]
    assert "onay-sifresi" not in json.dumps(depo._veri, ensure_ascii=False)


@pytest.mark.parametrize(
    ("veri", "kod", "hata", "mesaj"),
    [
        (
            _veri(acik=False),
            409,
            "yonetim_kapali",
            "Fabrika programında uzaktan yönetim kapalı. Açmak için fabrikadaki bilgisayarda "
            "Ayarlar, Uzak izleme panosu, Uzaktan yönetim'i seçin.",
        ),
        (_veri(isler=G70_ISLER), 409, "is_desteklenmiyor", BILMIYOR),
        (
            _veri(uzak=DURUMLAR["windows_degil"]),
            409,
            "yapilamaz",
            DURUMLAR["windows_degil"]["sebep"],
        ),
        (_veri(uzak=DURUMLAR["kurulu_degil"]), 409, "yapilamaz", DURUMLAR["kurulu_degil"]["sebep"]),
        (_veri(uzak=DURUMLAR["acik"]), 409, "uzak_masaustu_acik", ACIK_METNI),
        # Programın bloğu yoksa açılabilir sayılmaz (sebepsiz yapılamaz)
        (_veri(uzak=None), 409, "yapilamaz", "Bu iş şu an yapılamıyor."),
        # Yapılamaz ve açık birlikteyse önce sebep söylenir (sözleşmenin sırası)
        (
            _veri(uzak={**DURUMLAR["acik"], "mumkun": False, "sebep": "Kurulu değil."}),
            409,
            "yapilamaz",
            "Kurulu değil.",
        ),
    ],
)
def test_acma_kapilari(veri, kod, hata, mesaj):
    h = _hata(veri, {"tur": "uzak_masaustu_ac", "sifre": SIFRE})
    assert (h.kod, h.hata, h.mesaj) == (kod, hata, mesaj)


def test_acik_metni_sozlesmenin_metni():
    assert _pano.UZAK_MASAUSTU_ACIK_METNI == ACIK_METNI == "Uzak masaüstü zaten açık; önce kapatın."


@pytest.mark.parametrize("durum", ["kapali", "acik", "windows_degil", "kurulu_degil"])
def test_kapatmanin_yonetimden_baska_kapisi_yok(durum):
    """Kapatmak güvenli yöndür: açık görünmese de, yapılamaz denmiş olsa da gider
    (zaten kapalıysa program "zaten kapalıydı" der)."""
    depo = _pano.BellekDepo(lambda: float(T0))
    komut = _pano.komut_olustur(
        depo, _veri(uzak=DURUMLAR[durum]), {"tur": "uzak_masaustu_kapat"}, T0, KURUCU
    )
    assert komut["durum"] == "bekliyor"


@pytest.mark.parametrize(
    ("veri", "hata"),
    [(_veri(acik=False), "yonetim_kapali"), (_veri(isler=G70_ISLER), "is_desteklenmiyor")],
)
def test_kapatma_yonetim_kapisi(veri, hata):
    h = _hata(veri, {"tur": "uzak_masaustu_kapat"})
    assert (h.kod, h.hata) == (409, hata)


@pytest.mark.parametrize(("tur", "sinir"), [("uzak_masaustu_ac", 3), ("uzak_masaustu_kapat", 10)])
def test_saatlik_sinir(tur, sinir):
    saat = [float(T0)]
    depo = _pano.BellekDepo(lambda: saat[0])
    istek = {"tur": tur, "sifre": "x"}
    for _ in range(sinir):
        _pano.komut_olustur(depo, _veri(), istek, saat[0], KURUCU)
    saat[0] += _pano.KOMUT_SINIR_PENCERESI_SN + 1  # 5 dakika yetmez: pencere bir saat
    with pytest.raises(PanoHatasi) as e:
        _pano.komut_olustur(depo, _veri(), istek, saat[0], KURUCU)
    assert (e.value.kod, e.value.hata) == (429, "cok_sik")
    assert e.value.mesaj == "Kısa sürede çok fazla komut gönderildi. 1 saat sonra yeniden deneyin."
    assert depo.komut("LLEN", _pano.KOMUT_SIRA_ANAHTARI) == sinir
    saat[0] = T0 + 3600 + 1
    assert _pano.komut_olustur(depo, _veri(), istek, saat[0], KURUCU)["durum"] == "bekliyor"


def test_agir_is_degildir_gruplar_birbirini_doldurmaz():
    depo = _pano.BellekDepo(lambda: float(T0))
    _pano.komut_olustur(depo, _veri(), {"tur": "guncelle"}, T0, KURUCU)
    (kilit,) = depo.al_coklu([_pano.AGIR_KILIT_ANAHTARI])
    for _ in range(3):
        _ac(depo, kim=KURUCU)
    with pytest.raises(PanoHatasi):
        _ac(depo, kim=KURUCU)
    # Açma dolsa da kapatma, yedek ve teşhis bağımsızdır; ağır kilit aynı komutta
    for istek in ({"tur": "uzak_masaustu_kapat"}, {"tur": "yedek_al"}, {"tur": "teshis"}):
        assert _pano.komut_olustur(depo, _veri(), istek, T0, KURUCU)["durum"] == "bekliyor"
    assert depo.al_coklu([_pano.AGIR_KILIT_ANAHTARI]) == [kilit]
    (zamanlar,) = depo.al_coklu([_pano.AGIR_ZAMANLAR_ANAHTARI])
    assert len(json.loads(zamanlar)) == 1


def test_operator_iki_isi_gormez_yonetici_gorur():
    depo = _pano.BellekDepo(lambda: float(T0))
    for tur in IKI_IS:
        _pano.komut_olustur(depo, _veri(), {"tur": tur}, T0, KURUCU)
    gor = _pano.mudahale_verisi
    opr = gor(depo, T0 + 1, _pano.VARSAYILAN_YETKILER["operator"], izliyor=False)["komutlar"]
    yon = gor(depo, T0 + 1, _pano.VARSAYILAN_YETKILER["yonetici"], izliyor=False)["komutlar"]
    assert opr == []
    assert sorted(k["tur"] for k in yon) == sorted(IKI_IS)


# ------------------------------------------------------------- sonuç ve bilgi


def test_baglanti_yalniz_ayri_anahtarda_bitise_kadar():
    depo, _, komut_id = _acik_oturum()
    anahtar = _bilgi_anahtari(komut_id)
    assert _depoda(depo, BAGLANTI["sifre"]) == [anahtar]
    assert _depoda(depo, BAGLANTI["kimlik"]) == [anahtar]
    (ham,) = depo.al_coklu([anahtar])
    assert json.loads(ham) == {**BAGLANTI, "ad": "mehmet.kaya"}
    assert depo.komut("TTL", anahtar) == 3600
    # Sonuç kayda yazıldı; bağlantı kayda girmedi
    kayit = _kayit(depo, komut_id)
    assert (kayit["durum"], kayit["mesaj"]) == ("yapildi", ACILDI)
    assert "baglanti" not in kayit
    # İşlem kaydına sonuç satırı girdi (özetle), şifre ve kimlik girmedi
    satirlar = [s for s in _pano._kayit_birlesik(depo) if s["is"] == "komut_sonuc"]
    assert [(s["ozet"], s["sonuc"]) for s in satirlar] == [("Uzak masaüstü aç", "tamam")]


@pytest.mark.parametrize(("kalan", "omur"), [(3600, 3600), (3700, 3700), (59, 60), (1, 60)])
def test_bilginin_omru_bitise_kadar_en_az_60_en_cok_3700(kalan, omur):
    depo = _pano.BellekDepo(lambda: float(T0))
    komut_id = _ac(depo)
    _sonuc(depo, komut_id, baglanti={**BAGLANTI, "bitis": T0 + kalan})
    assert depo.komut("TTL", _bilgi_anahtari(komut_id)) == omur
    assert depo.komut("TTL", _pano.UZAK_MASAUSTU_SON_ANAHTARI) == omur


BOZUK_BAGLANTILAR = [
    *SOZLESME["reddedilen_baglantilar"],
    None,
    "123456789:Ab3dEf6hJk9mNp2q",
    [BAGLANTI],
    {"kimlik": "123456789", "sifre": "Ab3dEf6hJk9mNp2q"},  # bitiş yok
    {**BAGLANTI, "kimlik": 123456789},
    {**BAGLANTI, "kimlik": "12345"},
    {**BAGLANTI, "kimlik": "1234567890123"},
    {**BAGLANTI, "kimlik": "١٢٣٤٥٦٧٨٩"},  # Unicode rakamı ASCII değil
    {**BAGLANTI, "sifre": "Ab3dEf6hJk9"},  # 11 karakter
    {**BAGLANTI, "sifre": "A" * 33},
    {**BAGLANTI, "sifre": "Ab3dEf6hJk9mNpİş"},  # Türkçe harf
    {**BAGLANTI, "sifre": "Ab3dEf6hJk9mNp2q\n"},
    {**BAGLANTI, "bitis": True},
    {**BAGLANTI, "bitis": float(T0 + 3600)},
    {**BAGLANTI, "bitis": T0},  # geçmiş (şimdi)
    {**BAGLANTI, "bitis": T0 + 4001},  # 4000 sn'den ileri (saat farkı payı dahil)
]


@pytest.mark.parametrize("baglanti", BOZUK_BAGLANTILAR)
def test_bozuk_baglanti_atilir_sonuc_yine_yazilir(baglanti):
    depo = _pano.BellekDepo(lambda: float(T0))
    komut_id = _ac(depo)
    assert _sonuc(depo, komut_id, baglanti=baglanti) == [komut_id]
    kayit = _kayit(depo, komut_id)
    assert (kayit["durum"], kayit["mesaj"]) == ("yapildi", ACILDI)
    assert _depoda(depo, _pano.UZAK_MASAUSTU_ONEKI) == []
    assert _depoda(depo, _pano.UZAK_MASAUSTU_SON_ANAHTARI) == []
    for alan in ("kimlik", "sifre"):
        deger = baglanti.get(alan) if isinstance(baglanti, dict) else None
        if isinstance(deger, str) and deger.strip():
            assert _depoda(depo, deger.strip()) == [], alan
    assert _bilgi(depo, _oturum()) is None


@pytest.mark.parametrize(
    ("tur", "durum"),
    [
        ("uzak_masaustu_ac", "hata"),
        ("uzak_masaustu_ac", "suruyor"),
        ("uzak_masaustu_kapat", "yapildi"),
        ("yedek_al", "yapildi"),
        ("teshis", "yapildi"),
    ],
)
def test_baglanti_baska_turde_ve_durumda_okunmaz(tur, durum):
    depo = _pano.BellekDepo(lambda: float(T0))
    komut_id = _pano.komut_olustur(depo, _veri(), {"tur": tur}, T0, MEHMET)["id"]
    assert _sonuc(depo, komut_id, durum=durum, mesaj="tamam") == [komut_id]
    assert _kayit(depo, komut_id)["durum"] == durum
    assert _depoda(depo, BAGLANTI["sifre"]) == []
    assert _depoda(depo, BAGLANTI["kimlik"]) == []
    assert _bilgi(depo, _oturum()) is None


def test_bitmis_komutun_yeniden_gelen_sonucu_bilgiyi_yeniden_kurmaz():
    """Program sonucu ancak `alinan`da görünce siler; aynı sonuç ikinci kez gelirse
    kayıt bitmiştir: şifre ikinci kez saklanmaz (ikinci kez gösterilmez)."""
    depo, _, komut_id = _acik_oturum()
    assert _bilgi(depo, _oturum())["sifre"] == BAGLANTI["sifre"]
    assert _depoda(depo, BAGLANTI["sifre"]) == []
    assert _sonuc(depo, komut_id, T0 + 5) == [komut_id]  # idempotent onay
    assert _depoda(depo, BAGLANTI["sifre"]) == []
    assert "sifre" not in _bilgi(depo, _oturum())
    # Hatayla bitmiş açma sonradan "yapildi" + bağlantı ile gelse de okunmaz
    depo = _pano.BellekDepo(lambda: float(T0))
    komut_id = _ac(depo)
    _sonuc(depo, komut_id, durum="hata", mesaj="Uzak masaüstü görevi başlatılamadı.", baglanti=None)
    assert _sonuc(depo, komut_id, T0 + 5) == [komut_id]
    assert _kayit(depo, komut_id)["durum"] == "hata"
    assert _depoda(depo, BAGLANTI["sifre"]) == []


def test_kimsiz_komutun_bilgisi_saklanmaz():
    """İsteyeni bilinmeyen kaydın bilgisi kimseye gösterilemez: hiç saklanmaz."""
    depo = _pano.BellekDepo(lambda: float(T0))
    komut_id = _ac(depo)
    kayit = _kayit(depo, komut_id)
    kayit["kim"] = {}
    depo.boru_hatti([["SET", _pano.KOMUT_KAYIT_ONEKI + komut_id, json.dumps(kayit)]])
    assert _sonuc(depo, komut_id) == [komut_id]
    assert _depoda(depo, BAGLANTI["sifre"]) == []


def test_mesaja_karisan_kimlik_ve_sifre_kayda_girmez():
    depo = _pano.BellekDepo(lambda: float(T0))
    komut_id = _ac(depo)
    mesaj = f"Açıldı: {BAGLANTI['kimlik']} / {BAGLANTI['sifre']}"
    _sonuc(depo, komut_id, mesaj=mesaj)
    assert _kayit(depo, komut_id)["mesaj"] == "Açıldı: (gizli) / (gizli)"
    assert _depoda(depo, BAGLANTI["sifre"]) == [_bilgi_anahtari(komut_id)]


def test_sifre_yalniz_isteyene_bir_kez():
    depo, saat, komut_id = _acik_oturum()
    anahtar = _bilgi_anahtari(komut_id)
    # Başka yönetici, kurucu ve aynı adlı ama yöneticiliği düşmüş oturum alamaz;
    # şifre onlara harcanmaz
    assert _bilgi(depo, _oturum("ayse.demir")) is None
    assert _bilgi(depo, _oturum("kurucu")) is None
    yonetimli = _pano.VARSAYILAN_YETKILER["operator"] | {"ekran.yonetim"}
    assert _bilgi(depo, _oturum(rol="operator", yetkiler=yonetimli)) is None
    assert _depoda(depo, BAGLANTI["sifre"]) == [anahtar]
    # İsteyen yönetici: ilk okumada şifreyle, sonra şifresiz
    saat[0] += 10
    ilk = _bilgi(depo, _oturum(), saat[0])
    assert ilk == {"komut_id": komut_id, **BAGLANTI}
    assert list(ilk) == ["komut_id", "kimlik", "sifre", "bitis"]
    assert _depoda(depo, BAGLANTI["sifre"]) == []
    (ham,) = depo.al_coklu([anahtar])
    assert json.loads(ham) == {
        "kimlik": BAGLANTI["kimlik"],
        "bitis": BAGLANTI["bitis"],
        "ad": "mehmet.kaya",
    }
    assert depo.komut("TTL", anahtar) == 3600 - 10  # ömür aynı kalır
    ikinci = _bilgi(depo, _oturum(), saat[0])
    assert ikinci == {
        "komut_id": komut_id,
        "kimlik": BAGLANTI["kimlik"],
        "bitis": BAGLANTI["bitis"],
    }


def test_kurucunun_actigini_kurucu_alir():
    depo, _, komut_id = _acik_oturum(kim=KURUCU)
    assert _bilgi(depo, _oturum("mehmet.kaya")) is None
    assert _bilgi(depo, _oturum("kurucu"))["sifre"] == BAGLANTI["sifre"]


def test_gosterge_yokken_bilgi_aranmaz():
    """Açık oturum yokken /api/durum?yonetim=1 bilgi anahtarına hiç gitmez."""
    depo = _pano.BellekDepo(lambda: float(T0))
    assert _pano.uzak_masaustu_bilgisi(depo, _oturum(), None, T0) is None
    assert _pano.uzak_masaustu_bilgisi(depo, _oturum(), "bozuk", T0) is None


def _rapor(uzak):
    return _pano.rapor_temizle({**RAPOR, "yonetim": _yonetim(uzak)})


def test_rapor_kapali_deyince_silinir_pay_suresinden_sonra():
    """Oturum açılmadan hemen önce üretilmiş rapor sonuçtan sonra gelebilir: sonuçtan
    sonraki UZAK_MASAUSTU_RAPOR_PAYI_SN içindeki "kapalı" sayılmaz."""
    pay = _pano.UZAK_MASAUSTU_RAPOR_PAYI_SN
    assert pay == 60
    depo, saat, komut_id = _acik_oturum()
    anahtar = _bilgi_anahtari(komut_id)
    saat[0] = T0 + pay - 1
    _pano.rapor_kaydet(depo, _rapor(DURUMLAR["kapali"]), saat[0])
    assert _depoda(depo, BAGLANTI["sifre"]) == [anahtar]
    saat[0] = T0 + pay
    _pano.rapor_kaydet(depo, _rapor(DURUMLAR["acik"]), saat[0])
    assert _depoda(depo, BAGLANTI["sifre"]) == [anahtar]
    _pano.rapor_kaydet(depo, _rapor(DURUMLAR["kapali"]), saat[0])
    assert _depoda(depo, BAGLANTI["sifre"]) == []
    assert _depoda(depo, BAGLANTI["kimlik"]) == []
    assert depo.al_coklu([anahtar, _pano.UZAK_MASAUSTU_SON_ANAHTARI]) == [None, None]
    assert _bilgi(depo, _oturum(), saat[0]) is None


@pytest.mark.parametrize(
    "yonetim",
    [
        _yonetim(None),  # eski program ya da bloğu olmayan rapor
        _yonetim(DURUMLAR["windows_degil"]),
        {"acik": False},  # fabrikada uzaktan yönetim kapatıldı
        None,
    ],
)
def test_acik_demeyen_her_rapor_siler(yonetim):
    depo, _, komut_id = _acik_oturum()
    rapor = dict(RAPOR)
    if yonetim is not None:
        rapor["yonetim"] = yonetim
    _pano.rapor_kaydet(depo, _pano.rapor_temizle(rapor), T0 + 120)
    assert _depoda(depo, BAGLANTI["kimlik"]) == []


def test_kapatma_yapildi_siler_hata_silmez():
    depo, _, komut_id = _acik_oturum()
    kapat = _pano.komut_olustur(
        depo, _veri(DURUMLAR["acik"]), {"tur": "uzak_masaustu_kapat"}, T0, MEHMET
    )
    hata = SOZLESME["sonuclar"]["uzak_masaustu_kapat"][2]
    _sonuc(depo, kapat["id"], T0 + 5, durum="hata", mesaj=hata["mesaj"], baglanti=None)
    assert _depoda(depo, BAGLANTI["kimlik"]) == [_bilgi_anahtari(komut_id)]
    for sonuc in SOZLESME["sonuclar"]["uzak_masaustu_kapat"][:2]:  # kapatıldı / zaten kapalıydı
        depo, _, komut_id = _acik_oturum()
        kapat = _pano.komut_olustur(
            depo, _veri(DURUMLAR["acik"]), {"tur": "uzak_masaustu_kapat"}, T0, MEHMET
        )
        assert _sonuc(depo, kapat["id"], T0 + 5, mesaj=sonuc["mesaj"], baglanti=None) == [
            kapat["id"]
        ]
        assert _depoda(depo, BAGLANTI["kimlik"]) == []
        assert depo.al_coklu([_pano.UZAK_MASAUSTU_SON_ANAHTARI]) == [None]
        assert _kayit(depo, kapat["id"])["mesaj"] == sonuc["mesaj"]


def test_yeni_acilis_onceki_bilgiyi_siler():
    depo, _, ilk = _acik_oturum()
    ikinci = _ac(depo, T0 + 10)
    yeni = {"kimlik": "987654321", "sifre": "Zz9yXx8wVv7uTt6s", "bitis": T0 + 3610}
    _sonuc(depo, ikinci, T0 + 20, baglanti=yeni)
    assert _depoda(depo, BAGLANTI["kimlik"]) == []
    assert _depoda(depo, yeni["sifre"]) == [_bilgi_anahtari(ikinci)]
    assert _bilgi(depo, _oturum(), T0 + 20) == {"komut_id": ikinci, **yeni}


def test_rapor_yolu_gosterge_yokken_ek_komut_gondermez():
    assert _pano.uzak_masaustu_rapor_komutlari(_rapor(DURUMLAR["kapali"]), None, T0) == []


# ----------------------------------------------------------- rapor süzgeci


VARSAYILAN = {"mumkun": False, "sebep": "", "acik": False, "kim": "", "bitis": 0}


def _suz(yonetim):
    return _pano.rapor_temizle({**RAPOR, "yonetim": yonetim})["yonetim"]


@pytest.mark.parametrize("ad", sorted(DURUMLAR))
def test_sozlesmenin_dort_durumu_aynen_gecer(ad):
    assert _suz(_yonetim(DURUMLAR[ad]))["uzak_masaustu"] == DURUMLAR[ad]


@pytest.mark.parametrize(
    ("ham", "beklenen"),
    [
        (None, VARSAYILAN),
        ("acik", VARSAYILAN),
        ([DURUMLAR["acik"]], VARSAYILAN),
        ({}, VARSAYILAN),
        ({"mumkun": "true", "acik": 1}, VARSAYILAN),
        ({**DURUMLAR["acik"], "kim": "kurucu"}, {**DURUMLAR["acik"], "kim": "kurucu"}),
        ({**DURUMLAR["acik"], "kim": "../veri"}, {**DURUMLAR["acik"], "kim": ""}),
        ({**DURUMLAR["acik"], "kim": "Mehmet Kaya"}, {**DURUMLAR["acik"], "kim": ""}),
        ({**DURUMLAR["acik"], "kim": 7}, {**DURUMLAR["acik"], "kim": ""}),
        ({**DURUMLAR["acik"], "bitis": -5}, {**DURUMLAR["acik"], "bitis": 0}),
        ({**DURUMLAR["acik"], "bitis": "1793453720"}, {**DURUMLAR["acik"], "bitis": 0}),
        ({**DURUMLAR["acik"], "bitis": True}, {**DURUMLAR["acik"], "bitis": 0}),
        ({**DURUMLAR["acik"], "bitis": 1793453720.5}, {**DURUMLAR["acik"], "bitis": 0}),
        ({**DURUMLAR["acik"], "bitis": 10**13}, {**DURUMLAR["acik"], "bitis": 0}),
        ({**DURUMLAR["kapali"], "sebep": None}, DURUMLAR["kapali"]),
        # Rapor şifre ya da kimlik taşımaz; taşısa da süzgeçten geçmez
        (
            {**DURUMLAR["acik"], "sifre": "Ab3dEf6hJk9mNp2q", "kimlik": "123456789"},
            DURUMLAR["acik"],
        ),
    ],
)
def test_uzak_masaustu_blogu_alan_alan_suzulur(ham, beklenen):
    assert _suz(_yonetim(ham))["uzak_masaustu"] == beklenen


def test_sebep_tek_satir_200_karakter_adres_maskeli():
    sebep = "Kurulu değil;\nbakın: http://10.0.0.5/kur " + "a" * 400
    temiz = _suz(_yonetim({**DURUMLAR["windows_degil"], "sebep": sebep}))["uzak_masaustu"]["sebep"]
    assert len(temiz) == 200 and "\n" not in temiz
    assert "10.0.0.5" not in temiz and "(adres)" in temiz


ANAHTAR_UYARISI = (
    "GitHub indirme anahtarının süresi 12.12.2026 tarihinde doluyor (12 gün kaldı); "
    "GitHub'da yenisini oluşturup Ayarlar'a yazın."
)


def test_anahtar_uyarisi_suzulur():
    """`yonetim.anahtar_uyarisi` (G75): programın metni değişmeden geçer; yoksa ya da
    metin değilse boş (satır çıkmaz); tek satır, en çok 200 karakter, adres maskeli."""
    assert (
        _suz({**_yonetim(), "anahtar_uyarisi": ANAHTAR_UYARISI})["anahtar_uyarisi"]
        == ANAHTAR_UYARISI
    )
    assert _suz(_yonetim())["anahtar_uyarisi"] == ""
    for bozuk in (None, 12, ["uyarı"], {"metin": "uyarı"}, True):
        assert _suz({**_yonetim(), "anahtar_uyarisi": bozuk})["anahtar_uyarisi"] == "", bozuk
    uzun = "Süre doldu;\nyenisi: https://github.com/settings/tokens " + "b" * 400
    metin = _suz({**_yonetim(), "anahtar_uyarisi": uzun})["anahtar_uyarisi"]
    assert len(metin) == 200 and "\n" not in metin
    assert "github.com" not in metin and "(adres)" in metin


def test_eski_rapor_iki_alani_kapali_ve_bos_sayar():
    for rapor in (RAPOR, {**RAPOR, "yonetim": _yonetim(isler=G70_ISLER)}):
        yonetim = _pano.rapor_temizle(rapor)["yonetim"]
        assert yonetim["uzak_masaustu"] == VARSAYILAN
        assert yonetim["anahtar_uyarisi"] == ""


# ------------------------------------------------------------------ HTTP yolu


def _tam_rapor(uzak=DURUMLAR["kapali"], isler=ISLER):
    return {**RAPOR, "yonetim": _yonetim(uzak, isler)}


def _fabrika(site, sonuclar=()):  # noqa: F811
    """Fabrikanın imzalı komut sorusu: cevabı (komutlar, alinan) döner."""
    govde = json.dumps(
        {"surum": 1, "nonce": secrets.token_hex(16), "sonuclar": list(sonuclar)}
    ).encode()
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
    return json.loads(cevap)


def _durum(site, cerez, sorgu="?yonetim=1"):  # noqa: F811
    kod, _, govde = _istek(f"{site}/api/durum{sorgu}", basliklar={"Cookie": cerez})
    assert kod == 200, govde
    return json.loads(govde)


def _mudahale(site, cerez, istek):  # noqa: F811
    kod, _, govde = _post(site, "/api/mudahale", istek, cerez, site)
    return kod, json.loads(govde)


def test_rol_ve_sifre_kapilari(site):  # noqa: F811
    """Yalnız Yönetici (ve kurucu); operatör ve izleyici 403 alır, kurucu operatöre
    yetkiyi verse de. Açma onay şifresi ister (yoksa ya da yanlışsa 400
    onay_sifresi, kuyruğa bir şey girmez); kapatma istemez."""
    kurucu = _kurucu(site)
    yon = _hazir_cerez(
        site, kurucu, "mehmet.kaya", "yonetici", "parola-mehmet-1", "mehmet-yeni-123"
    )
    opr = _hazir_cerez(site, kurucu, "opr", "operator", "parola-opr-123", "opr-yeni-1234")
    izl = _hazir_cerez(site, kurucu, "izl", "izleyici", "parola-izl-123", "izl-yeni-1234")
    assert _rapor_gonder(site, _tam_rapor())[0] == 200
    for cerez, sifre in ((opr, "opr-yeni-1234"), (izl, "izl-yeni-1234")):
        for tur in IKI_IS:
            kod, cevap = _mudahale(site, cerez, {"tur": tur, "sifre": sifre})
            assert (kod, cevap["hata"]) == (403, "yetki"), (tur, cevap)
    varsayilan = sorted(_pano.VARSAYILAN_YETKILER["operator"])
    ek = ["ekran.yonetim", "komut.uzak_masaustu_ac", "komut.uzak_masaustu_kapat"]
    assert _yetki_yaz(site, kurucu, {"operator": [*varsayilan, *ek]})[0] == 200
    for tur in IKI_IS:
        kod, cevap = _mudahale(site, opr, {"tur": tur, "sifre": "opr-yeni-1234"})
        assert (kod, cevap["hata"]) == (403, "yetki"), (tur, cevap)
    # Şifresiz ve yanlış şifreli açma (yanlış onay kilit sayacına girer: burada 2)
    for istek in ({"tur": "uzak_masaustu_ac"}, {"tur": "uzak_masaustu_ac", "sifre": "yanlis"}):
        kod, cevap = _mudahale(site, yon, istek)
        assert (kod, cevap["hata"]) == (400, "onay_sifresi"), cevap
    assert _fabrika(site)["komutlar"] == []
    kod, cevap = _mudahale(site, yon, {"tur": "uzak_masaustu_ac", "sifre": "mehmet-yeni-123"})
    assert kod == 200 and cevap["komut"]["ozet"] == "Uzak masaüstü aç", cevap
    kod, cevap = _mudahale(site, yon, {"tur": "uzak_masaustu_kapat"})
    assert kod == 200 and cevap["komut"]["ozet"] == "Uzak masaüstünü kapat", cevap
    kod, cevap = _mudahale(site, kurucu, {"tur": "uzak_masaustu_ac", "sifre": SIFRE})
    assert kod == 200, cevap
    komutlar = _fabrika(site)["komutlar"]
    assert [(k["tur"], k["kim"]["ad"]) for k in komutlar] == [
        ("uzak_masaustu_ac", "mehmet.kaya"),
        ("uzak_masaustu_kapat", "mehmet.kaya"),
        ("uzak_masaustu_ac", "kurucu"),
    ]
    for komut in komutlar:
        assert set(komut) == {"id", "tur", "son_gecerlilik", "kalan_sn", "kim"}


def test_acikken_acma_409_ve_eski_program(site):  # noqa: F811
    kurucu = _kurucu(site)
    _rapor_gonder(site, _tam_rapor(DURUMLAR["acik"]))
    kod, cevap = _mudahale(site, kurucu, {"tur": "uzak_masaustu_ac", "sifre": SIFRE})
    assert (kod, cevap) == (409, {"hata": "uzak_masaustu_acik", "mesaj": ACIK_METNI})
    _rapor_gonder(site, _tam_rapor(DURUMLAR["kurulu_degil"]))
    kod, cevap = _mudahale(site, kurucu, {"tur": "uzak_masaustu_ac", "sifre": SIFRE})
    assert (kod, cevap) == (409, {"hata": "yapilamaz", "mesaj": DURUMLAR["kurulu_degil"]["sebep"]})
    _rapor_gonder(site, _tam_rapor(None, G70_ISLER))
    for tur in IKI_IS:
        kod, cevap = _mudahale(site, kurucu, {"tur": tur, "sifre": SIFRE})
        assert (kod, cevap) == (409, {"hata": "is_desteklenmiyor", "mesaj": BILMIYOR})
    assert _fabrika(site)["komutlar"] == []


def test_uctan_uca_sifre_bir_kez_ve_hicbir_kayda_ya_da_gunluge_girmez(site, capfd):  # noqa: F811
    kimlik, sifre = "804216937", "Qx7Lm2Rt9Vw4Zp8K"
    kurucu = _kurucu(site)
    yon = _hazir_cerez(
        site, kurucu, "mehmet.kaya", "yonetici", "parola-mehmet-1", "mehmet-yeni-123"
    )
    ayse = _hazir_cerez(site, kurucu, "ayse.demir", "yonetici", "parola-ayse-12", "ayse-yeni-1234")
    _rapor_gonder(site, _tam_rapor())
    kod, cevap = _mudahale(site, yon, {"tur": "uzak_masaustu_ac", "sifre": "mehmet-yeni-123"})
    assert kod == 200, cevap
    (komut,) = _fabrika(site)["komutlar"]
    bitis = int(time.time()) + 3600
    sonuc = {"id": komut["id"], "durum": "yapildi", "mesaj": ACILDI}
    sonuc["baglanti"] = {"kimlik": kimlik, "sifre": sifre, "bitis": bitis}
    assert _fabrika(site, [sonuc])["alinan"] == [komut["id"]]
    anahtar = _bilgi_anahtari(komut["id"])
    depo = _pano.DEPO
    assert _depoda(depo, sifre) == [anahtar] and _depoda(depo, kimlik) == [anahtar]
    assert 3590 <= depo.komut("TTL", anahtar) <= 3600
    # Başka yönetici, kurucu ve yönetim sorgusu olmayan istek bilgiyi almaz
    for cerez, sorgu in (
        (ayse, "?yonetim=1"),
        (kurucu, "?yonetim=1"),
        (yon, ""),
        (yon, "?mudahale=1"),
    ):
        assert "uzak_masaustu_bilgi" not in _durum(site, cerez, sorgu), (sorgu,)
    assert _depoda(depo, sifre) == [anahtar]
    # İsteyen yönetici şifreyi bir kez alır; komut listesinde ve kayıtta şifre yok
    veri = _durum(site, yon)
    assert veri["uzak_masaustu_bilgi"] == {
        "komut_id": komut["id"],
        "kimlik": kimlik,
        "sifre": sifre,
        "bitis": bitis,
    }
    assert sifre not in json.dumps({k: v for k, v in veri.items() if k != "uzak_masaustu_bilgi"})
    assert _durum(site, yon)["uzak_masaustu_bilgi"] == {
        "komut_id": komut["id"],
        "kimlik": kimlik,
        "bitis": bitis,
    }
    assert _depoda(depo, sifre) == [] and _depoda(depo, kimlik) == [anahtar]
    # Kapat: şifresiz; yapildi gelince bilgi silinir
    kod, cevap = _mudahale(site, yon, {"tur": "uzak_masaustu_kapat"})
    assert kod == 200, cevap
    (kapat,) = _fabrika(site)["komutlar"]
    _fabrika(site, [{"id": kapat["id"], "durum": "yapildi", "mesaj": KAPATILDI}])
    assert "uzak_masaustu_bilgi" not in _durum(site, yon)
    assert _depoda(depo, kimlik) == []
    # Hiçbir günlük satırında ne şifre ne kimlik var (günlük gerçekten yazıldı)
    cikti, hata = capfd.readouterr()
    assert '"yol": "/api/komut"' in cikti and '"yol": "/api/durum"' in cikti
    for gizli in (sifre, kimlik):
        assert gizli not in cikti and gizli not in hata


def test_yoneticiligi_dusen_isteyen_sifreyi_alamaz(site):  # noqa: F811
    """Şifre yalnız rolü hâlâ Yönetici olana: düşürülen hesap (Yönetim ekranı yetkisi
    verilmiş olsa da) alamaz ve şifre ona harcanmaz; yeniden Yönetici olunca alır."""
    kimlik, sifre = "550133771", "Hh5Jj6Kk7Ll8Mm9N"
    kurucu = _kurucu(site)
    yon = _hazir_cerez(
        site, kurucu, "mehmet.kaya", "yonetici", "parola-mehmet-1", "mehmet-yeni-123"
    )
    _rapor_gonder(site, _tam_rapor())
    _mudahale(site, yon, {"tur": "uzak_masaustu_ac", "sifre": "mehmet-yeni-123"})
    (komut,) = _fabrika(site)["komutlar"]
    baglanti = {"kimlik": kimlik, "sifre": sifre, "bitis": int(time.time()) + 3000}
    _fabrika(site, [{"id": komut["id"], "durum": "yapildi", "mesaj": ACILDI, "baglanti": baglanti}])
    varsayilan = sorted(_pano.VARSAYILAN_YETKILER["operator"])
    assert _yetki_yaz(site, kurucu, {"operator": [*varsayilan, "ekran.yonetim"]})[0] == 200

    def _rol(rol):
        istek = {"eylem": "rol", "ad": "mehmet.kaya", "rol": rol, "sifre": SIFRE}
        assert _post(site, "/api/hesap", istek, kurucu, site)[0] == 200

    def _giris_cerezi():
        kod, basliklar, _ = _giris(site, "mehmet-yeni-123", ad="mehmet.kaya")
        assert kod == 200
        return basliklar["Set-Cookie"].split(";")[0]

    _rol("operator")
    veri = _durum(site, _giris_cerezi())
    assert veri["oturum"]["rol"] == "operator" and "ekran.yonetim" in veri["oturum"]["yetkiler"]
    assert "uzak_masaustu_bilgi" not in veri
    assert _depoda(_pano.DEPO, sifre) == [_bilgi_anahtari(komut["id"])]
    _rol("yonetici")
    assert _durum(site, _giris_cerezi())["uzak_masaustu_bilgi"]["sifre"] == sifre


# =================================================================== ekranlar

PUBLIC = Path(__file__).resolve().parents[1] / "public"
PANO_HTML = (PUBLIC / "pano.html").read_text(encoding="utf-8")
PANO_JS = (PUBLIC / "pano.js").read_text(encoding="utf-8")
DEMO_JS_YOLU = PUBLIC / "demo.js"
DEMO_JS = DEMO_JS_YOLU.read_text(encoding="utf-8")
NODE_YOK = shutil.which("node") is None
TEK_SEFER_NOTU = "Bu şifre yalnız şimdi görünür; sayfayı yenilerseniz bir daha gösterilmez."


def _islev(ad, metin=PANO_JS):
    eslesme = re.search(r"\n  (?:async )?function " + ad + r"\(.*?\n  \}\n", metin, re.S)
    assert eslesme, ad
    return eslesme.group(0)


def _js_dizisi(metin, ad):
    bas = metin.index("const " + ad + " = [")
    return re.findall(r'"([a-z_.]+)"', metin[bas : metin.index("];", bas)])


def _node(betik):
    cikti = subprocess.run(
        ["node", "-e", betik], capture_output=True, text=True, timeout=60, check=True
    ).stdout
    return json.loads(cikti)


def _kart():
    kart = PANO_HTML[PANO_HTML.index('<section id="uzak-masaustu-karti"') :]
    return kart[: kart.index("</section>")]


def test_pano_js_listeleri_ve_etiketler():
    assert _js_dizisi(PANO_JS, "YONETIM_TURLERI") == list(_pano.YONETIM_TURLERI)
    assert (
        'const ONAYLI_TURLER = AGIR_TURLERI.concat(["olay_dondur", "kamera_yeniden_bagla", '
        '"yedek_al", "uzak_masaustu_ac"]);' in PANO_JS
    )
    assert _js_tablosu("KOMUT_IKONU")["uzak_masaustu_ac"] == "i-masaustu"
    assert _js_tablosu("KOMUT_IKONU")["uzak_masaustu_kapat"] == "i-masaustu"
    etiket = _js_tablosu("ILETILDI_ETIKETI")
    assert (etiket["uzak_masaustu_ac"], etiket["uzak_masaustu_kapat"]) == (
        "Açılıyor",
        "Kapatılıyor",
    )
    assert '<symbol id="i-masaustu"' in PANO_HTML


def test_kart_html():
    kart = _kart()
    assert " hidden>" in kart.split("\n")[0] and 'class="kart islem-karti"' in kart
    assert '<use href="#i-masaustu"/>' in kart
    for kimlik in (
        "uzak-masaustu-durumu",
        "uzak-masaustu-kimligi",
        "uzak-bilgi",
        "uzak-bilgi-kimlik",
        "uzak-bilgi-sifre",
        "uzak-bilgi-kimlik-kopyala",
        "uzak-bilgi-sifre-kopyala",
        "uzak-bilgi-bitis",
        "uzak-bilgi-kapat",
        "uzak-masaustu-onayi",
        "uzak-masaustu-sifre",
        "uzak-masaustu-hatasi",
        "uzak-masaustu-vazgec",
        "uzak-masaustu-gonder",
        "uzak-masaustu-dugmesi",
        "uzak-masaustu-kapat-kutusu",
        "uzak-masaustu-kapat",
        "uzak-masaustu-kapat-hatasi",
    ):
        assert f'id="{kimlik}"' in kart, kimlik
    assert TEK_SEFER_NOTU in kart
    assert "Onaylamak için şifreniz" in kart and "Evet, uzak masaüstünü aç" in kart
    assert ">Uzak masaüstü aç<" in kart and "<span>Uzak masaüstünü kapat</span>" in kart
    assert 'type="password"' in kart and 'autocomplete="current-password"' in kart
    # Kimlik ve şifre kutusu boş gelir (metni pano.js yazar); Yedek kartından sonra
    assert (
        '<code id="uzak-bilgi-kimlik"></code>' in kart
        and '<code id="uzak-bilgi-sifre"></code>' in kart
    )
    assert PANO_HTML.index('id="yedek-karti"') < PANO_HTML.index('id="uzak-masaustu-karti"')
    # Anahtar uyarısı Güncelle kartında, sarı satır, gizli başlar
    guncelle = PANO_HTML[PANO_HTML.index('aria-labelledby="guncelle-baslik"') :]
    guncelle = guncelle[: guncelle.index("</section>")]
    assert '<p id="guncelle-anahtar" class="dikkat-notu" role="status" hidden></p>' in guncelle


def _hal_betigi(durumlar):
    stub = (
        'const SAAT_DILIMI = "Europe/Istanbul";\n'
        + _islev("saatMetni")
        + _islev("epochSaati")
        + _islev("uzakMasaustuHali")
    )
    return stub + (
        f"\nconsole.log(JSON.stringify({json.dumps(durumlar)}.map(function (d) {{\n"
        "  return uzakMasaustuHali(d.acik, d.y, d.ac, d.kapat);\n"
        "})));"
    )


def _saat(epoch):
    return (
        datetime.fromtimestamp(epoch, UTC).astimezone(ZoneInfo("Europe/Istanbul")).strftime("%H:%M")
    )


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_kartin_hali():
    def y(uzak=DURUMLAR["kapali"], isler=ISLER):
        blok = {"acik": True, "isler": isler}
        if uzak is not None:
            blok["uzak_masaustu"] = uzak
        return blok

    def d(yb=None, acik=True, ac=True, kapat=True):
        return {"acik": acik, "y": y() if yb is None else yb, "ac": ac, "kapat": kapat}

    acik = DURUMLAR["acik"]
    saat = _saat(acik["bitis"])
    durumlar = [
        (d(), {"metin": "Kapalı", "ac": True, "kapat": False, "oturum": False}),
        (
            d(y(acik)),
            {
                "metin": f"Açık: mehmet.kaya, en geç {saat}",
                "ac": False,
                "kapat": True,
                "oturum": True,
            },
        ),
        (
            d(y({**acik, "kim": ""})),
            {"metin": f"Açık, en geç {saat}", "ac": False, "kapat": True, "oturum": True},
        ),
        (
            d(y({**acik, "bitis": 0})),
            {"metin": "Açık: mehmet.kaya", "ac": False, "kapat": True, "oturum": True},
        ),
        (
            d(y(acik), kapat=False),
            {
                "metin": f"Açık: mehmet.kaya, en geç {saat}",
                "ac": False,
                "kapat": False,
                "oturum": True,
            },
        ),
        (d(ac=False), {"metin": "Kapalı", "ac": False, "kapat": False, "oturum": False}),
        (
            d(y(DURUMLAR["windows_degil"])),
            {
                "metin": DURUMLAR["windows_degil"]["sebep"],
                "ac": False,
                "kapat": False,
                "oturum": False,
            },
        ),
        (
            d(y({**DURUMLAR["kurulu_degil"], "sebep": ""})),
            {"metin": "Şu an açılamıyor.", "ac": False, "kapat": False, "oturum": False},
        ),
        # Eski program: iki iş isler'de yok; düğmeler kapalı, sebep kartta
        (d(y(None, G70_ISLER)), {"metin": BILMIYOR, "ac": False, "kapat": False, "oturum": False}),
        (d(y(acik, G70_ISLER)), {"metin": BILMIYOR, "ac": False, "kapat": False, "oturum": False}),
        # Yönetim kapalı ya da bağlantı yok: satır çıkmaz, düğmeler kapalı
        (d(acik=False), {"metin": "", "ac": False, "kapat": False, "oturum": False}),
        (
            {"acik": True, "y": None, "ac": True, "kapat": True},
            {"metin": "", "ac": False, "kapat": False, "oturum": False},
        ),
    ]
    assert _node(_hal_betigi([g for g, _ in durumlar])) == [b for _, b in durumlar]


def test_kart_yonetim_ekraninda_yetkiyle_cizilir():
    yon = _islev("yonetimiCiz")
    assert (
        'yetkili("komut.uzak_masaustu_ac")' in yon and 'yetkili("komut.uzak_masaustu_kapat")' in yon
    )
    assert '$("uzak-masaustu-karti").hidden = !umAcYetkili && !umKapatYetkili;' in yon
    assert 'sebepGoster("uzak-masaustu-durumu", um.metin);' in yon
    assert '$("uzak-masaustu-dugmesi").disabled = !um.ac;' in yon
    assert '$("uzak-masaustu-kapat-kutusu").hidden = !um.kapat;' in yon
    assert "if (!um.ac) uzakMasaustuOnayiniKapat();" in yon
    assert "uzakBilgiCiz(veri);" in yon
    # Açma şifreli onayla (öbür şifreli işlerin aynısı), kapatma çift dokunuşla
    assert '"uzak-masaustu-hatasi",\n    "uzak_masaustu_ac"' in PANO_JS
    assert "uzakMasaustuOnayiniKapat();" in _islev("agirOnay")
    kapat = PANO_JS[PANO_JS.index('$("uzak-masaustu-kapat").addEventListener') :]
    kapat = kapat[: kapat.index("\n  });\n")]
    assert 'ciftDokunus(dugme, "Kapatılsın mı?", $("uzak-masaustu-kapat-kutusu"))' in kapat
    assert 'mudahaleGonder({ tur: "uzak_masaustu_kapat" })' in kapat
    assert "setTimeout(yukle, 1500)" in kapat
    # Escape açık onay formunu kapatır
    esc = PANO_JS[PANO_JS.index('if (olay.key !== "Escape" || olay.defaultPrevented) return;') :]
    assert '!$("uzak-masaustu-onayi").hidden' in esc[: esc.index("\n  });\n")]


def test_anahtar_uyarisi_guncelle_kartinda():
    # GitHub anahtarı teknik bakım işi: yalnız kurucu görür, fabrikanın kullanıcısı görmez
    beklenen = (
        'sebepGoster("guncelle-anahtar", '
        'oturum && oturum.kurucu ? anahtarUyarisiMetni(acik, y) : "");'
    )
    assert beklenen in _islev("yonetimiCiz")


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_anahtar_uyarisi_metni():
    betik = _islev("anahtarUyarisiMetni") + (
        "\nconsole.log(JSON.stringify(["
        f"anahtarUyarisiMetni(true, {{anahtar_uyarisi: {json.dumps(ANAHTAR_UYARISI)}}}),"
        f"anahtarUyarisiMetni(false, {{anahtar_uyarisi: {json.dumps(ANAHTAR_UYARISI)}}}),"
        'anahtarUyarisiMetni(true, {anahtar_uyarisi: ""}),'
        "anahtarUyarisiMetni(true, {anahtar_uyarisi: 5}),"
        "anahtarUyarisiMetni(true, {}),"
        "anahtarUyarisiMetni(true, null)]));"
    )
    assert _node(betik) == [ANAHTAR_UYARISI, "", "", "", "", ""]


def _ayir_betigi(adimlar):
    """uzakBilgiyiAyir'ı sırayla verilen cevaplarla çalıştırır; her adımdan sonra
    bellekteki bilgiyi ve cevapta kalan bilgiyi döndürür."""
    return (
        "let uzakBilgi = null;\n"
        "function uzakBilgiyiKapat() { uzakBilgi = null; }\n"
        + _islev("uzakBilgiyiAyir")
        + (
            f"\nconsole.log(JSON.stringify({json.dumps(adimlar)}.map(function (a) {{\n"
            "  uzakBilgiyiAyir(a.veri, a.yonetim);\n"
            "  return [uzakBilgi, a.veri.uzak_masaustu_bilgi || null];\n"
            "})));"
        )
    )


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_sifre_yalniz_bellekteki_degiskende():
    bilgi = SOZLESME["durum_bilgisi"]
    sifresiz = {k: v for k, v in bilgi.items() if k != "sifre"}
    adimlar = [
        {"veri": {"uzak_masaustu_bilgi": dict(bilgi)}, "yonetim": True},
        {"veri": {"uzak_masaustu_bilgi": dict(sifresiz)}, "yonetim": True},
        {"veri": {}, "yonetim": False},  # yönetim sorgusu değil: kutu kalır
        {"veri": {"uzak_masaustu_bilgi": {**sifresiz, "komut_id": "9" * 16}}, "yonetim": True},
        {"veri": {"uzak_masaustu_bilgi": dict(bilgi)}, "yonetim": True},
        {"veri": {}, "yonetim": True},  # bilgi silindi (oturum kapandı): kutu kapanır
    ]
    sonuc = _node(_ayir_betigi(adimlar))
    # Şifre cevaptan silinir (sonVeri'de durmaz), yalnız değişkende kalır
    assert sonuc[0] == [bilgi, sifresiz]
    assert sonuc[1] == [bilgi, sifresiz]
    assert sonuc[2] == [bilgi, None]
    assert sonuc[3] == [None, {**sifresiz, "komut_id": "9" * 16}]
    assert sonuc[4] == [bilgi, sifresiz]
    assert sonuc[5] == [None, None]


def test_sifre_tarayici_deposuna_adrese_ve_konsola_gitmez():
    yukle = _islev("yukle")
    # Şifre sonVeri'ye girmeden ayrılır
    assert yukle.index("uzakBilgiyiAyir(veri,") < yukle.index("sonVeri = veri;")
    ilgili = "".join(_islev(ad) for ad in ("uzakBilgiyiAyir", "uzakBilgiCiz", "uzakBilgiyiKapat"))
    for yasak in (
        "localStorage",
        "sessionStorage",
        "console.",
        "location",
        "setAttribute",
        "dataset",
        "innerHTML",
    ):
        assert yasak not in ilgili, yasak
    ciz = _islev("uzakBilgiCiz")
    assert 'yaz($("uzak-bilgi-sifre"), uzakBilgi.sifre);' in ciz
    assert 'yaz($("uzak-bilgi-kimlik"), uzakBilgi.kimlik);' in ciz
    assert '"En geç " + epochSaati(uzakBilgi.bitis) + " kapanır."' in ciz
    assert "Şifre bir kez gösterildi" in ciz
    kapat = _islev("uzakBilgiyiKapat")
    assert "uzakBilgi = null;" in kapat
    assert (
        'for (const kimlik of ["uzak-bilgi-kimlik", "uzak-bilgi-sifre", "uzak-bilgi-bitis"])'
        in kapat
    )
    assert '$(kimlik).textContent = "";' in kapat
    dugme = PANO_JS[PANO_JS.index('$("uzak-bilgi-kapat").addEventListener') :]
    assert "uzakBilgiyiKapat();" in dugme[: dugme.index("\n  });\n")]
    for kimlik in ("uzak-bilgi-kimlik", "uzak-bilgi-sifre"):
        assert f'metniKopyala("{kimlik}", this);' in PANO_JS
    # Şifre hiçbir yerde localStorage ya da sessionStorage anahtarı değil
    for satir in PANO_JS.splitlines():
        if "Storage" in satir:
            assert "uzak" not in satir.lower() and "sifre" not in satir.lower(), satir


# -------------------------------------------------------------------- demo


def _demo(govde):
    from test_uzak_isler import _demo as calistir

    return calistir(govde)


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_demo_listeleri_sunucununki():
    assert _js_dizisi(DEMO_JS, "YONETIM") == list(_pano.YONETIM_TURLERI)
    assert (
        'const ONAYLI = AGIR.concat(["olay_dondur", "kamera_yeniden_bagla", "yedek_al", '
        '"uzak_masaustu_ac"]);' in DEMO_JS
    )
    rapor = _demo('return (await istek("/api/durum?yonetim=1")).veri.rapor;')
    assert rapor["yonetim"]["isler"] == list(_pano.YONETIM_TURLERI)
    # Demo raporu süzgeçten değişmeden geçer: kart ve anahtar uyarısı demoda görünür
    assert _suz(rapor["yonetim"])["uzak_masaustu"] == rapor["yonetim"]["uzak_masaustu"]
    assert rapor["yonetim"]["uzak_masaustu"] == DURUMLAR["kapali"]
    uyari = rapor["yonetim"]["anahtar_uyarisi"]
    assert _suz(rapor["yonetim"])["anahtar_uyarisi"] == uyari
    assert re.fullmatch(
        r"GitHub indirme anahtarının süresi \d\d\.\d\d\.\d{4} tarihinde doluyor \(12 gün kaldı\); "
        r"GitHub'da yenisini oluşturup Ayarlar'a yazın\.",
        uyari,
    )


@pytest.mark.skipif(NODE_YOK, reason="node yok")
def test_demo_uzak_masaustunu_sunucu_gibi_yurutur():
    sonuc = _demo(
        """
        const r = {};
        r.sifresiz = (await istek("/api/mudahale", { tur: "uzak_masaustu_ac" })).veri.hata;
        const ac = await istek("/api/mudahale", { tur: "uzak_masaustu_ac", sifre: "x" });
        r.ac = [ac.kod, ac.veri.komut.ozet];
        ileri(30000);
        const ilk = (await istek("/api/durum?yonetim=1")).veri;
        r.bilgi1 = ilk.uzak_masaustu_bilgi;
        r.durum1 = ilk.rapor.yonetim.uzak_masaustu;
        r.sonuc = ilk.mudahale.komutlar[0];
        r.bilgi2 = (await istek("/api/durum?yonetim=1")).veri.uzak_masaustu_bilgi;
        r.yonetimsiz = (await istek("/api/durum")).veri.uzak_masaustu_bilgi || null;
        r.tekrar = (await istek("/api/mudahale", { tur: "uzak_masaustu_ac", sifre: "x" })).veri;
        const kapat = await istek("/api/mudahale", { tur: "uzak_masaustu_kapat" });
        r.kapat = [kapat.kod, kapat.veri.komut.ozet];
        ileri(30000);
        const son = (await istek("/api/durum?yonetim=1")).veri;
        r.bilgi3 = son.uzak_masaustu_bilgi || null;
        r.durum3 = son.rapor.yonetim.uzak_masaustu;
        r.kapatSonuc = son.mudahale.komutlar[0];
        r.giris = (await istek("/api/giris", { ad: "uretim.sefi", sifre: "x" })).kod;
        r.operator = [];
        for (const tur of ["uzak_masaustu_ac", "uzak_masaustu_kapat"]) {
          const y = await istek("/api/mudahale", { tur: tur, sifre: "x" });
          r.operator.push([y.kod, y.veri.hata || ""]);
        }
        return r;
        """
    )
    assert sonuc["sifresiz"] == "onay_sifresi"
    assert sonuc["ac"] == [200, "Uzak masaüstü aç"]
    bilgi = sonuc["bilgi1"]
    assert list(bilgi) == ["komut_id", "kimlik", "sifre", "bitis"]
    assert bilgi["komut_id"] == sonuc["sonuc"]["id"]
    assert _pano.UZAK_MASAUSTU_KIMLIK_DESENI.fullmatch(bilgi["kimlik"])
    assert _pano.UZAK_MASAUSTU_SIFRE_DESENI.fullmatch(bilgi["sifre"])
    assert "Demo" in bilgi["sifre"] or "Ornek" in bilgi["sifre"]  # açıkça örnek
    assert sonuc["durum1"]["acik"] is True and sonuc["durum1"]["bitis"] == bilgi["bitis"]
    assert _suz(_yonetim(sonuc["durum1"]))["uzak_masaustu"] == sonuc["durum1"]
    assert (sonuc["sonuc"]["tur"], sonuc["sonuc"]["durum"], sonuc["sonuc"]["mesaj"]) == (
        "uzak_masaustu_ac",
        "yapildi",
        ACILDI,
    )
    assert sonuc["bilgi2"] == {k: v for k, v in bilgi.items() if k != "sifre"}
    assert sonuc["yonetimsiz"] is None
    assert sonuc["tekrar"] == {"hata": "uzak_masaustu_acik", "mesaj": ACIK_METNI}
    assert sonuc["kapat"] == [200, "Uzak masaüstünü kapat"]
    assert sonuc["bilgi3"] is None
    assert sonuc["durum3"] == DURUMLAR["kapali"]
    assert (sonuc["kapatSonuc"]["tur"], sonuc["kapatSonuc"]["mesaj"]) == (
        "uzak_masaustu_kapat",
        KAPATILDI,
    )
    # Operatör (iki adımsız örnek hesap) iki işi de yapamaz
    assert sonuc["giris"] == 200
    assert sonuc["operator"] == [[403, "yetki"], [403, "yetki"]]


def test_fabrikanin_saati_imza_payi_kadar_ileride_olsa_da_baglanti_alinir():
    """Program bitişi kendi saatiyle yazar: açılış + 3600 sn, en çok isteğin 60 sn
    sonrasına kadar. İmza fabrikanın saati 300 sn'ye kadar ileride olsa da kabul
    edilir (ZAMAN_TOLERANSI_SN); bağlantı bilgisi de kabul edilmeli, yoksa şifre
    hiç gösterilmez. Bilginin ömrü yine en çok 3700 sn'dir."""
    simdi = 1_800_000_000
    en_gec = simdi + 3600 + 60 + _pano.ZAMAN_TOLERANSI_SN
    giris = {"kimlik": "123456789", "sifre": "Ab3dEf6hJk9mNp2q", "bitis": en_gec}
    assert _pano.uzak_masaustu_baglantisi(giris, simdi) == giris
    assert _pano.uzak_masaustu_baglantisi({**giris, "bitis": en_gec + 41}, simdi) is None
    komutlar, _ = _pano._uzak_masaustu_yaz("a" * 16, giris, "ali.veli", simdi, None)
    omurler = [int(k[k.index("EX") + 1]) for k in komutlar if k[0] == "SET"]
    assert omurler == [3700, 3700]


class _BozukUpstash(_pano.UpstashDepo):
    """Upstash'in beklenmedik cevabı: tek seferlik okumada değer cevapta durur."""

    def __init__(self, mget, boru):
        super().__init__("https://upstash.example", "jeton")
        self._mget, self._boru = mget, boru

    def _istek(self, yol, govde):
        return self._boru if yol == "/pipeline" else self._mget


@pytest.mark.parametrize("bozukluk", ["mget_liste_degil", "boru_eksik", "boru_ogesi_bozuk"])
def test_depo_hatasi_metnine_sifre_ve_kimlik_girmez(bozukluk):
    """Site depo hatasını Vercel'in günlüğüne yazar (`Depo hatası: ...`). Ortak hata
    metinleri cevabın ilk 200 karakterini taşır; şifreyi okuyan tek yerde Upstash
    bozuk cevap verirse kayıt (şifre ve kimlik) günlüğe girerdi. O yerde hata
    metni içeriksiz yeniden kurulur."""
    depo, _, komut_id = _acik_oturum()
    (gosterge,) = depo.al_coklu([_pano.UZAK_MASAUSTU_SON_ANAHTARI])
    (bilgi,) = depo.al_coklu([_bilgi_anahtari(komut_id)])
    assert BAGLANTI["sifre"] in bilgi
    mget = {"result": [bilgi]}
    boru = [{"result": bilgi}]
    if bozukluk == "mget_liste_degil":
        mget = {"result": bilgi}
    elif bozukluk == "boru_eksik":
        boru = [{"result": bilgi}, {"result": "OK"}]
    else:
        boru = [bilgi]
    with pytest.raises(_pano.DepoHatasi) as e:
        _pano.uzak_masaustu_bilgisi(_BozukUpstash(mget, boru), _oturum(), gosterge, T0)
    for gizli in (BAGLANTI["sifre"], BAGLANTI["kimlik"]):
        assert gizli not in str(e.value)
        assert e.value.__suppress_context__ or gizli not in str(e.value.__context__)


def test_site_surumu_yenilemesi_tek_seferlik_sifreyi_kaybetmez():
    """Şifre /api/durum'da bir kez gelir; site o istekte kayıttan siler. Aynı cevap
    yeni bir site sürümü de taşırsa pano kendini yeniliyordu ve şifre okunmadan
    kayboluyordu (bağımsız inceleme 30.11.2026). Şifre önce belleğe alınır ve
    bellekte şifre varken sayfa kendiliğinden yenilenmez."""
    js = (Path(__file__).resolve().parents[1] / "public" / "pano.js").read_text(encoding="utf-8")
    yukle = js[js.index('if (typeof veri.sunucu_zamani !== "string")') :]
    assert yukle.index("uzakBilgiyiAyir(veri,") < yukle.index(
        "if (surumuDenetle(veri.surum)) return;"
    )
    denetle = js[js.index("function surumuDenetle(") :]
    denetle = denetle[: denetle.index("\n  }\n")]
    assert "if (surum === siteSurumu || uzakBilgi || !yenilemeGuvenli()) return false;" in denetle

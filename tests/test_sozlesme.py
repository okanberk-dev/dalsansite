"""İki depo arası sözleşme (docs/19 §12): tests/sozlesme/*.json örnekleri.

Bu dosyalar iki depoda birebir aynıdır (DALSAN'dan kopyalanır); DÜZENLENMEZ.
Site tarafı: _komut_yuku çıktısı teslim edilen komut biçimiyle, rapor_temizle
yeni alanlarla, sonuclari_yaz sonuç biçimiyle ve rapor_kaydet'in cevabı
rapor-cevabi-kare.json ile uyar; olaylari_kaydet ve rapor cevabının `olaylar` ile
`foto.iste` alanları olaylar.json ile (29.11.2026); üç sabit işin komutları, iş
listeleri, en az rolleri, sınırları ve sonuç metinleri uzak-isler.json ile (G70);
uzak masaüstünün iki işi, rapor bloğu, bağlantı biçimi, reddedilen bağlantılar,
isteyene bir kez giden bilgi ve sitenin 409 metni uzak-masaustu.json ile (G77).
"""

import json
from datetime import datetime
from pathlib import Path

import _pano

SOZLESME = Path(__file__).resolve().parent / "sozlesme"


def _yukle(ad: str) -> dict:
    return json.loads((SOZLESME / ad).read_text(encoding="utf-8"))


def test_teslim_edilen_komutlar_alan_alan_okunur():
    """Her türden komut (docs/19 §3.7): _komut_yuku kalan_sn dışındaki her alanı
    aynen üretir; başka alan geçmez."""
    for komut in _yukle("komutlar.json")["komutlar"]:
        beklenen = {k: v for k, v in komut.items() if k != "kalan_sn"}
        assert _pano._komut_yuku(json.dumps(komut)) == beklenen


def test_bilinmeyen_tur_ve_rol_komutu_okunmaz():
    """Sözleşmedeki reddedilen örneklerden türü/rolü site de tanımaz."""
    for oge in _yukle("komutlar.json")["reddedilenler"]:
        komut = oge["komut"]
        yuk = _pano._komut_yuku(json.dumps(komut))
        if oge["neden"] == "bilinmeyen tür":
            assert yuk is None
        elif oge["neden"] == "bilinmeyen rol":
            # tür tanınır ama rol boşa düşer (teslimde yetkisiz sayılır)
            assert yuk is not None and yuk["kim"]["rol"] == ""


def test_yeni_rapor_yeni_alanlarla_temizlenir():
    rapor = _yukle("rapor.json")["rapor"]
    temiz = _pano.rapor_temizle(rapor)
    assert temiz["program"]["yapi"]["commit"] == "0123456789abcdef0123456789abcdef01234567"
    assert temiz["program"]["yapi"]["calistirma"] == 123
    durumlar = [o["durum"] for o in temiz["son_olaylar"]]
    assert durumlar == ["new", "reviewed", ""]  # sistem olayında durum yok
    assert temiz["mudahale"]["isler"] == ["anons", "ses_dene", "olay_incele"]
    assert temiz["yonetim"]["acik"] is True
    assert temiz["yonetim"]["isler"] == ["teshis", "yeniden_baslat", "guncelle"]
    assert temiz["yonetim"]["kurulum"] == "paket"
    assert temiz["yonetim"]["yeniden_baslatma"]["mumkun"] is True
    assert temiz["yonetim"]["guncelleme"]["mumkun"] is False
    assert temiz["kapanis_sebebi"] == ""


def test_eski_rapor_guvenli_varsayilanlara_duser():
    rapor = _yukle("rapor-eski.json")["rapor"]
    temiz = _pano.rapor_temizle(rapor)
    assert temiz["program"]["yapi"] == {"commit": "", "tarih": "", "calistirma": 0}
    # son_olaylar[].durum yok -> "" (inceleme düğmesi çıkmaz)
    assert all(o["durum"] == "" for o in temiz["son_olaylar"])
    # mudahale.acik True ama isler gelmez -> bugünkü iki iş varsayılır
    assert temiz["mudahale"]["isler"] == ["anons", "ses_dene"]
    # yonetim hiç gelmez -> her şey kapalı
    assert temiz["yonetim"] == {
        "acik": False,
        "isler": [],
        "kurulum": "",
        "yeniden_baslatma": {"mumkun": False, "sebep": ""},
        "guncelleme": {"mumkun": False, "sebep": ""},
        # 18.11.2026: bilgisayarı yeniden başlatmanın kapısı da kapalı (DALSAN docs/19 §4.9)
        "bilgisayar_yeniden_baslatma": {"mumkun": False, "sebep": ""},
        # 19.11.2026: otomatik güncelleme satırı boş (Yönetim kartında çıkmaz)
        "otomatik_guncelleme": "",
        # 30.11.2026: uzak masaüstü kapalı ve yapılamaz (G77), anahtar uyarısı yok (G75)
        "uzak_masaustu": {"mumkun": False, "sebep": "", "acik": False, "kim": "", "bitis": 0},
        "anahtar_uyarisi": "",
        # 02.12.2026: sürüm seçimi yok (G79): ekranda sürüm listesi çıkmaz
        "surum_secimi": False,
        "surumler": [],
    }


def test_sonuclar_ornegi_yazilir_ve_onaylanir():
    """sonuclar.json'daki id'ler için komut kaydı kurulur; sonuçlar yazılır ve
    hepsi 'alinan'da döner (docs/19 §3.7)."""
    ornek = _yukle("sonuclar.json")["sonuclar"]
    depo = _pano.BellekDepo()
    for s in ornek:
        kayit = {"id": s["id"], "tur": "teshis", "durum": "iletildi", "guncellendi": 0}
        depo.boru_hatti([["SET", _pano.KOMUT_KAYIT_ONEKI + s["id"], json.dumps(kayit)]])
    alinan = _pano.sonuclari_yaz(depo, ornek, 1000)
    assert set(alinan) == {s["id"] for s in ornek}
    # Teşhis ek metni süzülerek kayda yazılır (adres maskeli)
    tanili = next(s for s in ornek if "ek" in s)
    (ham,) = depo.al_coklu([_pano.KOMUT_KAYIT_ONEKI + tanili["id"]])
    yazilan = json.loads(ham)
    assert "(adres)" in yazilan["ek"]


def test_komut_cevabi_nonce_ve_alinan_tasir():
    cevap = _yukle("komut-cevabi.json")["cevap"]
    assert set(cevap) >= {"tamam", "nonce", "alinan", "komutlar", "hizli"}
    istek = _yukle("komut-sorusu.json")["istek"]
    assert cevap["nonce"] == istek["nonce"]  # cevap istekteki nonce'u taşır


def test_rapor_cevabi_kamera_listesini_ornekteki_bicimde_verir():
    """rapor-cevabi-kare.json (17.11.2026): Kameralar ekranında 1 ve 3 görünüyorken
    cevabın kare bloğu örnekle birebir aynıdır; listesiz bakan (eski pano) varken
    eski sitenin cevabıyla aynıdır. Öbür anahtarlar örnekle aynı adları taşır; bu
    örnekten sonra eklenen `olaylar` (29.11.2026, olaylar.json) sayılmaz."""
    ornek = _yukle("rapor-cevabi-kare.json")
    rapor = _yukle("rapor.json")["rapor"]
    ilk = rapor["kameralar"][0]
    rapor["kameralar"] = [dict(ilk, id=kimlik) for kimlik in (1, 2, 3)]
    temiz = _pano.rapor_temizle(rapor)
    for anahtar, secim in (("cevap", [1, 3]), ("eski_site", None)):
        depo = _pano.BellekDepo(lambda: 1000.0)
        _pano.kare_zamanlari(depo, temiz, secim, 1000.0)
        cevap = {"tamam": True, "alindi": "", **_pano.rapor_kaydet(depo, temiz, 1000.0)}
        assert set(cevap) - {"olaylar"} == set(ornek[anahtar]), anahtar
        assert cevap["kare"] == ornek[anahtar]["kare"], anahtar
        assert set(cevap["komut"]) == set(ornek[anahtar]["komut"])
        assert set(cevap["foto"]) == set(ornek[anahtar]["foto"])


def test_ekran_karti_ornegi_suzgecten_aynen_gecer():
    """rapor-ekran-karti.json (17.11.2026): programın ürettiği seçilen donanım ve
    kart notu (kart kullanılıyor, bırakıldı, işlemci seçili) süzgeçten bozulmadan
    geçer; bilgisayar bloğunun öteki alanları da örnekteki gibidir."""
    ornek = _yukle("rapor-ekran-karti.json")
    rapor = _yukle("rapor.json")["rapor"]
    temiz = _pano.rapor_temizle({**rapor, "bilgisayar": ornek["kullaniliyor"]})["bilgisayar"]
    for alan, deger in ornek["kullaniliyor"].items():
        assert temiz[alan] == deger, alan
    for ad in ("birakildi", "islemci"):
        bilgi = {**rapor["bilgisayar"], **ornek[ad]}
        temiz = _pano.rapor_temizle({**rapor, "bilgisayar": bilgi})["bilgisayar"]
        for alan in ("cikarim", "cikarim_secimi", "cikarim_notu"):
            assert temiz[alan] == ornek[ad][alan], (ad, alan)


def test_eski_programin_bilgisayari_kart_alanlarini_bos_sayar():
    """rapor.json ve rapor-eski.json'da iki alan yoktur: boş gelir (satır çıkmaz),
    öteki alanlar bugünkü gibi."""
    for ad in ("rapor.json", "rapor-eski.json"):
        rapor = _yukle(ad)["rapor"]
        if "bilgisayar" not in rapor:
            continue
        temiz = _pano.rapor_temizle(rapor)["bilgisayar"]
        assert temiz["cikarim_secimi"] == "" and temiz["cikarim_notu"] == ""
        assert temiz["cikarim"] == rapor["bilgisayar"]["cikarim"]


# ------------------------------------------ bilgisayarı yeniden başlatma (18.11.2026)


def test_bilgisayar_komutu_turunden_baska_alan_tasimaz():
    """bilgisayar-yeniden-baslatma.json: teslim edilen komut tür, kimlik, süre ve
    istek sahibinden ibarettir; programa komut satırına girecek değer gitmez."""
    ornek = _yukle("bilgisayar-yeniden-baslatma.json")
    komut = ornek["komut"]
    beklenen = {k: v for k, v in komut.items() if k != "kalan_sn"}
    assert _pano._komut_yuku(json.dumps(komut)) == beklenen
    assert set(beklenen) == {"id", "tur", "son_gecerlilik", "kim"}


def test_bilgisayar_yonetim_ornegi_temizlenince_aynen_kalir():
    ornek = _yukle("bilgisayar-yeniden-baslatma.json")
    rapor = _yukle("rapor.json")["rapor"]
    temiz = _pano.rapor_temizle({**rapor, "yonetim": ornek["yonetim"]})
    # Bu örneğin programı otomatik güncelleme satırını göndermez: boş gelir (19.11.2026);
    # uzak masaüstü bloğunu ve anahtar uyarısını da (30.11.2026): kapalı ve boş
    assert temiz["yonetim"] == {
        **ornek["yonetim"],
        "otomatik_guncelleme": "",
        "uzak_masaustu": {"mumkun": False, "sebep": "", "acik": False, "kim": "", "bitis": 0},
        "anahtar_uyarisi": "",
        # ve sürüm seçimini (02.12.2026, G79): yok, liste boş
        "surum_secimi": False,
        "surumler": [],
    }


def test_bilgisayar_ret_sebepleri_aynen_gosterilir():
    """Programın her ret metni rapordan değişmeden geçer ve istek reddedilince
    yöneticiye aynen söylenir (409 yapilamaz)."""
    ornek = _yukle("bilgisayar-yeniden-baslatma.json")
    rapor = _yukle("rapor.json")["rapor"]
    for sebep in ornek["ret_sebepleri"]:
        yonetim = {
            **ornek["yonetim"],
            "bilgisayar_yeniden_baslatma": {"mumkun": False, "sebep": sebep},
        }
        temiz = _pano.rapor_temizle({**rapor, "yonetim": yonetim})
        assert temiz["yonetim"]["bilgisayar_yeniden_baslatma"]["sebep"] == sebep
        veri = {"baglanti": "canli", "rapor": temiz}
        try:
            _pano.komut_olustur(
                _pano.BellekDepo(),
                veri,
                {"tur": "bilgisayari_yeniden_baslat"},
                1000,
                {"ad": "kurucu", "rol": "yonetici"},
            )
        except _pano.PanoHatasi as hata:
            assert (hata.kod, hata.hata, hata.mesaj) == (409, "yapilamaz", sebep)
        else:
            raise AssertionError("yapılamaz denen iş kuyruğa girdi")


def test_bilgisayar_sonuclari_yazilir_ve_onaylanir():
    ornek = _yukle("bilgisayar-yeniden-baslatma.json")["sonuclar"]
    depo = _pano.BellekDepo()
    for kimlik in {s["id"] for s in ornek}:
        kayit = {
            "id": kimlik,
            "tur": "bilgisayari_yeniden_baslat",
            "durum": "iletildi",
            "guncellendi": 0,
        }
        depo.boru_hatti([["SET", _pano.KOMUT_KAYIT_ONEKI + kimlik, json.dumps(kayit)]])
    alinan = _pano.sonuclari_yaz(depo, ornek, 1000)
    assert set(alinan) == {s["id"] for s in ornek}
    for s in ornek[1:]:  # suruyor'dan sonra yapildi; ikinci kayıt hata
        (ham,) = depo.al_coklu([_pano.KOMUT_KAYIT_ONEKI + s["id"]])
        yazilan = json.loads(ham)
        assert (yazilan["durum"], yazilan["mesaj"]) == (s["durum"], s["mesaj"])


def test_otomatik_guncelleme_satiri_suzgecten_bozulmadan_gecer():
    """rapor-otomatik-guncelleme.json (19.11.2026, G46): programın gönderdiği
    otomatik güncelleme satırı (dosya yok, son sonuç, maskelenmiş adres ve yol,
    gizlenmiş ayrıntı, 200 karakterde kesilmiş, kapalı) sitenin süzgecinden
    değişmeden geçer; yönetim bloğunun öteki alanları da değişmez."""
    ornek = _yukle("rapor-otomatik-guncelleme.json")
    rapor = _yukle("rapor.json")["rapor"]
    # Yönetim bloğunun bütün alanları bilgisayar-yeniden-baslatma.json'dadır
    tam_blok = _yukle("bilgisayar-yeniden-baslatma.json")["yonetim"]
    assert set(ornek["durumlar"]) == {"ilk", "son_sonuc", "maskeli", "gizli", "uzun", "kapali"}
    for ad, durum in ornek["durumlar"].items():
        metin = durum["otomatik_guncelleme"]
        yonetim = {**tam_blok, "otomatik_guncelleme": metin}
        temiz = _pano.rapor_temizle({**rapor, "yonetim": yonetim})["yonetim"]
        # Bu örneklerin programı uzak masaüstü bloğunu ve anahtar uyarısını
        # göndermez (30.11.2026): kapalı ve boş eklenir, öteki alanlar aynen
        kapali = {"mumkun": False, "sebep": "", "acik": False, "kim": "", "bitis": 0}
        # Sürüm seçimini de (02.12.2026, G79): yok, liste boş
        bos = {"anahtar_uyarisi": "", "surum_secimi": False, "surumler": []}
        assert temiz == {**yonetim, "uzak_masaustu": kapali, **bos}, ad


def test_eski_programin_yonetimi_otomatik_guncelleme_satirini_bos_sayar():
    """rapor.json'un programı alanı göndermez: boş gelir, Yönetim kartında satır
    çıkmaz. Metin olmayan değer de boş sayılır; uzun metin 200'de kesilir, adres
    maskelenir."""
    rapor = _yukle("rapor.json")["rapor"]
    assert "otomatik_guncelleme" not in rapor["yonetim"]
    assert _pano.rapor_temizle(rapor)["yonetim"]["otomatik_guncelleme"] == ""
    for bozuk in (None, 12, ["açık"], {"metin": "açık"}):
        yonetim = {**rapor["yonetim"], "otomatik_guncelleme": bozuk}
        temiz = _pano.rapor_temizle({**rapor, "yonetim": yonetim})["yonetim"]
        assert temiz["otomatik_guncelleme"] == "", bozuk
    yonetim = {
        **rapor["yonetim"],
        "otomatik_guncelleme": "açık;\nson: http://10.0.0.5/x " + "a" * 400,
    }
    metin = _pano.rapor_temizle({**rapor, "yonetim": yonetim})["yonetim"]["otomatik_guncelleme"]
    assert len(metin) == 200 and "\n" not in metin
    assert "10.0.0.5" not in metin and "(adres)" in metin


# ------------------------------------------ kesintide biriken olaylar (29.11.2026)


def _an(iso: str) -> float:
    return datetime.fromisoformat(iso).timestamp()


def test_olay_aktarimi_ornegi_arsive_raporla_ayni_uye_olarak_yazilir():
    """olaylar.json: sayfanın her öğesi raporun son_olaylar öğesiyle aynı alanlardadır
    ve arşive raporun yazacağı üyenin aynısı olarak girer; cevap örnektekidir."""
    ornek = _yukle("olaylar.json")
    rapor_olayi = _yukle("rapor.json")["rapor"]["son_olaylar"]
    alanlar = {o["tur"]: set(o) for o in rapor_olayi}
    for olay in ornek["istek"]["olaylar"] + ornek["istek_tesisli"]["olaylar"]:
        assert set(olay) == alanlar[olay["tur"]], olay["id"]
    simdi = _an(ornek["cevap"]["alindi"])
    depo = _pano.BellekDepo(lambda: simdi)
    ayar = _pano.ayar_oku({})
    cevap = {
        "tamam": True,
        "alindi": _pano._iso(simdi),
        **_pano.olaylari_kaydet(depo, ayar, ornek["istek"], simdi),
    }
    assert cevap == ornek["cevap"]
    yazilan = depo.komut("ZREVRANGEBYSCORE", _pano.ARSIV_ANAHTARI, "+inf", "-inf")
    rapor = _pano.rapor_temizle({"surum": 1, "son_olaylar": ornek["istek"]["olaylar"]})
    beklenen = [uye for _, uye in _pano.arsiv_uyeleri(rapor).values()]
    assert sorted(yazilan) == sorted(beklenen)


def test_ana_olmayan_tesisin_sayfasi_ornekteki_cevabi_alir():
    ornek = _yukle("olaylar.json")
    simdi = _an(ornek["ana_olmayan_cevap"]["alindi"])
    depo = _pano.BellekDepo(lambda: simdi)
    ayar = _pano.ayar_oku({"ANA_TESIS": "izmir"})
    cevap = {
        "tamam": True,
        "alindi": _pano._iso(simdi),
        **_pano.olaylari_kaydet(depo, ayar, ornek["istek_tesisli"], simdi),
    }
    assert cevap == ornek["ana_olmayan_cevap"]
    assert depo.komut("ZCARD", _pano.ARSIV_ANAHTARI) == 0
    # Ana tesisin sayfası yazılır; cevap aynı alanlara filo: {ana: true} ekler
    gebze = _pano.ayar_oku({"ANA_TESIS": "gebze"})
    ana = _pano.olaylari_kaydet(depo, gebze, ornek["istek_tesisli"], simdi)
    assert ana == {"islenen": 1, "filo": {"ana": True}}


def test_rapor_cevabi_olaylar_ve_istenen_fotograflarla_ornekteki_gibi():
    """rapor_cevabi: sayfa işlendi, rapor.json'daki 1234'ün fotoğrafı geldi; sonra
    rapor.json'un cevabı örnekle birebir aynıdır. Raporda birikim varsa iste girmez."""
    ornek = _yukle("olaylar.json")
    simdi = _an(ornek["rapor_cevabi"]["alindi"])
    depo = _pano.BellekDepo(lambda: simdi)
    _pano.olaylari_kaydet(depo, _pano.ayar_oku({}), ornek["istek"], simdi - 30)
    depo.boru_hatti([["SET", _pano.FOTO_LISTESI_ANAHTARI, json.dumps([[1234, int(simdi)]])]])
    rapor = _pano.rapor_temizle(_yukle("rapor.json")["rapor"])
    cevap = {"tamam": True, "alindi": _pano._iso(simdi), **_pano.rapor_kaydet(depo, rapor, simdi)}
    assert cevap == ornek["rapor_cevabi"]
    birikimli = _pano.rapor_temizle(
        {**_yukle("rapor.json")["rapor"], "birikim": ornek["rapor_birikim"]}
    )
    assert birikimli["birikim"] == ornek["rapor_birikim"]
    foto = _pano.rapor_kaydet(depo, birikimli, simdi + 30)["foto"]
    assert foto == {"var": [1234]}


# ------------------------------------------ üç sabit iş (29.11.2026, G70)


def test_uc_is_komutlari_alan_alan_okunur():
    """uzak-isler.json: teslim edilen komut kalan_sn dışındaki her alanı aynen
    taşır; olay_dondur olay_id ve olay_zaman, kamera_yeniden_bagla kamera_id,
    yedek_al türünden başka alan taşımaz."""
    ornek = _yukle("uzak-isler.json")
    turler = []
    for komut in ornek["komutlar"]:
        beklenen = {k: v for k, v in komut.items() if k != "kalan_sn"}
        assert _pano._komut_yuku(json.dumps(komut)) == beklenen, komut["tur"]
        turler.append(komut["tur"])
    assert turler == ["olay_dondur", "kamera_yeniden_bagla", "yedek_al"]
    ozel = {
        k["tur"]: set(k) - {"id", "tur", "son_gecerlilik", "kalan_sn", "kim"}
        for k in ornek["komutlar"]
    }
    assert ozel == {
        "olay_dondur": {"olay_id", "olay_zaman"},
        "kamera_yeniden_bagla": {"kamera_id"},
        "yedek_al": set(),
    }


def test_uc_isin_bozuk_degeri_sitenin_yukunden_gecmez():
    """Programın reddettiği ve fazla alanını yok saydığı örnekler: sitenin yük
    okuyucusu da metin ya da bool kimliği geçirmez (None olur), fazla alanı atar;
    kimsiz komutun sahibi boştur (teslimde yetkisiz sayılır). Programın henüz
    tanımadığı tür (bilinmeyen_komut) sitenin yük okuyucusundan hiç geçmez."""
    ornek = _yukle("uzak-isler.json")
    yok_sayilan = {"neden": "yok sayılan alanlar", "komut": ornek["yok_sayilan_alanlar"]}
    for oge in [*ornek["reddedilenler"], yok_sayilan]:
        komut = oge["komut"]
        yuk = _pano._komut_yuku(json.dumps(komut))
        assert yuk is not None, oge["neden"]
        izinli = {"id", "tur", "son_gecerlilik", "kim"}
        izinli |= {
            "olay_dondur": {"olay_id", "olay_zaman"},
            "kamera_yeniden_bagla": {"kamera_id"},
        }.get(komut["tur"], set())
        assert set(yuk) == izinli, oge["neden"]
        if "kamera_id" in yuk:
            assert yuk["kamera_id"] is None or yuk["kamera_id"] == komut["kamera_id"], oge["neden"]
            assert not isinstance(yuk["kamera_id"], (str, bool)), oge["neden"]
        if "kim" not in komut:
            assert yuk["kim"] == {"ad": "", "rol": ""}
    assert _pano._komut_yuku(json.dumps(ornek["bilinmeyen_komut"])) is None


def test_uc_isin_rapor_bloklari_suzgecten_aynen_gecer():
    ornek = _yukle("uzak-isler.json")
    rapor = _yukle("rapor.json")["rapor"]
    mudahale = {**rapor["mudahale"], "isler": ornek["mudahale_isler"]}
    temiz = _pano.rapor_temizle({**rapor, "mudahale": mudahale, "yonetim": ornek["yonetim"]})
    assert temiz["mudahale"]["isler"] == ornek["mudahale_isler"] == list(_pano.MUDAHALE_ISLERI)
    assert temiz["yonetim"]["acik"] is ornek["yonetim"]["acik"] is True
    # G77 (30.11.2026): bu örnek (DEĞİŞMEZ) G70'in listesidir ve sitenin listesinin
    # başıdır; tam liste uzak-masaustu.json'dadır
    g70 = list(_pano.YONETIM_TURLERI[: len(ornek["yonetim"]["isler"])])
    assert temiz["yonetim"]["isler"] == ornek["yonetim"]["isler"] == g70
    assert list(_pano.YONETIM_TURLERI) == _yukle("uzak-masaustu.json")["yonetim"]["isler"]


def test_uc_isin_en_az_rolu_programinkiyle_ayni():
    en_az = _yukle("uzak-isler.json")["en_az_rol"]
    assert {tur: _pano.KOMUT_EN_AZ_ROL[tur] for tur in en_az} == en_az


def test_uc_isin_sinirlari_programinkiyle_ayni():
    sinirlar = _yukle("uzak-isler.json")["sinirlar"]
    assert {
        g: [_pano.KOMUT_GRUP_SINIRLARI[g], _pano.KOMUT_GRUP_PENCERELERI[g]] for g in sinirlar
    } == (sinirlar)


def test_uc_isin_sonuclari_degismeden_yazilir():
    """Programın her metni (bilinmeyen iş dahil) sitenin süzgecinden değişmeden
    geçer ve komutun kaydına yazılır."""
    sonuclar = _yukle("uzak-isler.json")["sonuclar"]
    assert set(sonuclar) == {"olay_dondur", "kamera_yeniden_bagla", "yedek_al", "bilmiyor"}
    ornekler = [(tur, s) for tur in _pano.KOMUT_TURLERI for s in sonuclar.get(tur, [])]
    for tur, sonuc in [*ornekler, ("yedek_al", sonuclar["bilmiyor"])]:
        depo = _pano.BellekDepo()
        kayit = {"id": sonuc["id"], "tur": tur, "durum": "iletildi", "guncellendi": 0}
        depo.boru_hatti([["SET", _pano.KOMUT_KAYIT_ONEKI + sonuc["id"], json.dumps(kayit)]])
        assert _pano.sonuclari_yaz(depo, [sonuc], 1000) == [sonuc["id"]]
        (ham,) = depo.al_coklu([_pano.KOMUT_KAYIT_ONEKI + sonuc["id"]])
        yazilan = json.loads(ham)
        assert (yazilan["durum"], yazilan["mesaj"]) == (sonuc["durum"], sonuc["mesaj"])


# ------------------------------------------ uzak masaüstü (30.11.2026, G77)


def _uzak_masaustu() -> dict:
    return _yukle("uzak-masaustu.json")


def test_uzak_masaustu_komutlari_alan_alan_okunur():
    """uzak-masaustu.json: iki işin teslim edilen komutu kalan_sn dışındaki her alanı
    aynen taşır ve türünden başka alan taşımaz; kimsiz komutun sahibi boştur
    (teslimde yetkisiz sayılır); fazladan alanlar (şifre, komut, yol) geçmez."""
    ornek = _uzak_masaustu()
    assert list(ornek["komutlar"]) == ["uzak_masaustu_ac", "uzak_masaustu_kapat"]
    for tur, komut in ornek["komutlar"].items():
        beklenen = {k: v for k, v in komut.items() if k != "kalan_sn"}
        assert komut["tur"] == tur
        assert _pano._komut_yuku(json.dumps(komut)) == beklenen, tur
        assert set(beklenen) == {"id", "tur", "son_gecerlilik", "kim"}
    kimsiz = _pano._komut_yuku(json.dumps(ornek["reddedilenler"]["kimsiz"]))
    assert kimsiz is not None and kimsiz["kim"] == {"ad": "", "rol": ""}
    fazla = ornek["yok_sayilan_alanlar"]
    beklenen = {k: fazla[k] for k in ("id", "tur", "son_gecerlilik", "kim")}
    assert _pano._komut_yuku(json.dumps(fazla)) == beklenen


def test_uzak_masaustu_kimsiz_komut_fabrikaya_gitmez():
    """Kimsiz komut kuyruğa girse de teslimde yetkisiz sayılır: gönderilmez."""
    komut = _uzak_masaustu()["reddedilenler"]["kimsiz"]
    simdi = komut["son_gecerlilik"] - komut["kalan_sn"]
    depo = _pano.BellekDepo(lambda: simdi)
    kayit = {"id": komut["id"], "tur": komut["tur"], "durum": "bekliyor", "guncellendi": 0}
    depo.boru_hatti(
        [
            ["SET", _pano.KOMUT_KAYIT_ONEKI + komut["id"], json.dumps(kayit)],
            ["RPUSH", _pano.KOMUT_SIRA_ANAHTARI, json.dumps(komut)],
        ]
    )
    assert _pano.komutlari_teslim_et(depo, simdi)[0] == []
    (ham,) = depo.al_coklu([_pano.KOMUT_KAYIT_ONEKI + komut["id"]])
    assert json.loads(ham)["durum"] == "hata"


def test_uzak_masaustu_is_listesi_ve_durumlari_suzgecten_aynen_gecer():
    """Tam `yonetim.isler` sitenin YONETIM_TURLERI'dir (uzak-isler.json'unki onun
    başıdır); `yonetim.uzak_masaustu`'nun dört durumu süzgeçten değişmeden geçer."""
    ornek = _uzak_masaustu()["yonetim"]
    g70 = _yukle("uzak-isler.json")["yonetim"]
    assert ornek["isler"] == list(_pano.YONETIM_TURLERI)
    assert ornek["isler"][: len(g70["isler"])] == g70["isler"]
    assert set(ornek["uzak_masaustu"]) == {"kapali", "acik", "windows_degil", "kurulu_degil"}
    for ad, durum in ornek["uzak_masaustu"].items():
        yonetim = {**g70, "isler": ornek["isler"], "uzak_masaustu": durum}
        temiz = _pano.rapor_temizle({**_yukle("rapor.json")["rapor"], "yonetim": yonetim})
        assert temiz["yonetim"]["isler"] == ornek["isler"], ad
        assert temiz["yonetim"]["uzak_masaustu"] == durum, ad
        # Rapor şifre ve RustDesk kimliği taşımaz
        assert set(durum) == {"mumkun", "sebep", "acik", "kim", "bitis"}, ad


def test_uzak_masaustu_rol_onay_sinir_ve_gruplari_sitenin():
    ornek = _uzak_masaustu()
    assert {tur: _pano.KOMUT_EN_AZ_ROL[tur] for tur in ornek["en_az_rol"]} == ornek["en_az_rol"]
    assert {tur: tur in _pano.ONAYLI_TURLER for tur in ornek["onay_sifresi"]} == (
        ornek["onay_sifresi"]
    )
    assert {
        g: [_pano.KOMUT_GRUP_SINIRLARI[g], _pano.KOMUT_GRUP_PENCERELERI[g]]
        for g in ornek["sinirlar"]
    } == ornek["sinirlar"]
    assert {tur: _pano.KOMUT_GRUPLARI[tur] for tur in ornek["gruplar"]} == ornek["gruplar"]
    assert set(ornek["gruplar"].values()) == set(ornek["sinirlar"])


def test_uzak_masaustu_baglanti_bicimi_sitenin_desenleri():
    bicim = _uzak_masaustu()["baglanti_bicimi"]
    assert _pano.UZAK_MASAUSTU_KIMLIK_DESENI.pattern == bicim["kimlik"]
    assert _pano.UZAK_MASAUSTU_SIFRE_DESENI.pattern == bicim["sifre"]
    assert _pano.UZAK_MASAUSTU_BITIS_EN_COK_SN == bicim["bitis_en_cok_sn"]


def _uzak_masaustu_acik(sonuc: dict, simdi: int) -> _pano.BellekDepo:
    """Örnek açma komutunun kaydı kurulur (iletildi) ve sonucu yazılır."""
    komut = _uzak_masaustu()["komutlar"]["uzak_masaustu_ac"]
    depo = _pano.BellekDepo(lambda: simdi)
    kayit = {
        "id": komut["id"],
        "tur": komut["tur"],
        "ozet": "Uzak masaüstü aç",
        "kim": komut["kim"],
        "durum": "iletildi",
        "guncellendi": 0,
    }
    depo.boru_hatti([["SET", _pano.KOMUT_KAYIT_ONEKI + komut["id"], json.dumps(kayit)]])
    assert _pano.sonuclari_yaz(depo, [sonuc], simdi) == [komut["id"]]
    (ham,) = depo.al_coklu([_pano.KOMUT_KAYIT_ONEKI + komut["id"]])
    yazilan = json.loads(ham)
    assert (yazilan["durum"], yazilan["mesaj"]) == (sonuc["durum"], sonuc["mesaj"])
    assert "baglanti" not in yazilan
    return depo


def _bilgi_ve_gosterge(depo: _pano.BellekDepo) -> list:
    komut_id = _uzak_masaustu()["komutlar"]["uzak_masaustu_ac"]["id"]
    return depo.al_coklu([_pano.UZAK_MASAUSTU_ONEKI + komut_id, _pano.UZAK_MASAUSTU_SON_ANAHTARI])


def test_uzak_masaustu_reddedilen_baglantilar_saklanmaz_sonuc_yazilir():
    ornek = _uzak_masaustu()
    acildi = ornek["sonuclar"]["uzak_masaustu_ac"][0]
    simdi = ornek["komutlar"]["uzak_masaustu_ac"]["son_gecerlilik"]
    # Örneğin kendi bağlantısı bu anda geçerlidir (aşağıdaki redler yalnız biçimden)
    assert _pano.uzak_masaustu_baglantisi(acildi["baglanti"], simdi) == acildi["baglanti"]
    for bozuk in ornek["reddedilen_baglantilar"]:
        assert _pano.uzak_masaustu_baglantisi(bozuk, simdi) is None, bozuk
        depo = _uzak_masaustu_acik({**acildi, "baglanti": bozuk}, simdi)
        assert _bilgi_ve_gosterge(depo) == [None, None], bozuk


def test_uzak_masaustu_sonuclari_degismeden_yazilir_bilgi_isteyene_bir_kez():
    """Programın bütün sonuç metinleri kayda değişmeden yazılır. Açmanın `yapildi`
    sonucundan sonra isteyen yönetici (örnekteki mehmet.kaya) durum_bilgisi'ni
    birebir alır; şifre bir kez gelir, sonra yalnız kimlik ve bitiş."""
    ornek = _uzak_masaustu()
    simdi = ornek["komutlar"]["uzak_masaustu_ac"]["son_gecerlilik"]
    assert set(ornek["sonuclar"]) == {"uzak_masaustu_ac", "uzak_masaustu_kapat"}
    for sonuc in ornek["sonuclar"]["uzak_masaustu_ac"][1:]:  # hatalar: bilgi yok
        assert sonuc["durum"] == "hata" and "baglanti" not in sonuc
        assert _bilgi_ve_gosterge(_uzak_masaustu_acik(sonuc, simdi)) == [None, None]
    depo = _uzak_masaustu_acik(ornek["sonuclar"]["uzak_masaustu_ac"][0], simdi)
    oturum = _pano.Oturum(
        "mehmet.kaya", "yonetici", "k", 0, False, False, "i", 0, False, frozenset()
    )
    (gosterge,) = depo.al_coklu([_pano.UZAK_MASAUSTU_SON_ANAHTARI])
    bilgi = ornek["durum_bilgisi"]
    assert _pano.uzak_masaustu_bilgisi(depo, oturum, gosterge, simdi) == bilgi
    assert _pano.uzak_masaustu_bilgisi(depo, oturum, gosterge, simdi) == {
        k: v for k, v in bilgi.items() if k != "sifre"
    }
    for sonuc in ornek["sonuclar"]["uzak_masaustu_kapat"]:
        komut = ornek["komutlar"]["uzak_masaustu_kapat"]
        kayit = {"id": komut["id"], "tur": komut["tur"], "durum": "iletildi", "guncellendi": 0}
        depo.boru_hatti([["SET", _pano.KOMUT_KAYIT_ONEKI + komut["id"], json.dumps(kayit)]])
        assert _pano.sonuclari_yaz(depo, [sonuc], simdi) == [komut["id"]]
        (ham,) = depo.al_coklu([_pano.KOMUT_KAYIT_ONEKI + komut["id"]])
        yazilan = json.loads(ham)
        assert (yazilan["durum"], yazilan["mesaj"]) == (sonuc["durum"], sonuc["mesaj"])
    # Kapatmanın yapildi sonucu bilgiyi sildi
    assert _bilgi_ve_gosterge(depo) == [None, None]


def test_uzak_masaustu_sitenin_409_metni():
    hatalar = _uzak_masaustu()["site_hatalari"]
    assert hatalar == {"uzak_masaustu_acik": _pano.UZAK_MASAUSTU_ACIK_METNI}
    rapor = _pano.rapor_temizle(
        {
            **_yukle("rapor.json")["rapor"],
            "yonetim": {
                **_yukle("uzak-isler.json")["yonetim"],
                "isler": _uzak_masaustu()["yonetim"]["isler"],
                "uzak_masaustu": _uzak_masaustu()["yonetim"]["uzak_masaustu"]["acik"],
            },
        }
    )
    try:
        _pano.komut_olustur(
            _pano.BellekDepo(),
            {"baglanti": "canli", "rapor": rapor},
            {"tur": "uzak_masaustu_ac"},
            1000,
            {"ad": "kurucu", "rol": "yonetici"},
        )
    except _pano.PanoHatasi as hata:
        assert (hata.kod, hata.hata, hata.mesaj) == (
            409,
            "uzak_masaustu_acik",
            hatalar["uzak_masaustu_acik"],
        )
    else:
        raise AssertionError("açıkken açma kuyruğa girdi")


# ------------------------------------------- sürüm seçerek kurma (G79, DALSAN docs/19 §5.3a)


def _surum_ornegi() -> dict:
    return _yukle("surum-secimi.json")


def _surum_raporu(yonetim: dict | None = None) -> dict:
    ornek = _surum_ornegi()["yonetim"]
    blok = {
        **ornek,
        "isler": list(_pano.YONETIM_TURLERI),
        "yeniden_baslatma": {"mumkun": True, "sebep": ""},
        **(yonetim or {}),
    }
    return {"yonetim": _pano._yonetim(blok)}


def test_surum_listesi_degismeden_gecer():
    ornek = _surum_ornegi()["yonetim"]
    temiz = _pano._yonetim(ornek)
    assert temiz["surum_secimi"] is True
    assert temiz["surumler"] == ornek["surumler"]


def test_bozuk_surum_satirlari_atlanir():
    satir = _surum_ornegi()["yonetim"]["surumler"][0]
    temiz = _pano._yonetim(
        {
            "surumler": [
                {**satir, "secim": "../../x/y/z1"},
                {**satir, "secim": "C3D4E5F6A7B8"},
                {**satir, "calistirma": True},
                {**satir, "kurulu": "evet", "tarih": "dün"},
                "metin",
            ]
            + [satir] * 12
        }
    )
    # Sınır ham listeye uygulanır: ilk 10 öğeden biçimi tutanlar kalır
    assert temiz["surumler"][0] == {**satir, "kurulu": False, "tarih": ""}
    assert len(temiz["surumler"]) == 6
    assert len(_pano._yonetim({"surumler": [satir] * 12})["surumler"]) == 10


def test_secilen_surum_komutu_sozlesmedeki_yukle_ayni():
    """Sitenin kuyruğa koyduğu ve teslim ettiği komut örnekle aynı alanları taşır."""
    ornek = _surum_ornegi()
    yuk, ozet = _pano._yonetim_komutu(
        _surum_raporu(), "guncelle", {"surum_secimi": ornek["komut"]["surum_secimi"]}
    )
    assert yuk == {"surum_secimi": ornek["komut"]["surum_secimi"]}
    assert ozet == "Güncelleme (sürüm 0f1e2d3)"
    yuk, ozet = _pano._yonetim_komutu(_surum_raporu(), "guncelle", {})
    assert (yuk, ozet) == ({}, "Güncelleme")
    beklenen = {k: v for k, v in ornek["komut"].items() if k != "kalan_sn"}
    assert _pano._komut_yuku(json.dumps(ornek["komut"])) == beklenen
    en_son = {k: v for k, v in ornek["en_son"].items() if k != "kalan_sn"}
    assert _pano._komut_yuku(json.dumps(ornek["en_son"])) == en_son
    # Biçimi bozuk seçim en yeniye çevrilmez: komut hiç teslim edilmez
    for giris in ornek["reddedilenler"]:
        assert _pano._komut_yuku(json.dumps(giris["komut"])) is None, giris


def test_secilen_surum_kapilari():
    """Seçim yalnız seçimi okuyan programa ve listedeki kurulabilir sürüme gider."""
    import pytest

    rapor = _surum_raporu()
    for secim, kod in (
        ("a8271dd2b765", "surum_kurulu"),
        ("b2c3d4e5f6a7", "surum_bozuk"),
        ("9a07ffa1b2c3", "surum_secilemez"),
        ("dddddddddddd", "surum_yok"),
        ("../../x/y/z1", "surum"),
        (180, "surum"),
    ):
        with pytest.raises(_pano.PanoHatasi) as hata:
            _pano._yonetim_komutu(rapor, "guncelle", {"surum_secimi": secim})
        assert hata.value.hata == kod, secim
    bilmeyen = _surum_raporu({"surum_secimi": False})
    with pytest.raises(_pano.PanoHatasi) as hata:
        _pano._yonetim_komutu(bilmeyen, "guncelle", {"surum_secimi": "0f1e2d3c4b5a"})
    assert hata.value.hata == "surum_secimi_yok"
    # Seçimsiz güncelleme bilmeyen programda da bugünkü gibi en son sürüm
    assert _pano._yonetim_komutu(bilmeyen, "guncelle", {"surum_secimi": ""}) == ({}, "Güncelleme")
    # Güncelleme dışındaki işler alanı okumaz
    assert _pano._yonetim_komutu(rapor, "teshis", {"surum_secimi": "0f1e2d3c4b5a"}) == (
        {},
        "Teşhis",
    )

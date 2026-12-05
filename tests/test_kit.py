"""Yumuşak Kit ve AI Sound marka paketi (04.12.2026): yazı tipi dosyaları gerçekten
var, marka renkleri iki temada tanımlı, kit açık ve betiği çizimden önce yüklenir,
yeni dedektör bileşenleri (tespit kartı, zaman şeridi) sözleşmedeki alanlarla
çalışır."""

import re
from pathlib import Path

PUBLIC = Path(__file__).resolve().parents[1] / "public"
PANO_CSS = (PUBLIC / "pano.css").read_text(encoding="utf-8")
PANO_HTML = (PUBLIC / "pano.html").read_text(encoding="utf-8")
PANO_JS = (PUBLIC / "pano.js").read_text(encoding="utf-8")
KIT_JS = (PUBLIC / "kit.js").read_text(encoding="utf-8")


def _blok(secici):
    bas = PANO_CSS.index(secici + " {")
    return PANO_CSS[bas : PANO_CSS.index("\n}", bas)]


def test_yazi_tipi_dosyalari_var_ve_lisansli():
    """Her @font-face kaynağı public/fonts'ta; OFL ve FONTLOG yanında. Eski
    yazı tipine (Inter) başvuru kalmaz."""
    kaynaklar = re.findall(r'url\("(/fonts/[^"]+)"\)', PANO_CSS)
    assert len(kaynaklar) == 14
    for kaynak in kaynaklar:
        assert (PUBLIC / kaynak.lstrip("/")).is_file(), kaynak
    assert (PUBLIC / "fonts" / "OFL-MarkaDisplay.txt").is_file()
    assert "tnum" in (PUBLIC / "fonts" / "FONTLOG-MarkaDisplay.txt").read_text(encoding="utf-8")
    assert "Inter" not in PANO_CSS
    assert not list((PUBLIC / "fonts").glob("Inter*"))


def test_on_yuklenen_yazi_tipleri_var():
    for kaynak in re.findall(r'rel="preload" href="(/fonts/[^"]+)"', PANO_HTML):
        assert (PUBLIC / kaynak.lstrip("/")).is_file(), kaynak


def test_marka_renkleri_iki_temada():
    """AI Sound: Black #070707, Orange #F96116, Platinum #DDDDDD."""
    acik = _blok(":root").lower()
    koyu = _blok(':root[data-tema="koyu"]').lower()
    assert "--marka-vurgu: #f96116" in acik
    for renk in ("#070707", "#f96116", "#dddddd"):
        assert renk in acik, renk
    assert "#070707" in koyu


def test_kit_acik_ve_betigi_cizimden_once():
    """Kit <html data-kit="yumusak"> ile açılır; kit.js tema.js'ten sonra,
    <head>'de, defer'siz (kenar menüsü ve ortam çizimden önce yazılır)."""
    assert '<html lang="tr" data-kit="yumusak">' in PANO_HTML
    bas = PANO_HTML[: PANO_HTML.index("</head>")]
    assert '<script src="/kit.js"></script>' in bas
    assert bas.index("/tema.js") < bas.index("/kit.js")


def test_kit_kurallari_kapatilabilir():
    """Kit kuralları :root[data-kit="yumusak"] altında: data-kit="kapali" yazılınca
    bütün kit devre dışı kalır. Bölüm 13'ten sonra öneksiz kural yalnız panoya
    özgü küçük yerleşimlerdir (tespit listesi), renk vermez."""
    bas = PANO_CSS.rindex("/*", 0, PANO_CSS.index("====== 13-21. YUMUŞAK KİT"))
    kit = re.sub(r"/\*.*?\*/", "", PANO_CSS[bas:], flags=re.S)
    secimler = [s.strip() for s in re.findall(r"(?:^|\})\s*([^{}@]+)\{", kit)]
    anahtar_kare = re.compile(r"(from|to|[\d.%, ]+)")
    oneksiz = [
        s for s in secimler if s and not s.startswith(":root") and not anahtar_kare.fullmatch(s)
    ]
    assert set(oneksiz) <= {".tespit-listesi", ".tespit-listesi:empty"}, oneksiz


def test_konumlar_satir_ici_stille_verilmez():
    """CSP style-src 'self': data-konum / data-guven / data-kutu CSSOM ile
    değişkene çevrilir (kit.js), HTML'de style="" yoktur."""
    assert 'style.setProperty("--konum"' in KIT_JS
    assert 'style="' not in PANO_HTML


def test_tespit_karti_kritikte_kendiliginden_kapanmaz():
    """Yeni kritik ihlal kullanıcı kapatana ya da incelenene dek kalır; yüksek
    önemli kendiliğinden kapanır. Kart olay kimliğiyle saklanır (her tazelemede
    yeniden kurulmaz, animasyon ve duyuru tekrarlanmaz); bağlantı canlı değilken
    yeni kart açılmaz."""
    assert 'if (o.onem !== "critical") tespitZamanla(' in PANO_JS
    assert "const tespitler = new Map()" in PANO_JS
    assert "const yeniAcilir = canliMi() && !eskiRaporGunu();" in PANO_JS
    assert 'id="tespit-listesi"' in PANO_HTML
    # Yanlış alarm çift dokunuşla gönderilir, yalnız inceleyebilene çıkar
    assert 'ciftDokunus(yanlis, "Emin misiniz?", kart)' in PANO_JS
    assert "if (inceleGosterilsin(o)) {" in PANO_JS


def test_yeni_ihlal_icerigin_onune_cikmaz():
    """Yeni ihlal kendiliğinden kart açmaz: sağ altta küçük hap belirir, kartlar
    hapa basınca açılır (Esc ve İncele kapatır). Kapatılan uyarı bu sekmede
    sayfa yenilense de geri gelmez (sessionStorage)."""
    assert '<div id="tespit-listesi" class="tespit-listesi" hidden>' in PANO_HTML
    assert 'id="tespit-hapi-ac"' in PANO_HTML
    assert 'aria-controls="tespit-listesi"' in PANO_HTML
    assert 'id="tespit-hapi-kapat"' in PANO_HTML
    assert "let tespitAcik = false;" in PANO_JS
    assert "sessionStorage.setItem(TESPIT_KAPANAN_ANAHTARI" in PANO_JS
    assert ':root[data-kit="yumusak"] .tespit-listesi[hidden] { display: none; }' in PANO_CSS
    assert ':root[data-kit="yumusak"] .tespit-hapi[hidden] { display: none; }' in PANO_CSS


def test_kenar_ustune_gelince_zemin_belirmez():
    """Fare kenar menüsünde gezerken vurgu öğeden öğeye zıplamasın: üstüne
    gelince yalnız renk değişir, basınca küçülmez."""
    kural = PANO_CSS.index(":root[data-kit=\"yumusak\"] .kenar-alt .ikon-dugme:hover {")
    blok = PANO_CSS[kural : PANO_CSS.index("}", kural)]
    assert "background: transparent;" in blok
    assert ':root[data-kit="yumusak"] .kenar-alt .ikon-dugme:active { transform: none; }' in PANO_CSS


def test_simgeler_tek_kutuphaneden_iki_katman():
    """Pano simgeleri Tabler'dan (24'lük ızgara, çizgi): her simge ince (outline)
    ve dolu (filled) katman taşır; katmanı custom property seçer (<use> içine
    seçici inmez). Çizgi kalınlığı .simge'den miras gelir."""
    sprite = PANO_HTML[PANO_HTML.index('<svg class="gorsel-gizli"') :]
    sprite = sprite[: sprite.index("</svg>")]
    semboller = re.findall(r'<symbol id="(i-[a-z-]+)" viewBox="([^"]+)">(.*?)</symbol>', sprite, re.S)
    assert len(semboller) > 50
    for sid, kutu, govde in semboller:
        assert kutu == "0 0 24 24", sid
        assert '<g class="sk-ince" fill="none" stroke="currentColor">' in govde, sid
        assert '<g class="sk-dolu" ' in govde, sid
        assert "M0 0h24v24H0z" not in govde, sid
    assert ".sk-ince { visibility: var(--simge-ince, visible); }" in PANO_CSS
    assert ".sk-dolu { visibility: var(--simge-dolu, hidden); }" in PANO_CSS
    kok = Path(__file__).resolve().parent.parent
    assert "Tabler Icons" in kok.joinpath("public", "LISANSLAR.md").read_text(encoding="utf-8")
    assert kok.joinpath("public", "LISANS-Tabler.txt").exists()


def test_kenar_simgeleri_tam_pikselde():
    """Kenar çubuğu ve telefon sekme çubuğu simgeleri 24 px (Tabler ızgarası:
    2 birim çizgi tam 2 piksele oturur); geniş menüde de küçülmez. Rayda öğe
    içi boşluk tam sayı kalsın diye simge ile ad arası 4 px."""
    assert "--kit-simge-cizgi: 2;" in PANO_CSS
    for secici in (
        ':root[data-kit="yumusak"] .menu-ogesi .simge {',
        ':root[data-kit="yumusak"] .kenar-alt .ikon-dugme .simge {',
        ':root[data-kit="yumusak"] .sekme .simge {',
    ):
        i = PANO_CSS.index(secici)
        blok = PANO_CSS[i : PANO_CSS.index("}", i)]
        assert "width: var(--kit-simge-l);" in blok, secici
    assert '[data-kenar="genis"] .menu-ogesi .simge,' not in PANO_CSS
    i = PANO_CSS.index(':root[data-kit="yumusak"]:not([data-kenar="genis"]) .kenar-alt .ikon-dugme {')
    assert "gap: var(--kit-b1);" in PANO_CSS[i : PANO_CSS.index("}", i)]
    assert 'href="#yonetim" data-gorunum="yonetim" hidden><svg class="simge" aria-hidden="true"><use href="#i-yonetim"/>' in PANO_HTML


def test_menude_sayi_rozeti_yok():
    """Kenar çubuğunda ve telefon sekme çubuğunda Olaylar ve Kameralar'ın yanında
    sayı yazmaz (sahibinin isteği); bekleyen iş sayfanın içinde söylenir."""
    menu = PANO_HTML[PANO_HTML.index('<nav class="menu"') : PANO_HTML.index("</nav>", PANO_HTML.index('<nav class="menu"'))]
    sekmeler = PANO_HTML[PANO_HTML.index('<nav class="sekme-cubugu"') : PANO_HTML.index("</nav>", PANO_HTML.index('<nav class="sekme-cubugu"'))]
    for blok in (menu, sekmeler):
        assert "sayac" not in blok
    assert "data-sayac" not in PANO_JS
    assert ".menu-ogesi .sayac" not in PANO_CSS and ".sekme .sayac" not in PANO_CSS
    # Olaylar'daki "Bekleyenler" çipinin sayacı yerinde
    assert 'id="bekleyen-sayisi" class="sayac uyari"' in PANO_HTML


def test_gun_boyu_sade():
    """Genel bakış sadeleştirmesi (5.12.2026): Gün boyu kartında grafiğin bilgisini
    tekrar eden zaman şeridi (cetvel) ve çubukları örten yüzen değer çipleri yok; bu
    saatin sayısı özette. Kahramanın alt satırı, Kıyas başlığındaki saat ve En çok
    ihlal'in Tür seçeneği (koyu kartın tekrarı) kalktı."""
    for iz in ("zaman-seridi", "zs-isaret", "deger-cipi", "kahraman-alt", "encok-segmenti"):
        assert iz not in PANO_HTML and iz not in PANO_JS and iz not in PANO_CSS, iz
    assert '" · bu saat " + sayiMetni(degerler[simdi])' in PANO_JS
    assert 'kiyasBasligi.append("Kıyas");' in PANO_JS


def test_genel_bakista_kamera_bandi_yok():
    """Kopan kamera Genel bakışta kutuda ve Kameralar kartında yazar; ayrıca turuncu
    bant çıkmaz. Bağlantı ve sistem sorunu bandı yerinde."""
    assert "kamera görüntü vermiyor" not in PANO_JS
    assert "Dikkat gereken bir sorun var" in PANO_JS
    assert "Program açık ama analiz çalışmıyor" in PANO_JS


def test_acilis_yukleyicisi():
    """Açılış yükleyicisi (04.12.2026): panonun "Pano açılıyor…" ekranında ve
    tanıtım / 404 sayfasında NextGen'in LED "Odak" işareti yanar. Siteye
    ulaşılamazsa panodaki işaret söner; hareket azaltılmışsa yanık durur.
    Tanıtımda betik yoksa yükleyici çizilmez, sekmede ikinci açılış kısadır."""
    assert 'class="odak-yukleyici" aria-hidden="true"' in PANO_HTML
    assert PANO_HTML.count('class="led led-') >= 70
    assert 'yuklemeDurumu(false);\n      tekEkranGoster("yukleniyor");' in PANO_JS
    assert '#yukleniyor[data-durum="ulasilamiyor"] .led' in PANO_CSS
    # Hareket azaltılmışsa LED'ler yanık durur: kural o @media bloğunun içinde
    hareketsiz = PANO_CSS.index(".odak-isaret .led { opacity: 1; }")
    blok = PANO_CSS.rindex("@media (prefers-reduced-motion: reduce) {", 0, hareketsiz)
    assert "\n}\n" not in PANO_CSS[blok:hareketsiz]
    for sayfa in ("index.html", "404.html"):
        metin = (PUBLIC / sayfa).read_text(encoding="utf-8")
        assert metin.count("data-loader") == 1, sayfa
        assert metin.index("data-loader") < metin.index('class="skip-link"'), sayfa
    js_var = (PUBLIC / "js-var.js").read_text(encoding="utf-8")
    assert 'classList.add("js")' in js_var and "acilis-tekrar" in js_var


def test_tanitim_panoya_baglanmaz():
    """Tanıtım ve 404 sayfası panoya giriş ya da örnek pano bağlantısı vermez
    (sahibinin isteği, 04.12.2026): /pano ve /demo yalnız adresi yazılarak açılır.
    Sitedeki pano görüntülerinde örnek panonun demo bandı da görünmez (çekimde gizlenir)."""
    import re

    for sayfa in ("index.html", "404.html"):
        metin = (PUBLIC / sayfa).read_text(encoding="utf-8")
        baglar = re.findall(r'href="([^"]*)"', metin)
        yasak = [b for b in baglar if re.match(r"(https?://[^/]+)?/(pano|demo)\b", b)]
        assert not yasak, (sayfa, yasak)
        gorunen = re.sub(r"<[^>]+>", " ", metin)
        for ifade in ("Panoya giriş", "Örnek pano", "örnek pano"):
            assert ifade not in gorunen, (sayfa, ifade)
    cekim = (PUBLIC.parent / "site" / "scripts" / "ekranlar.mjs").read_text(encoding="utf-8")
    assert ".demo-bandi" in cekim

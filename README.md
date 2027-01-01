# krizky-map

Plugin pro [krizky](https://github.com/msgre/krizky) — mapy nad Leaflet.

Tři použití:
- **`map_detail(record)`** — malá mapa s jedním pinem (detail místa).
- **`map_list(records=filtered)`** — obdélníková mapa nad výpisem míst (kategorie, štítek, období).
- **`map_full(records=filtered)`** — celostránková mapa se side panelem (samostatná stránka).

Kompatibilní s `krizky-filters` — když je filter aktivní, mapa automaticky reaguje na `krizky-filters:update` a překreslí piny.

## Instalace

```bash
pip install krizky-map
```

Plugin je opt-in per stránku přes klíč `map:` v `pages.<X>`.

**Leaflet a markercluster** plugin nedodává (150 kB třetí strany knihovny s vlastní verzí a licencí). Uživatel si je stáhne do `assets/leaflet/` a v configu odkáže. Odkazy: [Leaflet](https://leafletjs.com/download.html), [Leaflet.markercluster](https://github.com/Leaflet/Leaflet.markercluster/releases).

## Konfigurace

Do `config.yaml`:

```yaml
site:
  map:
    # OSM tile provider — osm | osm-hot | cartodb-positron | cartodb-voyager | custom
    tile:
      provider: osm
      # nebo custom:
      # url: https://tiles.example.com/{z}/{x}/{y}.png
      # attribution: '&copy; <a href="…">…</a>'
      # subdomains: [a, b, c]           # když je v url {s}, výchozí jsou a, b, c
      max_zoom: 19

    # Vzhled markeru
    markers:
      shape: drop                        # drop (kapka) | circle
      color: '#850000'
      size: 32
      # Když nastaveno, plugin dohledá <use href="#{icon_prefix}{value}"> pro každý pin.
      # Bez category_field všechny piny mají fallback ikonu (nebo žádnou).
      category_field: kategorie_slug
      icon_prefix: i-kategorie-
      # Jména sloupců, pokud se jmenují jinak než v závorce:
      # lat_field: lat               # (latitude)
      # lng_field: lon               # (longitude)
      # name_field: title            # (nazev nebo name), nadpis v popupu a panelu
      # location_field: town         # (umisteni nebo location), umístění v panelu
      fallback_icon: i-mark

    # Cluster (jen v list a full módu)
    cluster:
      max_radius: 50
      disable_at_zoom: 14

    # Obsah popup bubliny
    popup:
      # Sloupec, který se v popupu zobrazí pod nadpisem (např. umístění místa).
      # None (default) = jen nadpis. Plugin auto-přidá tento sloupec do geojson
      # properties, i když ho neuvedeš v `map.fields`.
      subtitle_field: umisteni

    # Side panel v map_full (foto po kliknutí na marker).
    # Thumbnail URL se skládá jako `sources.photos.base_url + paddedRow + _size.format`
    # — stejná konvence jako `data-field-photo` v krizky-filters + _karta_filter.html.
    # Focal point (object-position) se aplikuje pokud je krizky-photos aktivní.
    panel:
      thumbnail_field: id_radku      # sloupec s číslem řádku (rowId)
      thumbnail_size: thumb          # varianta z sources.photos.sizes (default "thumb")
      thumbnail_format: jpg          # default "jpg"
      thumbnail_pad: 3               # zero-pad width (default 3)

    # Volitelná maska (tmavá výplň mimo polygon)
    mask:
      polygon: ./data/valassko.geojson   # relativní ke config.yaml
      fill_color: '#000000'
      fill_opacity: 0.3
      blur: 2

    # Volitelné doplňkové overlay layers
    overlays:
      - source: ./data/osm-kostely.geojson
        style:
          type: circle
          radius: 6
          color: '#5a5a5a'
          fillColor: '#a0a0a0'
          fillOpacity: 0.5

    # Fallback pozice (0 records / neplatný bbox)
    default_center: [49.4, 17.95]
    default_zoom: 9

    # Volitelné: po každém `krizky-filters:update` (i initial URL filter)
    # mapa se přizoomuje na box viditelných markerů. Bez filter změn
    # zůstává view stabilní. 0 viditelných markerů = view se nemění.
    fit_on_filter: false

    # Volitelné: zoom kolečkem myši podle druhu mapy. false = kolečko scrolluje
    # stránku a mapa ho nezachytí, zoom jen tlačítky nebo dvojklikem.
    # Vynechaný druh má hodnotu z tohoto příkladu (výchozí nastavení).
    # Jedna hodnota (`scroll_wheel_zoom: false`) platí pro list i full, detail je vypnutý.
    scroll_wheel_zoom:
      detail: false
      list: true
      full: true

    # Volitelné: na dotykových obrazovkách překryje map_list a map_detail vrstva
    # „Klepněte pro ovládání mapy“ (default false). Do klepnutí jde přes mapu
    # rolovat stránku, bez vrstvy gesto zachytí mapa.
    touch_shield: false

    # Volitelné: map_full přiblíží místo z adresy a otevře ho v panelu (default false).
    # Tvar: /mapa.html?id=<slug>&zoom=15. Bez zoom se použije 16, neznámé id se ignoruje.
    focus_from_url: false

    # Padding v pixelech pro fitBounds — CSS shorthand: [top, right, bottom, left].
    # Asymetrické hodnoty posouvají obsah v mapě (např. [30, 30, 120, 30] posune
    # obsah nahoru, hodí se když má viewport dole nějaké UI). Default symetrický.
    # Per-widget override je možný přes parametr makra:
    #     {{ map_full(filtered, fit_padding=[30, 30, 120, 30]) }}
    fit_padding: [30, 30, 30, 30]

    # Cesty k lokálním asstům (uživatel stáhne Leaflet do svého assets/)
    leaflet:
      js: /assets/leaflet/leaflet.js
      css: /assets/leaflet/leaflet.css
    markercluster:
      js: /assets/leaflet/leaflet.markercluster.js
      css: /assets/leaflet/MarkerCluster.css
```

Per-page opt-in:

```yaml
pages:
  detail:
    detail: true
    template: detail.html
    map: true                            # opt-in — vloží CSS/JS mapy do stránky a vygeneruje GeoJSON

  vsechna_mista:
    template: vsechna_mista.html
    map:
      # Fields, které skončí v geojson properties (default: [slug, nazev, umisteni, name, location]).
      # Sloupce nastavené v site.map.markers, popup a panel se přidají samy.
      # Popup v map_list používá nazev a category. Panel v map_full navíc thumbnail_url.
      fields: [nazev, umisteni, thumbnail_url]

  mapa:
    template: mapa.html
    map: true
```

## Nutné úpravy šablon

Standardní `head_injections` a `body_end_injections` (už jsou v projektu díky ostatním pluginům):

```html
<head>
  ...
  {{ head_injections | safe }}
</head>
<body>
  ...
  {{ body_end_injections | safe }}
</body>
```

### Detail stránka

```jinja2
{% from "_map.html" import map_detail %}

{% if record.latitude and record.longitude %}
<section class="detail-map">
  <h2>Mapa</h2>
  {{ map_detail(record) }}
</section>
{% endif %}
```

### Kategorie / tematický výpis

```jinja2
{% from "_map.html" import map_list %}
{{ map_list(filtered) }}
```

Když je stránka pod plugin `krizky-filters`, mapa se automaticky napojí na jeho `krizky-filters:update` event a překreslí piny při každé změně filtru. View (pozice + zoom) se nemění.

### Samostatná mapa

```jinja2
{% from "_map.html" import map_full %}
{{ map_full(filtered) }}
```

## Chování mapy

- **Adresu geojsonu** si `map.js` odvodí z adresy stránky: `/kategorie-socha.html` → `/maps/kategorie-socha.geojson`, `/typ/hotel/` → `/maps/typ/hotel/index.geojson`. Na dalších stránkách výpisu (`/kategorie-socha-3.html`) zkusí nejdřív přesný název, protože slug může číslem končit, a po chybě 404 název bez čísla. Dotazu navíc se vyhnete, když makru předáte adresu přes `src=`.
- **Bounding box** se počítá SSR z aktuálních records a předává v `data-map-bounds` — mapa se hned inicializuje na správný view (žádné "skoky" po fetchi geojson).
- **1 record**: `setView(lat, lng, 14)`. **0 records**: `default_center + default_zoom`.
- **`map_detail` se načte až při dorolování** (200 px předem), i s Leafletem a dlaždicemi. Stránka s `detail: true` proto nemá v HTML `<script>` s Leafletem, jeho adresu dostane `map.js` v `data-leaflet-js`. Vlastní skript na detailu nemůže počítat s tím, že `L` už existuje. Prohlížeč bez `IntersectionObserver` načte mapu hned. Tisk načtení spustí taky. Když dlaždice nedorazí včas (Chrome čeká asi 2 s), mapa se nevytiskne.
- **Autoři mapových podkladů** jsou v rohu mapy s odkazem na licenci ([OpenStreetMap](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines), [CARTO](https://carto.com/attributions)). Vlastní `tile.attribution` musí odkaz obsahovat taky.
- **Cluster ikony** jsou barevně sladěny s `markers.color`, 3 velikosti podle počtu (`<10`, `<50`, `>=50`).
- **Popup** v `map_detail` = název + kategorie. V `map_list` navíc odkaz „Otevřít detail".
- **Odkaz na detail** vede na adresu ze stránky s `detail: true` (`path` smí používat jen `record`). Když se liší od `/<slug>.html`, je v geojsonu jako vlastnost `_url`.
- **Side panel** v `map_full` = thumbnail + název + kategorie + odkaz. Na mobilu se panel scrolluje do view.
- **Odkaz na místo v mapě** (jen `map_full`, `focus_from_url: true`): `<a href="{{ page_urls.mapa }}?id={{ record.slug }}&zoom=15">Zobrazit na velké mapě</a>`.
- **Locate button** (jen `map_full`) = `navigator.geolocation` s markerem přesnosti.
- **Filter integration**: mapa poslouchá `krizky-filters:update`, filtruje své features podle `slug`. Nezávislé — funguje i bez filter pluginu. Stav, který filtry zveřejnily dřív, než se mapa spustila, si přečte z `window.krizkyFilters.lastUpdate`.
- **Sloupec `slug`** je pro propojení nutný. Bez něj mapa na filtry nereaguje a `?id=` žádné místo nenajde, mapa i popup jinak fungují. `slug` musí být i ve `filters.fields` stránky.

## Výstupní assety

Adresář `output/krizky-map/` (`map.js`, `map.css`, maska a overlaye) je ve výstupu vždy, i když žádná stránka mapu nepoužívá. Při každém buildu se vytvoří znovu (hook `copy_plugin_assets` z core 0.2), takže v něm nezůstanou staré soubory, například overlay odebraný z configu. CSS a JS se do HTML vkládají jen na stránkách s `map:`.

## Bez JavaScriptu

Ve všech třech makrech se místo mapy zobrazí `<noscript>` s hláškou. Detail stránka může volání `map_detail()` obalit `{% if record.latitude and record.longitude %}` — sekce se nevygeneruje pro záznamy bez GPS.

## Licence

MIT

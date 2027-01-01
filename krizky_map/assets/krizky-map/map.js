/* krizky-map — Leaflet init for [data-map-mode] elements.
 *
 * Modes:
 *   detail — single pin, popup with name (+ category), no cluster.
 *   list   — fetch geojson, cluster, popup with name + category + detail link.
 *   full   — fetch geojson, cluster, side panel, optional locate button.
 *
 * The detail map starts when the visitor scrolls near it. On detail pages the plugin
 * leaves out the Leaflet <script> and passes its address in data-leaflet-js instead.
 *
 * Bez cross-plugin závislosti — filter integration je opt-in (událost
 * `krizky-filters:update` a poslední stav ve `window.krizkyFilters`); pokud
 * filter není přítomen, mapa zobrazí vše.
 */
/* global L */
(function () {
  'use strict';

  // Functions without DOM access, exposed for unit tests (tests/js).
  globalThis.krizkyMapPure = {
    srcCandidates,
    fetchFirst,
    focusFromQuery,
    placeFromProps,
    watchFilters,
    whenNear,
  };

  const { leafletJs, markerclusterJs } =
    (document.currentScript && document.currentScript.dataset) || {};
  const loadedScripts = Object.create(null);

  document.querySelectorAll('[data-map-mode]').forEach((el) => {
    if (el.dataset.mapMode === 'detail') {
      whenNear(el, () => start(el, [leafletJs]));
    } else {
      start(el, [leafletJs, markerclusterJs]);
    }
  });

  // Init the map, after loading the libraries the page doesn't have yet.
  function start(el, scripts) {
    if (typeof L !== 'undefined' || !leafletJs) {
      init(el);
      return;
    }
    scripts
      .filter(Boolean)
      .reduce((done, src) => done.then(() => loadScript(src)), Promise.resolve())
      .catch((e) => console.error(`krizky-map: ${e.message}`))
      .then(() => init(el));
  }

  function loadScript(src) {
    loadedScripts[src] ||= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = () => reject(new Error(`failed to load ${src}`));
      document.head.appendChild(script);
    });
    return loadedScripts[src];
  }

  // Call `run` once, when `el` gets near the viewport or the page is being printed.
  function whenNear(el, run) {
    if (!globalThis.IntersectionObserver) {
      run();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          finish();
        }
      },
      { rootMargin: '200px' }
    );
    function finish() {
      observer.disconnect();
      globalThis.removeEventListener('beforeprint', finish);
      run();
    }
    globalThis.addEventListener('beforeprint', finish);
    observer.observe(el);
  }

  function init(el) {
    if (typeof L === 'undefined') {
      console.error(
        'krizky-map: Leaflet not loaded. Check that site.map.leaflet.js in config is correct and the file exists.'
      );
      return;
    }
    const mode = el.dataset.mapMode;
    const cfg = safeJson(el.dataset.mapConfig) || {};
    if (!cfg.tile || !cfg.tile.url) {
      console.error(
        'krizky-map: no tile URL in map_config. Check site.map.tile.provider or set custom tile.url in config.'
      );
    }
    if (mode === 'detail') {
      initDetail(el, cfg);
    } else if (mode === 'list' || mode === 'full') {
      initListOrFull(el, cfg, mode);
    }
  }

  function safeJson(s) {
    try {
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  }
  function safeBounds(s) {
    const b = safeJson(s);
    return b && b.length === 2 && b[0].length === 2 && b[1].length === 2 ? b : null;
  }
  // Geojson URLs to try for a page path, in order:
  //   /kategorie-socha.html   → /maps/kategorie-socha.geojson
  //   /kategorie-socha-3.html → the same name first, then without the page number.
  //   /typ/hotel/2/           → /maps/typ/hotel/2/index.geojson, then /maps/typ/hotel/index.geojson
  // The exact name goes first because a slug may end with a number (stitek-rok-1950).
  function srcCandidates(pathname) {
    const page = '(?:[2-9]|[1-9]\\d+)';
    const stem = pathname.replace(/\/$/, '/index').replace(/\.html?$/i, '');
    const base = stem
      .replace(new RegExp(`/${page}/index$`), '/index')
      .replace(new RegExp(`([^/])-${page}$`), '$1');
    const stems = base === stem ? [stem] : [stem, base];
    return stems.map((s) => `/maps${s}.geojson`);
  }

  // Place to open from the page query: `?id=<slug>&zoom=15` → { slug, zoom }.
  function focusFromQuery(search) {
    const params = new URLSearchParams(search);
    const slug = params.get('id');
    if (!slug) {
      return null;
    }
    return { slug, zoom: parseInt(params.get('zoom'), 10) || 16 };
  }

  // Texts and the detail link of a place, from geojson properties. Column names come
  // from site.map.markers; `_url` is set only when it differs from /<slug>.html.
  function placeFromProps(props, cfg) {
    const { name_field: nameField, location_field: locationField } = cfg.markers || {};
    const subtitleField = cfg.popup && cfg.popup.subtitle_field;
    return {
      name: (nameField ? props[nameField] : props.name || props.nazev) || '',
      location: (locationField ? props[locationField] : props.location || props.umisteni) || '',
      subtitle: props.subtitle || (subtitleField ? props[subtitleField] : '') || '',
      url: props._url || (props.slug ? `/${props.slug}.html` : ''),
    };
  }

  // Call `onUpdate` with every state of krizky-filters, including the one published
  // before this script started. Older versions of krizky-filters send only the event.
  function watchFilters(onUpdate) {
    document.addEventListener('krizky-filters:update', (e) => onUpdate(e.detail || {}));
    const { lastUpdate } = globalThis.krizkyFilters || {};
    if (lastUpdate) {
      onUpdate(lastUpdate);
    }
  }

  // Load JSON from the first URL that has it; rejects with the last error.
  function fetchFirst(urls) {
    return fetch(urls[0])
      .then((r) => {
        if (!r.ok) {
          throw new Error(`HTTP ${r.status}`);
        }
        return r.json();
      })
      .catch((e) => {
        if (urls.length > 1) {
          return fetchFirst(urls.slice(1));
        }
        throw e;
      });
  }

  // ------------------------------------------------------------------
  // Detail: single pin, no cluster
  // ------------------------------------------------------------------
  function initDetail(el, cfg) {
    const lat = parseFloat(el.dataset.mapLat);
    const lng = parseFloat(el.dataset.mapLng);
    if (!isFinite(lat) || !isFinite(lng)) {
      return;
    }

    const zoom = parseInt(el.dataset.mapZoom, 10) || 15;
    const name = el.dataset.mapName || '';
    // `category` = slug (for icon lookup); `subtitle` = text under title in popup.
    const category = el.dataset.mapCategory || '';
    const subtitle = el.dataset.mapSubtitle || '';

    const map = L.map(el, {
      scrollWheelZoom: wheelZoom(cfg, 'detail'),
      fadeAnimation: false, // a page being printed would catch the tiles still transparent
    }).setView([lat, lng], zoom);
    const tiles = addTile(map, cfg);
    if (tiles) {
      tiles.once('load', () => el.classList.add('k-map-loaded')); // for printing, see map.css
    }
    addMask(map, cfg);
    addOverlays(map, cfg);

    const marker = L.marker([lat, lng], { icon: buildIcon(cfg.markers, category) }).addTo(map);
    marker.bindPopup(popupHtml({ name, subtitle }));
    addTouchShield(map, cfg);
  }

  // `scroll_wheel_zoom` has a value for every mode: {detail, list, full}.
  function wheelZoom(cfg, mode) {
    return Boolean(cfg.scroll_wheel_zoom && cfg.scroll_wheel_zoom[mode]);
  }

  // On touch screens a map inside a page swallows the scroll gesture. The shield
  // lets the page scroll and hands control to the map on tap (opt-in).
  function addTouchShield(map, cfg) {
    if (!cfg.touch_shield || !window.matchMedia('(pointer:coarse)').matches) {
      return;
    }
    // Leaflet sets `touch-action: none` for active handlers, that would block
    // scrolling even over the shield.
    const handlers = [map.dragging, map.touchZoom].filter(Boolean);
    handlers.forEach((h) => h.disable());

    const shield = document.createElement('button');
    shield.type = 'button';
    shield.className = 'k-map-shield';
    shield.innerHTML = '<span class="k-map-shield-hint">Klepněte pro ovládání mapy</span>';
    shield.addEventListener('click', (e) => {
      e.stopPropagation();
      shield.remove();
      handlers.forEach((h) => h.enable());
    });
    map.getContainer().appendChild(shield);
  }

  // ------------------------------------------------------------------
  // List / Full: geojson fetch, cluster, popup or panel
  // ------------------------------------------------------------------
  function initListOrFull(el, cfg, mode) {
    // Derive geojson URL from current pathname when template didn't set it —
    // works reliably for dynamic paths (e.g. /{{ category.slug }}.html) where
    // the SSR helper can't render the final stem.
    const srcs = el.dataset.mapSrc ? [el.dataset.mapSrc] : srcCandidates(window.location.pathname);
    if (!srcs.length) {
      console.warn('krizky-map: could not resolve geojson URL');
      return;
    }

    const wantCluster = el.dataset.mapCluster !== '0' && typeof L.markerClusterGroup === 'function';
    const initialBounds = safeBounds(el.dataset.mapBounds);

    // Per-instance fit_padding override (data-map-fit-padding from macro param).
    // Shallow-merge onto cfg so downstream fitOpts() sees the effective value.
    const padOverride = safeJson(el.dataset.mapFitPadding);
    if (padOverride && padOverride.length === 4) {
      cfg = Object.assign({}, cfg, { fit_padding: padOverride });
    }

    const map = L.map(el, { scrollWheelZoom: wheelZoom(cfg, mode) });
    if (initialBounds) {
      map.fitBounds(initialBounds, fitOpts(cfg, 12));
    } else {
      map.setView(cfg.default_center || [49.4, 17.95], cfg.default_zoom || 9);
    }

    addTile(map, cfg);
    addMask(map, cfg);
    addOverlays(map, cfg);

    const layerGroup = wantCluster ? L.markerClusterGroup(clusterOpts(cfg)) : L.layerGroup();
    map.addLayer(layerGroup);

    if (mode === 'list') {
      addTouchShield(map, cfg);
    }

    // Full-mode side panel (optional).
    const panelHooks = mode === 'full' ? findPanelHooks(el) : null;
    if (panelHooks && panelHooks.locateBtn) {
      hookLocateBtn(map, panelHooks.locateBtn);
    }

    // Active marker highlight — one marker at a time is "active" (popup open
    // in list mode, or last clicked in full mode). CSS class `k-marker-active`
    // lets projects style the highlight (default: subtle scale + higher z-index).
    let activeMarker = null;
    function setActive(m) {
      if (activeMarker === m) {
        return;
      }
      clearActive();
      activeMarker = m;
      highlight(m);
    }
    function highlight(m) {
      const elm = m.getElement && m.getElement();
      if (elm) {
        elm.classList.add('k-marker-active');
      }
    }
    function clearActive() {
      if (!activeMarker) {
        return;
      }
      const elm = activeMarker.getElement && activeMarker.getElement();
      if (elm) {
        elm.classList.remove('k-marker-active');
      }
      activeMarker = null;
    }

    // Filter integration: the first state (initial URL) may come before our geojson.
    // We keep the last one until markers exist, then apply it.
    // No prototype: a slug from the URL may be `constructor` or `__proto__`.
    const slugToMarker = Object.create(null);
    const slugToProps = Object.create(null);
    const allSlugs = [];
    let markersReady = false;
    let pendingUpdate = null;

    function applyUpdate(update) {
      const recs = update.filteredRecords || [];
      const visible = Object.create(null);
      recs.forEach((r) => {
        if (r && r.slug) {
          visible[r.slug] = 1;
        }
      });
      applyFilter(layerGroup, slugToMarker, allSlugs, visible);
      if (panelHooks && panelHooks.count) {
        panelHooks.count.textContent = String(recs.length);
      }
      // Optional: re-fit the map on filter update (skip when 0 visible markers).
      if (cfg.fit_on_filter) {
        fitVisible(map, slugToMarker, visible, cfg);
      }
    }

    // Zoom to one place and open it in the panel, as if its marker was clicked.
    function focusMarker(focus) {
      const m = slugToMarker[focus.slug];
      const show = () => {
        setActive(m);
        fillPanel(panelHooks, slugToProps[focus.slug], cfg);
      };
      map.setView(m.getLatLng(), Math.min(focus.zoom, map.getMaxZoom()), { animate: false });
      if (wantCluster) {
        layerGroup.zoomToShowLayer(m, show); // the marker may still be inside a cluster
      } else {
        show();
      }
    }

    watchFilters((update) => {
      if (markersReady) {
        applyUpdate(update);
      } else {
        pendingUpdate = update;
      } // Only the latest one matters — filter re-computes on every change.
    });

    fetchFirst(srcs)
      .then((fc) => {
        (fc.features || []).forEach((f) => {
          const props = f.properties || {};
          const coords = f.geometry && f.geometry.coordinates;
          if (!coords || coords.length < 2) {
            return;
          }
          const lat = coords[1],
            lng = coords[0];
          const slug = props.slug;
          const m = L.marker([lat, lng], {
            icon: buildIcon(cfg.markers, props[cfg.markers.category_field]),
          });
          // A marker that left the view or joined a cluster comes back with a new element.
          m.on('add', () => {
            if (activeMarker === m) {
              highlight(m);
            }
          });
          if (panelHooks) {
            // Full mode: side panel replaces popup.
            m.on('click', () => {
              setActive(m);
              fillPanel(panelHooks, props, cfg);
            });
          } else {
            // List mode: bind popup once at construction time so Leaflet handles
            // toggle (open/close on click) itself — binding inside a click handler
            // would fight the built-in toggle and only work on first click.
            m.bindPopup(popupHtml(placeFromProps(props, cfg)));
            m.on('popupopen', () => {
              setActive(m);
            });
            m.on('popupclose', () => {
              if (activeMarker === m) {
                clearActive();
              }
            });
          }
          layerGroup.addLayer(m);
          if (slug) {
            slugToMarker[slug] = m;
            slugToProps[slug] = props;
            allSlugs.push(slug);
          }
        });
        // SSR count in the template uses `records|length`, which is the
        // paginated subset. Geojson always holds every record for the page,
        // so it's the authoritative count. Filter events overwrite this later.
        if (panelHooks && panelHooks.count) {
          panelHooks.count.textContent = String((fc.features || []).length);
        }
        // Re-fit the view to the geojson's bbox. SSR bounds (data-map-bounds)
        // reflect only `filtered` in the template, which may be paginated;
        // geojson always contains every record for the page.
        if (fc.bbox && fc.bbox.length === 4) {
          const b = fc.bbox;
          map.fitBounds(
            [
              [b[1], b[0]],
              [b[3], b[2]],
            ],
            fitOpts(cfg, 12)
          );
        }
        markersReady = true;
        if (pendingUpdate) {
          applyUpdate(pendingUpdate);
          pendingUpdate = null;
        }
        const focus =
          panelHooks && cfg.focus_from_url ? focusFromQuery(window.location.search) : null;
        if (focus && slugToMarker[focus.slug]) {
          focusMarker(focus);
        }
      })
      .catch((e) => {
        console.error(`krizky-map: failed to load ${srcs.join(', ')}`, e);
      });
  }

  // ------------------------------------------------------------------
  // Marker + cluster styling
  // ------------------------------------------------------------------
  function buildIcon(markers, category) {
    markers = markers || {};
    const shape = markers.shape === 'circle' ? 'circle' : 'drop';
    const size = markers.size || 32;
    const color = markers.color || '#850000';
    let iconId = null;
    if (markers.icon_prefix && category) {
      iconId = markers.icon_prefix + category;
    } else if (markers.fallback_icon) {
      iconId = markers.fallback_icon;
    }

    const inner = iconId
      ? `<svg class="k-marker-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="#${escAttr(iconId)}"/></svg>`
      : '';
    const html = `<span class="k-marker-body"></span>${inner}`;
    const anchor = shape === 'drop' ? [size / 2, size] : [size / 2, size / 2];
    let style = `--marker-color:${escAttr(color)};width:${size}px;height:${size}px`;
    if (markers.active_color) {
      style += `;--marker-active-color:${escAttr(markers.active_color)}`;
    }
    return L.divIcon({
      className: `k-marker k-marker-${shape}`,
      html: `<div class="k-marker-wrap" style="${style}">${html}</div>`,
      iconSize: [size, size],
      iconAnchor: anchor,
      popupAnchor: [0, -size],
    });
  }

  function clusterOpts(cfg) {
    const c = cfg.cluster || {};
    return {
      showCoverageOnHover: false,
      maxClusterRadius: c.max_radius || 50,
      disableClusteringAtZoom: c.disable_at_zoom || 14,
      spiderfyOnMaxZoom: true,
      iconCreateFunction(cluster) {
        const n = cluster.getChildCount();
        const size = n >= 50 ? 48 : n >= 10 ? 40 : 32;
        const cls = n >= 50 ? 'l' : n >= 10 ? 'm' : 's';
        return L.divIcon({
          html: `<span>${n}</span>`,
          className: `k-cluster k-cluster-${cls}`,
          iconSize: [size, size],
        });
      },
    };
  }

  // ------------------------------------------------------------------
  // Popup
  // ------------------------------------------------------------------
  function popupHtml({ name, subtitle, url }) {
    let out = '<div class="k-popup">';
    out += `<div class="k-popup-name">${escHtml(name)}</div>`;
    if (subtitle) {
      out += `<div class="k-popup-subtitle">${escHtml(subtitle)}</div>`;
    }
    if (url) {
      out += `<a class="k-popup-link" href="${escAttr(url)}">Otevřít detail</a>`;
    }
    out += '</div>';
    return out;
  }

  // ------------------------------------------------------------------
  // Side panel (full mode)
  // ------------------------------------------------------------------
  function findPanelHooks(mapEl) {
    const wrap = mapEl.closest('.krizky-map-full-wrap');
    if (!wrap) {
      return null;
    }
    return {
      panel: wrap.querySelector('[data-map-panel]'),
      detail: wrap.querySelector('[data-map-detail]'),
      hint: wrap.querySelector('[data-map-hint]'),
      count: wrap.querySelector('[data-map-count]'),
      locateBtn: wrap.querySelector('[data-map-locate]'),
    };
  }

  function fillPanel(hooks, props, cfg) {
    if (!hooks.detail) {
      return;
    }
    const place = placeFromProps(props, cfg);
    const labelField = cfg.markers.category_label_field || cfg.markers.category_field;
    const cat = props.category || (labelField ? props[labelField] : null);
    const thumb = buildThumb(props, cfg);
    let html = '';
    if (thumb) {
      const focalStyle = thumb.focal ? ` style="object-position:${escAttr(thumb.focal)}"` : '';
      html += `<div class="k-panel-thumb"><img src="${escAttr(thumb.src)}" alt=""${focalStyle}></div>`;
    }
    if (place.location) {
      html += `<div class="k-panel-loc mono">${escHtml(place.location)}</div>`;
    }
    html += `<h3 class="k-panel-name">${escHtml(place.name)}</h3>`;
    if (cat) {
      html += `<p class="k-panel-cat muted">${escHtml(cat)}</p>`;
    }
    if (place.url) {
      html += `<a class="k-panel-link" href="${escAttr(place.url)}">Otevřít detail</a>`;
    }
    hooks.detail.innerHTML = html;
    hooks.detail.hidden = false;
    if (hooks.hint) {
      hooks.hint.hidden = true;
    }
    if (window.matchMedia('(pointer:coarse)').matches && hooks.panel) {
      hooks.panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // Compose a thumbnail URL from krizky-photos base_url + row number.
  // Uses the same conventions as _karta_filter.html in krizky-filters:
  // `{baseUrl}/{paddedRow}_{size}.{format}`. Adds focal_point when available.
  function buildThumb(props, cfg) {
    const panel = cfg.panel || {};
    const field = panel.thumbnail_field;
    const baseUrl = cfg.photos_base_url;
    if (!field || !baseUrl) {
      return null;
    }
    const rowId = props[field];
    if (rowId === null || rowId === undefined || rowId === '') {
      return null;
    }
    const pad = panel.thumbnail_pad || 3;
    const size = panel.thumbnail_size || 'thumb';
    const fmt = panel.thumbnail_format || 'jpg';
    const padded = String(rowId).padStart(pad, '0');
    const src = `${baseUrl}/${padded}_${size}.${fmt}`;
    let focal = null;
    if (window.krizkyPhotos && window.krizkyPhotos.focalPoints) {
      focal = window.krizkyPhotos.focalPoints[padded] || null;
    }
    return { src, focal };
  }

  function hookLocateBtn(map, btn) {
    let userMarker = null,
      userCircle = null;
    btn.addEventListener('click', () => {
      if (!navigator.geolocation) {
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude,
            lng = pos.coords.longitude;
          if (userMarker) {
            map.removeLayer(userMarker);
          }
          if (userCircle) {
            map.removeLayer(userCircle);
          }
          userCircle = L.circle([lat, lng], {
            radius: pos.coords.accuracy,
            color: '#4CAF50',
            fillColor: '#4CAF50',
            fillOpacity: 0.1,
            weight: 1,
          }).addTo(map);
          userMarker = L.circleMarker([lat, lng], {
            radius: 8,
            color: '#4CAF50',
            fillColor: '#4CAF50',
            fillOpacity: 0.9,
            weight: 2,
          })
            .addTo(map)
            .bindPopup('Vaše poloha')
            .openPopup();
          map.setView([lat, lng], 13);
        },
        () => {
          /* denied / unavailable */
        }
      );
    });
  }

  // ------------------------------------------------------------------
  // Filter apply
  // ------------------------------------------------------------------
  function applyFilter(layer, slugToMarker, allSlugs, visible) {
    const added = [];
    const removed = [];
    allSlugs.forEach((s) => {
      const m = slugToMarker[s];
      if (!m) {
        return;
      }
      const shouldShow = visible[s];
      const has = layer.hasLayer(m);
      if (shouldShow && !has) {
        added.push(m);
      } else if (!shouldShow && has) {
        removed.push(m);
      }
    });
    if (layer.addLayers) {
      // markercluster: adding one by one leaves a stray marker next to its cluster.
      layer.removeLayers(removed);
      layer.addLayers(added);
    } else {
      removed.forEach((m) => layer.removeLayer(m));
      added.forEach((m) => layer.addLayer(m));
    }
  }

  function fitVisible(map, slugToMarker, visible, cfg) {
    const latlngs = [];
    Object.keys(visible).forEach((s) => {
      const m = slugToMarker[s];
      if (m && m.getLatLng) {
        latlngs.push(m.getLatLng());
      }
    });
    if (!latlngs.length) {
      return;
    } // (a) — 0 markers = leave view alone.
    map.fitBounds(L.latLngBounds(latlngs), fitOpts(cfg, 15));
  }

  // Translate config fit_padding (CSS-order: [top, right, bottom, left])
  // to Leaflet's paddingTopLeft / paddingBottomRight (each in [x, y] order).
  function fitOpts(cfg, maxZoom) {
    const p = cfg.fit_padding || [30, 30, 30, 30];
    return {
      paddingTopLeft: [p[3], p[0]], // [left, top]
      paddingBottomRight: [p[1], p[2]], // [right, bottom]
      maxZoom,
    };
  }

  // ------------------------------------------------------------------
  // Tile / mask / overlays
  // ------------------------------------------------------------------
  function addTile(map, cfg) {
    const t = cfg.tile || {};
    if (!t.url) {
      return null;
    }
    return L.tileLayer(t.url, {
      attribution: t.attribution || '',
      subdomains: t.subdomains && t.subdomains.length ? t.subdomains : 'abc',
      maxZoom: t.max_zoom || 19,
    }).addTo(map);
  }

  function addMask(map, cfg) {
    const m = cfg.mask;
    if (!m || !m.url) {
      return;
    }
    fetch(m.url)
      .then((r) => {
        return r.json();
      })
      .then((data) => {
        const geom = data.geometry || data;
        if (!geom || geom.type !== 'Polygon') {
          return;
        }
        const coords = geom.coordinates[0];
        const worldBounds = [
          [90, -180],
          [90, 180],
          [-90, 180],
          [-90, -180],
          [90, -180],
        ];
        const hole = coords
          .map((c) => {
            return [c[1], c[0]];
          })
          .reverse();
        L.polygon([worldBounds, hole], {
          color: 'transparent',
          fillColor: m.fill_color || '#000000',
          fillOpacity: m.fill_opacity || 0.3,
          interactive: false,
          className: m.blur ? `k-mask-blur k-mask-blur-${m.blur}` : '',
        }).addTo(map);
      })
      .catch(() => {
        /* ignore */
      });
  }

  function addOverlays(map, cfg) {
    (cfg.overlays || []).forEach((ov) => {
      if (!ov.url) {
        return;
      }
      const style = ov.style || {};
      fetch(ov.url)
        .then((r) => {
          return r.json();
        })
        .then((data) => {
          L.geoJSON(data, {
            pointToLayer(f, ll) {
              if (style.type === 'circle') {
                return L.circleMarker(ll, style);
              }
              return L.marker(ll);
            },
            style() {
              return style;
            },
          }).addTo(map);
        })
        .catch(() => {
          /* ignore */
        });
    });
  }

  // ------------------------------------------------------------------
  // Utils
  // ------------------------------------------------------------------
  function escHtml(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
  function escAttr(s) {
    return String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
})();

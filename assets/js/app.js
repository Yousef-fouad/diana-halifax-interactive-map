// Diana Conference — interactive Halifax map application logic.
// Vanilla JS, no build step. Depends on Leaflet (CDN), i18n.js and
// vendor-qrcode.js being loaded first.

const FILTER_GROUPS = {
  campus: { categories: ["campus", "campus_highlight"], i18n: "cat_campus" },
  hotel: { categories: ["hotel"], i18n: "cat_hotel" },
  museum: { categories: ["museum"], i18n: "cat_museum" },
  brewery: { categories: ["brewery"], i18n: "cat_brewery" },
  waterfront: { categories: ["dining", "ship"], i18n: "cat_waterfront" },
};

const CATEGORY_TO_GROUP = {};
Object.entries(FILTER_GROUPS).forEach(([group, def]) => {
  def.categories.forEach((cat) => { CATEGORY_TO_GROUP[cat] = group; });
});

const MAP_CENTER = [44.642, -63.578];
const MAP_BOUNDS = L.latLngBounds([44.625, -63.605], [44.655, -63.558]);

const App = {
  map: null,
  locations: [],
  locationsById: {},
  routes: [],
  routeIndex: {},
  walkSpeed: 80,
  markers: {},
  activeFilters: new Set(Object.keys(FILTER_GROUPS)),
  favoritesOnly: false,
  favorites: new Set(JSON.parse(localStorage.getItem("diana_favorites") || "[]")),
  plannerLayer: null,
  heroRouteLayer: null,
  userMarker: null,
  activeCardId: null,

  async init() {
    document.documentElement.lang = I18nState.lang;
    this.applyStaticTranslations();
    this.wireLangToggle();

    const [locData, routeData] = await Promise.all([
      fetch("assets/data/locations.json").then((r) => r.json()),
      fetch("assets/data/routes.json").then((r) => r.json()),
    ]);
    this.locations = locData.locations;
    this.locations.forEach((loc) => { this.locationsById[loc.id] = loc; });
    this.routes = routeData.routes;
    this.walkSpeed = routeData.walk_speed_m_per_min;
    this.routes.forEach((r) => {
      this.routeIndex[`${r.from}|${r.to}`] = r;
      this.routeIndex[`${r.to}|${r.from}`] = { ...r, points: [...r.points].reverse() };
    });

    this.initMap();
    this.renderMarkers();
    this.renderLegend();
    this.renderFilters();
    this.renderPlannerOptions();
    this.renderLocationList();
    this.wireSearch();
    this.wireSidebarToggle();
    this.wirePlanner();
    this.wireHeroRouteToggles();
    this.wireUseMyLocation();
    this.wireFavoritesOnly();
    this.wireModals();
    this.wireShareDeepLink();
  },

  // ---------- i18n ----------
  applyStaticTranslations() {
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      el.textContent = I18nState.t(el.getAttribute("data-i18n"));
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
      el.setAttribute("placeholder", I18nState.t(el.getAttribute("data-i18n-placeholder")));
    });
    document.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
      el.setAttribute("aria-label", I18nState.t(el.getAttribute("data-i18n-aria-label")));
    });
    document.title = I18nState.t("siteTitle");
    document.querySelectorAll(".lang-toggle button").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.lang === I18nState.lang ? "true" : "false");
    });
  },

  wireLangToggle() {
    document.querySelectorAll(".lang-toggle button").forEach((btn) => {
      btn.addEventListener("click", () => {
        I18nState.setLang(btn.dataset.lang);
        this.applyStaticTranslations();
        this.renderLegend();
        this.renderFilters();
        this.renderPlannerOptions();
        this.renderLocationList();
        Object.values(this.markers).forEach((m) => m.closePopup());
      });
    });
  },

  locName(loc) {
    return typeof loc.name === "object" ? loc.name[I18nState.lang] || loc.name.en : loc.name;
  },

  // ---------- map ----------
  initMap() {
    this.map = L.map("map", { maxBounds: MAP_BOUNDS.pad(0.15), minZoom: 13 }).fitBounds(MAP_BOUNDS);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(this.map);
    document.getElementById("reset-view").addEventListener("click", () => this.map.fitBounds(MAP_BOUNDS));
    document.getElementById("fullscreen-btn").addEventListener("click", () => {
      const el = document.getElementById("map-wrapper");
      if (document.fullscreenElement) document.exitFullscreen();
      else el.requestFullscreen?.();
    });
  },

  markerIcon(category) {
    return L.divIcon({
      className: "",
      html: `<span class="marker-dot cat-${category}"></span>`,
      iconSize: [16, 16],
      iconAnchor: [8, 15],
      popupAnchor: [0, -14],
    });
  },

  renderMarkers() {
    this.locations.forEach((loc) => {
      const marker = L.marker([loc.lat, loc.lon], { icon: this.markerIcon(loc.category) });
      marker.bindTooltip(this.locName(loc), { direction: "top", offset: [0, -12] });
      marker.bindPopup(() => this.popupHtml(loc));
      marker.on("add", () => this.wirePopupActions(marker, loc));
      marker.on("popupopen", () => this.wirePopupActions(marker, loc));
      marker.addTo(this.map);
      this.markers[loc.id] = marker;
    });
  },

  popupHtml(loc) {
    const t = (k) => I18nState.t(k);
    const name = this.locName(loc);
    const addr = loc.address[I18nState.lang] || loc.address.en;
    const isFav = this.favorites.has(loc.id);
    return `
      <h3>${name}</h3>
      <p>${addr}</p>
      <p>${loc.hours_note[I18nState.lang] || loc.hours_note.en}</p>
      <div class="popup-actions" data-loc="${loc.id}">
        <a href="${this.gmapsLink(loc, "walking")}" target="_blank" rel="noopener">${t("directionsWalk")}</a>
        <a href="${this.gmapsLink(loc, "driving")}" target="_blank" rel="noopener">${t("directionsDrive")}</a>
        <a href="${this.gmapsLink(loc, "transit")}" target="_blank" rel="noopener">${t("directionsTransit")}</a>
        <button class="copy-address-btn">${t("copyAddress")}</button>
        <a href="${loc.website}" target="_blank" rel="noopener">${t("officialWebsite")}</a>
        <button class="fav-btn${isFav ? " is-fav" : ""}">${t(isFav ? "unfavorite" : "favorite")}</button>
        <button class="share-btn">${t("shareLink")}</button>
      </div>`;
  },

  gmapsLink(loc, mode) {
    const dest = `${loc.lat},${loc.lon}`;
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}&travelmode=${mode}`;
  },

  wirePopupActions(marker, loc) {
    const el = marker.getPopup()?.getElement();
    if (!el) return;
    const copyBtn = el.querySelector(".copy-address-btn");
    const favBtn = el.querySelector(".fav-btn");
    const shareBtn = el.querySelector(".share-btn");
    copyBtn?.addEventListener("click", () => this.copyAddress(loc));
    favBtn?.addEventListener("click", () => { this.toggleFavorite(loc.id); marker.getPopup().setContent(this.popupHtml(loc)); this.wirePopupActions(marker, loc); });
    shareBtn?.addEventListener("click", () => this.shareLocation(loc));
  },

  async copyAddress(loc) {
    const addr = loc.address[I18nState.lang] || loc.address.en;
    try {
      await navigator.clipboard.writeText(addr);
      this.toast(I18nState.t("addressCopied"));
    } catch { /* clipboard unavailable — silently ignore */ }
  },

  async shareLocation(loc) {
    const url = `${location.origin}${location.pathname}#loc=${loc.id}`;
    try {
      await navigator.clipboard.writeText(url);
      this.toast(I18nState.t("shareLinkCopied"));
    } catch {
      prompt(I18nState.t("shareLink"), url);
    }
  },

  toast(msg) {
    let el = document.getElementById("toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "toast";
      el.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);background:#102a43;color:#fff;padding:8px 16px;border-radius:6px;font-size:13px;z-index:4000;transition:opacity .3s;";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.opacity = "1";
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { el.style.opacity = "0"; }, 2200);
  },

  toggleFavorite(id) {
    if (this.favorites.has(id)) this.favorites.delete(id); else this.favorites.add(id);
    localStorage.setItem("diana_favorites", JSON.stringify([...this.favorites]));
    this.renderLocationList();
  },

  // ---------- legend ----------
  renderLegend() {
    const el = document.getElementById("map-legend");
    el.innerHTML = `<h4>${I18nState.t("filtersHeading")}</h4>` + Object.entries(FILTER_GROUPS).map(([, def]) => {
      return `<div class="row"><span class="filter-dot" style="background:var(--cat-${def.categories[0]})"></span>${I18nState.t(def.i18n)}</div>`;
    }).join("");
  },

  // ---------- filters ----------
  renderFilters() {
    const wrap = document.getElementById("filters-wrap");
    wrap.innerHTML = Object.entries(FILTER_GROUPS).map(([key, def]) => `
      <label class="filter-row">
        <input type="checkbox" data-filter="${key}" ${this.activeFilters.has(key) ? "checked" : ""}>
        <span class="filter-dot" style="background:var(--cat-${def.categories[0]})"></span>
        ${I18nState.t(def.i18n)}
      </label>`).join("");
    wrap.querySelectorAll("input[data-filter]").forEach((cb) => {
      cb.addEventListener("change", () => {
        const key = cb.dataset.filter;
        if (cb.checked) this.activeFilters.add(key); else this.activeFilters.delete(key);
        this.applyFilters();
      });
    });
  },

  applyFilters() {
    this.locations.forEach((loc) => {
      const group = CATEGORY_TO_GROUP[loc.category];
      const visible = this.activeFilters.has(group) && (!this.favoritesOnly || this.favorites.has(loc.id));
      const marker = this.markers[loc.id];
      if (visible && !this.map.hasLayer(marker)) marker.addTo(this.map);
      if (!visible && this.map.hasLayer(marker)) this.map.removeLayer(marker);
    });
    this.renderLocationList();
  },

  wireFavoritesOnly() {
    document.getElementById("favorites-only").addEventListener("change", (e) => {
      this.favoritesOnly = e.target.checked;
      this.applyFilters();
    });
  },

  // ---------- location list ----------
  renderLocationList(filterText = "") {
    const list = document.getElementById("locations-list");
    const term = filterText.trim().toLowerCase();
    const items = this.locations.filter((loc) => {
      const group = CATEGORY_TO_GROUP[loc.category];
      if (!this.activeFilters.has(group)) return false;
      if (this.favoritesOnly && !this.favorites.has(loc.id)) return false;
      if (term && !this.locName(loc).toLowerCase().includes(term)) return false;
      return true;
    });
    if (!items.length) {
      list.innerHTML = `<li style="padding:14px;color:var(--color-text-muted);">${I18nState.t("noResults")}</li>`;
      return;
    }
    list.innerHTML = items.map((loc) => {
      const isFav = this.favorites.has(loc.id);
      return `
      <li class="location-card" data-loc="${loc.id}" tabindex="0">
        <h3>${this.locName(loc)} ${loc.confirmed_venue ? `<span title="${I18nState.t("confirmedVenue")}">✔</span>` : ""}</h3>
        <p>${loc.address[I18nState.lang] || loc.address.en}</p>
        <div class="card-actions">
          <a href="${this.gmapsLink(loc, "walking")}" target="_blank" rel="noopener">${I18nState.t("directionsWalk")}</a>
          <button class="fav-btn${isFav ? " is-fav" : ""}" data-fav="${loc.id}">${I18nState.t(isFav ? "unfavorite" : "favorite")}</button>
          <a href="${loc.website}" target="_blank" rel="noopener">${I18nState.t("officialWebsite")}</a>
        </div>
      </li>`;
    }).join("");
    list.querySelectorAll(".location-card").forEach((card) => {
      card.addEventListener("click", (e) => {
        if (e.target.closest("[data-fav]") || e.target.tagName === "A") return;
        this.focusLocation(card.dataset.loc);
      });
    });
    list.querySelectorAll("[data-fav]").forEach((btn) => {
      btn.addEventListener("click", (e) => { e.stopPropagation(); this.toggleFavorite(btn.dataset.fav); });
    });
  },

  focusLocation(id) {
    const loc = this.locationsById[id];
    if (!loc) return;
    this.map.flyTo([loc.lat, loc.lon], 17);
    this.markers[id].openPopup();
  },

  // ---------- search ----------
  wireSearch() {
    const input = document.getElementById("search-box");
    const results = document.getElementById("search-results");
    input.addEventListener("input", () => {
      const term = input.value.trim().toLowerCase();
      this.renderLocationList(input.value);
      if (!term) { results.innerHTML = ""; return; }
      const matches = this.locations.filter((loc) => this.locName(loc).toLowerCase().includes(term)).slice(0, 8);
      results.innerHTML = matches.map((loc) => `<li data-loc="${loc.id}">${this.locName(loc)}</li>`).join("");
      results.querySelectorAll("li").forEach((li) => {
        li.addEventListener("click", () => { this.focusLocation(li.dataset.loc); results.innerHTML = ""; input.value = this.locName(this.locationsById[li.dataset.loc]); });
      });
    });
  },

  // ---------- sidebar toggle ----------
  wireSidebarToggle() {
    const sidebar = document.getElementById("sidebar");
    document.getElementById("sidebar-toggle").addEventListener("click", () => {
      sidebar.classList.toggle("collapsed");
      setTimeout(() => this.map.invalidateSize(), 220);
    });
  },

  // ---------- planner ----------
  renderPlannerOptions() {
    const opts = this.locations.map((loc) => `<option value="${loc.id}">${this.locName(loc)}</option>`).join("");
    const fromSel = document.getElementById("planner-from");
    const toSel = document.getElementById("planner-to");
    fromSel.innerHTML = opts;
    toSel.innerHTML = opts;
    if (this.locations[0]) fromSel.value = this.locations[0].id;
    if (this.locations[1]) toSel.value = this.locations[1].id;
  },

  wirePlanner() {
    document.getElementById("planner-submit").addEventListener("click", () => {
      const from = document.getElementById("planner-from").value;
      const to = document.getElementById("planner-to").value;
      this.showRoute(from, to, "planner-result");
    });
  },

  showRoute(fromId, toId, resultElId) {
    const result = document.getElementById(resultElId);
    if (this.plannerLayer) { this.map.removeLayer(this.plannerLayer); this.plannerLayer = null; }
    if (fromId === toId) {
      result.textContent = "";
      return;
    }
    const route = this.routeIndex[`${fromId}|${toId}`];
    if (!route) {
      result.textContent = I18nState.t("noResults");
      return;
    }
    this.plannerLayer = L.polyline(route.points, { color: "#c0392b", weight: 4, opacity: 0.85 }).addTo(this.map);
    this.map.fitBounds(this.plannerLayer.getBounds(), { padding: [40, 40] });
    const km = (route.distance_m / 1000).toFixed(1);
    result.innerHTML = `${I18nState.t("plannerDistance")}: ${route.distance_m} ${I18nState.t("metersUnit")} (${km} ${I18nState.t("distanceUnit")}) · ${I18nState.t("plannerDuration")}: ${route.duration_min} ${I18nState.t("minutesUnit")}`;
  },

  // ---------- hero route toggles ----------
  wireHeroRouteToggles() {
    const seaportBtn = document.getElementById("route-toggle-seaport");
    const marqueBtn = document.getElementById("route-toggle-marque");
    const toggle = (btn, fromId, toId) => {
      btn.addEventListener("click", () => {
        const isActive = btn.getAttribute("aria-pressed") === "true";
        [seaportBtn, marqueBtn].forEach((b) => b.setAttribute("aria-pressed", "false"));
        if (this.heroRouteLayer) { this.map.removeLayer(this.heroRouteLayer); this.heroRouteLayer = null; }
        if (isActive) return;
        btn.setAttribute("aria-pressed", "true");
        const route = this.routeIndex[`${fromId}|${toId}`];
        if (!route) return;
        this.heroRouteLayer = L.polyline(route.points, { color: "#1a73e8", weight: 4, opacity: 0.85, dashArray: "6 6" }).addTo(this.map);
        this.map.fitBounds(this.heroRouteLayer.getBounds(), { padding: [40, 40] });
      });
    };
    toggle(seaportBtn, "killam-library", "pier-21");
    toggle(marqueBtn, "killam-library", "cable-wharf-kitchen-patio");
  },

  // ---------- geolocation ----------
  wireUseMyLocation() {
    document.getElementById("use-my-location").addEventListener("click", () => {
      if (!navigator.geolocation) { this.toast(I18nState.t("myLocationDenied")); return; }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const { latitude, longitude } = pos.coords;
          if (this.userMarker) this.map.removeLayer(this.userMarker);
          this.userMarker = L.marker([latitude, longitude], {
            icon: L.divIcon({ className: "", html: '<span class="user-location-dot"></span>', iconSize: [14, 14], iconAnchor: [7, 7] }),
          }).addTo(this.map);
          this.map.flyTo([latitude, longitude], 16);
          this.toast(I18nState.t("myLocationActive"));
        },
        () => this.toast(I18nState.t("myLocationDenied")),
        { enableHighAccuracy: true, timeout: 8000 }
      );
    });
  },

  // ---------- modals: QR + print ----------
  wireModals() {
    document.getElementById("print-map-btn").addEventListener("click", () => window.print());

    const qrModal = document.getElementById("qr-modal");
    document.getElementById("qr-code-btn").addEventListener("click", () => {
      const url = location.href.split("#")[0];
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      document.getElementById("qr-code-target").innerHTML = qr.createSvgTag({ cellSize: 5, margin: 4 });
      qrModal.classList.add("open");
    });
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => btn.closest(".modal-box").parentElement.classList.remove("open"));
    });
  },

  // ---------- share deep link ----------
  wireShareDeepLink() {
    const hash = location.hash.match(/#loc=([a-z0-9-]+)/);
    if (hash && this.locationsById[hash[1]]) {
      setTimeout(() => this.focusLocation(hash[1]), 300);
    }
  },
};

document.addEventListener("DOMContentLoaded", () => App.init());

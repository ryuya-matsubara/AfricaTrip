const elements = Object.fromEntries(
  [...document.querySelectorAll("[id]")].map(element => [element.id, element]),
);

const categories = {
  safari: { label: "サファリ", symbol: "動" },
  scenery: { label: "絶景", symbol: "景" },
  experience: { label: "非日常体験", symbol: "体" },
};

const categoryButtons = [...document.querySelectorAll(".category")];
const favoriteKey = "africatrip:favorites";
const africaBounds = [[-37, -19], [39, 53]];
const countryLabels = [
  { name: "モロッコ", point: [30.9, -7.8] },
  { name: "アルジェリア", point: [27.6, 2.3] },
  { name: "エジプト", point: [27.6, 29.5] },
  { name: "マリ", point: [20.4, -3.8] },
  { name: "スーダン", point: [16.4, 30.0] },
  { name: "エチオピア", point: [8.8, 40.2] },
  { name: "コンゴ民主共和国", point: [-3.4, 22.9] },
  { name: "アンゴラ", point: [-12.7, 17.8] },
  { name: "マダガスカル", point: [-19.4, 47.3] },
  { name: "ケニア", point: [1.0, 38.5], zoom: 4.25 },
  { name: "タンザニア", point: [-7.5, 34.0], zoom: 4.25 },
  { name: "ナミビア", point: [-22.5, 17.8], zoom: 4.25 },
  { name: "ボツワナ", point: [-23.2, 24.3], zoom: 4.25 },
  { name: "ザンビア", point: [-14.5, 27.1], zoom: 4.25 },
  { name: "南アフリカ", point: [-30.4, 25.6], zoom: 4.25 },
];

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
const favoriteIds = readFavorites();
let spots = [];
let results = [];
let category = "all";
let favoritesOnly = false;
let view = "map";
let selectedSpot = null;
let detailOpener = null;
let map;
let pinLayer;
let labelLayer;
let spotDataError = false;

function create(tag, className = "", content = "") {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = content;
  return node;
}

function readFavorites() {
  try {
    const stored = JSON.parse(localStorage.getItem(favoriteKey));
    return new Set(Array.isArray(stored) ? stored.filter(id => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function normalize(query) {
  return query.normalize("NFKC").toLowerCase()
    .replace(/[ぁ-ゖ]/g, letter => String.fromCodePoint(letter.codePointAt(0) + 0x60))
    .replace(/[・･'’.-]/g, "");
}

function themeFor(spot) {
  return category === "all" ? spot.categories[0] : category;
}

function updateResults({ refocusMap = false } = {}) {
  const searchText = elements.search.value.trim();
  const terms = normalize(searchText).split(/\s+/).filter(Boolean);
  results = spots.filter(spot =>
    (category === "all" || spot.categories.includes(category)) &&
    (!favoritesOnly || favoriteIds.has(spot.id)) &&
    terms.every(term => spot.searchText.includes(term)),
  );

  const countLabel = `${results.length}スポット`;
  elements["map-count"].textContent = countLabel;
  elements["list-count"].textContent = countLabel;
  elements.announcer.textContent = `${countLabel}を表示`;
  elements["clear-search"].hidden = !searchText;
  elements["favorites-filter"].setAttribute("aria-pressed", String(favoritesOnly));
  elements["favorites-filter"].querySelector(".heart").textContent = favoritesOnly ? "♥" : "♡";
  categoryButtons.forEach(button => {
    button.setAttribute("aria-pressed", String(button.dataset.category === category));
  });

  elements["empty-state"].hidden = results.length > 0 && !spotDataError;
  elements["reset-filters"].hidden = spotDataError || (!favoritesOnly && category === "all" && !searchText);
  if (spotDataError) {
    elements["empty-text"].textContent = "スポットを読み込めませんでした。再読み込みしてください。";
  } else if (favoritesOnly && !spots.some(spot => favoriteIds.has(spot.id))) {
    elements["empty-text"].textContent = "お気に入りはまだありません。";
  } else {
    elements["empty-text"].textContent = "条件に合うスポットがありません。";
  }

  renderList();
  if (map && view === "map") {
    if (refocusMap) ensureResultsOnMap();
    renderPins();
  }
}

function renderList() {
  const rows = results.map(spot => {
    const item = create("li");
    const button = create("button", "spot-row");
    button.type = "button";
    button.dataset.spot = spot.id;

    const theme = themeFor(spot);
    const pin = create("span", "list-pin", categories[theme].symbol);
    pin.dataset.category = theme;
    pin.setAttribute("aria-hidden", "true");

    const label = create("span");
    label.append(create("strong", "", spot.name), create("small", "", spot.countryLabel));

    const tail = create("span", "row-end");
    tail.setAttribute("aria-hidden", "true");
    if (favoriteIds.has(spot.id)) tail.append(create("span", "heart", "♥"));
    tail.append("›");

    button.append(pin, label, tail);
    button.addEventListener("click", () => openDetail(spot, button));
    item.append(button);
    return item;
  });
  elements["spot-list"].replaceChildren(...rows);
}

function fitAfrica() {
  map.fitBounds(africaBounds, { padding: [18, 25], animate: false });
}

function ensureResultsOnMap() {
  if (!results.length || results.some(spot => map.getBounds().contains(spot.coordinates))) return;
  map.fitBounds(results.map(spot => spot.coordinates), { padding: [54, 65], maxZoom: 6, animate: false });
}

function renderLabels() {
  labelLayer.clearLayers();
  for (const label of countryLabels) {
    if (map.getZoom() < (label.zoom ?? 0)) continue;
    const text = create("span", "", label.name);
    const icon = L.divIcon({
      html: text, className: "country-label", iconSize: [120, 16], iconAnchor: [60, 8],
    });
    labelLayer.addLayer(L.marker(label.point, { icon, pane: "country-labels", interactive: false, keyboard: false }));
  }
}

function getPinGroups() {
  const groups = [];
  for (const spot of results) {
    const point = map.latLngToLayerPoint(spot.coordinates);
    const nearby = groups.find(group => group.anchor.distanceTo(point) < 38);
    if (nearby) {
      nearby.members.push(spot);
    } else {
      groups.push({ anchor: point, members: [spot] });
    }
  }
  return groups;
}

function renderPins() {
  pinLayer.clearLayers();
  for (const { members } of getPinGroups()) {
    const spot = members[0];
    const grouped = members.length > 1;
    const size = grouped ? 36 : 34;
    const theme = themeFor(spot);
    const label = grouped ? `${members.length}スポットを拡大` : spot.name;
    const content = create("span", "", grouped ? members.length : categories[theme].symbol);
    content.setAttribute("aria-hidden", "true");
    if (!grouped && favoriteIds.has(spot.id)) {
      content.append(create("span", "marker-saved", "♥"));
    }
    const icon = L.divIcon({
      html: content,
      className: grouped ? "map-cluster" : "map-marker",
      iconSize: [size, size],
    });
    const marker = L.marker(spot.coordinates, { icon, title: label, riseOnHover: true }).addTo(pinLayer);
    const pin = marker.getElement();
    pin.setAttribute("aria-label", label);
    if (!grouped) pin.dataset.category = theme;

    const activate = () => {
      if (!grouped) {
        openDetail(spot, pin);
        return;
      }
      const bounds = L.latLngBounds(members.map(member => member.coordinates));
      const nextZoom = map.getZoom() + map.options.zoomSnap;
      const targetZoom = Math.min(map.getMaxZoom(), Math.max(nextZoom, map.getBoundsZoom(bounds, false, [92, 110])));
      map.setView(bounds.getCenter(), targetZoom, { animate: !reduceMotion });
    };
    marker.on("click", activate);
    pin.addEventListener("keydown", event => {
      if (event.key !== " ") return;
      event.preventDefault();
      activate();
    });
  }
}

function setupMap(basemap) {
  map = L.map(elements.map, {
    preferCanvas: true,
    attributionControl: false,
    zoomControl: false,
    minZoom: 1.5,
    maxZoom: 12,
    zoomSnap: 0.25,
    maxBounds: [[-62, -56], [61, 91]],
    maxBoundsViscosity: 0.85,
    zoomAnimation: !reduceMotion,
  });
  elements.map.setAttribute("role", "region");
  L.control.attribution({ position: "bottomleft", prefix: false }).addTo(map);
  L.geoJSON(basemap, {
    attribution: '<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a>',
    interactive: false,
    style: { fillColor: "#f0e6cf", fillOpacity: 1, color: "#aeae99", weight: 0.75 },
  }).addTo(map);
  map.createPane("country-labels").style.zIndex = "450";
  labelLayer = L.layerGroup().addTo(map);
  pinLayer = L.layerGroup().addTo(map);
  fitAfrica();
  renderLabels();
  renderPins();
  map.on("zoomend", () => {
    renderLabels();
    renderPins();
    elements["zoom-in"].disabled = map.getZoom() >= map.getMaxZoom();
    elements["zoom-out"].disabled = map.getZoom() <= map.getMinZoom();
  });
  elements["reset-map"].addEventListener("click", fitAfrica);
  elements["zoom-in"].addEventListener("click", () => map.zoomIn());
  elements["zoom-out"].addEventListener("click", () => map.zoomOut());
}

function showView(nextView) {
  view = nextView;
  const mapVisible = view === "map";
  elements["map-panel"].hidden = !mapVisible;
  elements["list-panel"].hidden = mapVisible;
  elements["map-tab"].setAttribute("aria-pressed", String(mapVisible));
  elements["list-tab"].setAttribute("aria-pressed", String(!mapVisible));
  if (mapVisible && map) {
    map.invalidateSize({ pan: false });
    ensureResultsOnMap();
    renderPins();
  }
}

function openDetail(spot, opener) {
  selectedSpot = spot;
  detailOpener = opener;
  elements["detail-country"].textContent = spot.countryLabel;
  elements["detail-title"].textContent = spot.name;
  elements["detail-description"].textContent = spot.description;
  elements["detail-note"].textContent = spot.note ?? "";
  elements["detail-note"].hidden = !spot.note;
  elements["detail-highlights"].replaceChildren(...spot.highlights.map(text => create("li", "", text)));
  elements["detail-categories"].replaceChildren(...spot.categories.map(key => {
    const badge = create("span");
    badge.dataset.category = key;
    badge.append(create("i", "category-dot"), categories[key].label);
    return badge;
  }));
  elements["spot-guide"].href = spot.guideUrl;

  const villageGuide = elements["village-guide"];
  villageGuide.hidden = !spot.villageGuideUrl;
  if (spot.villageGuideUrl) villageGuide.href = spot.villageGuideUrl;
  else villageGuide.removeAttribute("href");

  updateDetailFavorite();
  elements["spot-detail"].showModal();
  elements["spot-detail"].scrollTop = 0;
}

function updateDetailFavorite() {
  const saved = favoriteIds.has(selectedSpot.id);
  elements["favorite-spot"].setAttribute("aria-pressed", String(saved));
  elements["favorite-spot"].querySelector(".heart").textContent = saved ? "♥" : "♡";
  elements["favorite-label"].textContent = saved ? "お気に入りを解除" : "お気に入りに追加";
}

elements["favorite-spot"].addEventListener("click", () => {
  const saved = favoriteIds.has(selectedSpot.id);
  if (saved) favoriteIds.delete(selectedSpot.id);
  else favoriteIds.add(selectedSpot.id);
  let persisted = true;
  try {
    localStorage.setItem(favoriteKey, JSON.stringify([...favoriteIds]));
  } catch {
    persisted = false;
  }
  updateDetailFavorite();
  updateResults();
  elements.announcer.textContent = persisted
    ? (saved ? "お気に入りから解除しました" : "お気に入りに追加しました")
    : "お気に入りをこのブラウザに保存できませんでした";
});

elements["close-detail"].addEventListener("click", () => elements["spot-detail"].close());
elements["spot-detail"].addEventListener("click", event => {
  if (event.target === elements["spot-detail"]) elements["spot-detail"].close();
});
elements["spot-detail"].addEventListener("close", () => {
  if (detailOpener?.isConnected) {
    detailOpener.focus({ preventScroll: true });
  } else {
    const row = view === "list" && elements["spot-list"].querySelector(`[data-spot="${selectedSpot.id}"]`);
    (row || elements[`${view}-tab`]).focus({ preventScroll: true });
  }
  selectedSpot = null;
  detailOpener = null;
});

categoryButtons.forEach(button => button.addEventListener("click", () => {
  category = button.dataset.category;
  updateResults({ refocusMap: true });
}));
elements["favorites-filter"].addEventListener("click", () => {
  favoritesOnly = !favoritesOnly;
  updateResults({ refocusMap: true });
});
elements["reset-filters"].addEventListener("click", () => {
  favoritesOnly = false;
  category = "all";
  elements.search.value = "";
  updateResults();
  if (map && view === "map") fitAfrica();
  elements["favorites-filter"].focus();
});
elements.search.addEventListener("input", () => updateResults({ refocusMap: true }));
elements["search-form"].addEventListener("submit", event => {
  event.preventDefault();
  elements.search.blur();
});
elements["clear-search"].addEventListener("click", () => {
  elements.search.value = "";
  elements.search.focus();
  updateResults({ refocusMap: true });
});
elements["map-tab"].addEventListener("click", () => showView("map"));
elements["list-tab"].addEventListener("click", () => showView("list"));

async function getJson(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response.json();
}

async function initialize() {
  const [spotData, basemap] = await Promise.allSettled([
    getJson("./data/spots.json?v=4"),
    getJson("./data/africa.geojson"),
  ]);
  spotDataError = spotData.status === "rejected";
  if (!spotDataError) {
    spots = spotData.value.map(spot => {
      const countryLabel = spot.countries.join("・");
      const searchText = normalize([
        spot.name, spot.english, countryLabel, spot.description, spot.note ?? "",
        ...spot.highlights, ...spot.categories.map(key => categories[key].label),
      ].join(" "));
      return { ...spot, countryLabel, searchText };
    });
  }
  if (basemap.status === "fulfilled" && window.L) {
    const listWasVisible = view === "list";
    if (listWasVisible) elements["map-panel"].hidden = false;
    setupMap(basemap.value);
    if (listWasVisible) elements["map-panel"].hidden = true;
  } else {
    elements["map-tab"].disabled = true;
    showView("list");
    elements.announcer.textContent = "地図を読み込めませんでした。一覧を表示します。";
  }
  updateResults();
}

initialize();

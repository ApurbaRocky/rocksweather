/* ============================================================
   RockWeather — script.js
   Live weather dashboard powered by the OpenWeather API.
   Vanilla JS · metric by default · fully client-side.
   ============================================================ */

/* ============================================================
   1. Configuration
   ============================================================ */

const API_KEY = "cb3501f81b091e897a7c18dec3ad72e4";
const GOOGLE_MAPS_API_KEY = ""; // Add your Google Maps API key here: https://console.cloud.google.com/apis/credentials

/*
 * API layer configuration.
 *
 * All requests are centralized here. If this project is deployed publicly,
 * move the API behind a backend / serverless proxy and swap `baseUrl` below
 * for your proxy endpoint (e.g. "https://api.example.com/weather"), keeping
 * the API key on the server. Never expose a real API key in client code in
 * production.
 */
const API_CONFIG = {
  baseUrl: "https://api.openweathermap.org/data/2.5",
  current: "/weather",
  forecast: "/forecast",
  iconUrl: "https://openweathermap.org/img/wn",
  timeoutMs: 10000,
};

const GOOGLE_MAPS_CONFIG = {
  placesUrl: "https://maps.googleapis.com/maps/api/place/textsearch/json",
  photoUrl: "https://maps.googleapis.com/maps/api/place/photo",
  timeoutMs: 10000,
};

const DEFAULT_CITY = "Dhaka";

const STORAGE_KEYS = {
  unit: "rw_unit",
  theme: "rw_theme",
  favorites: "rw_favorites",
  lastSelected: "rw_last",
};

/* ============================================================
   2. State
   ============================================================ */

const state = {
  unit: "metric",
  theme: "dark",
  favorites: [],
  lastSelected: null,
  current: null,
  forecast: null,
  destinationImages: [],          // [{ url, thumb, alt, photographer, photographerUrl }]
  lastUpdatedAt: null,
  clockInterval: null,
  lastUpdatedInterval: null,
};

/* ============================================================
   3. DOM references & small helpers
   ============================================================ */

const $ = (id) => document.getElementById(id);

const els = {
  body: document.body,
  weatherBg: $("weatherBg"),
  toast: $("toast"),
  toastIcon: $("toastIcon"),
  toastMessage: $("toastMessage"),
  toastClose: $("toastClose"),

  mainNav: $("mainNav"),
  navClose: $("navClose"),
  hamburger: $("hamburger"),
  headerSearchBtn: $("headerSearchBtn"),
  headerLocationBtn: $("headerLocationBtn"),
  drawerSearchBtn: $("drawerSearchBtn"),
  drawerLocationBtn: $("drawerLocationBtn"),
  searchOverlay: $("searchOverlay"),
  searchClose: $("searchClose"),
  mobileSearchForm: $("mobileSearchForm"),
  mobileSearchInput: $("mobileSearchInput"),

  searchForm: $("searchForm"),
  searchInput: $("searchInput"),
  locateBtn: $("locateBtn"),
  heroHint: $("heroHint"),

  currentLocationName: $("currentLocationName"),
  currentSkeleton: $("currentSkeleton"),
  currentCard: $("currentCard"),
  currentIconWrap: $("currentIconWrap"),
  currentTemp: $("currentTemp"),
  currentCondition: $("currentCondition"),
  currentFeels: $("currentFeels"),
  currentHigh: $("currentHigh"),
  currentLow: $("currentLow"),
  currentDate: $("currentDate"),
  currentLocalTime: $("currentLocalTime"),
  lastUpdated: $("lastUpdated"),
  refreshBtn: $("refreshBtn"),
  saveFavoriteBtn: $("saveFavoriteBtn"),
  currentActions: $("currentActions"),

  statsGrid: $("statsGrid"),
  hourlyScroll: $("hourlyScroll"),
  dailyGrid: $("dailyGrid"),

  sunOrb: $("sunOrb"),
  sunriseTime: $("sunriseTime"),
  sunsetTime: $("sunsetTime"),
  daylightTime: $("daylightTime"),

  detailsToggle: $("detailsToggle"),
  detailsPanel: $("detailsPanel"),
  detailsGrid: $("detailsGrid"),

  destLocationName: $("destLocationName"),
  favEmpty: $("favEmpty"),
  favGrid: $("favGrid"),

  unitC: $("unitC"),
  unitF: $("unitF"),
  themeToggle: $("themeToggle"),
};

const round = (n) => Math.round(n);
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[c]);
const na = () => "Not available";

/* Local wall-clock helpers using the location timezone offset (seconds). */
const toLocal = (ts, offset) => new Date((ts + (offset || 0)) * 1000);
const fmt = (date, opts) =>
  date.toLocaleString("en-US", Object.assign({ timeZone: "UTC" }, opts));

function localDateKey(date) {
  return date.getUTCFullYear() + "-" + (date.getUTCMonth() + 1) + "-" + date.getUTCDate();
}

function nowLocalTs(offset) {
  return Math.floor(Date.now() / 1000) + (offset || 0);
}

/* ============================================================
   4. Unit helpers (all source data is metric)
   ============================================================ */

const toF = (c) => (c * 9) / 5 + 32;

function fmtTemp(celsius) {
  if (celsius == null || isNaN(celsius)) return "--°";
  const v = state.unit === "imperial" ? toF(celsius) : celsius;
  return round(v) + "°";
}

function fmtTempUnit(celsius) {
  if (celsius == null || isNaN(celsius)) return "--°";
  const v = state.unit === "imperial" ? toF(celsius) : celsius;
  return round(v) + "°" + (state.unit === "imperial" ? "F" : "C");
}

function fmtWind(mps) {
  if (mps == null || isNaN(mps)) return na();
  return state.unit === "imperial"
    ? round(mps * 2.23694) + " mph"
    : round(mps * 3.6) + " km/h";
}

function fmtVisibility(meters) {
  if (meters == null || isNaN(meters)) return na();
  if (state.unit === "imperial") return round(meters * 0.000621371) + " mi";
  return meters >= 1000 ? (meters / 1000) + " km" : meters + " m";
}

function fmtPressure(hpa) {
  if (hpa == null || isNaN(hpa)) return na();
  return state.unit === "imperial"
    ? (hpa * 0.02953).toFixed(2) + " inHg"
    : round(hpa) + " hPa";
}

function windDirection(deg) {
  if (deg == null || isNaN(deg)) return na();
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  return dirs[Math.round(((deg % 360) + 360) % 360 / 22.5) % 16];
}

function timezoneLabel(offset) {
  if (offset == null || isNaN(offset)) return na();
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  const h = Math.floor(abs / 3600);
  const m = Math.round((abs % 3600) / 60);
  return "UTC" + sign + h + (m ? ":" + String(m).padStart(2, "0") : "");
}

const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/* ============================================================
   5. Icon helpers with fallback
   ============================================================ */

function fallbackIconDataUri(main) {
  const group = String(main || "").toLowerCase();
  const sun = "fill='%23ffd66b'";
  const cloud = "fill='%237fd6ff'";
  let body = "";

  if (["clear", "sun", "sunny"].includes(group)) {
    body =
      "<circle cx='50' cy='50' r='20' " + sun + "/>" +
      "<g stroke='%23ffd66b' stroke-width='4' stroke-linecap='round'>" +
      "<line x1='50' y1='8' x2='50' y2='16'/><line x1='50' y1='84' x2='50' y2='92'/>" +
      "<line x1='8' y1='50' x2='16' y2='50'/><line x1='84' y1='50' x2='92' y2='50'/>" +
      "<line x1='20' y1='20' x2='26' y2='26'/><line x1='74' y1='74' x2='80' y2='80'/>" +
      "<line x1='74' y1='26' x2='80' y2='20'/><line x1='20' y1='80' x2='26' y2='74'/></g>";
  } else if (["rain", "drizzle"].includes(group)) {
    body =
      "<path d='M20 52c0-9 7-15 16-15 4 0 7 1.5 9.5 4 2.5-2 5.5-3 8.5-3 9 0 16 7 16 16v2H20v-4z' " + cloud + "/>" +
      "<g stroke='%2345a7ff' stroke-width='4' stroke-linecap='round'>" +
      "<line x1='38' y1='62' x2='34' y2='74'/><line x1='52' y1='62' x2='48' y2='74'/><line x1='66' y1='62' x2='62' y2='74'/></g>";
  } else if (["snow", "snowy"].includes(group)) {
    body =
      "<path d='M20 52c0-9 7-15 16-15 4 0 7 1.5 9.5 4 2.5-2 5.5-3 8.5-3 9 0 16 7 16 16v2H20v-4z' fill='%23ffffff'/>" +
      "<g fill='%23aee6ff'>" +
      "<circle cx='36' cy='66' r='2.5'/><circle cx='48' cy='74' r='2.5'/><circle cx='62' cy='66' r='2.5'/>" +
      "<circle cx='42' cy='72' r='2'/><circle cx='56' cy='70' r='2'/><circle cx='68' cy='76' r='2'/></g>";
  } else if (["thunderstorm", "thunder"].includes(group)) {
    body =
      "<path d='M18 48c0-9 7-15 16-15 4 0 7 1.5 9.5 4 2.5-2 5.5-3 8.5-3 9 0 16 7 16 16v2H18v-4z' fill='%234a5d78'/>" +
      "<path d='M52 58l-9 14h7l-3 12 12-17h-8l5-9z' fill='%23ffd66b'/>";
  } else if (["mist", "fog", "haze", "smoke", "dust", "sand", "ash", "squall", "tornado"].includes(group)) {
    body =
      "<g stroke='%238aa1bd' stroke-width='4' stroke-linecap='round'>" +
      "<line x1='18' y1='40' x2='82' y2='40'/><line x1='22' y1='52' x2='78' y2='52'/>" +
      "<line x1='18' y1='64' x2='82' y2='64'/></g>";
  } else {
    body =
      "<path d='M20 52c0-9 7-15 16-15 4 0 7 1.5 9.5 4 2.5-2 5.5-3 8.5-3 9 0 16 7 16 16v2H20v-4z' " + cloud + "/>" +
      "<circle cx='62' cy='34' r='12' fill='%23ffd66b'/>";
  }
  const svg =
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>" +
    "<rect width='100' height='100' rx='20' fill='rgba(140,190,255,0.12)'/>" + body + "</svg>";
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

function weatherIcon(iconCode, main, size) {
  const img = document.createElement("img");
  const alt = capitalize(String(main || "weather"));
  img.alt = alt + " icon";
  img.setAttribute("aria-label", alt + " icon");
  img.loading = "lazy";
  img.src = API_CONFIG.iconUrl + "/" + (iconCode || "01d") + "@2x.png";
  if (size) {
    img.width = size;
    img.height = size;
  }
  img.onerror = function () {
    img.onerror = null;
    img.src = fallbackIconDataUri(main);
  };
  return img;
}

/* ============================================================
   6. API layer (kept separate from DOM rendering)
   ============================================================ */

function apiFetch(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_CONFIG.timeoutMs);

  return fetch(url, { signal: controller.signal })
    .then(async (res) => {
      if (res.ok) return res.json();
      let message;
      if (res.status === 401) {
        message = "The weather service could not be reached. Please try again later.";
      } else if (res.status === 404) {
        message = "Location not found. Please try another city.";
      } else if (res.status === 429) {
        message = "Too many requests. Please wait a moment and try again.";
      } else {
        message = "Unable to load weather data. Please try again later.";
      }
      const err = new Error(message);
      err.status = res.status;
      throw err;
    })
    .catch((err) => {
      if (err && err.status) throw err;
      if (err && (err.name === "AbortError" || err.code === 20)) {
        const e = new Error("The request timed out. Please check your connection and try again.");
        e.timeout = true;
        throw e;
      }
      const e = new Error("Unable to load weather data. Please check your connection and try again.");
      e.network = true;
      throw e;
    })
    .finally(() => clearTimeout(timer));
}

const buildUrl = (endpoint, params) => {
  const qs = new URLSearchParams(Object.assign({ appid: API_KEY, units: "metric" }, params));
  return API_CONFIG.baseUrl + endpoint + "?" + qs.toString();
};

function fetchCurrentWeather(params) {
  return apiFetch(buildUrl(API_CONFIG.current, params));
}

function fetchForecast(params) {
  return apiFetch(buildUrl(API_CONFIG.forecast, params));
}

async function fetchLocationData(params) {
  const results = await Promise.allSettled([
    fetchCurrentWeather(params),
    fetchForecast(params),
  ]);
  const current = results[0].status === "fulfilled" ? results[0].value : null;
  const forecast = results[1].status === "fulfilled" ? results[1].value : null;

  if (!current) throw results[0].reason;
  if (!forecast) {
    showToast("Hourly and 5-day forecast could not be loaded.", "error");
  }
  return { current, forecast };
}

async function fetchDestinationImages(query, perPage = 6) {
  if (!GOOGLE_MAPS_API_KEY) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GOOGLE_MAPS_CONFIG.timeoutMs);

  try {
    const searchUrl = `${GOOGLE_MAPS_CONFIG.placesUrl}?query=${encodeURIComponent(query + " landmarks")}&key=${GOOGLE_MAPS_API_KEY}`;
    const searchRes = await fetch(searchUrl, { signal: controller.signal });
    if (!searchRes.ok) return [];
    const searchData = await searchRes.json();
    if (searchData.status !== "OK" || !searchData.results || !searchData.results.length) return [];

    const results = [];
    const placesToFetch = searchData.results.slice(0, perPage);

    for (const place of placesToFetch) {
      if (place.photos && place.photos.length > 0) {
        const photoRef = place.photos[0].photo_reference;
        const photoUrl = `${GOOGLE_MAPS_CONFIG.photoUrl}?maxwidth=800&photoreference=${photoRef}&key=${GOOGLE_MAPS_API_KEY}`;
        results.push({
          url: photoUrl,
          thumb: photoUrl,
          alt: place.name || query,
          photographer: "Google Maps",
          photographerUrl: "https://maps.google.com",
        });
      }
    }

    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/* ============================================================
   7. Toast / notifications
   ============================================================ */

let toastTimer = null;

function showToast(message, type) {
  els.toast.classList.remove("success", "error", "toast-info");
  els.toast.classList.add(type === "error" ? "error" : type === "success" ? "success" : "toast-info");
  els.toastMessage.textContent = message;
  els.toastIcon.textContent = type === "error" ? "⚠" : type === "success" ? "✓" : "ℹ";
  els.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 4200);
}

function hideToast() {
  els.toast.classList.remove("show");
}

/* ============================================================
   8. Loading / skeleton states
   ============================================================ */

const SKELETON_STAT =
  '<div class="stat-card skeleton-card"><div class="skeleton skeleton-stat-icon"></div><div class="skeleton skeleton-num"></div><div class="skeleton skeleton-label"></div></div>';
const SKELETON_HOURLY =
  '<div class="hourly-card skeleton-card"><div class="skeleton skeleton-sm"></div><div class="skeleton skeleton-icon"></div><div class="skeleton skeleton-num"></div><div class="skeleton skeleton-label"></div></div>';
const SKELETON_DAILY =
  '<div class="daily-card skeleton-card"><div class="skeleton skeleton-label"></div><div class="skeleton skeleton-icon"></div><div class="skeleton skeleton-sm"></div><div class="skeleton skeleton-num"></div></div>';

function showLoading() {
  els.currentCard.hidden = true;
  els.currentSkeleton.hidden = false;
  els.currentSkeleton.innerHTML =
    '<div class="skeleton-row"><div class="skeleton skeleton-lg"></div><div class="skeleton skeleton-xl"></div></div>' +
    '<div class="skeleton skeleton-md"></div><div class="skeleton skeleton-sm"></div><div class="skeleton skeleton-sm"></div>';

  els.statsGrid.innerHTML = SKELETON_STAT.repeat(6);
  els.hourlyScroll.innerHTML = SKELETON_HOURLY.repeat(6);
  els.dailyGrid.innerHTML = SKELETON_DAILY.repeat(5);

  els.sunriseTime.textContent = "--";
  els.sunsetTime.textContent = "--";
  els.daylightTime.textContent = "--";
  els.detailsGrid.innerHTML = "";
}

function renderUnavailable(container, message) {
  container.innerHTML =
    '<p class="na-note">' + esc(message) + "</p>";
}

function showUnavailableState(message) {
  els.currentCard.hidden = true;
  els.currentSkeleton.hidden = false;
  els.currentSkeleton.innerHTML =
    '<div class="na-note">' +
    esc(message) +
    '<button class="btn btn-outline btn-sm na-retry" id="naRetry" type="button">Try again</button>' +
    "</div>";
  const retry = $("naRetry");
  if (retry) retry.addEventListener("click", () => loadCurrentLocationData());
  renderUnavailable(els.statsGrid, message);
  renderUnavailable(els.hourlyScroll, message);
  renderUnavailable(els.dailyGrid, message);
}

/* ============================================================
   9. Rendering
   ============================================================ */

function currentWeatherData() {
  return state.current;
}

function renderCurrent() {
  const data = currentWeatherData();
  if (!data) return;

  els.currentCard.hidden = false;
  els.currentSkeleton.hidden = true;

  const offset = data.timezone || 0;
  const main = data.main || {};
  const weather = Array.isArray(data.weather) && data.weather[0] ? data.weather[0] : {};
  const city = data.name || "Unknown";
  const country = (data.sys && data.sys.country) || "";

  els.currentLocationName.textContent = city + (country ? ", " + country : "");
  document.title = city + " Weather | RockWeather — Live Weather Forecast";

  els.currentIconWrap.innerHTML = "";
  els.currentIconWrap.appendChild(weatherIcon(weather.icon, weather.main, 108));

  els.currentTemp.textContent = fmtTemp(main.temp);
  els.currentCondition.textContent = capitalize(weather.description || weather.main || "—");
  els.currentFeels.textContent = "Feels like " + fmtTempUnit(main.feels_like);

  els.currentHigh.textContent = fmtTemp(main.temp_max);
  els.currentLow.textContent = fmtTemp(main.temp_min);

  if (data.dt != null) {
    els.currentDate.textContent = fmt(toLocal(data.dt, offset), {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
  } else {
    els.currentDate.textContent = na();
  }

  els.currentLocalTime.textContent = fmt(toLocal(nowLocalTs(offset), 0), {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });

  updateSaveButtonState();
}

function renderStats() {
  const data = currentWeatherData();
  if (!data) return;

  const main = data.main || {};
  const wind = data.wind || {};
  const clouds = data.clouds || {};
  const vis = data.visibility;

  const stats = [
    {
      label: "Humidity",
      value: main.humidity != null ? round(main.humidity) + "%" : na(),
      icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/></svg>',
    },
    {
      label: "Wind",
      value: fmtWind(wind.speed),
      icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h9a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h6a3 3 0 1 1-3 3"/></svg>',
    },
    {
      label: "Pressure",
      value: fmtPressure(main.pressure),
      icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21a9 9 0 1 1 9-9"/><circle cx="12" cy="12" r="9"/><path d="M12 12l4-4"/></svg>',
    },
    {
      label: "Visibility",
      value: fmtVisibility(vis),
      icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
    },
    {
      label: "Cloudiness",
      value: clouds.all != null ? clouds.all + "%" : na(),
      icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19a4.5 4.5 0 1 0-.4-9A6 6 0 1 0 6 16.5"/></svg>',
    },
    {
      label: "Wind Direction",
      value: windDirection(wind.deg),
      icon: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    },
  ];

  els.statsGrid.innerHTML = stats
    .map(
      (s) =>
        '<div class="stat-card">' +
        '<div class="stat-icon" aria-hidden="true">' + s.icon + "</div>" +
        '<div class="stat-value">' + esc(s.value) + "</div>" +
        '<div class="stat-label">' + esc(s.label) + "</div>" +
        "</div>"
    )
    .join("");
}

function renderHourly() {
  const forecast = state.forecast;
  if (!forecast || !Array.isArray(forecast.list) || !forecast.list.length) {
    renderUnavailable(els.hourlyScroll, "Hourly forecast is not available right now.");
    return;
  }

  const offset = state.current && state.current.timezone ? state.current.timezone : (forecast.city && forecast.city.timezone) || 0;
  const nowTs = Math.floor(Date.now() / 1000);

  const hours = forecast.list.slice(0, 12).map((item) => {
    const d = toLocal(item.dt, offset);
    const diff = Math.abs(item.dt - nowTs);
    return {
      hour: fmt(d, { hour: "numeric", hour12: true }).toUpperCase(),
      isNow: diff < 5400,
      temp: fmtTemp((item.main || {}).temp),
      cond: capitalize((item.weather && item.weather[0] && item.weather[0].description) || "—"),
      icon: item.weather && item.weather[0] && item.weather[0].icon,
      main: item.weather && item.weather[0] && item.weather[0].main,
    };
  });

  els.hourlyScroll.innerHTML = hours
    .map(
      (h) =>
        '<div class="hourly-card' + (h.isNow ? " is-now" : "") + '" role="listitem">' +
        (h.isNow ? '<span class="now-badge">Now</span>' : '<span class="hourly-time">' + esc(h.hour) + "</span>") +
        '<div class="hourly-icon"></div>' +
        '<div class="hourly-temp">' + esc(h.temp) + "</div>" +
        '<div class="hourly-cond">' + esc(h.cond) + "</div>" +
        "</div>"
    )
    .join("");

  els.hourlyScroll.querySelectorAll(".hourly-icon").forEach((wrap, i) => {
    wrap.appendChild(weatherIcon(hours[i].icon, hours[i].main, 52));
  });
}

function renderDaily() {
  const forecast = state.forecast;
  if (!forecast || !Array.isArray(forecast.list) || !forecast.list.length) {
    renderUnavailable(els.dailyGrid, "5-day forecast is not available right now.");
    return;
  }

  const offset = state.current && state.current.timezone ? state.current.timezone : (forecast.city && forecast.city.timezone) || 0;
  const todayKey = state.current ? localDateKey(toLocal(state.current.dt, offset)) : null;

  const groups = new Map();
  forecast.list.forEach((item) => {
    const d = toLocal(item.dt, offset);
    const key = localDateKey(d);
    if (!groups.has(key)) {
      groups.set(key, { items: [], date: d, tmax: -Infinity, tmin: Infinity });
    }
    const g = groups.get(key);
    g.items.push(item);
    g.tmax = Math.max(g.tmax, item.main && item.main.temp_max != null ? item.main.temp_max : item.main.temp);
    g.tmin = Math.min(g.tmin, item.main && item.main.temp_min != null ? item.main.temp_min : item.main.temp);
  });

  let days = Array.from(groups.values())
    .sort((a, b) => a.date - b.date)
    .slice(0, 5);

  if (state.current && days.length) {
    const cur = state.current;
    const curMain = cur.main || {};
    const curWeather = cur.weather && cur.weather[0];
    const today = days.find((g) => localDateKey(g.date) === todayKey);
    if (today) {
      today.tmax = curMain.temp_max != null ? curMain.temp_max : today.tmax;
      today.tmin = curMain.temp_min != null ? curMain.temp_min : today.tmin;
      today.rep = curWeather;
      today.repFromCurrent = true;
    }
  }

  days = days.map((g) => {
    const rep =
      g.rep ||
      g.items.reduce((best, it) => {
        const h = Math.abs(toLocal(it.dt, offset).getUTCHours() - 12);
        const b = toLocal(best.dt, offset).getUTCHours();
        return h < Math.abs(b - 12) ? it : best;
      }, g.items[0]);
    const weather = rep && rep.weather && rep.weather[0] ? rep.weather[0] : {};
    return {
      day: fmt(g.date, { weekday: "short" }).toUpperCase(),
      date: fmt(g.date, { month: "short", day: "numeric" }),
      isToday: localDateKey(g.date) === todayKey,
      hi: fmtTemp(g.tmax),
      lo: fmtTemp(g.tmin),
      cond: capitalize(weather.description || "—"),
      icon: weather.icon,
      main: weather.main,
    };
  });

  els.dailyGrid.innerHTML = days
    .map(
      (d) =>
        '<div class="daily-card' + (d.isToday ? " is-today" : "") + '">' +
        (d.isToday
          ? '<span class="today-tag">Today</span><div class="daily-day">' + esc(d.day) + "</div>"
          : '<div class="daily-day">' + esc(d.day) + "</div>") +
        '<div class="daily-date">' + esc(d.date) + "</div>" +
        '<div class="daily-icon"></div>' +
        '<div class="daily-cond">' + esc(d.cond) + "</div>" +
        '<div class="daily-temps"><span class="hi">' + esc(d.hi) + '</span><span class="lo">' + esc(d.lo) + '</span></div>' +
        "</div>"
    )
    .join("");

  els.dailyGrid.querySelectorAll(".daily-icon").forEach((wrap, i) => {
    wrap.appendChild(weatherIcon(days[i].icon, days[i].main, 58));
  });
}

function renderSunCycle() {
  const data = currentWeatherData();
  if (!data) return;
  const sys = data.sys || {};
  const offset = data.timezone || 0;

  if (sys.sunrise != null && sys.sunset != null) {
    els.sunriseTime.textContent = fmt(toLocal(sys.sunrise, offset), { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();
    els.sunsetTime.textContent = fmt(toLocal(sys.sunset, offset), { hour: "numeric", minute: "2-digit", hour12: true }).toUpperCase();

    const dayMs = (sys.sunset - sys.sunrise) * 1000;
    const h = Math.floor(dayMs / 3600000);
    const m = Math.round((dayMs % 3600000) / 60000);
    els.daylightTime.textContent = h + "h " + m + "m";

    const now = Date.now() / 1000;
    let fraction = (now - sys.sunrise) / (sys.sunset - sys.sunrise);
    fraction = clamp(fraction, 0, 1);
    const left = 5 + fraction * 90;
    els.sunOrb.style.left = left + "%";
    els.sunOrb.setAttribute("aria-label", "Sun position: " + round(fraction * 100) + "% of daylight elapsed");
  } else {
    els.sunriseTime.textContent = na();
    els.sunsetTime.textContent = na();
    els.daylightTime.textContent = na();
    els.sunOrb.style.left = "50%";
    els.sunOrb.setAttribute("aria-label", "Sun position not available");
  }
}

function renderDetails() {
  const data = currentWeatherData();
  if (!data) return;

  const main = data.main || {};
  const wind = data.wind || {};
  const clouds = data.clouds || {};
  const weather = Array.isArray(data.weather) && data.weather[0] ? data.weather[0] : {};
  const isNight = typeof weather.icon === "string" && weather.icon.endsWith("n");

  const items = [];
  if (data.coord) {
    items.push(["Coordinates", data.coord.lat.toFixed(2) + "°, " + data.coord.lon.toFixed(2)]);
  }
  items.push(["Timezone", timezoneLabel(data.timezone)]);
  items.push(["Humidity", main.humidity != null ? main.humidity + "%" : na()]);
  items.push(["Pressure", fmtPressure(main.pressure)]);
  items.push(["Visibility", fmtVisibility(data.visibility)]);
  items.push(["Wind Speed", fmtWind(wind.speed)]);
  items.push(["Wind Direction", windDirection(wind.deg)]);
  if (wind.gust != null) items.push(["Wind Gust", fmtWind(wind.gust)]);
  items.push(["Cloudiness", clouds.all != null ? clouds.all + "%" : na()]);
  items.push(["Feels Like", fmtTempUnit(main.feels_like)]);
  items.push(["Minimum Temperature", fmtTempUnit(main.temp_min)]);
  items.push(["Maximum Temperature", fmtTempUnit(main.temp_max)]);
  items.push(["Day / Night", weather.main ? (isNight ? "Night" : "Day") : na()]);

  els.detailsGrid.innerHTML = items
    .map(
      ([label, value]) =>
        '<div class="detail-item"><span class="detail-label">' + esc(label) + '</span><span class="detail-value">' + esc(value) + "</span></div>"
    )
    .join("");
}

function renderDestinationImages() {
  const container = $("destinationImages");
  if (!container) return;

  if (!state.destinationImages.length) {
    container.innerHTML =
      '<p class="na-note" style="grid-column: 1 / -1;">No destination photos available.</p>';
    return;
  }

  container.innerHTML = state.destinationImages
    .map(
      (img, i) =>
        '<figure class="dest-img" style="--delay:' + i * 80 + 'ms">' +
        '<img src="' + esc(img.thumb) + '" data-full="' + esc(img.url) + '" alt="' + esc(img.alt) + '" loading="lazy" />' +
        '<figcaption>Photo from <a href="' + esc(img.photographerUrl) + '" target="_blank" rel="noopener">' + esc(img.photographer) + '</a></figcaption>' +
        "</figure>"
    )
    .join("");

  // Lightbox on click
  container.querySelectorAll("img").forEach((img) => {
    img.style.cursor = "zoom-in";
    img.addEventListener("click", () => openLightbox(img.dataset.full, img.alt));
  });
}

function openLightbox(src, alt) {
  const overlay = document.createElement("div");
  overlay.className = "lightbox-overlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Image preview");
  overlay.innerHTML =
    '<div class="lightbox-content">' +
    '<img src="' + esc(src) + '" alt="' + esc(alt) + '" />' +
    '<button class="lightbox-close" aria-label="Close">&times;</button>' +
    "</div>";
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add("show"));

  const close = () => {
    overlay.classList.remove("show");
    document.removeEventListener("keydown", escHandler);
    setTimeout(() => overlay.remove(), 300);
  };
  overlay.querySelector(".lightbox-close").addEventListener("click", close);
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });
  const escHandler = (e) => {
    if (e.key === "Escape") {
      close();
      document.removeEventListener("keydown", escHandler);
    }
  };
  document.addEventListener("keydown", escHandler);
}

function renderAll() {
  renderCurrent();
  renderStats();
  renderHourly();
  renderDaily();
  renderSunCycle();
  renderDetails();
  updateWeatherBackground(currentWeatherData());
  startTimers();
}

/* ============================================================
   10. Weather-based background
   ============================================================ */

function resetParticles() {
  els.weatherBg.querySelectorAll(".bg-rain").forEach((n) => (n.innerHTML = ""));
  els.weatherBg.querySelectorAll(".bg-snow").forEach((n) => (n.innerHTML = ""));
  els.weatherBg.querySelectorAll(".bg-stars").forEach((n) => (n.innerHTML = ""));
}

function spawnParticles(container, count, make) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) frag.appendChild(make());
  container.appendChild(frag);
}

function spawnRain() {
  const rain = els.weatherBg.querySelector(".bg-rain");
  spawnParticles(rain, 42, () => {
    const s = document.createElement("span");
    s.className = "raindrop";
    s.style.left = Math.random() * 100 + "%";
    s.style.animationDuration = (0.8 + Math.random() * 0.9).toFixed(2) + "s";
    s.style.animationDelay = (Math.random() * 2).toFixed(2) + "s";
    return s;
  });
}

function spawnSnow() {
  const snow = els.weatherBg.querySelector(".bg-snow");
  spawnParticles(snow, 34, () => {
    const s = document.createElement("span");
    s.className = "snowflake";
    s.style.left = Math.random() * 100 + "%";
    s.style.width = (4 + Math.random() * 4).toFixed(1) + "px";
    s.style.height = s.style.width;
    s.style.animationDuration = (8 + Math.random() * 9).toFixed(1) + "s";
    s.style.animationDelay = (Math.random() * 6).toFixed(1) + "s";
    return s;
  });
}

function spawnStars() {
  const stars = els.weatherBg.querySelector(".bg-stars");
  spawnParticles(stars, 60, () => {
    const s = document.createElement("span");
    s.style.left = Math.random() * 100 + "%";
    s.style.top = Math.random() * 60 + "%";
    s.style.animationDelay = (Math.random() * 4).toFixed(2) + "s";
    return s;
  });
}

/* ============================================================
   10b. Weather-based nature backgrounds (Unsplash)
   ============================================================ */

const WEATHER_BACKGROUNDS = {
  Clear: {
    day: "https://images.unsplash.com/photo-1500382017468-9049fed747ef?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1507400492013-162706c8c05e?w=1920&h=1080&fit=crop&q=80",
  },
  Clouds: {
    day: "https://images.unsplash.com/photo-1534088568595-a066f410bcda?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1534274988757-a28bf1a57c17?w=1920&h=1080&fit=crop&q=80",
  },
  Rain: {
    day: "https://images.unsplash.com/photo-1428591501234-30887fb7098f?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1501691223387-dd0500403074?w=1920&h=1080&fit=crop&q=80",
  },
  Drizzle: {
    day: "https://images.unsplash.com/photo-1501691223387-dd0500403074?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1501691223387-dd0500403074?w=1920&h=1080&fit=crop&q=80",
  },
  Thunderstorm: {
    day: "https://images.unsplash.com/photo-1472145246862-b24cf25c4a36?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1472145246862-b24cf25c4a36?w=1920&h=1080&fit=crop&q=80",
  },
  Snow: {
    day: "https://images.unsplash.com/photo-1491002052546-bf38f186af56?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1491002052546-bf38f186af56?w=1920&h=1080&fit=crop&q=80",
  },
  Mist: {
    day: "https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227?w=1920&h=1080&fit=crop&q=80",
  },
  Fog: {
    day: "https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1485236715568-ddc5ee6ca227?w=1920&h=1080&fit=crop&q=80",
  },
  Haze: {
    day: "https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?w=1920&h=1080&fit=crop&q=80",
  },
  Smoke: {
    day: "https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?w=1920&h=1080&fit=crop&q=80",
  },
  Dust: {
    day: "https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=1920&h=1080&fit=crop&q=80",
  },
  Sand: {
    day: "https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=1920&h=1080&fit=crop&q=80",
  },
  Ash: {
    day: "https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?w=1920&h=1080&fit=crop&q=80",
  },
  Squall: {
    day: "https://images.unsplash.com/photo-1534088568595-a066f410bcda?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1534274988757-a28bf1a57c17?w=1920&h=1080&fit=crop&q=80",
  },
  Tornado: {
    day: "https://images.unsplash.com/photo-1534088568595-a066f410bcda?w=1920&h=1080&fit=crop&q=80",
    night: "https://images.unsplash.com/photo-1534274988757-a28bf1a57c17?w=1920&h=1080&fit=crop&q=80",
  },
};

let bgImageTimer = null;

function setBackgroundByWeather(main, isNight) {
  const bg = els.weatherBg;
  const timeKey = isNight ? "night" : "day";
  const group = WEATHER_BACKGROUNDS[main] || WEATHER_BACKGROUNDS.Clear;
  const url = group[timeKey] || group.day;

  clearTimeout(bgImageTimer);

  const img = new Image();
  img.onload = function () {
    bg.style.transition = "background-image 1.2s ease";
    bg.style.backgroundImage = "linear-gradient(rgba(0,0,0,0.18), rgba(0,0,0,0.18)), url(" + url + ")";
    bg.style.backgroundSize = "cover";
    bg.style.backgroundPosition = "center";
    bg.style.backgroundAttachment = "fixed";
  };
  img.src = url;

  bgImageTimer = setTimeout(function () {
    bg.style.backgroundImage = "linear-gradient(rgba(0,0,0,0.18), rgba(0,0,0,0.18)), url(" + url + ")";
    bg.style.backgroundSize = "cover";
    bg.style.backgroundPosition = "center";
    bg.style.backgroundAttachment = "fixed";
  }, 3000);
}

function updateWeatherBackground(data) {
  if (!data) return;
  const weather = Array.isArray(data.weather) && data.weather[0] ? data.weather[0] : {};
  const main = weather.main || "Clear";
  const isNight = typeof weather.icon === "string" && weather.icon.endsWith("n");

  const bg = els.weatherBg;
  bg.classList.remove("is-sun", "is-cloud", "is-rain", "is-snow", "is-thunder", "is-night");
  resetParticles();

  if (main === "Thunderstorm") {
    bg.classList.add("is-thunder", "is-rain");
    spawnRain();
  } else if (main === "Snow") {
    bg.classList.add("is-snow");
    spawnSnow();
  } else if (main === "Rain" || main === "Drizzle") {
    bg.classList.add("is-rain");
    spawnRain();
  } else if (["Clouds", "Mist", "fog", "Fog", "Haze", "Smoke", "Dust", "Sand", "Ash", "Squall", "Tornado"].includes(main)) {
    bg.classList.add("is-cloud");
  } else if (!isNight) {
    bg.classList.add("is-sun");
  }

  if (isNight) {
    bg.classList.add("is-night");
    spawnStars();
  }

  setBackgroundByWeather(main, isNight);
}

/* ============================================================
   11. Loading & loading a location
   ============================================================ */

async function getWeatherByCity(city) {
  const query = String(city || "").trim();
  if (!query) {
    showToast("Please enter a city or location name.", "info");
    return;
  }
  state.lastSelected = { mode: "name", value: query };
  persistLastSelected();
  await loadWeather({ q: query }, query);
}

async function getWeatherByCoordinates(lat, lon) {
  if (lat == null || lon == null || isNaN(lat) || isNaN(lon)) {
    showToast("Invalid coordinates received.", "error");
    return;
  }
  state.lastSelected = { mode: "coords", lat, lon };
  persistLastSelected();
  await loadWeather({ lat, lon }, null);
}

async function loadWeather(params, label) {
  showLoading();
  try {
    const data = await fetchLocationData(params);
    state.current = data.current;
    state.forecast = data.forecast;
    state.lastUpdatedAt = Date.now();
    renderAll();
    els.lastUpdated.textContent = "just now";
    const locationName = label || (state.current && state.current.name) || "";
    if (els.destLocationName) els.destLocationName.textContent = locationName;
    if (label) {
      els.heroHint.textContent = "Showing live weather for " + label + " · Last updated " + timeAgo();
      // Fetch destination images in background
      fetchDestinationImages(label).then((imgs) => {
        state.destinationImages = imgs;
        renderDestinationImages();
      });
    } else {
      els.heroHint.textContent = "Live weather at your location · Last updated " + timeAgo();
      // Try to get location name for images
      if (state.current && state.current.name) {
        fetchDestinationImages(state.current.name).then((imgs) => {
          state.destinationImages = imgs;
          renderDestinationImages();
        });
      }
    }
    hideToast();
  } catch (err) {
    showToast(err && err.message ? err.message : "Unable to load weather data. Please try again.", "error");
    showUnavailableState(
      err && err.message
        ? err.message
        : "Unable to load weather data. Please check your connection and try again."
    );
  }
}

function timeAgo() {
  if (!state.lastUpdatedAt) return "";
  const mins = Math.floor((Date.now() - state.lastUpdatedAt) / 60000);
  if (mins <= 1) return "just now";
  if (mins < 60) return mins + " min ago";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h + "h " + m + "m ago";
}

function loadCurrentLocationData() {
  if (state.current && state.current.coord) {
    return getWeatherByCoordinates(state.current.coord.lat, state.current.coord.lon);
  }
  return loadWeather({ q: DEFAULT_CITY }, DEFAULT_CITY);
}

/* ============================================================
   12. Refresh
   ============================================================ */

async function refreshWeather() {
  const btn = els.refreshBtn;
  btn.classList.add("is-spinning");
  btn.disabled = true;
  try {
    if (state.current && state.current.coord) {
      await loadWeather({ lat: state.current.coord.lat, lon: state.current.coord.lon }, null);
    } else {
      await loadWeather({ q: DEFAULT_CITY }, DEFAULT_CITY);
    }
  } finally {
    btn.classList.remove("is-spinning");
    btn.disabled = false;
  }
}

/* ============================================================
   13. Timers (live clock + last updated)
   ============================================================ */

function startTimers() {
  clearInterval(state.clockInterval);
  clearInterval(state.lastUpdatedInterval);

  state.clockInterval = setInterval(() => {
    if (!state.current) return;
    const offset = state.current.timezone || 0;
    els.currentLocalTime.textContent = fmt(toLocal(nowLocalTs(offset), 0), {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    });
  }, 30000);

  state.lastUpdatedInterval = setInterval(() => {
    els.lastUpdated.textContent = timeAgo();
  }, 30000);
}

/* ============================================================
   14. Favorites
   ============================================================ */

function favoriteKeyFor(data) {
  return data && data.coord ? data.coord.lat.toFixed(2) + "," + data.coord.lon.toFixed(2) : null;
}

function persistFavorites() {
  try {
    localStorage.setItem(STORAGE_KEYS.favorites, JSON.stringify(state.favorites));
  } catch (e) {
    /* storage may be unavailable — non-fatal */
  }
}

function loadFavorites() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.favorites);
    const parsed = raw ? JSON.parse(raw) : [];
    state.favorites = Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    state.favorites = [];
  }
}

function isFavorite(data) {
  const key = favoriteKeyFor(data);
  return !!key && state.favorites.some((f) => f.key === key);
}

function toggleFavorite() {
  const data = currentWeatherData();
  if (!data) return;

  const key = favoriteKeyFor(data);
  if (!key) {
    showToast("This location cannot be saved.", "error");
    return;
  }

  const idx = state.favorites.findIndex((f) => f.key === key);
  if (idx >= 0) {
    state.favorites.splice(idx, 1);
    persistFavorites();
    showToast(data.name + " removed from favorites.", "success");
  } else {
    const fav = {
      key,
      name: data.name || "Unknown",
      country: (data.sys && data.sys.country) || "",
      lat: data.coord.lat,
      lon: data.coord.lon,
    };
    state.favorites.push(fav);
    persistFavorites();
    showToast(fav.name + " added to favorites.", "success");
  }
  updateSaveButtonState();
  renderFavorites().catch(() => {});
}

function updateSaveButtonState() {
  const saved = isFavorite(currentWeatherData());
  if (els.currentActions) els.currentActions.classList.toggle("is-saved", saved);
  const label = els.saveFavoriteBtn && els.saveFavoriteBtn.querySelector("span");
  if (label) label.textContent = saved ? "Saved to Favorites" : "Save Location";
}

function removeFavorite(key) {
  state.favorites = state.favorites.filter((f) => f.key !== key);
  persistFavorites();
  renderFavorites().catch(() => {});
  updateSaveButtonState();
}

async function renderFavorites() {
  if (!state.favorites.length) {
    els.favEmpty.hidden = false;
    els.favGrid.innerHTML = "";
    return;
  }
  els.favEmpty.hidden = true;

  const results = await Promise.allSettled(
    state.favorites.map((f) => fetchCurrentWeather({ lat: f.lat, lon: f.lon }))
  );

  const cards = state.favorites.map((f, i) => {
    const r = results[i];
    let html = "";
    if (r.status === "fulfilled" && r.value && r.value.main) {
      const d = r.value;
      const weather = d.weather && d.weather[0] ? d.weather[0] : {};
      html =
        '<div class="fav-card">' +
        '<div class="fav-top">' +
        '<div class="fav-loc"><h3>' + esc(d.name || f.name) + "</h3>" +
        "<p>" + esc(d.sys && d.sys.country ? d.sys.country : f.country) + "</p>" +
        '<p class="fav-cond">' + esc(capitalize(weather.description || "—")) + "</p></div>" +
        '<div class="fav-icon"></div>' +
        "</div>" +
        '<div class="fav-temp">' + fmtTemp(d.main.temp) + "</div>" +
        '<div class="fav-actions">' +
        '<button class="btn btn-primary btn-sm" data-fav-view="' + esc(f.key) + '">View</button>' +
        '<button class="btn btn-danger btn-sm" data-fav-remove="' + esc(f.key) + '">Remove</button>' +
        "</div></div>";
    } else {
      html =
        '<div class="fav-card">' +
        '<div class="fav-loc"><h3>' + esc(f.name) + "</h3>" +
        "<p>" + esc(f.country) + "</p></div>" +
        '<p class="fav-cond">' + na() + "</p>" +
        '<div class="fav-actions">' +
        '<button class="btn btn-outline btn-sm" data-fav-view="' + esc(f.key) + '">View</button>' +
        '<button class="btn btn-danger btn-sm" data-fav-remove="' + esc(f.key) + '">Remove</button>' +
        "</div></div>";
    }
    return html;
  });

  els.favGrid.innerHTML = cards.join("");
  els.favGrid.querySelectorAll(".fav-icon").forEach((wrap, i) => {
    const r = results[i];
    if (r.status === "fulfilled" && r.value && r.value.weather && r.value.weather[0]) {
      wrap.appendChild(weatherIcon(r.value.weather[0].icon, r.value.weather[0].main, 56));
    }
  });
}

function favView(fav) {
  getWeatherByCoordinates(fav.lat, fav.lon);
  document.getElementById("current-weather").scrollIntoView({ behavior: "smooth" });
}

/* ============================================================
   15. Temperature unit
   ============================================================ */

function persistUnit() {
  try {
    localStorage.setItem(STORAGE_KEYS.unit, state.unit);
  } catch (e) { /* ignore */ }
}

function applyUnitUI() {
  els.unitC.classList.toggle("active", state.unit === "metric");
  els.unitF.classList.toggle("active", state.unit === "imperial");
  els.unitC.setAttribute("aria-pressed", String(state.unit === "metric"));
  els.unitF.setAttribute("aria-pressed", String(state.unit === "imperial"));
}

function setTemperatureUnit(unit) {
  if (unit !== "metric" && unit !== "imperial") return;
  state.unit = unit;
  persistUnit();
  applyUnitUI();
  if (state.current) renderAll();
}

function toggleTemperatureUnit() {
  setTemperatureUnit(state.unit === "metric" ? "imperial" : "metric");
}

/* ============================================================
   16. Theme
   ============================================================ */

function persistTheme() {
  try {
    localStorage.setItem(STORAGE_KEYS.theme, state.theme);
  } catch (e) { /* ignore */ }
}

function applyTheme() {
  els.body.setAttribute("data-theme", state.theme);
  els.themeToggle.setAttribute("aria-label", state.theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.theme === "dark" ? "#0a1a33" : "#eaf1fa");
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  persistTheme();
  applyTheme();
}

/* ============================================================
   17. Geolocation
   ============================================================ */

function useMyLocation() {
  if (!("geolocation" in navigator)) {
    showToast("Geolocation is not supported by this browser. Please search for your city manually.", "info");
    return;
  }
  showToast("Locating you…", "info");
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      getWeatherByCoordinates(pos.coords.latitude, pos.coords.longitude);
    },
    (err) => {
      let msg = "Location permission was denied. Please search for your city manually.";
      if (err && err.code === 1) {
        msg = "Location permission was denied. Please search for your city manually.";
      } else if (err && err.code === 2) {
        msg = "Your location is currently unavailable. Please search for your city manually.";
      } else if (err && err.code === 3) {
        msg = "Locating timed out. Please search for your city manually.";
      }
      showToast(msg, "error");
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }
  );
}

/* ============================================================
   18. Navigation / mobile menu / overlay
   ============================================================ */

function openMobileNav() {
  els.mainNav.classList.add("open");
  els.hamburger.setAttribute("aria-expanded", "true");
  document.body.style.overflow = "hidden";
}

function closeMobileNav() {
  els.mainNav.classList.remove("open");
  els.hamburger.setAttribute("aria-expanded", "false");
  document.body.style.overflow = "";
}

function openSearchOverlay() {
  els.searchOverlay.classList.add("open");
  els.searchOverlay.setAttribute("aria-hidden", "false");
  document.body.style.overflow = "hidden";
  setTimeout(() => els.mobileSearchInput && els.mobileSearchInput.focus(), 120);
}

function closeSearchOverlay() {
  els.searchOverlay.classList.remove("open");
  els.searchOverlay.setAttribute("aria-hidden", "true");
  document.body.style.overflow = "";
}

/* ============================================================
   19. Event bindings
   ============================================================ */

function bindEvents() {
  els.searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    getWeatherByCity(els.searchInput.value);
  });

  els.mobileSearchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = els.mobileSearchInput.value;
    closeSearchOverlay();
    getWeatherByCity(q);
  });

  els.locateBtn.addEventListener("click", useMyLocation);
  els.headerLocationBtn.addEventListener("click", useMyLocation);

  els.refreshBtn.addEventListener("click", refreshWeather);
  els.saveFavoriteBtn.addEventListener("click", toggleFavorite);

  els.unitC.addEventListener("click", () => setTemperatureUnit("metric"));
  els.unitF.addEventListener("click", () => setTemperatureUnit("imperial"));
  els.themeToggle.addEventListener("click", toggleTheme);

  els.hamburger.addEventListener("click", (e) => {
    e.stopPropagation();
    if (els.mainNav.classList.contains("open")) closeMobileNav();
    else openMobileNav();
  });
  els.navClose.addEventListener("click", closeMobileNav);

  els.drawerSearchBtn.addEventListener("click", () => {
    closeMobileNav();
    openSearchOverlay();
  });
  els.drawerLocationBtn.addEventListener("click", () => {
    closeMobileNav();
    useMyLocation();
  });

  els.headerSearchBtn.addEventListener("click", openSearchOverlay);
  els.searchClose.addEventListener("click", closeSearchOverlay);
  els.searchOverlay.addEventListener("click", (e) => {
    if (e.target === els.searchOverlay) closeSearchOverlay();
  });

  document.querySelectorAll(".nav-link").forEach((link) => {
    link.addEventListener("click", () => {
      closeMobileNav();
      document.querySelectorAll(".nav-link").forEach((l) => l.classList.remove("active"));
      link.classList.add("active");
    });
  });

  document.addEventListener("click", (e) => {
    if (
      els.mainNav.classList.contains("open") &&
      !els.mainNav.contains(e.target) &&
      e.target !== els.hamburger &&
      !els.hamburger.contains(e.target)
    ) {
      closeMobileNav();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeMobileNav();
      closeSearchOverlay();
      hideToast();
    }
  });

  els.toastClose.addEventListener("click", hideToast);

  els.detailsToggle.addEventListener("click", () => {
    const open = els.detailsToggle.getAttribute("aria-expanded") === "true";
    els.detailsToggle.setAttribute("aria-expanded", String(!open));
    els.detailsPanel.hidden = open;
  });

  els.favGrid.addEventListener("click", (e) => {
    const view = e.target.closest("[data-fav-view]");
    const remove = e.target.closest("[data-fav-remove]");
    if (remove) {
      removeFavorite(remove.getAttribute("data-fav-remove"));
      return;
    }
    if (view) {
      const fav = state.favorites.find((f) => f.key === view.getAttribute("data-fav-view"));
      if (fav) favView(fav);
    }
  });

  window.addEventListener("scroll", () => {
    const links = document.querySelectorAll(".nav-link");
    let current = "home";
    const marker = document.getElementById("current-weather");
    if (marker && marker.getBoundingClientRect().top <= 120) current = "current-weather";
    const marker2 = document.getElementById("hourly");
    if (marker2 && marker2.getBoundingClientRect().top <= 120) current = "hourly";
    const marker3 = document.getElementById("favorites");
    if (marker3 && marker3.getBoundingClientRect().top <= 120) current = "favorites";
    const marker4 = document.getElementById("about");
    if (marker4 && marker4.getBoundingClientRect().top <= 120) current = "about";
    links.forEach((l) => l.classList.toggle("active", l.getAttribute("href") === "#" + current));
  });
}

/* ============================================================
   20. Last selected city persistence
   ============================================================ */

function persistLastSelected() {
  try {
    localStorage.setItem(STORAGE_KEYS.lastSelected, JSON.stringify(state.lastSelected));
  } catch (e) { /* ignore */ }
}

function restoreLastSelected() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.lastSelected);
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && parsed.mode === "coords" && !isNaN(parsed.lat) && !isNaN(parsed.lon)) {
      return { mode: "coords", lat: Number(parsed.lat), lon: Number(parsed.lon) };
    }
    if (parsed && parsed.mode === "name" && typeof parsed.value === "string" && parsed.value.trim()) {
      return { mode: "name", value: parsed.value };
    }
  } catch (e) { /* ignore */ }
  return null;
}

/* ============================================================
   21. Init
   ============================================================ */

function init() {
  // Theme
  try {
    const savedTheme = localStorage.getItem(STORAGE_KEYS.theme);
    state.theme = savedTheme === "light" ? "light" : "dark";
  } catch (e) { /* ignore */ }
  applyTheme();

  // Unit
  try {
    const savedUnit = localStorage.getItem(STORAGE_KEYS.unit);
    state.unit = savedUnit === "imperial" ? "imperial" : "metric";
  } catch (e) { /* ignore */ }
  applyUnitUI();

  loadFavorites();
  renderFavorites().catch(() => {});

  bindEvents();

  const last = restoreLastSelected();
  if (last && last.mode === "coords") {
    getWeatherByCoordinates(last.lat, last.lon);
  } else if (last && last.mode === "name") {
    getWeatherByCity(last.value);
  } else {
    getWeatherByCity(DEFAULT_CITY);
  }
}

document.addEventListener("DOMContentLoaded", init);

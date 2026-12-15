const CATEGORY_LABELS = {
  all: "All",
  videos: "Videos",
  news: "News",
  papers: "Papers",
  newsletter: "Newsletter",
};

const PAGE_SIZE = 12;

const state = {
  items: [],
  featured: [],
  leaderboards: [],
  lbGroup: "all",
  bestPicks: null,
  openPatterns: [],
  pickLicense: "closed",
  compare: [],
  modelsIndex: [],
  tab: "feed",
  pagerVisible: false,
  feedEmptyHidden: true,
  health: null,
  seenTs: null,
  generatedAt: null,
  saved: new Set(),
  savedOnly: false,
  category: "all",
  source: "",
  query: "",
  page: 1,
};

const els = {
  timeline: document.getElementById("timeline"),
  empty: document.getElementById("empty"),
  status: document.getElementById("status"),
  updated: document.getElementById("updated"),
  search: document.getElementById("search"),
  sourceFilter: document.getElementById("source-filter"),
  categoryFilters: document.getElementById("category-filters"),
  savedToggle: document.getElementById("saved-toggle"),
  resetFilters: document.getElementById("reset-filters"),
  emptyText: document.getElementById("empty-text"),
  emptyClear: document.getElementById("empty-clear"),
  featured: document.getElementById("featured"),
  featuredList: document.getElementById("featured-list"),
  pagination: document.getElementById("pagination"),
  prevPage: document.getElementById("prev-page"),
  nextPage: document.getElementById("next-page"),
  pageLabel: document.getElementById("page-label"),
  leaderboards: document.getElementById("leaderboards"),
  lbFilters: document.getElementById("lb-filters"),
  lbGrid: document.getElementById("lb-grid"),
  bestPicks: document.getElementById("best-picks"),
  picksGrid: document.getElementById("picks-grid"),
  picksUpdated: document.getElementById("picks-updated"),
  compare: document.getElementById("compare"),
  compareSlots: document.getElementById("compare-slots"),
  compareAdd: document.getElementById("compare-add"),
  compareCopy: document.getElementById("compare-copy"),
  compareClear: document.getElementById("compare-clear"),
  compareHint: document.getElementById("compare-hint"),
  compareHead: document.getElementById("compare-head"),
  compareBody: document.getElementById("compare-body"),
  popularCompare: document.getElementById("popular-compare"),
  feedControls: document.getElementById("feed-controls"),
  feedMeta: document.getElementById("feed-meta"),
  themeToggle: document.getElementById("theme-toggle"),
  refreshPill: document.getElementById("refresh-pill"),
  freshness: document.getElementById("freshness"),
  freshnessText: document.getElementById("freshness-text"),
  health: document.getElementById("health"),
};

function updateThemeToggle() {
  if (!els.themeToggle) return;
  const dark = document.documentElement.dataset.theme === "dark";
  els.themeToggle.setAttribute(
    "aria-label",
    dark ? "Switch to light theme" : "Switch to dark theme",
  );
  els.themeToggle.title = dark ? "Switch to light theme" : "Switch to dark theme";
  const icon = els.themeToggle.querySelector(".theme-icon");
  if (icon) icon.textContent = dark ? "☀" : "☾";
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("theme", theme);
  updateThemeToggle();
  document.dispatchEvent(new Event("themechange"));
}

function initTheme() {
  const savedRaw = localStorage.getItem("theme");
  const saved = savedRaw === "light" || savedRaw === "dark" ? savedRaw : null;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme =
    document.documentElement.dataset.theme ||
    saved ||
    (prefersDark ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  updateThemeToggle();
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const onChange = (event) => {
    if (localStorage.getItem("theme")) return;
    document.documentElement.dataset.theme = event.matches ? "dark" : "light";
    updateThemeToggle();
    document.dispatchEvent(new Event("themechange"));
  };
  if (media.addEventListener) media.addEventListener("change", onChange);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatDate(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function formatWhen(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  if (abs < 60 * 1000) return "just now";
  const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  if (abs < 60 * 60 * 1000) {
    return relative.format(Math.round(diff / (60 * 1000)), "minute");
  }
  if (abs < 24 * 60 * 60 * 1000) {
    return relative.format(Math.round(diff / (60 * 60 * 1000)), "hour");
  }
  if (abs < 7 * 24 * 60 * 60 * 1000) {
    return relative.format(Math.round(diff / (24 * 60 * 60 * 1000)), "day");
  }
  return formatDate(iso);
}

function safeHref(url) {
  try {
    const parsed = new URL(String(url || ""), location.href);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    /* invalid URL */
  }
  return "#";
}

function readFiltersFromUrl() {
  const params = new URLSearchParams(location.search);
  const query = (params.get("q") || "").trim();
  state.query = query.toLowerCase();
  if (els.search) els.search.value = query;
  const category = params.get("category");
  state.category =
    category && Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)
      ? category
      : "all";
  state.savedOnly = params.get("saved") === "1";
  const source = params.get("source") || "";
  state.source = state.items.some((item) => item.source === source) ? source : "";
  const board = params.get("board") || "";
  const groups = new Set(
    state.leaderboards.map((lb) => lb.group).filter(Boolean),
  );
  state.lbGroup = board && groups.has(board) ? board : "all";
  const page = Number.parseInt(params.get("page") || "1", 10);
  state.page = Number.isFinite(page) && page > 0 ? page : 1;
}

function writeFiltersToUrl() {
  try {
    const params = new URLSearchParams(location.search);
    if (state.query) params.set("q", state.query);
    else params.delete("q");
    if (state.category !== "all") params.set("category", state.category);
    else params.delete("category");
    if (state.source) params.set("source", state.source);
    else params.delete("source");
    if (state.savedOnly) params.set("saved", "1");
    else params.delete("saved");
    if (state.lbGroup !== "all") params.set("board", state.lbGroup);
    else params.delete("board");
    if (state.page > 1) params.set("page", String(state.page));
    else params.delete("page");
    const search = params.toString();
    const next =
      location.pathname + (search ? `?${search}` : "") + location.hash;
    history.replaceState(null, "", next);
  } catch {
    /* ignore */
  }
}

function hasActiveFilters() {
  return Boolean(
    state.query ||
      state.category !== "all" ||
      state.source ||
      state.savedOnly,
  );
}

function categoryOf(item) {
  return item.category || "news";
}

function matches(item, options = {}) {
  if (state.savedOnly && !state.saved.has(item.id)) {
    return false;
  }
  if (
    !options.ignoreCategory &&
    state.category !== "all" &&
    categoryOf(item) !== state.category
  ) {
    return false;
  }
  if (state.source && item.source !== state.source) {
    return false;
  }
  if (state.query) {
    const haystack = [
      item.title,
      item.source,
      item.summary,
      item.channel,
      CATEGORY_LABELS[categoryOf(item)] || categoryOf(item),
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(state.query)) return false;
  }
  return true;
}

function highlightText(text, query) {
  const raw = String(text ?? "");
  const needle = String(query || "").toLowerCase();
  if (!needle) return escapeHtml(raw);
  const lower = raw.toLowerCase();
  let out = "";
  let pos = 0;
  let idx = lower.indexOf(needle, pos);
  if (idx === -1) return escapeHtml(raw);
  while (idx !== -1) {
    out += escapeHtml(raw.slice(pos, idx));
    out += `<mark class="hl">${escapeHtml(raw.slice(idx, idx + needle.length))}</mark>`;
    pos = idx + needle.length;
    idx = lower.indexOf(needle, pos);
  }
  out += escapeHtml(raw.slice(pos));
  return out;
}

function dayKeyOf(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;
}

function dayLabelOf(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const today = new Date();
  const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round(
    (startOfDay(today) - startOfDay(date)) / (24 * 60 * 60 * 1000),
  );
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  const sameYear = date.getFullYear() === today.getFullYear();
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

const TABS = ["feed", "best-picks", "leaderboards", "compare"];

function tabFromHash() {
  const hash = location.hash || "";
  if (hash.startsWith("#compare")) return "compare";
  if (hash.startsWith("#best-picks")) return "best-picks";
  if (hash.startsWith("#leaderboards")) return "leaderboards";
  return "feed";
}

function syncTabVisibility() {
  const t = state.tab;
  const feed = t === "feed";
  if (els.feedControls) els.feedControls.hidden = !feed;
  if (els.feedMeta) els.feedMeta.hidden = !feed;
  els.timeline.hidden = !feed;
  els.pagination.hidden = !feed || !state.pagerVisible;
  els.empty.hidden = !feed || state.feedEmptyHidden;
  els.featured.hidden = !feed || !state.featured.length;
  if (els.bestPicks) els.bestPicks.hidden = t !== "best-picks" || !els.bestPicks.dataset.ready;
  if (els.leaderboards) els.leaderboards.hidden = t !== "leaderboards" || !els.leaderboards.dataset.ready;
  if (els.compare) els.compare.hidden = t !== "compare" || !els.compare.dataset.ready;
  document.querySelectorAll(".site-nav a[data-tab]").forEach((a) => {
    const active = a.dataset.tab === t;
    a.classList.toggle("active", active);
    if (active) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

function showTab(tab, options) {
  if (!TABS.includes(tab)) tab = "feed";
  state.tab = tab;
  syncTabVisibility();
  if (!options || options.scroll !== false) {
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion() ? "auto" : "smooth",
    });
  }
}

function renderCategories(items) {
  const counts = { all: 0 };
  for (const item of items) {
    if (!matches(item, { ignoreCategory: true })) continue;
    counts.all += 1;
    const cat = categoryOf(item);
    counts[cat] = (counts[cat] || 0) + 1;
  }
  const order = ["all", "videos", "news", "papers", "newsletter"].filter(
    (key) => key === "all" || counts[key],
  );
  els.categoryFilters.innerHTML = order
    .map(
      (key) => `
      <button
        type="button"
        class="chip"
        data-category="${key}"
        aria-pressed="${state.category === key}"
      >${escapeHtml(CATEGORY_LABELS[key] || key)} (${counts[key] || 0})</button>`,
    )
    .join("");
}

function renderSavedToggle() {
  if (!els.savedToggle) return;
  const count = state.saved.size;
  els.savedToggle.textContent = `★ Saved (${count})`;
  els.savedToggle.setAttribute("aria-pressed", String(state.savedOnly));
  els.savedToggle.disabled = count === 0 && !state.savedOnly;
}

function renderSources(items) {
  const sources = [...new Set(items.map((item) => item.source))].sort();
  const options = ['<option value="">All sources</option>'].concat(
    sources.map(
      (source) =>
        `<option value="${escapeHtml(source)}"${
          state.source === source ? " selected" : ""
        }>${escapeHtml(source)}</option>`,
    ),
  );
  els.sourceFilter.innerHTML = options.join("");
}

function renderFeatured() {
  if (!state.featured.length) {
    syncTabVisibility();
    return;
  }
  els.featuredList.innerHTML = state.featured
    .map(
      (link) => `
      <a class="featured-card reveal" href="${escapeHtml(safeHref(link.url))}" target="_blank" rel="noopener noreferrer">
        <strong>${escapeHtml(link.name)}</strong>
        <span>${escapeHtml(link.description || link.url)}</span>
      </a>`,
    )
    .join("");
  syncTabVisibility();
}

function formatScore(value) {
  if (typeof value !== "number" || Number.isNaN(value)) return "";
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function renderLeaderboards() {
  if (!state.leaderboards.length) return;
  els.leaderboards.dataset.ready = "1";
  const groups = [
    ...new Set(state.leaderboards.map((lb) => lb.group).filter(Boolean)),
  ];
  if (state.lbGroup !== "all" && !groups.includes(state.lbGroup)) {
    state.lbGroup = "all";
  }
  if (els.lbFilters) {
    if (groups.length > 1) {
      const counts = new Map();
      for (const lb of state.leaderboards) {
        if (lb.group) counts.set(lb.group, (counts.get(lb.group) || 0) + 1);
      }
      const chip = (key, label, count) => `
        <button
          type="button"
          class="chip chip-sm"
          data-lb-group="${escapeHtml(key)}"
          aria-pressed="${state.lbGroup === key}"
        >${escapeHtml(label)} (${count})</button>`;
      els.lbFilters.innerHTML =
        chip("all", "All boards", state.leaderboards.length) +
        groups
          .map((group) => chip(group, group, counts.get(group) || 0))
          .join("");
      els.lbFilters.hidden = false;
    } else {
      els.lbFilters.innerHTML = "";
      els.lbFilters.hidden = true;
    }
  }
  const boards =
    state.lbGroup === "all"
      ? state.leaderboards
      : state.leaderboards.filter((lb) => lb.group === state.lbGroup);
  els.lbGrid.innerHTML = boards
    .map((lb) => {
      const variant = lb.variant
        ? `<span class="badge lb-variant">${escapeHtml(lb.variant)}</span>`
        : "";
      const group = lb.group
        ? `<span class="lb-group">${escapeHtml(lb.group)}</span>`
        : "";
      const note = lb.note
        ? `<p class="lb-note">${escapeHtml(lb.note)}</p>`
        : "";
      const scoreLabel = lb.score_label
        ? `<div class="lb-score-label muted">${escapeHtml(lb.score_label)}</div>`
        : "";
      const entries = (lb.entries || [])
        .map((entry) => {
          const creator = entry.creator
            ? `<span class="lb-creator">${escapeHtml(entry.creator)}</span>`
            : "";
          const score =
            entry.score != null && entry.score !== ""
              ? `<span class="lb-score">${escapeHtml(formatScore(entry.score))}</span>`
              : "";
          let delta = "";
          if (typeof entry.rank_delta === "number" && entry.rank_delta !== 0) {
            const up = entry.rank_delta > 0;
            delta = `<span class="lb-delta ${up ? "up" : "down"}" title="Previous rank #${
              entry.previous_rank
            }">${up ? "↑" : "↓"}${Math.abs(entry.rank_delta)}</span>`;
          }
          return `<li>
            <span class="lb-rank">${escapeHtml(entry.rank)}</span>
            <span class="lb-name">${escapeHtml(entry.name)}${creator}</span>
            <span class="lb-score-wrap">${score}${delta}</span>
          </li>`;
        })
        .join("");
      return `
        <article class="lb-card reveal">
          <header class="lb-card-head">
            <div>
              <h3 class="lb-title">${escapeHtml(lb.label)}</h3>
              ${group}
            </div>
            ${variant}
          </header>
          ${note}
          ${scoreLabel}
          <ol class="lb-list">${entries}</ol>
          ${
            lb.fetched_at
              ? `<p class="lb-asof">As of ${escapeHtml(formatWhen(lb.fetched_at))}</p>`
              : ""
          }
          <a class="lb-link" href="${escapeHtml(safeHref(lb.url))}" target="_blank" rel="noopener noreferrer">View leaderboard →</a>
        </article>`;
    })
    .join("");
  syncTabVisibility();
}

function normalizeModelName(name) {
  return String(name || "")
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/,\s*default fallback\s*$/i, "")
    .replace(/\s+(?:max|high|xhigh|medium|low|minimal|none)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function slugifyModel(name) {
  return normalizeModelName(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

function isOpenBoard(lb) {
  return (
    /(^|-)open$/i.test(String(lb.id || "")) ||
    /open\s*weights/i.test(String(lb.variant || ""))
  );
}

function isOpenModel(name, openNames) {
  const norm = normalizeModelName(name).toLowerCase();
  if (openNames && openNames.has(norm)) return true;
  const hay = String(name || "").toLowerCase();
  for (const pat of state.openPatterns) {
    if (pat && hay.includes(String(pat).toLowerCase())) return true;
  }
  return false;
}

function buildModelsIndex() {
  const openNames = new Set();
  for (const lb of state.leaderboards) {
    if (!isOpenBoard(lb)) continue;
    for (const entry of lb.entries || []) {
      const norm = normalizeModelName(entry.name).toLowerCase();
      if (norm) openNames.add(norm);
    }
  }
  const map = new Map();
  for (const lb of state.leaderboards) {
    for (const entry of lb.entries || []) {
      const norm = normalizeModelName(entry.name);
      if (!norm) continue;
      if (!map.has(norm)) {
        map.set(norm, {
          name: norm,
          display: norm,
          creator: entry.creator || "",
          open: entry.open === true || isOpenModel(entry.name, openNames),
          boards: [],
          mentions: 0,
        });
      }
      const rec = map.get(norm);
      rec.boards.push({
        boardId: lb.id,
        label: lb.label,
        variant: lb.variant || "",
        group: lb.group || "",
        rank: entry.rank,
        score: entry.score,
        scoreLabel: lb.score_label || "",
        url: lb.url,
      });
      if (!rec.creator && entry.creator) rec.creator = entry.creator;
      if (entry.open === true || isOpenModel(entry.name, openNames)) rec.open = true;
    }
  }
  // Feed mentions: title contains normalized model (min 4 chars to avoid noise).
  const titles = state.items.map((it) => String(it.title || "").toLowerCase());
  for (const rec of map.values()) {
    const needle = rec.name.toLowerCase();
    if (needle.length < 4) continue;
    let count = 0;
    for (const t of titles) {
      if (t.includes(needle)) count += 1;
    }
    rec.mentions = count;
  }
  state.modelsIndex = [...map.values()].sort((a, b) => {
    if (b.boards.length !== a.boards.length) return b.boards.length - a.boards.length;
    return a.name.localeCompare(b.name);
  });
}

function pickWinner(task, license) {
  if (license === "open") return task.open_winner || null;
  return task.closed_winner || null;
}

function renderBestPicks() {
  if (!els.picksGrid) return;
  const picks = state.bestPicks;
  if (!picks || !Array.isArray(picks.tasks) || !picks.tasks.length) return;
  els.bestPicks.dataset.ready = "1";
  document.querySelectorAll(".seg-btn[data-license]").forEach((btn) => {
    const active = btn.dataset.license === state.pickLicense;
    btn.setAttribute("aria-pressed", active ? "true" : "false");
    btn.classList.toggle("active", active);
  });
  els.picksGrid.innerHTML = picks.tasks
    .map((task) => {
      const winner = pickWinner(task, state.pickLicense);
      const licenseBadge =
        state.pickLicense === "open"
          ? '<span class="badge badge-open">Open</span>'
          : '<span class="badge badge-closed">Closed</span>';
      if (!winner) {
        return `
        <article class="pick-card reveal visible">
          <header class="pick-head">
            <span class="pick-icon" aria-hidden="true">${escapeHtml(task.icon || "◆")}</span>
            <div><h3 class="pick-task">${escapeHtml(task.label)}</h3>
            <span class="muted pick-bench">${escapeHtml(task.benchmark || "")}</span></div>
            ${licenseBadge}
          </header>
          <p class="pick-empty muted">No verified ${escapeHtml(state.pickLicense)} pick yet — see the benchmark ranking.</p>
          ${task.benchmark_url ? `<a class="lb-link" href="${escapeHtml(safeHref(task.benchmark_url))}" target="_blank" rel="noopener noreferrer">View benchmark →</a>` : ""}
        </article>`;
      }
      const runner = task.runner_up
        ? `<div class="pick-runner muted">Runner-up: ${escapeHtml(task.runner_up.model || "")}${task.runner_up.score ? ` · ${escapeHtml(task.runner_up.score)}` : ""}</div>`
        : "";
      return `
        <article class="pick-card reveal visible">
          <header class="pick-head">
            <span class="pick-icon" aria-hidden="true">${escapeHtml(task.icon || "◆")}</span>
            <div><h3 class="pick-task">${escapeHtml(task.label)}</h3>
            <span class="muted pick-bench">${escapeHtml(task.benchmark || "")}</span></div>
            ${licenseBadge}
          </header>
          <p class="pick-use">Use <strong>${escapeHtml(winner.model)}</strong> for ${escapeHtml(task.label.toLowerCase())}</p>
          <div class="pick-meta">
            <span class="pick-score">${escapeHtml(winner.score || "")}</span>
            <span class="muted">${escapeHtml(winner.developer || "")}${winner.released ? ` · ${escapeHtml(winner.released)}` : ""}</span>
          </div>
          ${runner}
          ${task.source_note ? `<p class="pick-src muted">${escapeHtml(task.source_note)}</p>` : ""}
          <div class="pick-links">
            ${task.benchmark_url ? `<a class="lb-link" href="${escapeHtml(safeHref(task.benchmark_url))}" target="_blank" rel="noopener noreferrer">Benchmark →</a>` : ""}
            <button type="button" class="lb-link pick-compare" data-model="${escapeHtml(winner.model)}">Compare →</button>
          </div>
        </article>`;
    })
    .join("");
  if (els.picksUpdated) {
    els.picksUpdated.textContent = picks.updated_at
      ? `Picks curated ${formatDate(picks.updated_at)} · benchmark winners refresh live from Epoch AI, media winners from Artificial Analysis.`
      : "";
  }
  syncTabVisibility();
}

function compareEntryFor(modelName, boardId) {
  const lb = state.leaderboards.find((b) => b.id === boardId);
  if (!lb) return null;
  const norm = normalizeModelName(modelName).toLowerCase();
  for (const e of lb.entries || []) {
    if (normalizeModelName(e.name).toLowerCase() === norm) return e;
  }
  return null;
}

function defaultCompareSelection() {
  const top = state.modelsIndex.slice(0, 3).map((m) => m.name);
  return top;
}

function readCompareFromHash() {
  try {
    const hash = location.hash || "";
    const qIndex = hash.indexOf("?");
    if (!hash.startsWith("#compare") || qIndex === -1) return null;
    const params = new URLSearchParams(hash.slice(qIndex + 1));
    const slugs = params.getAll("m").filter(Boolean).slice(0, 3);
    if (!slugs.length) return null;
    const bySlug = new Map(state.modelsIndex.map((m) => [slugifyModel(m.name), m.name]));
    const resolved = slugs.map((s) => bySlug.get(s)).filter(Boolean);
    return resolved.length ? resolved : null;
  } catch {
    return null;
  }
}

function writeCompareToHash() {
  try {
    const params = new URLSearchParams();
    for (const name of state.compare) params.append("m", slugifyModel(name));
    const base = "#compare";
    const next =
      location.pathname +
      location.search +
      (state.compare.length ? `${base}?${params.toString()}` : base);
    history.replaceState(null, "", next);
  } catch {
    /* ignore */
  }
}

function compareOptionsHtml(selected, others) {
  const options = [];
  const known = state.modelsIndex.some((m) => m.name === selected);
  if (selected && !known) {
    options.push(
      `<option value="${escapeHtml(selected)}" selected>${escapeHtml(selected)} (not on boards)</option>`,
    );
  }
  for (const m of state.modelsIndex) {
    if (m.name !== selected && others.includes(m.name)) continue;
    const isSelected = m.name === selected ? " selected" : "";
    options.push(
      `<option value="${escapeHtml(m.name)}"${isSelected}>${escapeHtml(m.display)}${m.open ? " · open" : ""} (${m.boards.length})</option>`,
    );
  }
  return options.join("");
}

function renderCompare() {
  if (!els.compareSlots || !els.compareBody) return;
  els.compare.dataset.ready = "1";
  els.compareSlots.innerHTML = state.compare
    .map((name, i) => {
      const others = state.compare.filter((_, j) => j !== i);
      return `
      <label class="compare-slot">
        <span class="muted">Model ${i + 1}</span>
        <select data-slot="${i}" aria-label="Compare model ${i + 1}">
          ${compareOptionsHtml(name, others)}
        </select>
        <button type="button" class="icon-btn compare-remove" data-remove="${i}" aria-label="Remove model ${i + 1}">×</button>
      </label>`;
    })
    .join("");
  els.compareAdd.disabled = state.compare.length >= 3;
  // Head
  els.compareHead.innerHTML =
    `<th scope="col">Board</th>` +
    state.compare
      .map((name) => {
        const rec = state.modelsIndex.find((m) => m.name === name);
        const badge =
          rec && rec.open ? ' <span class="badge badge-open">Open</span>' : "";
        return `<th scope="col">${escapeHtml(name)}${badge}</th>`;
      })
      .join("");
  if (els.compareHint) {
    els.compareHint.textContent = state.compare.length
      ? `${state.compare.length}/3 models · ${state.modelsIndex.length} models indexed from ${state.leaderboards.length} boards`
      : "Add a model to start comparing.";
  }
  if (!state.compare.length) {
    els.compareBody.innerHTML =
      '<tr><td class="cmp-empty muted">Pick up to 3 models above to compare them across every board.</td></tr>';
    renderPopularCompare();
    syncTabVisibility();
    return;
  }
  // Body rows: one per leaderboard, plus overview rows.
  const wins = state.compare.map(() => 0);
  const rows = state.leaderboards.map((lb) => {
    const cells = state.compare.map((name) => compareEntryFor(name, lb.id));
    const scored = cells.filter((c) => c && typeof c.score === "number");
    let bestIdx = -1;
    if (scored.length >= 2) {
      let best = -Infinity;
      cells.forEach((c, idx) => {
        if (c && typeof c.score === "number" && c.score > best) {
          best = c.score;
          bestIdx = idx;
        }
      });
      if (bestIdx >= 0) wins[bestIdx] += 1;
    }
    const tds = cells
      .map((c, idx) => {
        if (!c) return `<td class="cmp-missing">—</td>`;
        const win = idx === bestIdx ? " cmp-win" : "";
        const delta =
          typeof c.rank_delta === "number" && c.rank_delta !== 0
            ? ` ${c.rank_delta > 0 ? "↑" : "↓"}${Math.abs(c.rank_delta)}`
            : "";
        return `<td class="cmp-cell${win}">#${escapeHtml(c.rank)} · ${escapeHtml(
          formatScore(c.score),
        )}${delta}</td>`;
      })
      .join("");
    const label = `${escapeHtml(lb.label)}${lb.variant ? ` <span class="muted">· ${escapeHtml(lb.variant)}</span>` : ""}`;
    return `<tr><th scope="row">${label}<span class="cmp-sub muted">${escapeHtml(lb.score_label || "")}</span></th>${tds}</tr>`;
  });
  // Overview rows: board wins, boards present, feed mentions.
  const maxWins = Math.max(0, ...wins);
  const winsCells = wins
    .map((count) => {
      const lead = count > 0 && count === maxWins ? " cmp-win" : "";
      return `<td class="cmp-cell cmp-wins${lead}">${count} ${count === 1 ? "board" : "boards"}</td>`;
    })
    .join("");
  const presence = state.compare
    .map((name) => {
      const rec = state.modelsIndex.find((m) => m.name === name);
      return `<td>${rec ? `${rec.boards.length}/${state.leaderboards.length} boards` : "—"}</td>`;
    })
    .join("");
  const mentions = state.compare
    .map((name) => {
      const rec = state.modelsIndex.find((m) => m.name === name);
      return `<td>${rec ? `${rec.mentions} mentions` : "—"}</td>`;
    })
    .join("");
  els.compareBody.innerHTML =
    `<tr><th scope="row">Wins<span class="cmp-sub muted">boards led (≥2 scored)</span></th>${winsCells}</tr>` +
    rows.join("") +
    `<tr><th scope="row">Coverage<span class="cmp-sub muted">boards in top 10</span></th>${presence}</tr>` +
    `<tr><th scope="row">Feed<span class="cmp-sub muted">title mentions</span></th>${mentions}</tr>`;
  renderPopularCompare();
  syncTabVisibility();
}

function renderPopularCompare() {
  if (!els.popularCompare) return;
  const picks = (state.modelsIndex.slice(0, 4) || []).map((m) => m.name);
  if (picks.length < 2) {
    els.popularCompare.innerHTML = "";
    return;
  }
  const pairs = [];
  for (let i = 0; i + 1 < picks.length; i += 2) pairs.push([picks[i], picks[i + 1]]);
  els.popularCompare.innerHTML =
    `<span class="muted popular-label">Popular:</span> ` +
    pairs
      .map(([a, b]) => {
        const params = new URLSearchParams();
        params.append("m", slugifyModel(a));
        params.append("m", slugifyModel(b));
        return `<button type="button" class="chip popular-chip" data-pair="${escapeHtml(a)}|||${escapeHtml(b)}">${escapeHtml(a)} vs ${escapeHtml(b)}</button>`;
      })
      .join(" ");
}

function mediaHtml(item, index = 0) {
  if (item.thumbnail) {
    const loading = index < 4 ? "eager" : "lazy";
    const priority = index === 0 ? ' fetchpriority="high"' : "";
    return `<img src="${escapeHtml(item.thumbnail)}" alt="" loading="${loading}" decoding="async" referrerpolicy="no-referrer"${priority} />`;
  }
  return `<div class="placeholder">${escapeHtml(
    item.kind === "video" ? "Video" : item.kind === "paper" ? "Paper" : "Article",
  )}</div>`;
}

function renderEmptyState() {
  const active = hasActiveFilters();
  if (els.resetFilters) els.resetFilters.hidden = !active;
  if (els.emptyClear) els.emptyClear.hidden = !active;
  if (!els.emptyText) return;
  if (state.savedOnly && state.saved.size === 0) {
    els.emptyText.textContent =
      "No saved items yet — tap ☆ on any story to save it for later.";
  } else if (state.savedOnly) {
    els.emptyText.textContent = "No saved items match your current filters.";
  } else if (!state.items.length) {
    els.emptyText.textContent = "No items available right now — check back soon.";
  } else {
    els.emptyText.textContent = "No items match your filters.";
  }
}

function renderTimeline() {
  const visible = state.items.filter(matches);
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  if (state.page > totalPages) state.page = totalPages;
  const start = (state.page - 1) * PAGE_SIZE;
  const pageItems = visible.slice(start, start + PAGE_SIZE);

  const rangeFrom = visible.length ? start + 1 : 0;
  const rangeTo = Math.min(start + PAGE_SIZE, visible.length);
  els.status.textContent = visible.length
    ? `Showing ${rangeFrom}–${rangeTo} of ${visible.length} items`
    : `Showing 0 of ${state.items.length} items`;
  state.feedEmptyHidden = visible.length > 0;
  els.empty.hidden = state.tab !== "feed" || state.feedEmptyHidden;
  renderEmptyState();

  const showPager = visible.length > PAGE_SIZE;
  state.pagerVisible = showPager;
  els.pagination.hidden = !showPager || state.tab !== "feed";
  if (showPager) {
    els.pageLabel.textContent = `Page ${state.page} of ${totalPages}`;
    els.prevPage.disabled = state.page <= 1;
    els.nextPage.disabled = state.page >= totalPages;
  }

  const chunks = [];
  let lastDay = "";
  pageItems.forEach((item, index) => {
    const day = dayKeyOf(item.published);
    if (day && day !== lastDay) {
      chunks.push(
        `<h3 class="date-divider" title="${escapeHtml(formatDate(item.published))}"><span>${escapeHtml(
          dayLabelOf(item.published),
        )}</span></h3>`,
      );
      lastDay = day;
    }
    const category = categoryOf(item);
    const upvotes =
      typeof item.upvotes === "number"
        ? `<span class="upvotes">▲ ${item.upvotes}</span>`
        : "";
    const publishedMs = Date.parse(item.published || "");
    const isNew =
      state.seenTs != null &&
      !Number.isNaN(publishedMs) &&
      publishedMs > state.seenTs;
    const saved = state.saved.has(item.id);
    chunks.push(`
        <article class="card">
          <div class="card-media">${mediaHtml(item, index)}</div>
          <div class="card-body">
            <div class="card-meta">
              <span class="badge category-${escapeHtml(category)}">${escapeHtml(
                CATEGORY_LABELS[category] || category,
              )}</span>
              <span class="badge">${escapeHtml(item.source)}</span>
              ${isNew ? '<span class="badge badge-new">New</span>' : ""}
            </div>
            <h3 class="card-title">
              <a href="${escapeHtml(safeHref(item.url))}" target="_blank" rel="noopener noreferrer">${highlightText(
                item.title,
                state.query,
              )}</a>
            </h3>
            ${
              item.summary
                ? `<p class="card-summary">${highlightText(item.summary, state.query)}</p>`
                : ""
            }
            <div class="card-footer">
              <time datetime="${escapeHtml(item.published || "")}" data-when="${escapeHtml(
                item.published || "",
              )}" title="${escapeHtml(formatDate(item.published))}">${escapeHtml(
                formatWhen(item.published),
              )}</time>
              <div class="card-actions">
                <button
                  type="button"
                  class="save-btn"
                  data-save-id="${escapeHtml(item.id)}"
                  aria-pressed="${saved}"
                  aria-label="${saved ? "Remove from saved" : "Save for later"}"
                  title="${saved ? "Remove from saved" : "Save for later"}"
                >${saved ? "★" : "☆"}</button>
                ${upvotes}
              </div>
            </div>
          </div>
        </article>`);
  });
  els.timeline.innerHTML = chunks.join("");
}

function renderAll() {
  renderSavedToggle();
  renderCategories(state.items);
  renderSources(state.items);
  renderTimeline();
}

let revealObserver = null;

function observeReveals() {
  const targets = document.querySelectorAll(".reveal:not(.visible)");
  if (!targets.length) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || typeof IntersectionObserver === "undefined") {
    targets.forEach((el) => el.classList.add("visible"));
    return;
  }
  if (!revealObserver) {
    revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            revealObserver.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -24px 0px" },
    );
  }
  targets.forEach((el) => revealObserver.observe(el));
}

function initBackground() {
  const canvas = document.getElementById("bg-canvas");
  if (!canvas || !canvas.getContext) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reduced = motionQuery.matches;
  const COLORS = ["#ffd60a", "#ff2d95", "#00e5ff"];
  let width = 0;
  let height = 0;
  let particles = [];
  let rafId = null;
  let running = false;

  function hexToRgba(hex, alpha) {
    const value = parseInt(hex.slice(1), 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function makeParticle() {
    const shine = Math.random() < 0.16;
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      r: shine ? 36 + Math.random() * 70 : 1.4 + Math.random() * 2.6,
      vx: (Math.random() - 0.5) * 0.35,
      vy: -0.1 - Math.random() * 0.3,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      base: shine ? 0.06 + Math.random() * 0.05 : 0.3 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2,
      twinkle: 0.5 + Math.random() * 1.1,
      shine,
    };
  }

  function seed() {
    const count = width < 640 ? 26 : 52;
    particles = Array.from({ length: count }, makeParticle);
  }

  function draw(time, animate = true) {
    const theme = document.documentElement.dataset.theme;
    const alphaScale = theme === "light" ? 0.5 : 1;
    ctx.clearRect(0, 0, width, height);
    for (const p of particles) {
      if (animate) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -p.r) {
          p.y = height + p.r;
          p.x = Math.random() * width;
        }
        if (p.x < -p.r) p.x = width + p.r;
        if (p.x > width + p.r) p.x = -p.r;
      }
      const twinkle = 0.7 + 0.3 * Math.sin(time * 0.001 * p.twinkle + p.phase);
      const alpha = p.base * twinkle * alphaScale;
      if (p.shine) {
        const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        gradient.addColorStop(0, hexToRgba(p.color, alpha));
        gradient.addColorStop(1, hexToRgba(p.color, 0));
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.globalAlpha = alpha;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
      }
    }
  }

  function loop(time) {
    draw(time);
    rafId = requestAnimationFrame(loop);
  }

  function start() {
    if (running || reduced) {
      if (reduced) draw(0, false);
      return;
    }
    running = true;
    rafId = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
  }

  resize();
  seed();
  start();
  window.addEventListener("resize", () => {
    resize();
    seed();
    if (reduced) draw(0, false);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
    else start();
  });
  document.addEventListener("themechange", () => {
    if (reduced) draw(0, false);
  });
  const onMotionChange = (event) => {
    reduced = event.matches;
    if (reduced) {
      stop();
      draw(0, false);
    } else {
      start();
    }
  };
  if (motionQuery.addEventListener) motionQuery.addEventListener("change", onMotionChange);
}

function updateFreshness(iso) {
  if (!iso || !els.freshnessText) return;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return;
  const time = date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const stale = Date.now() - date.getTime() > 2 * 60 * 60 * 1000;
  if (els.freshness) els.freshness.classList.toggle("stale", stale);
  els.freshnessText.textContent = stale
    ? `Stale · updated ${time}`
    : `Updated ${time}`;
  if (els.updated) {
    const full = date.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    els.updated.textContent = `Last refresh: ${full}`;
  }
}

function refreshRelativeTimes() {
  document.querySelectorAll("time[data-when]").forEach((el) => {
    el.textContent = formatWhen(el.dataset.when);
  });
  if (state.generatedAt) updateFreshness(state.generatedAt);
}

function renderHealth(health) {
  if (!health || !Array.isArray(health.sources) || !health.sources.length) {
    return;
  }
  if (!els.health) return;
  const sources = health.sources;
  const okCount = sources.filter((row) => row.ok).length;
  const failCount = sources.length - okCount;
  const summary = `<span class="health-summary">${okCount} ok${
    failCount ? ` · <strong>${failCount} failed</strong>` : ""
  }</span>`;
  const chips = sources
    .map((row) => {
      const streak =
        !row.ok && row.failed_streak > 1
          ? ` · ${row.failed_streak} consecutive failures`
          : "";
      const lastOk =
        !row.ok && row.last_ok_at
          ? ` · last ok ${formatWhen(row.last_ok_at)}`
          : "";
      const title = row.ok
        ? `${row.name}: ${row.items} items`
        : `${row.name}: ${row.error || "fetch failed"}${streak}${lastOk}`;
      return `<span class="health-chip ${row.ok ? "ok" : "fail"}" title="${escapeHtml(
        title,
      )}"><span class="hc-dot" aria-hidden="true"></span>${escapeHtml(row.name)}</span>`;
    })
    .join("");
  let lbChip = "";
  if (health.leaderboards) {
    const lb = health.leaderboards;
    const detail = lb.failed
      ? `${lb.ok} ok · ${lb.failed} failed`
      : `${lb.ok} ok`;
    const streak =
      lb.failed && lb.failed_streak > 1
        ? ` · ${lb.failed_streak} consecutive failures`
        : "";
    lbChip = `<span class="health-chip ${
      lb.failed ? "fail" : "ok"
    }" title="${escapeHtml(`Leaderboards: ${detail}${streak}`)}"><span class="hc-dot" aria-hidden="true"></span>Leaderboards</span>`;
  }
  els.health.innerHTML = summary + chips + lbChip;
  els.health.hidden = false;
}

let refreshTimer = null;

async function checkForUpdates() {
  if (document.hidden || !state.generatedAt) return;
  try {
    const resp = await fetch("data/items.json", { cache: "no-cache" });
    if (!resp.ok) return;
    const data = await resp.json();
    if (data.generated_at && data.generated_at !== state.generatedAt) {
      if (els.refreshPill) els.refreshPill.hidden = false;
    }
  } catch {
    /* transient network failure */
  }
}

function startRefreshWatch() {
  if (refreshTimer) return;
  refreshTimer = setInterval(checkForUpdates, 5 * 60 * 1000);
  setInterval(refreshRelativeTimes, 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      checkForUpdates();
      refreshRelativeTimes();
    }
  });
}

async function load() {
  try {
    const seenRaw = localStorage.getItem("seen_ts");
    state.seenTs = seenRaw ? Number(seenRaw) : null;
    if (Number.isNaN(state.seenTs)) state.seenTs = null;

    const resp = await fetch("data/items.json", { cache: "no-cache" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    state.items = Array.isArray(data.items) ? data.items : [];
    state.featured = Array.isArray(data.featured) ? data.featured : [];
    state.leaderboards = Array.isArray(data.leaderboards)
      ? data.leaderboards
      : [];
    state.health = data.health || null;
    state.bestPicks = data.best_picks || null;
    state.openPatterns = (state.bestPicks && state.bestPicks.open_patterns) || [];
    state.generatedAt = data.generated_at || null;
    try {
      const savedRaw = JSON.parse(localStorage.getItem("saved_ids") || "[]");
      state.saved = new Set(
        Array.isArray(savedRaw)
          ? savedRaw.filter((id) => typeof id === "string")
          : [],
      );
    } catch {
      state.saved = new Set();
    }
    const savedLicense = localStorage.getItem("pick_license");
    if (savedLicense === "open" || savedLicense === "closed") {
      state.pickLicense = savedLicense;
    }
    updateFreshness(data.generated_at);
    readFiltersFromUrl();
    renderFeatured();
    renderLeaderboards();
    buildModelsIndex();
    const fromHash = readCompareFromHash();
    state.compare = fromHash || defaultCompareSelection();
    renderBestPicks();
    renderCompare();
    renderAll();
    observeReveals();
    renderHealth(state.health);
    showTab(tabFromHash(), { scroll: false });
    startRefreshWatch();
    localStorage.setItem("seen_ts", String(Date.now()));
  } catch (error) {
    els.status.textContent = `Failed to load data: ${error.message}`;
    els.timeline.innerHTML = "";
    els.empty.hidden = false;
    if (els.emptyText) {
      els.emptyText.textContent =
        "Could not load data/items.json. Run python fetch.py first.";
    }
    if (els.emptyClear) els.emptyClear.hidden = true;
    if (els.resetFilters) els.resetFilters.hidden = true;
  }
}

function clearFilters() {
  state.query = "";
  state.category = "all";
  state.source = "";
  state.savedOnly = false;
  state.page = 1;
  if (els.search) els.search.value = "";
  renderAll();
  writeFiltersToUrl();
}

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function goToPage(page) {
  state.page = page;
  renderTimeline();
  writeFiltersToUrl();
  els.timeline.scrollIntoView({
    behavior: prefersReducedMotion() ? "auto" : "smooth",
    block: "start",
  });
}

function bindEvents() {
  let searchTimer = null;
  els.search.addEventListener("input", (event) => {
    const value = event.target.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.query = value.trim().toLowerCase();
      state.page = 1;
      renderCategories(state.items);
      renderTimeline();
      writeFiltersToUrl();
    }, 200);
  });

  els.search.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !els.search.value) return;
    els.search.value = "";
    clearTimeout(searchTimer);
    state.query = "";
    state.page = 1;
    renderCategories(state.items);
    renderTimeline();
    writeFiltersToUrl();
  });

  els.sourceFilter.addEventListener("change", (event) => {
    state.source = event.target.value;
    state.page = 1;
    renderCategories(state.items);
    renderTimeline();
    writeFiltersToUrl();
  });

  if (els.resetFilters) {
    els.resetFilters.addEventListener("click", clearFilters);
  }
  if (els.emptyClear) {
    els.emptyClear.addEventListener("click", clearFilters);
  }
  if (els.lbFilters) {
    els.lbFilters.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-lb-group]");
      if (!btn) return;
      state.lbGroup = btn.dataset.lbGroup;
      renderLeaderboards();
      writeFiltersToUrl();
    });
  }

  els.categoryFilters.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-category]");
    if (!btn) return;
    state.category = btn.dataset.category;
    state.page = 1;
    renderCategories(state.items);
    renderTimeline();
    writeFiltersToUrl();
  });

  els.prevPage.addEventListener("click", () => {
    if (state.page > 1) goToPage(state.page - 1);
  });

  els.nextPage.addEventListener("click", () => {
    goToPage(state.page + 1);
  });

  if (els.refreshPill) {
    els.refreshPill.addEventListener("click", () => location.reload());
  }

  if (els.savedToggle) {
    els.savedToggle.addEventListener("click", () => {
      state.savedOnly = !state.savedOnly;
      state.page = 1;
      renderSavedToggle();
      renderCategories(state.items);
      renderTimeline();
      writeFiltersToUrl();
    });
  }

  els.timeline.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-save-id]");
    if (!btn) return;
    const id = btn.dataset.saveId;
    if (!id) return;
    if (state.saved.has(id)) state.saved.delete(id);
    else state.saved.add(id);
    try {
      localStorage.setItem("saved_ids", JSON.stringify([...state.saved]));
    } catch {
      /* storage unavailable */
    }
    renderSavedToggle();
    renderCategories(state.items);
    renderTimeline();
    writeFiltersToUrl();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const active = document.activeElement;
    const tag = active && active.tagName;
    if (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      (active && active.isContentEditable)
    ) {
      return;
    }
    event.preventDefault();
    try {
      if (location.hash) {
        history.replaceState(null, "", location.pathname + location.search);
      }
    } catch {
      /* ignore */
    }
    showTab("feed");
    els.search.focus();
  });

  window.addEventListener("popstate", () => {
    readFiltersFromUrl();
    renderSavedToggle();
    renderCategories(state.items);
    renderSources(state.items);
    renderLeaderboards();
    renderTimeline();
  });

  els.themeToggle.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  document.querySelectorAll(".seg-btn[data-license]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pickLicense = btn.dataset.license;
      localStorage.setItem("pick_license", state.pickLicense);
      renderBestPicks();
    });
  });

  if (els.picksGrid) {
    els.picksGrid.addEventListener("click", (event) => {
      const btn = event.target.closest(".pick-compare");
      if (!btn) return;
      const raw = btn.dataset.model || "";
      const norm = normalizeModelName(raw);
      const wantSlug = slugifyModel(norm);
      const known = state.modelsIndex.find(
        (m) => m.name.toLowerCase() === norm.toLowerCase(),
      ) || state.modelsIndex.find((m) => slugifyModel(m.name) === wantSlug);
      const label = known ? known.name : norm;
      if (!label) return;
      if (!state.compare.includes(label)) {
        if (state.compare.length >= 3) state.compare.shift();
        state.compare.push(label);
      }
      renderCompare();
      writeCompareToHash();
      showTab("compare");
    });
  }

  if (els.compareSlots) {
    els.compareSlots.addEventListener("change", (event) => {
      const sel = event.target.closest("select[data-slot]");
      if (!sel) return;
      const idx = Number(sel.dataset.slot);
      state.compare[idx] = sel.value;
      renderCompare();
      writeCompareToHash();
    });
    els.compareSlots.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-remove]");
      if (!btn) return;
      state.compare.splice(Number(btn.dataset.remove), 1);
      renderCompare();
      writeCompareToHash();
    });
  }

  if (els.compareAdd) {
    els.compareAdd.addEventListener("click", () => {
      if (state.compare.length >= 3) return;
      const firstMissing = state.modelsIndex.find((m) => !state.compare.includes(m.name));
      if (firstMissing) {
        state.compare.push(firstMissing.name);
        renderCompare();
        writeCompareToHash();
      }
    });
  }

  if (els.compareCopy) {
    els.compareCopy.addEventListener("click", async () => {
      writeCompareToHash();
      const url = location.href;
      try {
        await navigator.clipboard.writeText(url);
        els.compareCopy.textContent = "Copied ✓";
      } catch {
        prompt("Copy this link:", url);
        return;
      }
      setTimeout(() => {
        els.compareCopy.textContent = "Copy link";
      }, 1600);
    });
  }

  if (els.compareClear) {
    els.compareClear.addEventListener("click", () => {
      state.compare = [];
      renderCompare();
      writeCompareToHash();
    });
  }

  if (els.popularCompare) {
    els.popularCompare.addEventListener("click", (event) => {
      const chip = event.target.closest("[data-pair]");
      if (!chip) return;
      const [a, b] = String(chip.dataset.pair).split("|||");
      state.compare = [a, b].filter(Boolean).slice(0, 3);
      renderCompare();
      writeCompareToHash();
    });
  }

  window.addEventListener("hashchange", () => {
    const tab = tabFromHash();
    if (tab !== state.tab) showTab(tab, { scroll: false });
    const fromHash = readCompareFromHash();
    if (fromHash) {
      state.compare = fromHash;
      renderCompare();
    }
  });

  document.querySelectorAll(".site-nav a[data-tab]").forEach((a) => {
    a.addEventListener("click", () => {
      showTab(a.dataset.tab, { scroll: true });
    });
  });
}

initTheme();
bindEvents();
initBackground();
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
load();

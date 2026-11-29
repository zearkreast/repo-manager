/* Repo Manager — UI logic (no framework, plain JS) */
(() => {
  "use strict";

  const { t } = window.i18n;

  // Keep in sync with Settings::default() in src-tauri/src/config.rs.
  const DEFAULT_SETTINGS = {
    language: "system",
    motion: "system",
    autoUpdate: true,
    autoFetchMinutes: 0,
    fetchOnStart: false,
    pullParallel: 4,
    scanDepth: 1,
    terminal: "auto",
    editor: "code",
    closeToTray: false,
    startWithWindows: false,
    notifications: true,
    clipboardSuggest: true,
  };

  // ------------------------------------------------------------ backend
  const TAURI = window.__TAURI__;
  const backend = TAURI
    ? {
        invoke: (cmd, args) => TAURI.core.invoke(cmd, args),
        listen: (ev, cb) => TAURI.event.listen(ev, (e) => cb(e.payload)),
        win: TAURI.window.getCurrentWindow(),
      }
    : createMockBackend();

  const invoke = backend.invoke;

  // ------------------------------------------------------------ helpers
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reducedMotion = () =>
    document.documentElement.dataset.motion === "reduced" ||
    (document.documentElement.dataset.motion !== "full" && matchMedia("(prefers-reduced-motion: reduce)").matches);

  const I = {
    folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.6l2 2.2h7.4A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
    folderGit: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="2"/><path d="M8 13h2M14 13h2"/>',
    pull: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/>',
    branch: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="7" r="2.5"/><path d="M6 8.5v7M18 9.5c0 4.5-9 3-11.3 6.6"/>',
    open: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M19 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4"/>',
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    dot: '<circle cx="12" cy="12" r="4"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.01"/>',
    terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9l3 3-3 3M13 15h4"/>',
    code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    fetch: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cloud: '<path d="M7 18a5 5 0 0 1-.6-9.96A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z"/>',
    gift: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
    minus: '<path d="M6 12h12"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    pin: '<path d="M9 4h6l-1 6 4 3v2H6v-2l4-3z"/><path d="M12 15v5"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a17 17 0 0 1-2.7 3.2M6.6 6.6C4.3 8.1 3 12 3 12s4 6 9 6a8.6 8.6 0 0 0 4.4-1.2"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    command: '<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"/>',
    pr: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M6 8.5v7M18 15.5V10a3 3 0 0 0-3-3h-4"/><path d="M13 4.5L10.5 7 13 9.5"/>',
    issue: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="1.5"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    rescan: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/>',
  };
  const ic = (name, cls = "ic") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${I[name]}</svg>`;

  function timeAgo(sec) {
    if (!sec) return "";
    const d = Math.max(0, Date.now() / 1000 - sec);
    if (d < 60) return t("time.now");
    const rtf = new Intl.RelativeTimeFormat(window.i18n.lang, { numeric: "auto", style: "short" });
    if (d < 3600) return rtf.format(-Math.floor(d / 60), "minute");
    if (d < 86400) return rtf.format(-Math.floor(d / 3600), "hour");
    if (d < 86400 * 30) return rtf.format(-Math.floor(d / 86400), "day");
    if (d < 86400 * 365) return rtf.format(-Math.floor(d / (86400 * 30)), "month");
    return rtf.format(-Math.floor(d / (86400 * 365)), "year");
  }

  const pathKey = (p) => String(p || "").replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
  const samePath = (a, b) => pathKey(a) === pathKey(b);

  // ------------------------------------------------------------ state
  const state = {
    roots: [],
    current: null,
    repos: [],
    reposRoot: null,
    counts: {},
    behindCounts: {},
    filter: "",
    kind: "all",
    sort: "name",
    busy: new Set(),
    selected: new Set(),
    lastPicked: null,
    expanded: new Set(),
    fetchErrors: new Map(),
    marks: { pinned: [], hidden: [] },
    scanToken: 0,
    empty: null,
    settings: { ...DEFAULT_SETTINGS },
    settingsTab: "general",
    info: { version: "", build: "", channel: "", installed: false, repoUrl: "", startMinimized: false },
    update: { status: "idle", info: null, progress: null, notified: false },
    log: [],
    cloning: null,
    focused: true,
    clip: { shown: null, dismissed: new Set() },
  };

  const els = {
    app: $(".app"),
    roots: $("#roots"),
    sel: $("#selIndicator"),
    rows: $("#rows"),
    rootName: $("#rootName"),
    rootPath: $("#rootPath"),
    search: $("#search"),
    pullAll: $("#pullAll"),
    pullAllLabel: $("#pullAllLabel"),
    pullBar: $("#pullBar"),
    refresh: $("#refresh"),
    filters: $("#filters"),
    fchips: $("#fchips"),
    sortSel: $("#sortSel"),
    bulk: $("#bulkBar"),
    bulkCount: $("#bulkCount"),
    addForm: $("#addForm"),
    addUrl: $("#addUrl"),
    addBtn: $("#addBtn"),
    addBtnLabel: $("#addBtnLabel"),
    addOpts: $("#addOpts"),
    addOptsPanel: $("#addOptsPanel"),
    cloneName: $("#cloneName"),
    cloneBranch: $("#cloneBranch"),
    cloneShallow: $("#cloneShallow"),
    addProgress: $("#addProgress"),
    clipHint: $("#clipHint"),
    clipUrl: $("#clipUrl"),
    status: $("#statusText"),
    updatePill: $("#updatePill"),
    drop: $("#drop"),
    scrim: $("#scrim"),
    modal: $("#modal"),
    pop: $("#popover"),
    toasts: $("#toasts"),
  };

  // ------------------------------------------------------------ activity log
  function addLog(kind, name, ok, msg = "") {
    state.log.unshift({ time: Date.now(), kind, name, ok, msg });
    if (state.log.length > 300) state.log.length = 300;
    if (modalKind() === "log") renderLog();
  }

  // ------------------------------------------------------------ toasts
  function dismissToast(el) {
    if (el.classList.contains("out")) return;
    el.classList.add("out");
    el.addEventListener("animationend", () => el.remove(), { once: true });
    setTimeout(() => el.remove(), 600);
  }

  function toast(title, msg = "", kind = "info", ms = 3800) {
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    const icon = kind === "ok" ? "check" : kind === "err" ? "alert" : "info";
    el.innerHTML = `${ic(icon)}<div><b>${esc(title)}</b>${msg ? `<span>${esc(msg)}</span>` : ""}</div>`;
    els.toasts.appendChild(el);
    const timer = setTimeout(() => dismissToast(el), kind === "err" ? ms + 3000 : ms);
    el.addEventListener("click", () => { clearTimeout(timer); dismissToast(el); });
    const live = [...els.toasts.children].filter((c) => !c.classList.contains("out"));
    live.slice(0, Math.max(0, live.length - 4)).forEach(dismissToast);
  }

  let statusTimer;
  function setStatus(text, sticky = false) {
    els.status.textContent = text;
    clearTimeout(statusTimer);
    if (!sticky) statusTimer = setTimeout(restoreStatus, 6000);
  }
  function restoreStatus() {
    if (state.current && state.reposRoot === state.current && !state.empty) scanStatus();
    else els.status.textContent = "";
  }

  function scanStatus() {
    const behind = state.repos.filter((r) => r.behind > 0).length;
    setStatus(t("scan.count", state.repos.length, behind), true);
  }

  // ------------------------------------------------------------ sidebar
  const seenRoots = new Set();
  function renderRoots() {
    els.roots.querySelectorAll(".root-item").forEach((n) => n.remove());
    let newIndex = 0;
    state.roots.forEach((r) => {
      const item = document.createElement("div");
      const isNew = !seenRoots.has(pathKey(r.path));
      seenRoots.add(pathKey(r.path));
      item.className = "root-item" + (samePath(r.path, state.current) ? " active" : "") + (r.exists ? "" : " missing") + (isNew ? " entering" : "");
      if (isNew) item.style.animationDelay = `${newIndex++ * 40}ms`;
      item.dataset.path = r.path;
      const c = state.counts[r.path];
      const behind = state.behindCounts[r.path] || 0;
      item.innerHTML = `<button class="root-main" title="${esc(r.path)}">${ic("folder")}<span class="names"><span class="name">${esc(r.name)}</span><span class="sub">${esc(r.path)}</span></span>
          <span class="count">${c ?? ""}</span><span class="rbadge"${behind ? "" : " hidden"} title="${esc(t("chip.behind", behind))}">${behind}</span><i class="live"></i></button>
        <button class="rm" title="${esc(t("root.remove"))}" aria-label="${esc(t("root.remove"))}">${ic("x")}</button>`;
      item.querySelector(".root-main").addEventListener("click", () => selectRoot(r.path));
      item.querySelector(".rm").addEventListener("click", () => removeRoot(r));
      els.roots.appendChild(item);
    });
    requestAnimationFrame(moveIndicator);
  }

  function rootItem(path) {
    return [...els.roots.querySelectorAll(".root-item")].find((n) => samePath(n.dataset.path, path));
  }

  function updateRootBadges(path) {
    const item = rootItem(path);
    if (!item) return;
    item.querySelector(".count").textContent = state.counts[path] ?? "";
    const b = item.querySelector(".rbadge");
    const n = state.behindCounts[path] || 0;
    b.hidden = !n;
    b.textContent = n;
    b.title = t("chip.behind", n);
  }

  function noteBehind() {
    if (!state.reposRoot) return;
    state.behindCounts[state.reposRoot] = state.repos.filter((r) => r.behind > 0).length;
    updateRootBadges(state.reposRoot);
  }

  function moveIndicator() {
    const a = els.roots.querySelector(".root-item.active");
    if (!a) return els.sel.classList.remove("on");
    els.sel.style.transform = `translateY(${a.offsetTop}px)`;
    els.sel.style.height = `${a.offsetHeight}px`;
    els.sel.classList.add("on");
  }

  async function loadRoots() {
    const s = await invoke("get_roots");
    state.roots = s.roots;
    const pick = s.lastRoot && s.roots.some((r) => samePath(r.path, s.lastRoot)) ? s.lastRoot : s.roots[0]?.path;
    renderRoots();
    if (pick) await selectRoot(pick, true);
    else showEmpty("noRoot");
  }

  async function refreshRootList() {
    try {
      state.roots = (await invoke("get_roots")).roots;
      renderRoots();
    } catch { /* the list just keeps its last state */ }
  }

  async function addRootPath(p, { quiet = false } = {}) {
    try {
      const s = await invoke("add_root", { path: p });
      state.roots = s.roots;
      renderRoots();
      await selectRoot(s.lastRoot || p, true);
      if (!quiet) toast(t("root.added"), s.lastRoot || p, "ok");
      return true;
    } catch (e) {
      toast(t("root.addFail"), String(e), "err");
      return false;
    }
  }

  async function addRoot() {
    try {
      const p = await invoke("pick_root");
      if (p) await addRootPath(p);
    } catch (e) {
      toast(t("root.addFail"), String(e), "err");
    }
  }

  async function removeRoot(r) {
    try {
      const s = await invoke("remove_root", { path: r.path });
      state.roots = s.roots;
      delete state.counts[r.path];
      delete state.behindCounts[r.path];
      seenRoots.delete(pathKey(r.path));
      if (samePath(state.current, r.path)) {
        state.scanToken++;
        state.current = null;
        state.repos = [];
        state.reposRoot = null;
        renderRoots();
        if (s.roots[0]) selectRoot(s.roots[0].path, true);
        else showEmpty("noRoot");
      } else renderRoots();
      toast(t("root.removed"), r.name);
    } catch (e) {
      toast(t("root.addFail"), String(e), "err");
    }
  }

  async function selectRoot(path, force = false) {
    if (samePath(path, state.current) && !force) return;
    closePopover();
    state.current = path;
    state.selected.clear();
    state.lastPicked = null;
    els.roots.querySelectorAll(".root-item").forEach((n) => n.classList.toggle("active", samePath(n.dataset.path, path)));
    moveIndicator();
    const r = state.roots.find((x) => samePath(x.path, path));
    els.rootName.textContent = r ? r.name : path;
    els.rootPath.textContent = path;
    invoke("set_last_root", { path }).catch(() => {});
    await scan();
  }

  // ------------------------------------------------------------ scanning
  async function scan({ quiet = false } = {}) {
    const token = ++state.scanToken;
    const path = state.current;
    if (!path) return;
    if (!quiet) await crossfade(() => renderSkeleton());
    try {
      const repos = await invoke("scan_root", { path });
      if (token !== state.scanToken) return;
      state.repos = repos;
      state.reposRoot = path;
      state.counts[path] = repos.length;
      const keep = new Set(repos.map((r) => r.path));
      [...state.selected].forEach((p) => keep.has(p) || state.selected.delete(p));
      [...state.fetchErrors.keys()].forEach((p) => keep.has(p) || state.fetchErrors.delete(p));
      noteBehind();
      if (quiet) renderRows(false);
      else await crossfade(() => renderRows(true));
      scanStatus();
    } catch (e) {
      if (token !== state.scanToken) return;
      state.repos = [];
      state.reposRoot = path;
      setStatus("", true);
      showEmpty("error", String(e));
      refreshRootList();
    }
  }

  async function crossfade(fn) {
    els.rows.classList.add("leaving");
    if (!reducedMotion()) await sleep(150);
    fn();
    els.rows.scrollTop = 0;
    els.rows.classList.remove("leaving");
  }

  function renderSkeleton() {
    state.empty = null;
    els.filters.hidden = true;
    els.rows.innerHTML = Array.from({ length: 5 }, (_, i) => `
      <div class="row skel" style="--i:${i}">
        <div class="repo"><div class="repo-ic"></div><div class="repo-main" style="width:60%"><div class="sk" style="width:70%"></div><div class="sk" style="width:45%;height:9px"></div></div></div>
        <div class="desc"><div class="sk" style="width:${60 + ((i * 17) % 30)}%"></div></div>
        <div class="actions"><div class="sk" style="width:120px;height:20px"></div></div>
      </div>`).join("");
  }

  function showEmpty(kind, extra = "") {
    state.empty = [kind, extra];
    const map = {
      noRoot: ["folder", t("empty.noRoot.h"), t("empty.noRoot.p")],
      noRepo: ["folderGit", t("empty.noRepo.h"), t("empty.noRepo.p")],
      noMatch: ["search", t("empty.noMatch.h"), t("empty.noMatch.p", state.filter || t(`filter.${state.kind}`))],
      error: ["alert", t("empty.error.h"), extra],
    };
    const [i, h, p] = map[kind];
    els.rows.innerHTML = `<div class="empty-state"><div class="big">${ic(i)}</div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`;
    if (kind !== "noMatch") els.filters.hidden = true;
    renderBulk();
    if (kind === "noRoot") {
      els.rootName.textContent = "Repo Manager";
      els.rootPath.textContent = "";
      setStatus("", true);
    }
  }

  // ---- filters, sorting
  const KINDS = ["all", "behind", "dirty", "ahead", "error"];
  const matchesKind = (r, kind) =>
    kind === "all" ? true
      : kind === "behind" ? r.behind > 0
      : kind === "dirty" ? r.changes > 0
      : kind === "ahead" ? r.ahead > 0
      : !!(r.error || state.fetchErrors.has(r.path));
  const isPinned = (r) => state.marks.pinned.some((p) => samePath(p, r.path));

  function visibleRepos() {
    const f = state.filter.trim().toLowerCase();
    const list = state.repos.filter((r) =>
      matchesKind(r, state.kind) &&
      (!f || [r.name, r.description, r.branch].some((x) => (x || "").toLowerCase().includes(f))));
    const by = {
      name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      recent: (a, b) => (b.lastCommit?.time || 0) - (a.lastCommit?.time || 0),
      behind: (a, b) => b.behind - a.behind || a.name.localeCompare(b.name),
    }[state.sort] || (() => 0);
    return list.sort((a, b) => (b.isRoot - a.isRoot) || (isPinned(b) - isPinned(a)) || by(a, b));
  }

  function renderFilters() {
    if (!state.repos.length) { els.filters.hidden = true; return; }
    els.filters.hidden = false;
    els.fchips.innerHTML = KINDS.map((k) => {
      const n = state.repos.filter((r) => matchesKind(r, k)).length;
      const on = state.kind === k;
      return `<button type="button" role="radio" aria-checked="${on}" class="fchip k-${k}${on ? " on" : ""}${!n && k !== "all" ? " zero" : ""}" data-kind="${k}">${esc(t(`filter.${k}`))}<span class="n">${n}</span></button>`;
    }).join("");
    els.sortSel.innerHTML = ["name", "recent", "behind"].map((s) =>
      `<option value="${s}"${state.sort === s ? " selected" : ""}>${esc(t(`sort.${s}`))}</option>`).join("");
  }

  function updatePullAllLabel(list) {
    const narrowed = list.length < state.repos.length;
    els.pullAllLabel.textContent = narrowed ? t("pullAll.visible", list.length) : t("pullAll");
  }

  function renderRows(animate = true) {
    const list = visibleRepos();
    renderFilters();
    updatePullAllLabel(list);
    if (!state.repos.length) return showEmpty("noRepo");
    if (!list.length) return showEmpty("noMatch");
    state.empty = null;
    els.rows.innerHTML = "";
    list.forEach((r, i) => {
      const row = document.createElement("div");
      row.className = "row" + (state.selected.has(r.path) ? " selected" : "");
      row.dataset.path = r.path;
      if (animate) row.style.setProperty("--i", Math.min(i, 18));
      else row.classList.add("static");
      row.innerHTML = rowHTML(r);
      els.rows.appendChild(row);
    });
    renderBulk();
    requestAnimationFrame(measureAll);
  }

  // ---- "see": expand or collapse the full description inside the row
  function measureDesc(row) {
    const d = row.querySelector(".desc-text");
    if (!d) return;
    const open = state.expanded.has(row.dataset.path);
    row.classList.toggle("expanded", open);
    const more = open || d.scrollHeight > d.clientHeight + 2;
    row.classList.toggle("has-more", more);
    const b = row.querySelector(".see");
    b.disabled = !more;
    b.title = more ? (open ? t("see.less") : t("see.more")) : t("see.none");
  }
  function measureAll() { els.rows.querySelectorAll(".row:not(.skel)").forEach(measureDesc); }

  function toggleDesc(row, r) {
    const open = !state.expanded.has(r.path);
    open ? state.expanded.add(r.path) : state.expanded.delete(r.path);
    row.classList.toggle("expanded", open);
    const b = row.querySelector(".see");
    b.textContent = open ? t("see.close") : t("see.open");
    b.title = open ? t("see.less") : t("see.more");
  }

  function nameHTML(r) {
    const cut = r.group ? r.name.lastIndexOf("/") : -1;
    if (cut <= 0) return esc(r.name);
    return `<span class="grp">${esc(r.name.slice(0, cut + 1))}</span>${esc(r.name.slice(cut + 1))}`;
  }

  function chipsHTML(r) {
    const chips = [];
    if (r.error) return `<span class="chip err" title="${esc(r.error)}">${ic("alert")}${esc(t("chip.error"))}</span>`;
    chips.push(`<span class="chip branch" title="${esc(r.upstream ? `${r.branch} → ${r.upstream}` : r.branch)}">${ic("branch")}<span>${esc(r.branch || "—")}</span></span>`);
    if (r.behind) chips.push(`<span class="chip behind" data-c="behind" title="${esc(t("chip.behind", r.behind))}">${ic("down")}${r.behind}</span>`);
    if (r.ahead) chips.push(`<span class="chip ahead" data-c="ahead" title="${esc(t("chip.ahead", r.ahead))}">${ic("up")}${r.ahead}</span>`);
    if (r.changes) chips.push(`<span class="chip dirty" data-c="changes" title="${esc(t("chip.dirty", r.changes))}">${ic("dot")}${r.changes}</span>`);
    const fe = state.fetchErrors.get(r.path);
    if (fe) chips.push(`<span class="chip err" title="${esc(fe)}">${ic("cloud")}${esc(t("chip.fetchErr"))}</span>`);
    if (r.lastCommit) chips.push(`<span class="chip time" title="${esc(r.lastCommit.subject)} — ${esc(r.lastCommit.author)}">${esc(timeAgo(r.lastCommit.time))}</span>`);
    return chips.join("");
  }

  function rowHTML(r) {
    const desc = r.description || (r.lastCommit ? r.lastCommit.subject : "");
    const busy = state.busy.has(r.path);
    const pinned = isPinned(r);
    return `
      <div class="repo">
        <button class="repo-ic${r.isRoot ? " root" : ""}" data-act="select" title="${esc(t("sel.toggle"))}" aria-pressed="${state.selected.has(r.path)}">${ic("folder")}<i class="sel-box">${ic("check")}</i></button>
        <div class="repo-main">
          <div class="repo-name">${pinned ? `<span class="pin" title="${esc(t("chip.pinned"))}">${ic("pin")}</span>` : ""}<span>${nameHTML(r)}</span>${r.isRoot ? `<span class="tag">${esc(t("tag.root"))}</span>` : ""}</div>
          <div class="meta">${chipsHTML(r)}</div>
        </div>
      </div>
      <div class="desc">
        <span class="desc-text${desc ? "" : " empty"}">${esc(desc || t("desc.none"))}</span>
        <button class="see" data-act="see">${esc(state.expanded.has(r.path) ? t("see.close") : t("see.open"))}</button>
      </div>
      <div class="actions">
        <button class="act pull${busy ? " busy" : ""}" data-act="pull" title="${esc(t("act.pull"))}" aria-label="${esc(t("act.pull"))}">${ic("pull")}${r.behind ? `<span class="badge">${r.behind}</span>` : ""}</button>
        <button class="act branch" data-act="branch" title="${esc(t("act.branch"))}" aria-label="${esc(t("act.branch"))}">${ic("branch")}</button>
        <button class="act open" data-act="open" title="${esc(t("act.open"))}" aria-label="${esc(t("act.open"))}">${ic("open")}</button>
        <button class="act folder" data-act="folder" title="${esc(t("act.folder"))}" aria-label="${esc(t("act.folder"))}">${ic("folder")}</button>
      </div>`;
  }

  function repoByPath(p) { return state.repos.find((r) => r.path === p); }
  function rowEl(p) { return els.rows.querySelector(`.row[data-path="${CSS.escape(p)}"]`); }

  // Re-render one row in place. Chips don't replay their entrance; a count
  // that changed gets a short highlight instead.
  function updateRepo(info, flash) {
    if (!info) return;
    const i = state.repos.findIndex((r) => r.path === info.path);
    const old = i >= 0 ? state.repos[i] : null;
    if (i >= 0) state.repos[i] = info;
    else return;
    const el = rowEl(info.path);
    if (!el) return;
    if (popFor && el.contains(popFor)) closePopover();
    el.classList.add("static");
    el.innerHTML = rowHTML(info);
    if (old) {
      ["behind", "ahead", "changes"].forEach((k) => {
        if (old[k] !== info[k]) el.querySelector(`.chip[data-c="${k}"]`)?.classList.add("bump");
      });
    }
    measureDesc(el);
    renderFilters();
    if (flash) {
      el.classList.remove("flash-ok", "flash-err");
      void el.offsetWidth;
      el.classList.add(flash === "err" ? "flash-err" : "flash-ok");
    }
  }

  function setActState(path, act, cls, ms = 1400) {
    const b = rowEl(path)?.querySelector(`.act.${act}`);
    if (!b) return;
    b.classList.remove("busy", "ok", "bad");
    if (cls) b.classList.add(cls);
    if (cls === "ok" || cls === "bad") {
      b.innerHTML = ic(cls === "ok" ? "check" : "alert");
      setTimeout(() => {
        const r = repoByPath(path);
        const nb = rowEl(path)?.querySelector(`.act.${act}`);
        if (r && nb && !nb.classList.contains("busy")) {
          nb.classList.remove("ok", "bad");
          nb.innerHTML = ic(act) + (act === "pull" && r.behind ? `<span class="badge">${r.behind}</span>` : "");
        }
      }, ms);
    }
  }

  // ------------------------------------------------------------ selection
  function setSelected(path, on) {
    on ? state.selected.add(path) : state.selected.delete(path);
    const row = rowEl(path);
    if (row) {
      row.classList.toggle("selected", on);
      row.querySelector(".repo-ic")?.setAttribute("aria-pressed", String(on));
    }
  }

  function pick(path, { range = false } = {}) {
    if (range && state.lastPicked) {
      const list = visibleRepos().map((r) => r.path);
      const a = list.indexOf(state.lastPicked), b = list.indexOf(path);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        list.slice(lo, hi + 1).forEach((p) => setSelected(p, true));
        renderBulk();
        return;
      }
    }
    setSelected(path, !state.selected.has(path));
    state.lastPicked = path;
    renderBulk();
  }

  function clearSelection() {
    [...state.selected].forEach((p) => setSelected(p, false));
    state.lastPicked = null;
    renderBulk();
  }

  function selectedRepos() { return state.repos.filter((r) => state.selected.has(r.path)); }

  function renderBulk() {
    const n = state.selected.size;
    document.body.classList.toggle("selecting", n > 0);
    els.bulk.classList.toggle("on", n > 0);
    els.bulk.inert = n === 0;
    if (n) els.bulkCount.textContent = t("sel.count", n);
  }

  async function bulkAction(kind) {
    const list = selectedRepos();
    if (kind === "clear" || !list.length) return clearSelection();
    if (kind === "pull") return pullRepos(list);
    if (kind === "fetch") return fetchRepos(list, { manual: true });
    if (kind === "term") {
      const max = 8;
      for (const r of list.slice(0, max)) await invoke("open_terminal", { path: r.path }).catch((x) => toast(t("open.fail"), String(x), "err"));
      if (list.length > max) toast(t("sel.termLimit", max));
    }
  }

  // ------------------------------------------------------------ actions
  async function pullOne(r) {
    if (state.busy.has(r.path)) return;
    state.busy.add(r.path);
    setActState(r.path, "pull", "busy");
    try {
      const res = await invoke("pull", { path: r.path, isRoot: r.isRoot });
      state.busy.delete(r.path);
      applyPullResult(res, true);
    } catch (e) {
      state.busy.delete(r.path);
      setActState(r.path, "pull", "bad");
      addLog("pull", r.name, false, String(e));
      toast(r.name, String(e), "err");
    }
  }

  function applyPullResult(res, notify) {
    const ok = res.status !== "error";
    if (ok) state.fetchErrors.delete(res.repo.path);
    updateRepo(res.repo, ok ? (res.status === "updated" ? "ok" : null) : "err");
    setActState(res.repo.path, "pull", ok ? "ok" : "bad");
    addLog("pull", res.repo.name, ok, res.message);
    if (state.reposRoot && res.repo.path.startsWith(state.reposRoot)) noteBehind();
    if (!notify) return;
    if (res.status === "updated") toast(res.repo.name, res.message, "ok");
    else if (res.status === "uptodate") setStatus(t("pull.uptodate", res.repo.name));
    else toast(t("pull.failed", res.repo.name), res.message, "err");
  }

  function setProgress(done, total) {
    if (!total) { els.pullBar.classList.remove("on"); els.pullBar.style.width = "0"; return; }
    els.pullBar.classList.add("on");
    els.pullBar.style.width = `${Math.max(3, (done / total) * 100)}%`;
  }

  let pulling = false;
  async function pullRepos(input) {
    if (pulling) return;
    const list = input.filter((r) => !state.busy.has(r.path));
    if (!list.length) return;
    pulling = true;
    const root = state.current;
    els.pullAll.classList.add("busy");
    els.pullAll.disabled = true;
    list.forEach((r) => { state.busy.add(r.path); setActState(r.path, "pull", "busy"); });
    const reported = new Set();
    const sameRoot = () => state.current === root;
    setStatus(t("pull.progress", 0, list.length), true);
    setProgress(0.0001, list.length);
    const un = await backend.listen("pull-progress", (res) => {
      if (!list.some((r) => r.path === res.repo.path) || reported.has(res.repo.path)) return;
      reported.add(res.repo.path);
      state.busy.delete(res.repo.path);
      if (sameRoot()) {
        setStatus(t("pull.progress", reported.size, list.length), true);
        setProgress(reported.size, list.length);
      }
      applyPullResult(res, false);
      if (res.status === "error") toast(t("pull.failed", res.repo.name), res.message, "err");
    });
    try {
      const s = await invoke("pull_all", { repos: list.map((r) => [r.path, r.isRoot]) });
      const parts = [];
      if (s.updated) parts.push(t("pullAll.updated", s.updated));
      if (s.uptodate) parts.push(t("pullAll.uptodate", s.uptodate));
      if (s.failed) parts.push(t("pullAll.failed", s.failed));
      toast(t("pullAll.done"), parts.join(" · "), s.failed ? "err" : "ok");
      if (sameRoot()) setStatus(parts.join(" · "));
    } catch (e) {
      toast(t("pullAll.fail"), String(e), "err");
      if (sameRoot()) restoreStatus();
    } finally {
      un && un();
      list.forEach((r) => {
        state.busy.delete(r.path);
        if (!reported.has(r.path)) setActState(r.path, "pull", null);
      });
      setProgress(0, 0);
      els.pullAll.classList.remove("busy");
      els.pullAll.disabled = false;
      pulling = false;
    }
  }

  const pullAll = () => pullRepos(visibleRepos());

  // Repos being pulled are skipped; the backend also queues git commands per repo.
  let fetching = false;
  async function fetchRepos(input, { auto = false, manual = false } = {}) {
    if (fetching) return;
    const root = state.current;
    const list = input.filter((r) => !state.busy.has(r.path));
    if (!list.length) return;
    fetching = true;
    els.refresh.disabled = true;
    els.refresh.classList.add("busy");
    if (!auto) setStatus(t("refresh.status"), true);
    const behindBefore = new Map(state.repos.map((r) => [r.path, r.behind]));
    const failed = [];
    let done = 0;
    if (manual) setProgress(0.0001, list.length);
    try {
      let i = 0;
      const worker = async () => {
        while (i < list.length) {
          const r = list[i++];
          try {
            const info = await invoke("fetch", { path: r.path, isRoot: r.isRoot });
            state.fetchErrors.delete(r.path);
            updateRepo(info);
            addLog("fetch", r.name, true);
          } catch (e) {
            failed.push(r);
            state.fetchErrors.set(r.path, String(e));
            updateRepo(repoByPath(r.path));
            addLog("fetch", r.name, false, String(e));
          }
          done++;
          if (manual && state.current === root) setProgress(done, list.length);
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, state.settings.pullParallel) }, worker));
      if (state.current !== root) return;
      renderRows(false);
      noteBehind();
      scanStatus();
      if (failed.length && !auto) toast(t("refresh.failed", failed.length), failed.slice(0, 4).map((r) => r.name).join(", ") + (failed.length > 4 ? "…" : ""), "err");
      else if (!auto && manual) setStatus(t("refresh.done"));
      const grew = state.repos.filter((r) => r.behind > (behindBefore.get(r.path) ?? 0)).length;
      if (auto && grew) {
        toast(t("autoFetch.found", grew), "", "info", 6000);
        if (state.settings.notifications && (document.hidden || !state.focused)) {
          invoke("notify", { title: "Repo Manager", body: t("autoFetch.found", grew) }).catch(() => {});
        }
      }
    } finally {
      setProgress(0, 0);
      els.refresh.disabled = false;
      els.refresh.classList.remove("busy");
      fetching = false;
    }
  }

  const refresh = ({ auto = false } = {}) => {
    if (!state.current || !state.repos.length) return;
    return fetchRepos(state.repos, { auto, manual: !auto });
  };

  let autoFetchTimer = null;
  function scheduleAutoFetch() {
    clearInterval(autoFetchTimer);
    const min = state.settings.autoFetchMinutes;
    if (!min) return;
    autoFetchTimer = setInterval(() => refresh({ auto: true }), min * 60_000);
  }

  // ------------------------------------------------------------ popover
  let popFor = null;
  function openPopover(anchor, html, onClick) {
    const p = els.pop;
    p.innerHTML = html;
    p.inert = false;
    p.classList.add("open");
    void p.offsetWidth;
    const a = anchor.getBoundingClientRect();
    const w = p.offsetWidth, h = p.offsetHeight;
    const left = Math.min(window.innerWidth - w - 10, a.right - w + 4);
    let top = a.bottom + 6;
    if (top + h > window.innerHeight - 40) {
      top = Math.max(10, a.top - h - 6);
      p.style.transformOrigin = "bottom right";
    } else p.style.transformOrigin = "top right";
    p.style.left = `${Math.max(10, left)}px`;
    p.style.top = `${top}px`;
    popFor = anchor;
    p.onclick = (e) => {
      const it = e.target.closest(".pop-item");
      if (it && !it.disabled) { const back = popFor; closePopover(); back?.focus?.(); onClick(it.dataset); }
    };
    p.onkeydown = (e) => {
      const items = [...p.querySelectorAll(".pop-item:not(:disabled)")];
      const at = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const n = items.length;
        if (n) items[(at + (e.key === "ArrowDown" ? 1 : -1) + n) % n].focus();
      }
    };
  }
  function closePopover() {
    els.pop.classList.remove("open");
    els.pop.inert = true;
    els.pop.onclick = els.pop.onkeydown = null;
    popFor = null;
  }

  async function branchMenu(btn, r) {
    if (popFor === btn) return closePopover();
    openPopover(btn, `<div class="pop-head">${esc(t("pop.loading"))}</div>`, () => {});
    try {
      const b = await invoke("list_branches", { path: r.path });
      if (popFor !== btn || !btn.isConnected) return;
      let html = `<button class="pop-item" data-k="fetch">${ic("fetch")}<span class="lbl">${esc(t("pop.fetch"))}</span></button><div class="pop-sep"></div>`;
      html += `<div class="pop-head">${esc(t("pop.local"))}</div>`;
      html += b.local.map((n) => `<button class="pop-item mono${n === b.current ? " current" : ""}" data-k="co" data-b="${esc(n)}" ${n === b.current ? "disabled" : ""}>${ic(n === b.current ? "check" : "branch")}<span class="lbl">${esc(n)}</span></button>`).join("") || `<div class="pop-head">—</div>`;
      if (b.remote.length) {
        html += `<div class="pop-sep"></div><div class="pop-head">${esc(t("pop.remote"))}</div>`;
        html += b.remote.map((n) => `<button class="pop-item mono" data-k="co" data-b="${esc(n)}">${ic("cloud")}<span class="lbl">${esc(n)}</span></button>`).join("");
      }
      openPopover(btn, html, async (d) => {
        if (d.k === "fetch") {
          setActState(r.path, "branch", "busy");
          try {
            const info = await invoke("fetch", { path: r.path, isRoot: r.isRoot });
            state.fetchErrors.delete(r.path);
            updateRepo(info, "ok");
            setActState(r.path, "branch", "ok");
            addLog("fetch", r.name, true);
            noteBehind();
          } catch (e) {
            setActState(r.path, "branch", "bad");
            addLog("fetch", r.name, false, String(e));
            toast(t("fetch.failed", r.name), String(e), "err");
          }
        } else if (d.k === "co") {
          setActState(r.path, "branch", "busy");
          try {
            const info = await invoke("checkout", { path: r.path, branch: d.b, isRoot: r.isRoot });
            updateRepo(info, "ok");
            setActState(r.path, "branch", "ok");
            addLog("checkout", r.name, true, info.branch);
            toast(r.name, t("checkout.ok", info.branch), "ok");
          } catch (e) {
            const cur = repoByPath(r.path);
            if (cur) updateRepo(cur, "err");
            setActState(r.path, "branch", "bad");
            addLog("checkout", r.name, false, String(e));
            toast(t("checkout.fail", r.name), String(e), "err");
          }
        }
      });
      els.pop.querySelector(".pop-item:not(:disabled)")?.focus();
    } catch (e) {
      closePopover();
      toast(r.name, String(e), "err");
    }
  }

  async function setMark(r, kind, on) {
    try {
      state.marks = await invoke("set_mark", { path: r.path, kind, on });
      if (kind === "hidden" && on) {
        state.selected.delete(r.path);
        toast(t("hide.toast", r.name), t("hide.undo"));
        await scan({ quiet: true });
      } else renderRows(false);
    } catch (e) {
      toast(t("set.saveFail"), String(e), "err");
    }
  }

  function openMenu(btn, r) {
    if (popFor === btn) return closePopover();
    const forge = r.forge;
    const pinned = isPinned(r);
    let html = `
      <button class="pop-item" data-k="term">${ic("terminal")}<span class="lbl">${esc(t("open.term"))}</span></button>
      <button class="pop-item" data-k="code">${ic("code")}<span class="lbl">${esc(t("open.code"))}</span></button>
      <button class="pop-item" data-k="web" ${r.remoteUrl ? "" : "disabled"}>${ic("globe")}<span class="lbl">${esc(t("open.web"))}</span></button>`;
    if (forge) {
      html += `<button class="pop-item" data-k="pulls">${ic("pr")}<span class="lbl">${esc(t(`open.pulls.${forge}`))}</span></button>
        <button class="pop-item" data-k="issues">${ic("issue")}<span class="lbl">${esc(t("open.issues"))}</span></button>`;
    }
    html += `<div class="pop-sep"></div>
      <button class="pop-item" data-k="readme">${ic("info")}<span class="lbl">${esc(t("open.readme"))}</span></button>
      <button class="pop-item" data-k="pin">${ic("pin")}<span class="lbl">${esc(t(pinned ? "pin.off" : "pin.on"))}</span></button>
      ${r.isRoot ? "" : `<button class="pop-item" data-k="hide">${ic("eyeOff")}<span class="lbl">${esc(t("hide.on"))}</span></button>`}`;
    openPopover(btn, html, async (d) => {
      try {
        if (d.k === "term") await invoke("open_terminal", { path: r.path });
        if (d.k === "code") await invoke("open_editor", { path: r.path });
        if (d.k === "web") await invoke("open_remote", { remote: r.remoteUrl });
        if (d.k === "pulls" || d.k === "issues") await invoke("open_remote_page", { remote: r.remoteUrl, page: d.k });
        if (d.k === "readme") showDetails(repoByPath(r.path) || r);
        if (d.k === "pin") await setMark(r, "pinned", !pinned);
        if (d.k === "hide") await setMark(r, "hidden", true);
      } catch (e) { toast(t("open.fail"), String(e), "err"); }
    });
    els.pop.querySelector(".pop-item:not(:disabled)")?.focus();
  }

  // ------------------------------------------------------------ modal
  let modalOpener = null;
  let modalToken = 0;
  function openModal(html, kind) {
    if (!els.modal.classList.contains("open")) modalOpener = document.activeElement;
    modalToken++;
    els.modal.className = `modal open ${kind}`;
    els.modal.dataset.kind = kind;
    els.modal.innerHTML = html;
    els.modal.inert = false;
    els.modal.setAttribute("aria-modal", "true");
    els.scrim.classList.add("open");
    els.modal.onclick = els.modal.onchange = els.modal.oninput = els.modal.onkeydown = null;
    els.modal.onmousemove = els.modal.onfocusout = null;
    void els.modal.offsetWidth; // apply visibility first: a hidden element can't take focus
    ($("[data-autofocus]", els.modal) || $(".modal-close", els.modal))?.focus();
  }
  function closeModal() {
    if (!els.modal.classList.contains("open")) return;
    modalToken++;
    els.scrim.classList.remove("open");
    els.modal.classList.remove("open");
    els.modal.inert = true;
    els.modal.removeAttribute("aria-modal");
    delete els.modal.dataset.kind;
    if (modalOpener?.isConnected) modalOpener.focus();
    modalOpener = null;
  }
  const modalKind = () => (els.modal.classList.contains("open") ? els.modal.dataset.kind : null);

  function trapFocus(e) {
    const f = [...els.modal.querySelectorAll("button:not(:disabled), input, select, textarea, a[data-href], [tabindex]:not([tabindex='-1'])")]
      .filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || !els.modal.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (document.activeElement === last || !els.modal.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
  }

  function openLink(e) {
    const a = e.target.closest("a[data-href]");
    if (!a) return false;
    e.preventDefault();
    if (/^https?:\/\//i.test(a.dataset.href)) invoke("open_remote", { remote: a.dataset.href }).catch((x) => toast(t("open.fail"), String(x), "err"));
    return true;
  }

  const modalHead = (iconHtml, title, extra = "") => `
    <div class="modal-head">
      ${iconHtml}
      <div class="modal-title"><h2>${esc(title)}</h2>${extra}</div>
      <button class="modal-close" data-close title="${esc(t("modal.close"))}" aria-label="${esc(t("modal.close"))}">${ic("x")}</button>
    </div>`;

  async function showDetails(r) {
    const commit = r.lastCommit
      ? `<div class="commit-card">${ic("clock")}<code>${esc(r.lastCommit.hash)}</code><span class="s">${esc(r.lastCommit.subject)}</span><span>${esc(r.lastCommit.author)} · ${esc(timeAgo(r.lastCommit.time))}</span></div>`
      : "";
    openModal(`
      ${modalHead(`<div class="repo-ic${r.isRoot ? " root" : ""}">${ic("folder")}</div>`, r.name,
        `<div class="meta">${chipsHTML(r)}</div><div class="path">${esc(r.path)}${r.remoteUrl ? `<br>${esc(r.remoteUrl)}` : ""}</div>`)}
      <div class="modal-body">${commit}<div class="det" id="detBody"><div class="sk" style="width:40%"></div></div><div class="md" id="mdBody"><div class="sk" style="width:60%"></div><br><div class="sk" style="width:90%"></div><br><div class="sk" style="width:75%"></div></div></div>
      <div class="modal-foot">
        <button class="btn small" data-m="folder">${ic("folder")}<span>${esc(t("modal.folder"))}</span></button>
        <button class="btn small" data-m="term">${ic("terminal")}<span>${esc(t("modal.term"))}</span></button>
        <button class="btn small primary" data-m="pull" id="detPull">${ic("pull")}<span>${esc(r.behind ? t("modal.pullN", r.behind) : t("modal.pull"))}</span></button>
      </div>`, "details");
    const token = modalToken;
    els.modal.onclick = (e) => {
      if (openLink(e)) return;
      if (e.target.closest("[data-close]")) return closeModal();
      const m = e.target.closest("[data-m]")?.dataset.m;
      if (m === "folder") invoke("open_folder", { path: r.path }).catch((x) => toast(t("open.fail"), String(x), "err"));
      if (m === "term") invoke("open_terminal", { path: r.path }).catch((x) => toast(t("open.fail"), String(x), "err"));
      if (m === "pull") { closeModal(); pullOne(repoByPath(r.path) || r); }
    };
    const [detail, text] = await Promise.allSettled([
      invoke("repo_detail", { path: r.path }),
      invoke("read_readme", { path: r.path }),
    ]);
    if (token !== modalToken) return;
    const det = $("#detBody");
    if (det) det.innerHTML = detail.status === "fulfilled" ? detailHTML(r, detail.value) : "";
    const body = $("#mdBody");
    if (!body) return;
    if (text.status === "rejected") body.innerHTML = `<p class="muted">${esc(String(text.reason))}</p>`;
    else body.innerHTML = text.value
      ? renderMarkdown(text.value)
      : `<p class="muted">${esc(t("modal.noReadme"))}${r.description ? `<br><br>${esc(r.description)}` : ""}</p>`;
  }

  function detailHTML(r, d) {
    const commits = d.incoming.length
      ? `<ul class="det-list">${d.incoming.map((c) => `<li><code>${esc(c.hash)}</code><span class="s">${esc(c.subject)}</span><span class="a">${esc(c.author)} · ${esc(timeAgo(c.time))}</span></li>`).join("")}</ul>`
      : `<p class="muted">${esc(r.upstream ? t("det.noIncoming") : t("det.noUpstream"))}</p>`;
    const total = d.files.length + d.moreFiles;
    const files = d.files.length
      ? `<ul class="det-files">${d.files.map((f) => `<li><b class="fc fc-${esc(f.code === "??" ? "new" : f.code[0] || "M")}">${esc(f.code)}</b><span>${esc(f.path)}</span></li>`).join("")}${d.moreFiles ? `<li class="muted">${esc(t("det.moreFiles", d.moreFiles))}</li>` : ""}</ul>`
      : `<p class="muted">${esc(t("det.clean"))}</p>`;
    return `<section><h4>${esc(t("det.incoming", d.incoming.length))}</h4>${commits}</section>
      <section><h4>${esc(t("det.files", total))}</h4>${files}</section>`;
  }

  // Minimal, safe markdown → HTML (escape first, then format).
  function renderMarkdown(src) {
    const lines = src.replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let para = [], list = null, code = null, quote = [];
    const inline = (s) => esc(s)
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, (_, a, b) => `<strong>${a || b}</strong>`)
      .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>")
      .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '<a data-href="$2" title="$2" tabindex="0">$1</a>')
      .replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a data-href="$1" title="$1" tabindex="0">$1</a>');
    const flushP = () => { if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`); para = []; };
    const flushL = () => { if (list) out.push(`<${list.t}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.t}>`); list = null; };
    const flushQ = () => { if (quote.length) out.push(`<blockquote>${inline(quote.join(" "))}</blockquote>`); quote = []; };
    const flush = () => { flushP(); flushL(); flushQ(); };
    let inComment = false;
    for (const raw of lines) {
      if (code) {
        if (/^\s*(```|~~~)/.test(raw)) { out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`); code = null; }
        else code.push(raw);
        continue;
      }
      if (inComment) { if (raw.includes("-->")) inComment = false; continue; }
      const l = raw.trim();
      if (l.startsWith("<!--")) { inComment = !l.includes("-->"); continue; }
      if (/^(```|~~~)/.test(l)) { flush(); code = []; continue; }
      if (!l) { flush(); continue; }
      let m;
      if ((m = l.match(/^(#{1,6})\s+(.*?)\s*#*$/))) { flush(); const n = Math.min(4, m[1].length); out.push(`<h${n}>${inline(m[2])}</h${n}>`); continue; }
      if (/^([-*_])(\s*\1){2,}$/.test(l)) { flush(); out.push("<hr>"); continue; }
      if (l.startsWith("<")) { continue; } // raw HTML is skipped
      if ((m = l.match(/^>\s?(.*)/))) { flushP(); flushL(); quote.push(m[1]); continue; }
      if ((m = raw.match(/^\s*([-*+]|\d+[.)])\s+(.*)/))) {
        flushP(); flushQ();
        const tag = /\d/.test(m[1]) ? "ol" : "ul";
        if (!list || list.t !== tag) { flushL(); list = { t: tag, items: [] }; }
        list.items.push(m[2].replace(/^\[( |x)\]\s*/i, (_, x) => (x.trim() ? "☑ " : "☐ ")));
        continue;
      }
      if (list && /^\s{2,}/.test(raw)) { list.items[list.items.length - 1] += " " + l; continue; }
      flushL(); flushQ();
      para.push(l);
    }
    if (code) out.push(`<pre><code>${esc(code.join("\n"))}</code></pre>`);
    flush();
    return out.join("\n");
  }

  // ------------------------------------------------------------ privacy, log
  async function showPrivacy() {
    openModal(`${modalHead(`<div class="set-badge">${ic("shield")}</div>`, t("privacy.title"))}
      <div class="modal-body"><div class="md" id="mdBody"><div class="sk" style="width:60%"></div></div></div>`, "doc");
    const token = modalToken;
    els.modal.onclick = (e) => { if (openLink(e)) return; if (e.target.closest("[data-close]")) closeModal(); };
    try {
      const res = await fetch(`privacy.${window.i18n.lang}.md`);
      const text = (await res.text()).replace(/^# .*\n+/, "");
      if (token === modalToken && $("#mdBody")) $("#mdBody").innerHTML = renderMarkdown(text);
    } catch (e) {
      if (token === modalToken && $("#mdBody")) $("#mdBody").innerHTML = `<p class="muted">${esc(String(e))}</p>`;
    }
  }

  function logHTML() {
    if (!state.log.length) return `<p class="muted log-empty">${esc(t("log.empty"))}</p>`;
    const fmt = new Intl.DateTimeFormat(window.i18n.lang, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    return `<ul class="log-list">${state.log.map((l) => `<li class="${l.ok ? "ok" : "bad"}">${ic(l.ok ? "check" : "alert")}
      <time>${esc(fmt.format(l.time))}</time><b>${esc(l.name)}</b><span class="k">${esc(t(`log.${l.kind}`))}</span><span class="m">${esc(l.msg)}</span></li>`).join("")}</ul>`;
  }
  function renderLog() {
    if (modalKind() === "log") { $("#logBody").innerHTML = logHTML(); return; }
    openModal(`${modalHead(`<div class="set-badge">${ic("list")}</div>`, t("log.title"), `<div class="path">${esc(t("log.note"))}</div>`)}
      <div class="modal-body" id="logBody">${logHTML()}</div>`, "log");
    els.modal.onclick = (e) => { if (e.target.closest("[data-close]")) closeModal(); };
  }

  // ------------------------------------------------------------ palette
  function fuzzy(text, q) {
    if (!q) return 1;
    const s = text.toLowerCase();
    const at = s.indexOf(q);
    if (at >= 0) return 100 - at;
    let i = 0;
    for (const ch of s) if (ch === q[i]) i++;
    return i === q.length ? 10 : 0;
  }

  let palItems = [];
  let palAt = 0;
  function paletteItems(q) {
    q = q.trim().toLowerCase();
    const repos = state.repos
      .map((r) => ({ r, s: Math.max(fuzzy(r.name, q), fuzzy(r.branch || "", q) / 2) }))
      .filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, 30)
      .map(({ r }) => ({ type: "repo", r, label: r.name, sub: r.branch, icon: "folder" }));
    const roots = state.roots.filter((r) => !samePath(r.path, state.current))
      .filter((r) => fuzzy(r.name, q) > 0)
      .map((r) => ({ type: "root", r, label: t("pal.go", r.name), sub: r.path, icon: "folder" }));
    const cmds = [
      ["pullAll", "pull", () => pullAll()],
      ["refresh", "fetch", () => refresh()],
      ["rescan", "rescan", () => scan()],
      ["addRoot", "plus", () => addRoot()],
      ["log", "list", () => renderLog()],
      ["settings", "sliders", () => openSettings()],
    ].map(([k, icon, run]) => ({ type: "cmd", label: t(`cmd.${k}`), icon, run })).filter((c) => fuzzy(c.label, q) > 0);
    return { repos, roots, cmds };
  }

  function renderPaletteList() {
    const q = $("#palQ")?.value || "";
    const { repos, roots, cmds } = paletteItems(q);
    palItems = [...repos, ...roots, ...cmds];
    palAt = Math.min(palAt, Math.max(0, palItems.length - 1));
    let idx = 0;
    const group = (title, items) => items.length ? `<div class="pop-head">${esc(title)}</div>` + items.map((it) => {
      const i = idx++;
      const acts = it.type === "repo" ? `<span class="pal-acts">
          <button class="pal-act" data-pa="pull" title="${esc(t("act.pull"))}" aria-label="${esc(t("act.pull"))}">${ic("pull")}</button>
          <button class="pal-act" data-pa="term" title="${esc(t("open.term"))}" aria-label="${esc(t("open.term"))}">${ic("terminal")}</button>
          <button class="pal-act" data-pa="code" title="${esc(t("open.code"))}" aria-label="${esc(t("open.code"))}">${ic("code")}</button>
        </span>` : "";
      return `<div class="pal-item${i === palAt ? " on" : ""}" role="option" aria-selected="${i === palAt}" data-i="${i}">${ic(it.icon)}<span class="lbl">${esc(it.label)}</span>${it.sub ? `<span class="sub">${esc(it.sub)}</span>` : ""}${acts}</div>`;
    }).join("") : "";
    const html = group(t("pal.repos"), repos) + group(t("pal.roots"), roots) + group(t("pal.cmds"), cmds);
    $("#palList").innerHTML = html || `<p class="muted pal-none">${esc(t("pal.none"))}</p>`;
    $("#palList .pal-item.on")?.scrollIntoView({ block: "nearest" });
  }

  function runPalette(i, { pull = false, action = null } = {}) {
    const it = palItems[i];
    if (!it) return;
    closeModal();
    if (it.type === "cmd") return it.run();
    if (it.type === "root") return selectRoot(it.r.path);
    const r = it.r;
    if (pull || action === "pull") return pullOne(r);
    if (action === "term") return invoke("open_terminal", { path: r.path }).catch((x) => toast(t("open.fail"), String(x), "err"));
    if (action === "code") return invoke("open_editor", { path: r.path }).catch((x) => toast(t("open.fail"), String(x), "err"));
    if (!visibleRepos().some((x) => x.path === r.path)) {
      state.filter = ""; els.search.value = ""; state.kind = "all"; renderRows(false);
    }
    const row = rowEl(r.path);
    if (row) {
      row.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
      row.classList.remove("flash-ok"); void row.offsetWidth; row.classList.add("flash-ok");
      row.querySelector(".act.pull")?.focus({ preventScroll: true });
    }
  }

  function openPalette() {
    closePopover();
    palAt = 0;
    openModal(`<div class="pal-head">${ic("search")}<input id="palQ" data-autofocus placeholder="${esc(t("pal.ph"))}" spellcheck="false" autocomplete="off" role="combobox" aria-controls="palList"><kbd>Esc</kbd></div>
      <div class="pal-list" id="palList" role="listbox"></div>
      <div class="pal-foot">${esc(t("pal.hint"))}</div>`, "palette");
    renderPaletteList();
    els.modal.oninput = (e) => { if (e.target.id === "palQ") { palAt = 0; renderPaletteList(); } };
    els.modal.onkeydown = (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!palItems.length) return;
        palAt = (palAt + (e.key === "ArrowDown" ? 1 : -1) + palItems.length) % palItems.length;
        renderPaletteList();
      } else if (e.key === "Enter") {
        e.preventDefault();
        runPalette(palAt, { pull: e.shiftKey });
      }
    };
    els.modal.onclick = (e) => {
      const item = e.target.closest(".pal-item");
      if (!item) return;
      runPalette(Number(item.dataset.i), { action: e.target.closest("[data-pa]")?.dataset.pa || null });
    };
    els.modal.onmousemove = (e) => {
      const item = e.target.closest(".pal-item");
      if (item && Number(item.dataset.i) !== palAt) {
        palAt = Number(item.dataset.i);
        els.modal.querySelectorAll(".pal-item").forEach((n) => { const on = Number(n.dataset.i) === palAt; n.classList.toggle("on", on); n.setAttribute("aria-selected", String(on)); });
      }
    };
  }

  // ------------------------------------------------------------ settings
  const EDITORS = [["code", "VS Code"], ["cursor", "Cursor"], ["codium", "VSCodium"], ["zed", "Zed"]];
  const TERMINALS = () => [
    ["auto", t("set.terminal.auto")],
    ["wt", "Windows Terminal"],
    ["pwsh", "PowerShell 7"],
    ["powershell", "Windows PowerShell"],
    ["cmd", t("set.terminal.cmd")],
  ];
  const TABS = () => [
    ["general", "sliders", t("set.general")],
    ["git", "branch", t("set.git")],
    ["tools", "tools", t("set.tools")],
    ["updates", "gift", t("set.updates")],
    ["about", "info", t("set.about")],
  ];

  function applySettings(prev = {}) {
    const s = state.settings;
    document.documentElement.dataset.motion = s.motion;
    if (s.language !== prev.language) {
      const lang = window.i18n.set(s.language);
      invoke("set_ui_lang", { lang }).catch(() => {});
      if (prev.language !== undefined) rerenderAll();
    }
    if (s.autoFetchMinutes !== prev.autoFetchMinutes) scheduleAutoFetch();
    if (s.autoUpdate !== prev.autoUpdate) scheduleUpdateChecks();
    if (prev.scanDepth !== undefined && s.scanDepth !== prev.scanDepth) scan();
    if (prev.clipboardSuggest !== undefined && !s.clipboardSuggest) hideClip();
  }

  function rerenderAll() {
    renderRoots();
    if (state.empty) showEmpty(...state.empty);
    else if (state.repos.length) renderRows(false);
    if (state.current && !state.empty) scanStatus();
    renderUpdatePill();
    renderBulk();
    if (modalKind() === "settings") renderSettings();
    else if (modalKind()) closeModal();
  }

  // Each save carries the whole settings object, so only the newest reply
  // may overwrite state; an older one would undo a later click.
  let saveSeq = 0;
  async function saveSetting(key, value) {
    const prev = { ...state.settings };
    state.settings = { ...prev, [key]: value };
    const seq = ++saveSeq;
    applySettings(prev);
    if (modalKind() === "settings") renderSettings();
    try {
      const saved = await invoke("set_settings", { settings: state.settings });
      if (seq === saveSeq) {
        const before = state.settings;
        state.settings = { ...DEFAULT_SETTINGS, ...saved };
        applySettings(before);
      }
    } catch (e) {
      const before = state.settings;
      state.settings = { ...before, [key]: prev[key] };
      applySettings(before);
      toast(t("set.saveFail"), String(e), "err");
    }
    if (modalKind() === "settings") renderSettings();
  }

  const segment = (key, opts) => `<div class="seg" role="radiogroup">${opts.map(([v, l]) =>
    `<button type="button" role="radio" aria-checked="${String(state.settings[key]) === String(v)}" class="${String(state.settings[key]) === String(v) ? "on" : ""}" data-key="${key}" data-v="${esc(v)}">${esc(l)}</button>`).join("")}</div>`;
  const toggle = (key, label) => `<button type="button" class="switch${state.settings[key] ? " on" : ""}" role="switch" aria-checked="${!!state.settings[key]}" aria-label="${esc(label)}" data-key="${key}" data-toggle><i></i></button>`;
  const select = (key, opts, value = state.settings[key], label = "") => `<span class="select"><select data-key="${key}" aria-label="${esc(label)}">${opts.map(([v, l]) =>
    `<option value="${esc(v)}"${String(value) === String(v) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>${ic("down")}</span>`;
  const setRow = (label, desc, control) => `<div class="set-row"><div class="set-lbl"><b>${esc(label)}</b>${desc ? `<span>${esc(desc)}</span>` : ""}</div><div class="set-ctl">${control}</div></div>`;
  const setGroup = (title) => `<div class="set-group">${esc(title)}</div>`;

  function updateStatusHTML() {
    const u = state.update;
    const map = {
      idle: "",
      checking: t("upd.checking"),
      none: t("upd.none"),
      error: t("upd.checkFail"),
      available: u.info ? t("upd.available", u.info.version) : "",
      downloading: t("upd.downloading", u.progress),
      installing: t("upd.installing"),
    };
    const cls = u.status === "available" ? "new" : u.status === "error" ? "err" : u.status === "none" ? "ok" : "";
    return `<span class="upd-status ${cls}">${esc(map[u.status] || "")}</span>`;
  }

  function settingsPane(tab) {
    const s = state.settings;
    if (tab === "general") {
      return setRow(t("set.language"), t("set.language.d"), segment("language", [["system", t("set.lang.system")], ["tr", "Türkçe"], ["en", "English"]]))
        + setRow(t("set.motion"), t("set.motion.d"), segment("motion", [["system", t("set.motion.system")], ["full", t("set.motion.full")], ["reduced", t("set.motion.reduced")]]))
        + setGroup(t("set.window"))
        + setRow(t("set.closeToTray"), t("set.closeToTray.d"), toggle("closeToTray", t("set.closeToTray")))
        + setRow(t("set.autostart"), t("set.autostart.d"), toggle("startWithWindows", t("set.autostart")))
        + setRow(t("set.notify"), t("set.notify.d"), toggle("notifications", t("set.notify")));
    }
    if (tab === "git") {
      const fetchOpts = [[0, t("set.autoFetch.off")], ...[5, 15, 30, 60].map((n) => [n, t("set.autoFetch.min", n)])];
      const hidden = state.marks.hidden.length
        ? `<ul class="hidden-list">${state.marks.hidden.map((p) => `<li><code title="${esc(p)}">${esc(p)}</code><button type="button" class="btn small" data-unhide="${esc(p)}">${esc(t("set.unhide"))}</button></li>`).join("")}</ul>`
        : `<p class="set-note">${esc(t("set.hidden.none"))}</p>`;
      return setRow(t("set.parallel"), t("set.parallel.d"),
          `<div class="stepper"><button type="button" data-step="-1" aria-label="−" ${s.pullParallel <= 1 ? "disabled" : ""}>${ic("minus")}</button><output>${s.pullParallel}</output><button type="button" data-step="1" aria-label="+" ${s.pullParallel >= 8 ? "disabled" : ""}>${ic("plus")}</button></div>`)
        + setRow(t("set.autoFetch"), t("set.autoFetch.d"), select("autoFetchMinutes", fetchOpts, s.autoFetchMinutes, t("set.autoFetch")))
        + setRow(t("set.fetchOnStart"), t("set.fetchOnStart.d"), toggle("fetchOnStart", t("set.fetchOnStart")))
        + setRow(t("set.depth"), t("set.depth.d"), segment("scanDepth", [[1, t("set.depth.1")], [2, t("set.depth.2")]]))
        + `<div class="set-row col"><div class="set-lbl"><b>${esc(t("set.hidden"))}</b><span>${esc(t("set.hidden.d"))}</span></div>${hidden}</div>`;
    }
    if (tab === "tools") {
      const preset = EDITORS.some(([v]) => v === s.editor);
      const editorSel = select("editorPreset", [...EDITORS, ["custom", t("set.editor.custom")]], preset ? s.editor : "custom", t("set.editor"));
      const custom = preset ? "" : `<input class="text-in" data-key="editor" value="${esc(s.editor)}" placeholder="${esc(t("set.editor.customPh"))}" spellcheck="false">`;
      return setRow(t("set.terminal"), t("set.terminal.d"), select("terminal", TERMINALS(), s.terminal, t("set.terminal")))
        + setRow(t("set.editor"), t("set.editor.d"), `<div class="ctl-col">${editorSel}${custom}</div>`)
        + setRow(t("set.clipboard"), t("set.clipboard.d"), toggle("clipboardSuggest", t("set.clipboard")));
    }
    if (tab === "updates") {
      const u = state.update;
      const canAct = u.status === "available";
      const actBtn = canAct
        ? `<button class="btn small primary" data-upd="install">${ic(state.info.installed ? "pull" : "globe")}<span>${esc(state.info.installed ? t("upd.install") : t("upd.download"))}</span></button>`
        : "";
      const busy = u.status === "checking" || u.status === "downloading" || u.status === "installing";
      return setRow(t("set.autoUpdate"), t("set.autoUpdate.d"), toggle("autoUpdate", t("set.autoUpdate")))
        + `<div class="set-row upd-row"><div class="set-lbl"><b>v${esc(state.info.version)}</b>${updateStatusHTML()}</div><div class="set-ctl">${actBtn}<button class="btn small" data-upd="check" ${busy ? "disabled" : ""}>${ic("pull", `ic${u.status === "checking" ? " spinning" : ""}`)}<span>${esc(t("set.checkNow"))}</span></button></div></div>`
        + (state.info.installed ? "" : `<p class="set-note">${esc(t("set.portableNote"))}</p>`);
    }
    return `<div class="about">
        <img src="logo.svg" alt="" class="about-logo">
        <div class="about-name">Repo Manager</div>
        <dl>
          <dt>${esc(t("set.version"))}</dt><dd><code>v${esc(state.info.version)}</code> <b class="channel">${esc(state.info.channel)}</b></dd>
          <dt>${esc(t("set.build"))}</dt><dd><code>${esc(state.info.build)}</code></dd>
          <dt>${esc(t("set.license"))}</dt><dd>GPL-3.0</dd>
        </dl>
        <div class="about-btns">
          <button class="btn small" data-link="repo">${ic("globe")}<span>${esc(t("set.source"))}</span></button>
          <button class="btn small" data-link="privacy">${ic("shield")}<span>${esc(t("set.privacy"))}</span></button>
        </div>
      </div>`;
  }

  function renderSettings() {
    const tab = state.settingsTab;
    const nav = TABS().map(([k, icon, label]) =>
      `<button type="button" class="set-tab${k === tab ? " on" : ""}" data-tab="${k}" aria-current="${k === tab ? "page" : "false"}">${ic(icon)}<span>${esc(label)}</span></button>`).join("");
    if (modalKind() === "settings") {
      const pane = $(".set-pane", els.modal);
      const nav2 = $(".set-nav", els.modal);
      const focusedTab = document.activeElement?.dataset?.tab;
      $(".set-head h2", els.modal).textContent = t("set.title");
      nav2.innerHTML = nav;
      const switched = pane.dataset.pane !== tab;
      pane.dataset.pane = tab;
      pane.innerHTML = settingsPane(tab);
      if (switched) { pane.classList.remove("swap"); void pane.offsetWidth; pane.classList.add("swap"); }
      if (focusedTab) $(`[data-tab="${focusedTab}"]`, nav2)?.focus();
    } else {
      openModal(`
        <div class="modal-head set-head">
          <div class="set-badge">${ic("sliders")}</div>
          <div class="modal-title"><h2>${esc(t("set.title"))}</h2></div>
          <button class="modal-close" data-close title="${esc(t("modal.close"))}" aria-label="${esc(t("modal.close"))}">${ic("x")}</button>
        </div>
        <div class="set-body">
          <nav class="set-nav">${nav}</nav>
          <section class="set-pane" data-pane="${tab}">${settingsPane(tab)}</section>
        </div>`, "settings");
    }
    els.modal.onclick = onSettingsClick;
    els.modal.onchange = onSettingsChange;
    els.modal.oninput = null;
    els.modal.onfocusout = onSettingsBlur;
  }

  function openSettings() {
    closePopover();
    renderSettings();
  }

  async function onSettingsClick(e) {
    if (e.target.closest("[data-close]")) return closeModal();
    const tab = e.target.closest("[data-tab]");
    if (tab) { state.settingsTab = tab.dataset.tab; return renderSettings(); }
    const seg = e.target.closest(".seg [data-v]");
    if (seg) {
      const key = seg.dataset.key;
      const v = typeof DEFAULT_SETTINGS[key] === "number" ? Number(seg.dataset.v) : seg.dataset.v;
      if (state.settings[key] !== v) saveSetting(key, v);
      return;
    }
    const sw = e.target.closest("[data-toggle]");
    if (sw) return saveSetting(sw.dataset.key, !state.settings[sw.dataset.key]);
    const step = e.target.closest("[data-step]");
    if (step) {
      const n = Math.min(8, Math.max(1, state.settings.pullParallel + Number(step.dataset.step)));
      if (n !== state.settings.pullParallel) saveSetting("pullParallel", n);
      return;
    }
    const unhide = e.target.closest("[data-unhide]");
    if (unhide) {
      try {
        state.marks = await invoke("set_mark", { path: unhide.dataset.unhide, kind: "hidden", on: false });
        renderSettings();
        scan({ quiet: true });
      } catch (x) { toast(t("set.saveFail"), String(x), "err"); }
      return;
    }
    const upd = e.target.closest("[data-upd]");
    if (upd) return upd.dataset.upd === "check" ? checkUpdate({ silent: false }) : installUpdate();
    const link = e.target.closest("[data-link]")?.dataset.link;
    if (link === "repo" && state.info.repoUrl) {
      invoke("open_remote", { remote: state.info.repoUrl }).catch((x) => toast(t("open.fail"), String(x), "err"));
    }
    if (link === "privacy") showPrivacy();
  }

  function onSettingsChange(e) {
    const el = e.target;
    const key = el.dataset.key;
    if (!key) return;
    if (key === "editorPreset") {
      if (el.value === "custom") {
        const ctl = el.closest(".ctl-col");
        if (!$(".text-in", ctl)) {
          ctl.insertAdjacentHTML("beforeend", `<input class="text-in" data-key="editor" value="" placeholder="${esc(t("set.editor.customPh"))}" spellcheck="false">`);
        }
        $(".text-in", ctl).focus();
      } else saveSetting("editor", el.value);
      return;
    }
    if (key === "editor") {
      const v = el.value.trim();
      if (v && v !== state.settings.editor) saveSetting("editor", v);
      return;
    }
    const v = typeof DEFAULT_SETTINGS[key] === "number" ? Number(el.value) : el.value;
    saveSetting(key, v);
  }

  // Leaving the custom editor field empty goes back to what is really saved.
  function onSettingsBlur(e) {
    if (e.target.dataset?.key === "editor" && !e.target.value.trim()) {
      setTimeout(() => { if (modalKind() === "settings" && document.activeElement?.dataset?.key !== "editor") renderSettings(); }, 0);
    }
  }

  // ------------------------------------------------------------ updates
  function setUpdate(patch) {
    Object.assign(state.update, patch);
    renderUpdatePill();
    if (modalKind() === "settings" && state.settingsTab === "updates") renderSettings();
  }

  function renderUpdatePill() {
    const u = state.update;
    const show = ["available", "downloading", "installing"].includes(u.status) && u.info;
    els.updatePill.hidden = !show;
    if (!show) return;
    els.updatePill.classList.toggle("working", u.status !== "available");
    els.updatePill.disabled = u.status !== "available";
    const label = u.status === "available"
      ? `${t("upd.available", u.info.version)} · ${state.info.installed ? t("upd.install") : t("upd.download")}`
      : u.status === "downloading" ? t("upd.downloading", u.progress) : t("upd.installing");
    els.updatePill.innerHTML = `${ic(u.status === "available" ? "gift" : "pull", `ic${u.status === "available" ? "" : " spinning"}`)}<span>${esc(label)}</span>`;
  }

  async function checkUpdate({ silent }) {
    if (["checking", "downloading", "installing"].includes(state.update.status)) return;
    const before = { status: state.update.status, info: state.update.info };
    setUpdate({ status: "checking" });
    try {
      const info = await invoke("check_update");
      if (info) {
        const isNew = info.version !== before.info?.version;
        setUpdate({ status: "available", info });
        if (silent && (isNew || !state.update.notified)) {
          state.update.notified = true;
          toast(t("upd.toast", info.version), state.info.installed ? t("upd.toastInstalled") : t("upd.toastPortable"), "info", 8000);
        }
      } else setUpdate({ status: "none", info: null });
    } catch (e) {
      // a failed re-check keeps an update that was already found
      if (before.status === "available") setUpdate(before);
      else setUpdate({ status: silent ? "idle" : "error" });
      if (!silent) toast(t("upd.checkFail"), String(e), "err");
    }
  }

  async function installUpdate() {
    if (state.update.status !== "available") return;
    if (!state.info.installed) {
      invoke("open_remote", { remote: `${state.info.repoUrl}/releases/latest` }).catch((x) => toast(t("open.fail"), String(x), "err"));
      return;
    }
    setUpdate({ status: "downloading", progress: null });
    const un = await backend.listen("update-progress", (p) => {
      const pct = p.total ? Math.min(100, Math.round((p.downloaded / p.total) * 100)) : null;
      if (pct === 100) setUpdate({ status: "installing" });
      else if (pct !== state.update.progress) setUpdate({ progress: pct });
    });
    try {
      const started = await invoke("install_update");
      if (started === false) {
        setUpdate({ status: "none", info: null });
        toast(t("upd.none"));
      } else setUpdate({ status: "installing" });
    } catch (e) {
      setUpdate({ status: "available" });
      toast(t("upd.installFail"), String(e), "err");
    } finally {
      un && un();
    }
  }

  let updateTimer = null;
  let firstCheck = null;
  function scheduleUpdateChecks() {
    clearInterval(updateTimer);
    clearTimeout(firstCheck);
    if (!state.settings.autoUpdate) return;
    firstCheck = setTimeout(() => checkUpdate({ silent: true }), 8000);
    updateTimer = setInterval(() => checkUpdate({ silent: true }), 12 * 3600_000);
  }

  // ------------------------------------------------------------ clone
  let cloneId = 0;
  function setCloneUI(on) {
    els.addForm.classList.toggle("cloning", on);
    els.addUrl.readOnly = on;
    els.addOpts.disabled = on;
    els.addBtnLabel.textContent = on ? t("clone.cancel") : t("add.btn");
    els.addBtn.classList.toggle("primary", !on);
    if (on) toggleCloneOptions(false);
  }

  function toggleCloneOptions(open = !els.addOptsPanel.classList.contains("on")) {
    els.addOptsPanel.classList.toggle("on", open);
    els.addOptsPanel.inert = !open;
    els.addOpts.setAttribute("aria-expanded", String(open));
    els.addOpts.classList.toggle("on", open);
    if (open) hideClip();
  }

  async function cloneRepo(e) {
    e.preventDefault();
    if (state.cloning) {
      invoke("cancel_clone", { id: state.cloning }).catch(() => {});
      return;
    }
    const url = els.addUrl.value.trim();
    if (!url) { els.addUrl.focus(); return; }
    if (!state.current) { toast(t("clone.noRoot"), "", "err"); return; }
    const root = state.current;
    const id = String(++cloneId);
    state.cloning = id;
    hideClip();
    setCloneUI(true);
    els.addProgress.style.width = "4%";
    let shown = 4;
    const phases = { "Enumerating objects": [0, 4], "Counting objects": [4, 10], "Compressing objects": [10, 20], "Receiving objects": [20, 85], "Resolving deltas": [85, 96], "Updating files": [96, 100], "Checking out files": [96, 100] };
    const un = await backend.listen("clone-progress", (p) => {
      if (p.id !== id) return;
      const range = phases[p.phase];
      if (range) {
        const [a, b] = range;
        shown = Math.max(shown, a + ((b - a) * (p.percent ?? 0)) / 100);
        els.addProgress.style.width = `${shown}%`;
      }
      setStatus(`${p.phase}${p.percent != null ? ` ${p.percent}%` : ""}`, true);
    });
    const opts = {
      name: els.cloneName.value.trim() || null,
      branch: els.cloneBranch.value.trim() || null,
      shallow: els.cloneShallow.checked,
    };
    try {
      const info = await invoke("clone_repo", { root, url, id, ...opts });
      els.addProgress.style.width = "100%";
      els.addUrl.value = "";
      els.cloneName.value = "";
      els.cloneBranch.value = "";
      els.cloneShallow.checked = false;
      addLog("clone", info.name, true, url);
      toast(t("clone.ok"), info.name, "ok");
      setStatus(t("clone.okStatus", info.name));
      if (state.current === root) {
        await scan({ quiet: true });
        const row = rowEl(info.path);
        if (row) { row.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }); row.classList.add("flash-ok"); }
      }
    } catch (err) {
      const msg = String(err);
      const cancelled = /cancel|iptal/i.test(msg);
      addLog("clone", url, false, msg);
      if (cancelled) toast(t("clone.cancelled"));
      else toast(t("clone.fail"), msg, "err");
      restoreStatus();
    } finally {
      un && un();
      await sleep(400);
      state.cloning = null;
      setCloneUI(false);
      els.addProgress.style.width = "0";
    }
  }

  // ---- clipboard suggestion (the backend only returns text that looks like a git URL)
  function hideClip() {
    els.clipHint.classList.remove("on");
    els.clipHint.inert = true;
    state.clip.shown = null;
  }

  async function suggestFromClipboard() {
    if (!state.settings.clipboardSuggest || state.cloning || els.addUrl.value.trim() || !state.current) return;
    if (els.addOptsPanel.classList.contains("on")) return;
    try {
      const url = await invoke("clipboard_git_url");
      if (!url || state.clip.dismissed.has(url) || state.clip.shown === url || els.addUrl.value.trim()) return;
      state.clip.shown = url;
      els.clipUrl.textContent = url;
      els.clipHint.classList.add("on");
      els.clipHint.inert = false;
    } catch { /* clipboard unavailable */ }
  }

  // ------------------------------------------------------------ idle / focus
  function setIdle() {
    const idle = document.hidden || !state.focused;
    document.documentElement.toggleAttribute("data-idle", idle);
  }

  // ------------------------------------------------------------ events
  els.rows.addEventListener("click", (e) => {
    const row = e.target.closest(".row");
    if (!row || row.classList.contains("skel")) return;
    const r = repoByPath(row.dataset.path);
    if (!r) return;
    const btn = e.target.closest("[data-act]");
    if (!btn) {
      if ((e.ctrlKey || e.metaKey || e.shiftKey) && !window.getSelection()?.toString()) pick(r.path, { range: e.shiftKey });
      return;
    }
    switch (btn.dataset.act) {
      case "select": return pick(r.path, { range: e.shiftKey });
      case "pull": return pullOne(r);
      case "branch": return branchMenu(btn, r);
      case "open": return openMenu(btn, r);
      case "folder": return invoke("open_folder", { path: r.path }).catch((x) => toast(t("open.fail"), String(x), "err"));
      case "see": return toggleDesc(row, r);
    }
  });
  els.rows.addEventListener("dblclick", (e) => {
    const row = e.target.closest(".row");
    if (row && !row.classList.contains("skel") && !e.target.closest("button")) { const r = repoByPath(row.dataset.path); r && showDetails(r); }
  });

  els.fchips.addEventListener("click", (e) => {
    const b = e.target.closest("[data-kind]");
    if (!b || b.dataset.kind === state.kind) return;
    state.kind = b.dataset.kind;
    renderRows(false);
  });
  els.sortSel.addEventListener("change", () => { state.sort = els.sortSel.value; renderRows(false); });
  els.bulk.addEventListener("click", (e) => { const b = e.target.closest("[data-bulk]"); if (b) bulkAction(b.dataset.bulk); });

  $("#addRoot").addEventListener("click", addRoot);
  $("#openSettings").addEventListener("click", openSettings);
  $("#openPalette").addEventListener("click", openPalette);
  $("#openLog").addEventListener("click", renderLog);
  els.pullAll.addEventListener("click", pullAll);
  els.refresh.addEventListener("click", () => refresh());
  els.updatePill.addEventListener("click", installUpdate);
  els.addForm.addEventListener("submit", cloneRepo);
  els.addOpts.addEventListener("click", () => toggleCloneOptions());
  els.addUrl.addEventListener("input", () => { if (els.addUrl.value.trim()) hideClip(); });
  $("#clipUse").addEventListener("click", () => {
    if (state.clip.shown) els.addUrl.value = state.clip.shown;
    hideClip();
    els.addUrl.focus();
  });
  $("#clipNo").addEventListener("click", () => { if (state.clip.shown) state.clip.dismissed.add(state.clip.shown); hideClip(); });
  els.scrim.addEventListener("click", closeModal);
  els.search.addEventListener("input", () => { state.filter = els.search.value; renderRows(false); });
  els.rows.addEventListener("scroll", closePopover, { passive: true });
  let resizeT;
  window.addEventListener("resize", () => {
    closePopover(); moveIndicator();
    clearTimeout(resizeT); resizeT = setTimeout(measureAll, 120);
  });
  window.addEventListener("focus", () => { state.focused = true; setIdle(); suggestFromClipboard(); });
  window.addEventListener("blur", () => { state.focused = false; setIdle(); });
  document.addEventListener("visibilitychange", setIdle);
  document.addEventListener("mousedown", (e) => {
    if (popFor && !els.pop.contains(e.target) && !popFor.contains(e.target)) closePopover();
  });
  document.addEventListener("keydown", (e) => {
    const modal = modalKind();
    if (e.key === "Escape") {
      if (modal) return closeModal();
      if (popFor) { const back = popFor; closePopover(); return back.focus(); }
      if (els.addOptsPanel.classList.contains("on")) return toggleCloneOptions(false);
      if (state.selected.size) return clearSelection();
      if (document.activeElement === els.search && els.search.value) { els.search.value = ""; state.filter = ""; renderRows(false); }
      document.activeElement?.blur();
      return;
    }
    if (e.key === "Tab" && modal) return trapFocus(e);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); return modal === "palette" ? closeModal() : openPalette(); }
    if ((e.ctrlKey || e.metaKey) && e.key === ",") { e.preventDefault(); return modal === "settings" ? closeModal() : openSettings(); }
    if (modal) return;
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
    if (e.key === "/" && !typing) { e.preventDefault(); els.search.focus(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "r") { e.preventDefault(); refresh(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && !typing && state.repos.length) {
      e.preventDefault();
      visibleRepos().forEach((r) => setSelected(r.path, true));
      renderBulk();
    }
    if (e.key === "F5") { e.preventDefault(); scan(); }
  });
  document.addEventListener("contextmenu", (e) => { if (!e.target.closest("input, .md, .path, .det")) e.preventDefault(); });

  $("#winMin").addEventListener("click", () => backend.win.minimize());
  $("#winMax").addEventListener("click", () => backend.win.toggleMaximize());
  $("#winClose").addEventListener("click", () => backend.win.close());

  // Folders dropped on the window become roots.
  backend.listen("tauri://drag-enter", () => els.drop.classList.add("on"));
  backend.listen("tauri://drag-leave", () => els.drop.classList.remove("on"));
  backend.listen("tauri://drag-drop", async (p) => {
    els.drop.classList.remove("on");
    for (const path of p?.paths || []) await addRootPath(path);
  });

  // ------------------------------------------------------------ boot
  (async () => {
    try {
      state.info = { ...state.info, ...(await invoke("app_info")) };
      $("#buildHash").textContent = state.info.build;
      $("#version").textContent = `v${state.info.version}`;
      $("#channel").textContent = state.info.channel;
    } catch {}
    try { state.settings = { ...DEFAULT_SETTINGS, ...(await invoke("get_settings")) }; } catch {}
    try { state.marks = await invoke("get_marks"); } catch {}
    try { applySettings(); } catch (e) { console.error(e); }
    requestAnimationFrame(async () => {
      try {
        if (state.info.startMinimized) {
          if (!state.settings.closeToTray) { await backend.win.show(); await backend.win.minimize(); }
        } else await backend.win.show();
      } catch {}
      els.app.classList.add("ready");
      state.focused = document.hasFocus();
      setIdle();
    });
    try {
      const warn = await invoke("take_config_warning");
      if (warn) toast(t("config.reset"), t("config.backup", warn), "err", 12000);
    } catch {}
    try { await loadRoots(); }
    catch (e) { showEmpty("error", String(e)); }
    if (state.settings.fetchOnStart && state.repos.length) refresh({ auto: true });
    setTimeout(suggestFromClipboard, 1500);
  })();

  // ------------------------------------------------------------ mock (browser preview)
  function createMockBackend() {
    const now = Date.now() / 1000;
    const mk = (name, extra = {}) => ({
      name, path: `C:\\Source Codes\\${name}`, isRoot: false, group: null, branch: "main", upstream: "origin/main",
      ahead: 0, behind: 0, changes: 0, detached: false, description: "", hasReadme: true,
      lastCommit: { hash: Math.random().toString(16).slice(2, 9), subject: "Small fixes", author: "dev", time: now - 3600 * 30 },
      remoteUrl: `https://github.com/team/${name.toLowerCase()}`, forge: "github", error: null, ...extra,
    });
    const repos = [
      mk("Source Codes", { isRoot: true, path: "C:\\Source Codes", description: "The main repo that holds every project." }),
      mk("Lorem", { description: "Lorem ipsum dolor sit amet, consectetur adipiscing elit. Every module of the app uses this library: data models, settings and logging live here.\n\nVersion 2 brought a plugin system; the old APIs stay until the next major version.\n\n• Light, no dependencies\n• Windows and Linux", behind: 3, lastCommit: { hash: "a41c9e2", subject: "Plugin API: registry fix", author: "ayse", time: now - 7200 } }),
      mk("Ipsum", { description: "REST API server and database migrations.", branch: "develop", upstream: "origin/develop", changes: 2, remoteUrl: "git@gitlab.com:team/ipsum.git", forge: "gitlab" }),
      mk("Et", { description: "UI components for the desktop client.", ahead: 1 }),
      mk("Tu", { description: "", lastCommit: { hash: "a1b2c3d", subject: "Initial commit", author: "dev", time: now - 86400 * 40 } }),
      mk("tools/Variat", { group: "tools", path: "C:\\Source Codes\\tools\\Variat", description: "Build scripts, CI configuration and helpers.", behind: 12 }),
      mk("Por", { description: "Documentation site (static).", upstream: null, remoteUrl: "git@site.example:team/por.git", forge: null }),
    ];
    let settings = { ...DEFAULT_SETTINGS };
    let marks = { pinned: ["C:\\Source Codes\\Et"], hidden: ["C:\\Source Codes\\old-stuff"] };
    const params = new URLSearchParams(location.search);
    if (params.get("lang")) settings.language = params.get("lang");
    if (params.get("depth")) settings.scanDepth = Number(params.get("depth"));
    if (params.get("motion")) settings.motion = params.get("motion");
    // Headless screenshots: CSS transitions run on wall-clock time, so finish them at once.
    if (params.has("shot")) {
      const st = document.createElement("style");
      st.textContent = "*,*::before,*::after{animation-duration:1ms!important;animation-delay:0s!important;animation-iteration-count:1!important;transition:none!important}.orb{animation:none!important}";
      document.head.appendChild(st);
    }
    const later = (fn) => setTimeout(fn, 1200);
    if (params.get("settings")) later(() => { state.settingsTab = params.get("settings"); openSettings(); });
    if (params.has("palette")) later(() => openPalette());
    if (params.has("details")) later(() => showDetails(state.repos[1]));
    if (params.has("privacy")) later(() => showPrivacy());
    if (params.has("select")) later(() => { pick(state.repos[1].path); pick(state.repos[5]?.path || state.repos[2].path); });
    if (params.has("clip")) later(() => suggestFromClipboard());
    if (params.has("log")) later(() => { addLog("pull", "Lorem", true, "Pulled 3 new commits"); addLog("fetch", "Por", false, "Can't reach the remote"); renderLog(); });
    const handlers = {};
    const emit = (ev, p) => (handlers[ev] || []).forEach((h) => h(p));
    const api = {
      app_info: () => ({ version: "0.4.0", build: "31abcf", channel: "alpha", installed: true, repoUrl: "https://github.com/zearkreast/repo-manager", startMinimized: false }),
      take_config_warning: () => null,
      get_settings: () => ({ ...settings }),
      set_settings: ({ settings: s }) => (settings = { ...settings, ...s }),
      set_ui_lang: () => null,
      get_marks: () => marks,
      set_mark: ({ path, kind, on }) => {
        marks = { ...marks, [kind]: marks[kind].filter((p) => !samePath(p, path)).concat(on ? [path] : []) };
        return marks;
      },
      check_update: async () => { await sleep(700); return { version: "0.4.1", currentVersion: "0.4.0", notes: null, date: null }; },
      install_update: async () => {
        for (let d = 0; d <= 10; d++) { await sleep(180); emit("update-progress", { downloaded: d * 100, total: 1000 }); }
        throw new Error("mock: restart skipped");
      },
      get_roots: () => ({ roots: [{ path: "C:\\Source Codes", name: "Source Codes", exists: true }, { path: "D:\\Projects", name: "Projects", exists: true }], lastRoot: "C:\\Source Codes" }),
      set_last_root: () => null,
      scan_root: async ({ path }) => {
        await sleep(450);
        const list = (settings.scanDepth > 1 ? repos : repos.filter((r) => !r.group)).filter((r) => !marks.hidden.some((h) => samePath(h, r.path)));
        return path.startsWith("D") ? list.slice(1, 3).map((r) => ({ ...r, path: r.path.replace("C:\\Source Codes", "D:\\Projects") })) : list.map((r) => ({ ...r }));
      },
      repo_detail: async ({ path }) => {
        await sleep(200);
        const r = repos.find((x) => x.path === path) || repos[0];
        const incoming = Array.from({ length: r.behind }, (_, i) => ({ hash: (0xa41c9e2 - i * 977).toString(16), subject: ["Plugin API: registry fix", "Settings schema v3", "README update", "Faster startup"][i % 4], author: ["ayse", "mert"][i % 2], time: now - 3600 * (i + 2) }));
        const files = r.changes ? [{ code: "M", path: "src/config.rs" }, { code: "??", path: "notes.txt" }] : [];
        return { incoming, files, moreFiles: 0 };
      },
      pull: async ({ path }) => {
        await sleep(900);
        const r = repos.find((x) => x.path === path) || repos[0];
        if (r.name === "Por") return { status: "error", commits: 0, message: "This branch has no upstream", repo: { ...r } };
        const n = r.behind; r.behind = 0;
        return n ? { status: "updated", commits: n, message: `Pulled ${n} new commits`, repo: { ...r } } : { status: "uptodate", commits: 0, message: "Already up to date", repo: { ...r } };
      },
      pull_all: async ({ repos: list }) => {
        const s = { updated: 0, uptodate: 0, failed: 0 };
        await Promise.all(list.map(async ([p], i) => { await sleep(300 + i * 220); const res = await api.pull({ path: p }); s[res.status === "error" ? "failed" : res.status]++; emit("pull-progress", res); }));
        return s;
      },
      fetch: async ({ path }) => {
        await sleep(300 + Math.random() * 500);
        const r = repos.find((x) => x.path === path);
        if (r?.name === "Por") throw new Error("Can't reach the remote");
        return { ...r };
      },
      list_branches: async () => { await sleep(150); return { current: "main", local: ["main", "develop"], remote: ["origin/feature/new-theme", "upstream/main"] }; },
      checkout: async ({ path, branch }) => { const r = repos.find((x) => x.path === path); r.branch = branch.replace(/^[^/]+\//, ""); return { ...r }; },
      read_readme: async () => "# Lorem\n\nLorem ipsum dolor sit amet, **consectetur** adipiscing elit. Install with `npm i lorem`.\n\n## Setup\n\n```bash\ngit clone git@site.example:team/lorem.git\ncd lorem\n```\n\n- Fast\n- Light\n- [Docs](https://site.example)\n\n> Note: this is an alpha.",
      clone_repo: async ({ url, id, name }) => {
        for (const [ph, n] of [["Enumerating objects", 100], ["Counting objects", 100], ["Receiving objects", 30], ["Receiving objects", 70], ["Receiving objects", 100], ["Resolving deltas", 100]]) { await sleep(300); emit("clone-progress", { id, phase: ph, percent: n }); }
        const dir = name || url.replace(/\.git$/, "").split(/[/:]/).pop();
        const r = mk(dir, { description: "A freshly cloned repo." }); repos.push(r); return r;
      },
      cancel_clone: () => null,
      clipboard_git_url: () => (params.has("clip") ? "git@github.com:team/new-service.git" : null),
      pick_root: async () => null,
      add_root: () => api.get_roots(),
      remove_root: () => api.get_roots(),
      notify: () => null,
      open_folder: () => null, open_terminal: () => null, open_editor: () => null, open_remote: () => null, open_remote_page: () => null,
    };
    return {
      invoke: async (cmd, args) => { const f = api[cmd]; if (!f) throw new Error(`mock: ${cmd}`); return f(args || {}); },
      listen: async (ev, cb) => { (handlers[ev] ||= []).push(cb); return () => { handlers[ev] = handlers[ev].filter((h) => h !== cb); }; },
      win: { minimize: async () => {}, toggleMaximize() {}, close() {}, show: async () => {} },
    };
  }
})();

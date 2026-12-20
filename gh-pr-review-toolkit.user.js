// ==UserScript==
// @name         GitHub PR Review Toolkit
// @namespace    https://github.com/waterfausett
// @version      0.20.4
// @description  Viewed-state across pushes, thread navigation, noise hiding, ownership, ticket chips, snippets and stats panel for GitHub PRs.
// @updateURL    https://raw.githubusercontent.com/waterfausett/gh-toolkit/master/gh-pr-review-toolkit.user.js
// @downloadURL  https://raw.githubusercontent.com/waterfausett/gh-toolkit/master/gh-pr-review-toolkit.user.js
// @match        https://github.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @grant        GM_registerMenuCommand
// @grant        GM_xmlhttpRequest
// @connect      github.com
// @connect      raw.githubusercontent.com
// @connect      patch-diff.githubusercontent.com
// @connect      blob.core.windows.net
// @run-at       document-idle
// ==/UserScript==

(() => {
  "use strict";

  const DEFAULTS = {
    features: {
      nav: true,
      ownership: true,
      collapseGenerated: true,
      collapseTests: true,
      dimTestsInTree: true,
      whitespace: false,
      viewedAcrossPushes: true,
      threads: true,
      hideNoise: true,
      snippets: true,
      tickets: true,
      stats: true,
      changedFilter: true,
      nextUnviewed: true,
      toggleViewed: true,
      copyPermalink: true,
      checksTab: false,
      reviewButton: true,
      reviewProgress: true,
      bulkViewed: true,
      filePalette: true,
      myPrs: true,
      suggestFromSelection: true,
      collapseTrivial: true,
      leftovers: true,
      coverage: true,
      coverageAuto: true,
      depSummary: true,
      pendingReviewGuard: true,
      sinceLastLook: true,
      listBadges: true,
      ticketsElsewhere: true,
      savedSearches: true,
      starredPrs: true,
      laterPrs: true,
      recentPrs: true,
      pendingChip: true,
      draftToggle: true,
      requiredReviews: true,
    },
    snippets: {
      nit: "nit: ",
      q: "question: ",
      block: "blocking: ",
      thought: "thought: ",
      lgtm: "LGTM 🚢",
      test: "Can we add a test covering this?",
      why: "Could you add a note on why this is needed?",
    },
    ticketRules: [
      { pattern: "\\bAB#\\d+\\b", url: "", ado: true },
      { pattern: "\\b[A-Z][A-Z0-9]{1,9}-\\d+\\b", url: "https://linear.app/issue/{id}", branchIgnoreCase: true },
    ],
    ticketIgnorePrefixes: [
      "utf", "sha", "iso", "cve", "rfc", "http", "tls", "ssl", "aes", "rsa", "gpt", "pep", "md",
      "fix", "bug", "pr", "rc", "wip", "step", "task", "issue", "test", "node", "py", "v",
      "feature", "feat", "hotfix", "bugfix", "release", "chore", "refactor", "version", "ticket", "story",
    ],
    generatedPatterns: [
      "(^|/)(package-lock\\.json|uv\\.lock|poetry\\.lock|yarn\\.lock|pnpm-lock\\.yaml)$",
      "(^|/)__snapshots__/",
      "\\.snap$",
      "\\.min\\.(js|css)$",
      "(^|/)dist/",
    ],
    coverageArtifactPattern: "cov",
    coverageThreshold: 80,
    coverageWarnMargin: 10,
    adoBase: "",
    myOwners: [],
    minePatterns: [],
    leftoverPatterns: [
      { label: "console.log", pattern: "\\bconsole\\.(log|debug|trace|dir)\\(", files: "\\.[cm]?[jt]sx?$|\\.(vue|svelte|astro)$" },
      { label: "debugger", pattern: "^\\s*debugger\\s*;?\\s*$", files: "\\.[cm]?[jt]sx?$|\\.(vue|svelte|astro)$" },
      { label: ".only", pattern: "\\b(describe|it|test|context|suite)\\.only\\(", files: "\\.[cm]?[jt]sx?$" },
      { label: "print()", pattern: "^\\s*print\\(", files: "\\.py$" },
      { label: "breakpoint", pattern: "\\bbreakpoint\\(\\)|\\bi?pdb\\.set_trace\\(", files: "\\.py$" },
      { label: "TODO", pattern: "\\b(TODO|FIXME)\\b" },
      {
        label: "localhost",
        pattern: "\\b(localhost|127\\.0\\.0\\.1)\\b",
        exclude: "\\.(md|mdx|rst|txt)$|(^|/)(tests?|__tests__|e2e|docs?)/|\\.(test|spec)\\.|(^|/)\\.env|docker-compose|(^|/)\\.devcontainer/",
      },
    ],
  };

  const FEATURE_GROUPS = [
    {
      title: "Navigation",
      features: [
        { key: "nav", label: "Always-visible tab nav", hint: "Alt+1–4" },
        { key: "threads", label: "Unresolved thread navigator", hint: "Alt+J / Alt+K" },
        { key: "nextUnviewed", label: "Jump to next / previous unviewed file", hint: "Alt+N / Alt+Shift+N" },
        { key: "toggleViewed", label: "Toggle Viewed on the current file", hint: "Alt+V / Alt+Shift+V", note: "The file selected in the tree if it's on screen, else the file at the top. Alt+Shift+V marks it and jumps to the next unviewed file" },
        { key: "changedFilter", label: "\"Changed since viewed\" in the file filter" },
        { key: "reviewButton", label: "Review button", hint: "Alt+R", note: "Opens GitHub's review dialog, going to Files first if needed" },
        { key: "filePalette", label: "Quick file jump", hint: "Alt+P", note: "Fuzzy-find a file in this PR and jump to it" },
        { key: "myPrs", label: "My pull requests", hint: "Alt+M", note: "Opens the PRs you authored in the current repo, from any GitHub page" },
      ],
    },
    {
      title: "Files",
      features: [
        { key: "ownership", label: "Mark files owned by others in the file tree", note: "Uses CODEOWNERS" },
        { key: "collapseGenerated", label: "Collapse generated files" },
        { key: "collapseTests", label: "Collapse test files" },
        { key: "dimTestsInTree", label: "Dim test files in the file tree" },
        { key: "whitespace", label: "Open files tab with whitespace hidden" },
        { key: "viewedAcrossPushes", label: "Viewed-state across pushes" },
        { key: "copyPermalink", label: "Copy selected lines as a quote with link", hint: "Alt+C" },
        { key: "collapseTrivial", label: "Collapse whitespace-only and rename-only files" },
        { key: "leftovers", label: "Flag debug leftovers in added lines", hint: "Alt+L / Alt+Shift+L", note: "console.log, debugger, TODO, .only( …: leftoverPatterns" },
        { key: "coverage", label: "New-line coverage from CI artifacts", hint: "Alt+U / Alt+Shift+U", note: "Cobertura XML in Actions artifacts; coverageArtifactPattern, coverageThreshold, coverageWarnMargin" },
        { key: "coverageAuto", label: "Load coverage automatically on the Files tab", note: "Off: load it with the panel's Load coverage button" },
        { key: "sinceLastLook", label: "New commits since your last look", note: "Your last look is when you last marked a file Viewed" },
      ],
    },
    {
      title: "Comments",
      features: [
        { key: "hideNoise", label: "Hide bot comments" },
        { key: "snippets", label: "Snippet expander", hint: ";trigger + space" },
        { key: "tickets", label: "Ticket chips" },
        { key: "suggestFromSelection", label: "Suggestion from selected lines", hint: "Alt+G", note: "Opens a comment with a suggestion block; never posts it" },
        { key: "pendingReviewGuard", label: "Warn before leaving with an unsubmitted review", note: "Only when your pending review has comments" },
      ],
    },
    {
      title: "Panel",
      features: [
        { key: "stats", label: "Change stats" },
        { key: "checksTab", label: "Checks nav item opens the Checks tab", note: "Off: scrolls to the checks summary on Conversation" },
        { key: "reviewProgress", label: "Review progress meter", note: "Weighted by changed lines; skips generated files and files owned by others" },
        { key: "bulkViewed", label: "Bulk mark viewed buttons", note: "Generated, test and not-mine files; Files tab only" },
        { key: "depSummary", label: "Dependency changes", note: "package.json, requirements*.txt, pyproject.toml" },
        { key: "requiredReviews", label: "Required reviews", note: "A ? in GitHub's Reviewers sidebar explains what's needed to merge; the panel shows how many approvals are still needed" },
      ],
    },
    {
      title: "Elsewhere on GitHub",
      features: [
        { key: "listBadges", label: "Review badges in PR lists", note: "Your progress, new commits and unsubmitted reviews, as of your last visit" },
        { key: "ticketsElsewhere", label: "Ticket chips in lists, branches and commits" },
        { key: "savedSearches", label: "Saved searches on PR lists", note: "Chips under the search box on a repo's Pull requests page" },
      ],
    },
    {
      title: "PR lists",
      features: [
        { key: "starredPrs", label: "Starred PRs", note: "☆ on a PR or a list row; up to 50 per repo, kept until you unstar" },
        { key: "laterPrs", label: "Saved for later", note: "🔖 on a PR or a list row; dropped once merged or closed" },
        { key: "recentPrs", label: "Recently viewed PRs", note: "The last 50 you opened in each repo" },
        { key: "pendingChip", label: "Pending reviews chip", note: "Needs \"Review badges in PR lists\", which records them" },
        { key: "draftToggle", label: "\"Is draft\" toggle", note: "Adds or removes draft:true in the search" },
      ],
    },
  ];

  const store = {
    get: (key, fallback) => {
      const value = GM_getValue(key);
      return value === undefined ? fallback : value;
    },
    set: (key, value) => GM_setValue(key, value),
  };

  const cyrb53 = (text) => {
    let h1 = 0xdeadbeef;
    let h2 = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ code, 2654435761);
      h2 = Math.imul(h2 ^ code, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
  };

  const storageSalt = (() => {
    let salt = store.get("salt");
    if (!salt) {
      salt = crypto.randomUUID();
      store.set("salt", salt);
    }
    return salt;
  })();

  // Synchronous because every caller sits in the render path; SubtleCrypto is async-only.
  const digest = (text) => cyrb53(`${storageSalt}:${text}`);

  const DAY_MS = 24 * 60 * 60 * 1000;
  const PR_RETENTION_MS = 90 * DAY_MS;
  const COVERAGE_RETENTION_MS = 7 * DAY_MS;

  const touchPr = (id) => {
    const lastSeen = store.get("prLastSeen", {});
    if (Date.now() - (lastSeen[id] ?? 0) < DAY_MS) return;
    store.set("prLastSeen", { ...lastSeen, [id]: Date.now() });
  };

  const pruneStalePrs = () => {
    const now = Date.now();
    if (now - store.get("lastPrunedAt", 0) < DAY_MS) return;
    const lastSeen = store.get("prLastSeen", {});
    for (const [id, seenAt] of Object.entries(lastSeen)) {
      if (now - seenAt < PR_RETENTION_MS) continue;
      GM_deleteValue(`v3:viewed:${id}`);
      GM_deleteValue(`v3:changedFilter:${id}`);
      GM_deleteValue(`v3:lastLook:${id}`);
      GM_deleteValue(`v3:summary:${id}`);
      GM_deleteValue(`v3:coverage:${id}`);
      delete lastSeen[id];
    }
    // Coverage is only a shortcut around re-downloading artifacts, so it expires much sooner than other PR data.
    for (const key of GM_listValues()) {
      if (key.startsWith("v3:coverage:") && now - (GM_getValue(key)?.at ?? 0) >= COVERAGE_RETENTION_MS) GM_deleteValue(key);
      else if (key.startsWith("v3:coverageRepo:") && now - (GM_getValue(key) ?? 0) >= PR_RETENTION_MS) GM_deleteValue(key);
    }
    store.set("prLastSeen", lastSeen);
    const pending = store.get("pendingReviews", {});
    store.set("pendingReviews", Object.fromEntries(Object.entries(pending).filter(([, entry]) => now - entry.at < PR_RETENTION_MS)));
    store.set("lastPrunedAt", now);
  };

  // Pending reviews used to keep the PR title too.
  const dropPendingTitles = () => {
    const pending = store.get("pendingReviews", {});
    if (!Object.values(pending).some((entry) => "title" in entry)) return;
    store.set("pendingReviews", Object.fromEntries(Object.entries(pending).map(([key, { count, at }]) => [key, { count, at }])));
  };

  const migrateLegacyKeys = () => {
    const LEGACY_VIEWED = "viewed:v2:";
    const LEGACY_FILTER = "changedFilter:";
    for (const key of GM_listValues()) {
      if (key.startsWith(LEGACY_VIEWED)) {
        const records = Object.fromEntries(
          Object.entries(GM_getValue(key) ?? {}).map(([path, sha]) => [digest(path), sha]),
        );
        const id = digest(key.slice(LEGACY_VIEWED.length));
        store.set(`v3:viewed:${id}`, records);
        touchPr(id);
      } else if (key.startsWith(LEGACY_FILTER)) {
        const id = digest(key.slice(LEGACY_FILTER.length));
        store.set(`v3:changedFilter:${id}`, GM_getValue(key));
        touchPr(id);
      } else {
        continue;
      }
      GM_deleteValue(key);
    }
  };
  migrateLegacyKeys();
  pruneStalePrs();
  dropPendingTitles();

  const loadConfig = () => {
    const saved = store.get("config", {});
    return { ...DEFAULTS, ...saved, features: { ...DEFAULTS.features, ...saved.features } };
  };
  let config = loadConfig();
  const saveConfig = () => {
    const overrides = Object.fromEntries(
      Object.entries(config).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(DEFAULTS[key])),
    );
    store.set("config", overrides);
  };

  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key === "class") el.className = value;
      else if (key.startsWith("on")) el.addEventListener(key.slice(2), value);
      else if (value !== false && value != null) el.setAttribute(key, value === true ? "" : value);
    }
    el.append(...kids.flat().filter((kid) => kid != null && kid !== false));
    return el;
  };

  const debounce = (fn, ms) => {
    let timer;
    return () => {
      clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
  };

  const FILES_PATH = /\/(files|changes)(\/|$)/;

  const prContext = () => {
    const m = location.pathname.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
    if (!m) return null;
    const [, owner, repo, number] = m;
    return { owner, repo, number: Number(number), key: `${owner}/${repo}#${number}` };
  };

  const fetchText = (url, headers = {}) =>
    new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: "GET",
        url,
        headers,
        onload: (res) => resolve(res.status < 300 ? res.responseText : null),
        onerror: () => resolve(null),
        ontimeout: () => resolve(null),
      });
    });

  const stripWs = (text) => text.replace(/\s+/g, "");

  // #region coverage-core — pure: no DOM, GM_* or toolkit state (tests/coverage-core.test.mjs evaluates this block)
  const inflateRaw = async (bytes) =>
    new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());

  // Reads the central directory rather than walking local headers, which may defer sizes to a data descriptor.
  const unzipText = async (buffer, want) => {
    const view = new DataView(buffer);
    const bytes = new Uint8Array(buffer);
    let eocd = -1;
    for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocd = i;
        break;
      }
    }
    if (eocd < 0) throw new Error("not a zip file");
    const count = view.getUint16(eocd + 10, true);
    let p = view.getUint32(eocd + 16, true);
    const out = [];
    for (let n = 0; n < count; n++) {
      if (p + 46 > buffer.byteLength || view.getUint32(p, true) !== 0x02014b50) throw new Error("corrupt zip directory");
      const method = view.getUint16(p + 10, true);
      const size = view.getUint32(p + 20, true);
      const nameLength = view.getUint16(p + 28, true);
      const local = view.getUint32(p + 42, true);
      const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLength));
      p += 46 + nameLength + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
      if (!want(name) || (method !== 0 && method !== 8)) continue;
      const begin = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const raw = bytes.subarray(begin, begin + size);
      out.push({ name, text: new TextDecoder().decode(method === 8 ? await inflateRaw(raw) : raw) });
    }
    return out;
  };

  const isCobertura = (text) => /<coverage[\s>]/.test(text.slice(0, 2000));

  const XML_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  const decodeXml = (text) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => XML_ENTITIES[name]);
  const xmlAttr = (attrs, name) => attrs.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1];

  // Regex rather than DOMParser so Node can run it; Cobertura from coverage.py and istanbul is regular enough.
  const parseCobertura = (xml) => {
    const sources = [...xml.matchAll(/<source>([^<]*)<\/source>/g)].map((m) => decodeXml(m[1].trim()).replace(/\/$/, "")).filter(Boolean);
    const files = [...xml.matchAll(/<class\b([^>]*)>([\s\S]*?)<\/class>/g)].flatMap(([, attrs, body]) => {
      const filename = xmlAttr(attrs, "filename");
      if (!filename) return [];
      const lines = new Map();
      for (const [, lineAttrs] of body.matchAll(/<line\b([^>]*)>/g)) {
        const number = Number(xmlAttr(lineAttrs, "number"));
        const hits = Number(xmlAttr(lineAttrs, "hits")) || 0;
        if (number) lines.set(number, Math.max(lines.get(number) ?? 0, hits));
      }
      return [{ filename: decodeXml(filename), lines }];
    });
    return { sources, files };
  };

  const createCoverageIndex = () => ({ lines: new Map(), origins: new Map(), ambiguous: new Set() });

  const isAbsolutePath = (path) => path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path);

  // A line counts as covered when any job ran it, so reports merge by max hits. A relative key can't tell two packages
  // apart, so one that arrives from two differently named reports is marked ambiguous instead of trusted.
  const addReport = (index, { sources, files }, name) => {
    for (const { filename, lines } of files) {
      for (const key of sources.length ? sources.map((s) => `${s}/${filename}`) : [filename]) {
        if (!isAbsolutePath(key)) {
          if (index.origins.has(key) && index.origins.get(key) !== name) index.ambiguous.add(key);
          index.origins.set(key, name);
        }
        const merged = index.lines.get(key) ?? new Map();
        for (const [number, hits] of lines) merged.set(number, Math.max(merged.get(number) ?? 0, hits));
        index.lines.set(key, merged);
      }
    }
  };

  const commonPrefix = (texts) =>
    texts.reduce((prefix, text) => {
      let i = 0;
      while (i < prefix.length && prefix[i] === text[i]) i++;
      return prefix.slice(0, i);
    });

  // Absolute keys are runner paths (/home/runner/work/<repo>/<repo>/<path>), so every real match shares one checkout root.
  // The root most PR paths agree on anchors the rest; a bare suffix match could hand a root-level main.py another package's hits.
  const matchCoverage = (paths, index) => {
    const keys = [...index.lines.keys()];
    const absolute = keys.filter(isAbsolutePath);
    const ceiling = absolute.length ? commonPrefix(absolute) : "";
    const votes = new Map();
    for (const path of paths) {
      const roots = new Set(absolute.filter((k) => k.endsWith(`/${path}`)).map((k) => k.slice(0, -path.length)));
      for (const root of roots) if (ceiling.startsWith(root)) votes.set(root, (votes.get(root) ?? 0) + 1);
    }
    const root = [...votes].sort(([a, x], [b, y]) => y - x || a.length - b.length)[0]?.[0];
    const relative = keys.filter((k) => !isAbsolutePath(k));
    return new Map(
      paths.map((path) => {
        if (root !== undefined && index.lines.has(root + path)) return [path, index.lines.get(root + path)];
        const candidates = relative.filter((k) => k === path || path.endsWith(`/${k}`) || k.endsWith(`/${path}`));
        const only = candidates.length === 1 && !index.ambiguous.has(candidates[0]) ? candidates[0] : null;
        return [path, only ? index.lines.get(only) : null];
      }),
    );
  };

  const extensionOf = (path) => path.match(/\.[^./]+$/)?.[0]?.toLowerCase() ?? "";

  // A file type no report measures (CSS in a Python repo) can't have coverage, so it isn't flagged as missing data.
  const coveredExtensions = (index) => new Set([...index.lines.keys()].map(extensionOf).filter(Boolean));

  const fileCoverage = (added, lines) => {
    if (!lines) return null;
    const measured = added.filter((line) => lines.has(line));
    return { measured: measured.length, missed: measured.filter((line) => !lines.get(line)) };
  };

  const formatPct = (covered, measured) => `${Math.floor((100 * covered) / measured)}%`;

  const coverageTone = (pct, threshold, margin) => (pct >= threshold ? "ok" : pct >= threshold - margin ? "warn" : "bad");

  // Source files with no data come first: they may be entirely untested and would otherwise go unnoticed.
  const coverageSummary = (files, noData) => {
    const values = [...files.values()];
    const measured = values.reduce((sum, f) => sum + f.measured, 0);
    const missed = values.reduce((sum, f) => sum + f.missed.length, 0);
    const withMisses = [...files]
      .filter(([, f]) => f.missed.length)
      .sort(([a, x], [b, y]) => y.missed.length - x.missed.length || a.localeCompare(b))
      .map(([path, f]) => ({ path, ...f }));
    return {
      measured,
      covered: measured - missed,
      fully: values.filter((f) => f.measured && !f.missed.length).length,
      attention: [...noData.map((path) => ({ path, noData: true })), ...withMisses],
    };
  };

  const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

  // The chip answers one question, how much of the PR's new code is covered; the counts behind it go in the tooltip.
  const coverageChip = ({ attention, measured, covered }) => {
    if (!attention.length) return measured ? { text: "100% covered", title: "All measured new lines covered" } : null;
    const lines = attention.reduce((sum, row) => sum + (row.missed?.length ?? 0), 0);
    const noData = attention.filter((row) => row.noData).length;
    const details = [
      plural(attention.length, "uncovered file"),
      lines && plural(lines, "uncovered new line"),
      noData && `${plural(noData, "file")} with no coverage data`,
    ].filter(Boolean);
    return {
      text: measured ? `${formatPct(covered, measured)} covered` : "no coverage data",
      title: `${details.join(" · ")}\nClick or Alt+U: jump to the next uncovered line`,
    };
  };

  const ACTIONS_JOB = /\/actions\/runs\/(\d+)\/job\/(\d+)/;
  const PASSING_STATES = new Set(["success", "skipped", "neutral"]);

  // status-details lists every check on one commit; only Actions jobs can carry artifacts.
  const parseStatusDetails = (json) => {
    const jobs = (Array.isArray(json?.checkRuns) ? json.checkRuns : [])
      .map((run) => ({ run, m: String(run?.targetUrl ?? "").match(ACTIONS_JOB) }))
      .filter(({ m }) => m);
    return {
      pending: jobs.some(({ run }) => run.pending === true),
      failed: jobs.some(({ run }) => run.pending !== true && !PASSING_STATES.has(run.state)),
      runIds: [...new Set(jobs.map(({ m }) => m[1]))],
      jobIds: jobs.map(({ m }) => m[2]).sort(),
    };
  };

  const SIZE_UNITS_MB = { byte: 1 / 1048576, bytes: 1 / 1048576, kb: 1 / 1024, mb: 1, gb: 1024 };

  const parseArtifactRows = (html) =>
    html
      .split('data-artifact-id="')
      .slice(1)
      .flatMap((chunk) => {
        const id = chunk.match(/^\d+/)?.[0];
        if (!id) return [];
        const rowEnd = chunk.indexOf("</tr>");
        const row = rowEnd < 0 ? chunk : chunk.slice(0, rowEnd);
        const name = row.match(/class="[^"]*\btext-bold\b[^"]*"[^>]*>\s*([^<]*?)\s*</)?.[1] ?? "";
        const size = row.match(/<td[^>]*>\s*([\d.]+)\s*(Bytes?|KB|MB|GB)\s*</i);
        return [{ id, name: decodeXml(name), sizeMB: size ? Number(size[1]) * SIZE_UNITS_MB[size[2].toLowerCase()] : null }];
      });

  // Opening a PR isn't a sign of reviewing it, so artifacts are only fetched once asked for (or, in auto mode, on the Files tab).
  const coverageTrigger = ({ auto, onFilesTab, requested }) => (requested || (auto && onFilesTab) ? "load" : "cached");

  // data-diff-side is authoritative: the newer diff view classes a right-side line number "new-diff-line-number-left-side".
  const diffSideOf = (className, diffSide) =>
    diffSide ? (/^left$/i.test(diffSide) ? "L" : "R") : /delet|\bleft\b/i.test(className) ? "L" : "R";
  // #endregion coverage-core

  const NPM_SECTION = /^(dependencies|devDependencies|peerDependencies|optionalDependencies)$/;
  const NPM_VERSION = /^([~^<>=*]|v?\d|latest$|next$|(workspace|npm|file|link|portal|catalog|github|https?|git(\+[a-z]+)?):)/;
  const NOT_PACKAGES = new Set(["version", "node", "npm", "yarn", "pnpm", "python", "requires-python"]);
  const PEP508 = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(\[[^\]]*\])?\s*([^;]*)/;
  const POETRY_TABLE = /^tool\.poetry\.(group\.[^.]+\.)?(dev-)?dependencies$/;

  const pyName = (name) => name.toLowerCase().replace(/[-_.]+/g, "-");

  // strict: outside a known dependency list, only accept strings that carry a version operator.
  const pipRequirement = (spec, section, strict) => {
    const m = spec.trim().match(PEP508);
    const version = m?.[3].trim() ?? "";
    if (!m || (version && !/^([<>=!~]|@)/.test(version)) || (strict && !version)) return null;
    return { key: pyName(m[1]), name: m[1], version, section };
  };

  // Hunks often start inside a section, so side.section stays undefined until a header line is seen and entries are then guessed from shape.
  const npmEntries = (line, side) => {
    const open = line.match(/^\s*"([^"]+)"\s*:\s*\{/);
    if (open) side.section = NPM_SECTION.test(open[1]) && !/\}\s*,?\s*$/.test(line) ? open[1] : null;
    else if (/^\s*\}/.test(line)) side.section = null;
    const m = !open && line.match(/^(\s*)"([^"]+)"\s*:\s*"([^"]*)"/);
    if (!m) return [];
    const guessed =
      side.section === undefined && m[1].replace(/\t/g, "  ").length >= 4 && !NOT_PACKAGES.has(m[2]) && NPM_VERSION.test(m[3]);
    return side.section || guessed ? [{ key: m[2], name: m[2], version: m[3], section: side.section ?? "" }] : [];
  };

  const pipEntries = (line) => {
    const text = line.replace(/(^|\s)#.*$/, "").replace(/\\$/, "").trim();
    const req = text && !text.startsWith("-") && pipRequirement(text, "", false);
    return req ? [req] : [];
  };

  const pyprojectSection = (table, array) => {
    if (table === undefined) return array === "dependencies" || array === "requires" ? array : undefined;
    if (table === "project" && array === "dependencies") return "dependencies";
    if (table === "project.optional-dependencies") return `extra ${array}`;
    if (table === "dependency-groups") return `group ${array}`;
    if (table === "build-system" && array === "requires") return "build";
    return null;
  };

  const pyprojectEntries = (line, side) => {
    const text = line.replace(/(^|\s)#.*$/, "");
    const table = text.match(/^\s*\[\[?\s*([^\]]+?)\s*\]\]?\s*$/);
    if (table) {
      side.table = table[1].replace(/["'\s]/g, "");
      side.array = null;
      return [];
    }
    let body = text;
    const assign = !side.array && text.match(/^\s*("[^"]+"|'[^']+'|[\w.-]+)\s*=\s*(.*)$/);
    if (assign) {
      const key = assign[1].replace(/["']/g, "");
      const value = assign[2].trim();
      side.array = null;
      if (!value.startsWith("[")) {
        if (side.table !== undefined && !POETRY_TABLE.test(side.table)) return [];
        const version = value.match(/^"([^"]*)"/)?.[1] ?? value.match(/^\{.*\bversion\s*=\s*"([^"]*)"/)?.[1];
        if (version === undefined || NOT_PACKAGES.has(key)) return [];
        if (side.table === undefined && !/^([\^~]|[<>=!]=?)\s*\d/.test(version)) return [];
        return [{ key: pyName(key), name: key, version, section: side.table?.replace(/^tool\.poetry\./, "") ?? "" }];
      }
      side.array = key;
      body = value.slice(1);
    }
    if (side.array === null) return [];
    const section = pyprojectSection(side.table, side.array);
    const label = section ?? side.array ?? "";
    if (/\]/.test(body.replace(/"[^"]*"|'[^']*'/g, ""))) side.array = null;
    if (section === null) return [];
    return [...body.matchAll(/"([^"]*)"|'([^']*)'/g)]
      .map((m) => pipRequirement(m[1] ?? m[2], label, section === undefined))
      .filter(Boolean);
  };

  const MANIFESTS = [
    { re: /(^|\/)package\.json$/, entries: npmEntries },
    { re: /(^|\/)requirements[^/]*\.(txt|in)$/, entries: pipEntries },
    { re: /(^|\/)pyproject\.toml$/, entries: pyprojectEntries },
  ];

  const diffDeps = (before, after) => {
    const deps = [];
    for (const [key, { name, version, section }] of after) {
      const old = before.get(key);
      const moved = old?.section && section && old.section !== section;
      if (!old) deps.push({ change: "added", name, version, section });
      else if (old.version !== version || moved) deps.push({ change: "changed", name, version, section, from: old.version, fromSection: old.section });
    }
    for (const [key, { name, version, section }] of before) {
      if (!after.has(key)) deps.push({ change: "removed", name, version, section });
    }
    return deps;
  };

  const compileLeftoverRules = (patterns) =>
    patterns.flatMap((rule) => {
      const { pattern, label = pattern, files, exclude } = typeof rule === "string" ? { pattern: rule } : rule;
      try {
        return [{ label, re: new RegExp(pattern), files: files && new RegExp(files), exclude: exclude && new RegExp(exclude) }];
      } catch {
        return [];
      }
    });

  const MAX_LEFTOVERS_PER_FILE = 50;

  // Keeps per file only counts, flags, leftovers and dependency changes; hunk text is dropped as each hunk ends.
  const parseDiff = (text, leftoverRules = []) => {
    const files = [];
    let current = null;
    let scratch = null;
    let hunk = null;
    const endHunk = () => {
      if (!hunk) return;
      if (scratch.whitespaceOnly && hunk.oldText !== hunk.newText) scratch.whitespaceOnly = false;
      for (const item of hunk.leftovers) {
        if (!hunk.removed.has(stripWs(item.text)) && current.leftovers.length < MAX_LEFTOVERS_PER_FILE) current.leftovers.push(item);
      }
      hunk = null;
    };
    const endFile = () => {
      if (!current) return;
      endHunk();
      const { renamed, similarity, hunks, other, whitespaceOnly, oldDeps, newDeps } = scratch;
      if (renamed && !hunks && !other && similarity === 100) current.trivial = "renamed";
      else if (hunks && whitespaceOnly && !other) current.trivial = "whitespace";
      if (current.trivial) {
        current.leftovers = [];
        current.addedLines = [];
      }
      current.deps = diffDeps(oldDeps, newDeps);
    };
    for (const line of text.split("\n")) {
      if (line.startsWith("diff --git ")) {
        endFile();
        const m = line.match(/^diff --git a\/(.+) b\/(.+)$/);
        current = { filename: m ? m[2] : line.slice(11), sha: "", additions: 0, deletions: 0, trivial: "", leftovers: [], deps: [], addedLines: [] };
        scratch = { renamed: false, similarity: 0, hunks: 0, other: false, whitespaceOnly: true, oldDeps: new Map(), newDeps: new Map() };
        files.push(current);
      } else if (!current) {
        continue;
      } else if (line.startsWith("@@")) {
        endHunk();
        if (!scratch.hunks) {
          const path = current.filename;
          scratch.rules = leftoverRules.filter((rule) => (!rule.files || rule.files.test(path)) && !rule.exclude?.test(path));
          scratch.manifest = MANIFESTS.find((manifest) => manifest.re.test(path));
        }
        scratch.hunks += 1;
        hunk = { newLine: Number(line.match(/\+(\d+)/)?.[1] ?? 1), oldText: "", newText: "", removed: new Set(), leftovers: [] };
        scratch.oldSide = {};
        scratch.newSide = {};
        const context = line.replace(/^@@[^@]*@@ ?/, "");
        if (scratch.manifest && context) {
          scratch.manifest.entries(context, scratch.oldSide);
          scratch.manifest.entries(context, scratch.newSide);
        }
      } else if (!hunk) {
        if (line.startsWith("index ")) current.sha = line.match(/\.\.([0-9a-f]+)/)?.[1]?.slice(0, 7) ?? "";
        else if (line.startsWith("rename from ")) scratch.renamed = true;
        else if (line.startsWith("rename to ")) current.filename = line.slice(10);
        else if (line.startsWith("similarity index ")) scratch.similarity = parseInt(line.slice(17), 10);
        else if (/^(old mode|new mode|Binary files|GIT binary patch)/.test(line)) scratch.other = true;
      } else if (line[0] !== "\\") {
        const sign = line[0] ?? " ";
        const content = line.slice(1);
        if (sign === "+") {
          current.additions += 1;
          current.addedLines.push(hunk.newLine);
        }
        else if (sign === "-") current.deletions += 1;
        if (scratch.whitespaceOnly) {
          const stripped = stripWs(content);
          if (sign !== "+") hunk.oldText += stripped;
          if (sign !== "-") hunk.newText += stripped;
        }
        if (sign === "+" && scratch.rules.length) {
          const rule = scratch.rules.find((r) => r.re.test(content));
          if (rule) hunk.leftovers.push({ line: hunk.newLine, label: rule.label, text: content.trim().slice(0, 120) });
        } else if (sign === "-" && scratch.rules.length) {
          hunk.removed.add(stripWs(content));
        }
        if (scratch.manifest) {
          if (sign !== "+") for (const entry of scratch.manifest.entries(content, scratch.oldSide)) if (sign === "-") scratch.oldDeps.set(entry.key, entry);
          if (sign !== "-") for (const entry of scratch.manifest.entries(content, scratch.newSide)) if (sign === "+") scratch.newDeps.set(entry.key, entry);
        }
        if (sign !== "-") hunk.newLine += 1;
      }
    }
    endFile();
    return files;
  };

  // .patch skips merge commits, so the head comes from the commits route instead: JSON when asked for it, else the page's embedded copy.
  const commitsRoute = (text) => {
    try {
      return JSON.parse(text).payload?.pullRequestsCommitsRoute;
    } catch {}
    for (const [, json] of text.matchAll(/<script type="application\/json" data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/g)) {
      try {
        const route = JSON.parse(json).payload?.pullRequestsCommitsRoute;
        if (route) return route;
      } catch {}
    }
    return null;
  };

  // The live-update channel name embeds the head SHA; a mismatch means the commit list is partial.
  const channelSha = (channel) => {
    try {
      return JSON.parse(atob(channel.split("--")[0])).c.match(/:commit:([0-9a-f]{40})$/)?.[1] ?? null;
    } catch {
      return null;
    }
  };

  const parseCommitOids = (text) => {
    const route = text ? commitsRoute(text) : null;
    if (!route || route.truncated) return null;
    const oids = (route.commitGroups ?? [])
      .flatMap((group) => group.commits ?? [])
      .map((commit) => commit.oid)
      .filter((oid) => /^[0-9a-f]{40}$/.test(oid ?? ""));
    const head = channelSha(route.metadata?.commitHeadShaChannel ?? "");
    return oids.length && (!head || head === oids.at(-1)) ? oids : null;
  };

  const loadCommitOids = async (pr) =>
    parseCommitOids(
      await fetchText(`https://github.com/${pr.owner}/${pr.repo}/pull/${pr.number}/commits`, {
        Accept: "application/json",
        "X-Requested-With": "XMLHttpRequest",
        "GitHub-Verified-Fetch": "true",
      }),
    );

  const COVERAGE_POLL_MS = 60_000;
  const MAX_ARTIFACT_MB = 50;
  const DOWNLOAD_CONCURRENCY = 3;
  let coveragePoll = 0;
  let coverageRun = null;
  // PRs whose coverage was asked for this session (button, or the Files tab in auto mode); only these fetch artifacts or poll CI.
  const coverageRequested = new Set();

  const fetchBuffer = (url) =>
    new Promise((resolve) => {
      GM_xmlhttpRequest({
        method: "GET",
        url,
        responseType: "arraybuffer",
        timeout: 120_000,
        onload: (res) => resolve(res.status === 200 && res.response?.byteLength ? res.response : null),
        onerror: () => resolve(null),
        ontimeout: () => resolve(null),
      });
    });

  const coverageKey = (pr) => `v3:coverage:${digest(pr.key)}`;
  const coverageRepoKey = (pr) => `v3:coverageRepo:${digest(`${pr.owner}/${pr.repo}`)}`;

  const coverageFiles = () => (state.files ?? []).filter((f) => f.addedLines.length && !f.trivial && !isGenerated(f.filename));

  // The cache holds only salted path hashes and numbers; paths are recovered by hashing the PR's current files.
  const hydrateCoverage = (entry) => {
    const byDigest = new Map(coverageFiles().map((f) => [digest(f.filename), f.filename]));
    return {
      files: new Map(Object.entries(entry.files).flatMap(([id, value]) => (byDigest.has(id) ? [[byDigest.get(id), value]] : []))),
      noData: entry.noData.flatMap((id) => (byDigest.has(id) ? [byDigest.get(id)] : [])),
    };
  };

  // A run belongs to one load of the diff; once loadData replaces it, the run's results would mark the wrong lines.
  const isCurrentRun = (pr, token) => state.pr?.key === pr.key && state.loadedAt === token;

  const setCoverage = (pr, token, coverage) => {
    if (!isCurrentRun(pr, token)) return;
    state.coverage = coverage;
    uncoveredCursor = -1;
    state.version += 1;
    scan();
    renderPanel(true);
  };

  const cachedCoverage = (cached, head) =>
    cached.none ? { status: "none", head } : { status: "ready", head, run: cached.run, ...hydrateCoverage(cached) };

  const requestCoverage = (pr) => {
    coverageRequested.add(pr.key);
    return loadCoverage(pr);
  };

  // Called whenever the PR's data reloads: fetches only when coverage was asked for, otherwise shows what's cached for this head.
  const refreshCoverage = async (pr) => {
    if (!config.features.coverage || !state.files) return;
    const trigger = coverageTrigger({
      auto: config.features.coverageAuto,
      onFilesTab: FILES_PATH.test(location.pathname),
      requested: coverageRequested.has(pr.key),
    });
    if (trigger === "load") return requestCoverage(pr);
    const token = state.loadedAt;
    const head = state.commitOids?.at(-1) ?? (await loadCommitOids(pr))?.at(-1);
    if (coverageRequested.has(pr.key)) return;
    const cached = head ? store.get(coverageKey(pr)) : null;
    setCoverage(pr, token, cached?.head === head ? cachedCoverage(cached, head) : { status: "idle", head });
  };

  const loadCoverage = (pr) => {
    if (!config.features.coverage || !state.files) return null;
    const token = state.loadedAt;
    const key = `${pr.key}@${token}`;
    if (coverageRun?.key === key) return coverageRun.promise;
    clearTimeout(coveragePoll);
    const promise = computeCoverage(pr, token)
      .catch((error) => setCoverage(pr, token, { status: "error", error: error?.message || "unexpected error" }))
      .finally(() => {
        if (coverageRun?.promise === promise) coverageRun = null;
      });
    coverageRun = { key, promise };
    return promise;
  };

  const computeCoverage = async (pr, token) => {
    const base = `https://github.com/${pr.owner}/${pr.repo}`;
    const head = state.commitOids?.at(-1) ?? (await loadCommitOids(pr))?.at(-1);
    if (!head) return setCoverage(pr, token, { status: "error", error: "couldn't find the PR's head commit" });
    let details = null;
    try {
      details = JSON.parse(
        (await fetchText(`${base}/commit/${head}/status-details`, {
          Accept: "application/json",
          "X-Requested-With": "XMLHttpRequest",
          "GitHub-Verified-Fetch": "true",
        })) ?? "null",
      );
    } catch {}
    if (!details) return setCoverage(pr, token, { status: "error", head, error: "couldn't read the commit's checks" });
    const { pending, failed, runIds, jobIds } = parseStatusDetails(details);
    // Re-running a job creates new job ids, and a new artifact pattern picks different artifacts; either changes the stamp.
    const stamp = digest(`${config.coverageArtifactPattern}|${jobIds.join()}`);

    const cached = store.get(coverageKey(pr));
    if (cached?.head === head && cached.stamp === stamp) return setCoverage(pr, token, cachedCoverage(cached, head));
    // A partial merge would show lines as missed that a still-running job covers, so nothing is computed until CI settles.
    if (pending) {
      setCoverage(pr, token, { status: store.get(coverageRepoKey(pr)) ? "waiting" : "quiet", head });
      coveragePoll = setTimeout(() => isCurrentRun(pr, token) && loadCoverage(pr), COVERAGE_POLL_MS);
      return;
    }

    setCoverage(pr, token, { status: "loading", head });
    const pattern = new RegExp(config.coverageArtifactPattern, "i");
    const artifacts = [];
    let unreadRuns = 0;
    for (const runId of runIds) {
      const html = await fetchText(`${base}/actions/runs/${runId}`);
      if (!html) unreadRuns += 1;
      for (const row of html ? parseArtifactRows(html) : []) if (pattern.test(row.name)) artifacts.push({ ...row, runId });
    }
    const wanted = artifacts.filter((a) => (a.sizeMB ?? 0) <= MAX_ARTIFACT_MB);
    let incomplete = failed || unreadRuns > 0 || wanted.length < artifacts.length;
    if (!wanted.length) {
      if (unreadRuns) return setCoverage(pr, token, { status: "error", head, error: "couldn't read the CI run pages" });
      if (artifacts.length) return setCoverage(pr, token, { status: "error", head, error: `coverage artifacts are over ${MAX_ARTIFACT_MB} MB` });
      if (isCurrentRun(pr, token)) store.set(coverageKey(pr), { head, stamp, at: Date.now(), none: true });
      return setCoverage(pr, token, { status: "none", head });
    }

    const index = createCoverageIndex();
    let done = 0;
    let downloaded = 0;
    const queue = [...wanted];
    const worker = async () => {
      for (let artifact = queue.shift(); artifact; artifact = queue.shift()) {
        const buffer = await fetchBuffer(`${base}/actions/runs/${artifact.runId}/artifacts/${artifact.id}`);
        try {
          if (!buffer) throw new Error("download failed");
          for (const { name, text } of await unzipText(buffer, (entry) => /\.xml$/i.test(entry))) {
            if (isCobertura(text)) addReport(index, parseCobertura(text), name);
          }
          downloaded += 1;
        } catch {
          incomplete = true;
        }
        done += 1;
        setCoverage(pr, token, { status: "loading", head, progress: [done, wanted.length] });
      }
    };
    await Promise.all(Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, wanted.length) }, worker));
    if (!isCurrentRun(pr, token)) return;
    if (!downloaded) return setCoverage(pr, token, { status: "error", head, error: "couldn't download the coverage artifacts" });

    const candidates = coverageFiles();
    const matched = matchCoverage(candidates.map((f) => f.filename), index);
    const measuredTypes = coveredExtensions(index);
    const files = new Map();
    const noData = [];
    for (const { filename, addedLines } of candidates) {
      const result = fileCoverage(addedLines, matched.get(filename));
      if (result) files.set(filename, result);
      else if (categoryOf(filename) === "source" && measuredTypes.has(extensionOf(filename))) noData.push(filename);
    }
    const run = wanted[0].runId;
    store.set(coverageRepoKey(pr), Date.now());
    // A failed job or unreadable artifact may be fixed by a re-run on the same head, so partial results aren't cached.
    if (!incomplete) {
      store.set(coverageKey(pr), {
        head,
        stamp,
        at: Date.now(),
        run,
        files: Object.fromEntries([...files].map(([path, value]) => [digest(path), value])),
        noData: noData.map(digest),
      });
    }
    setCoverage(pr, token, { status: "ready", head, run, incomplete, files, noData });
  };

  const state = {
    pr: null,
    files: null,
    shas: new Map(),
    codeowners: null,
    hashToPath: new Map(),
    version: 0,
    loadedAt: 0,
    byPath: new Map(),
    pathToId: new Map(),
    commitOids: null,
    coverage: null,
    reviewData: null,
  };
  const userExpanded = new Set();
  let panelOpen = store.get("panelOpen", true);
  let lastSignature = "";
  let threadCursor = -1;
  let leftoverCursor = -1;
  let uncoveredCursor = -1;
  let coverageExpanded = false;
  let markedVersion = "";

  const codeownersRegex = (pattern) => {
    const anchored = pattern.startsWith("/") || pattern.slice(0, -1).includes("/");
    const body = pattern.replace(/^\//, "").replace(/\/$/, "");
    let source = "";
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (c === "*" && body[i + 1] === "*") {
        i += 1;
        if (body[i + 1] === "/") {
          i += 1;
          source += "(?:.*/)?";
        } else {
          source += ".*";
        }
      } else if (c === "*") source += "[^/]*";
      else if (c === "?") source += "[^/]";
      else source += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
    // A trailing /* matches files directly in that directory, not deeper (GitHub's CODEOWNERS docs).
    const deeper = body.endsWith("/*") && !body.endsWith("**/*") ? "" : "(?:/.*)?";
    return new RegExp(`^${anchored ? "" : "(?:.*/)?"}${source}${deeper}$`);
  };

  const parseCodeowners = (text) =>
    text
      .split("\n")
      .map((line) => line.replace(/#.*$/, "").trim())
      .filter(Boolean)
      .map((line) => {
        const [pattern, ...owners] = line.split(/\s+/);
        return { re: codeownersRegex(pattern), owners: owners.map((o) => o.toLowerCase().replace(/^@/, "")) };
      });

  const loadCodeowners = async (pr) => {
    for (const path of [".github/CODEOWNERS", "CODEOWNERS", "docs/CODEOWNERS"]) {
      const text = await fetchText(`https://github.com/${pr.owner}/${pr.repo}/raw/HEAD/${path}`);
      if (text && !/^\s*</.test(text)) return parseCodeowners(text);
    }
    return null;
  };

  // #region required-reviews-core — pure: no DOM, GM_* or toolkit state (tests/required-reviews.test.mjs evaluates this block)
  const stripTags = (html) => (html ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

  const normOwner = (name) => String(name ?? "").toLowerCase().replace(/^@/, "");

  // A team owner (org/team) also matches a bare team slug, since GitHub names teams both ways.
  const ownerMatches = (owner, name) => {
    const a = normOwner(owner);
    const b = normOwner(name);
    if (!a || !b) return false;
    if (a === b) return true;
    return a.includes("/") && a.split("/").at(-1) === b.split("/").at(-1) && (!b.includes("/") || a.split("/")[0] === b.split("/")[0]);
  };

  // "Waiting on code owner review from alice, org/team and/or bob." → names. Empty when the message doesn't say.
  const parseWaitingOn = (message) => {
    const m = stripTags(message).match(/code owner reviews? from (.+?)\.?$/i);
    if (!m) return [];
    return m[1]
      .split(/\s*,\s*|\s+and\/or\s+|\s+and\s+|\s+or\s+/i)
      .map((name) => normOwner(name.trim().replace(/^(?:and\/or|and|or)\s+/i, "")))
      .filter(Boolean);
  };

  // GitHub's own verdict on review rules, from the PR's page_data/merge_box JSON. Null when no rule needs reviews.
  const reviewRequirement = (mergeBox) => {
    const rules = [];
    const stack = [mergeBox?.mergeRequirements];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      if (node.metadata && typeof node.metadata.requiredReviewers === "number") rules.push(node);
      else stack.push(...Object.values(node));
    }
    if (!rules.length) return null;
    const reasons = [...new Set(rules.flatMap((rule) => rule.metadata.failureReasons ?? []))];
    // Latest reviews still asking for changes from someone with write access: GitHub won't merge past them, however many approvals there are.
    const changesBy = (mergeBox?.pullRequest?.latestOpinionatedReviews ?? [])
      .filter((review) => review.state === "CHANGES_REQUESTED" && review.authorCanPushToRepository !== false)
      .map((review) => normOwner(review.author?.login))
      .filter(Boolean);
    return {
      unmet: rules.some((rule) => rule.result === "FAILED"),
      changesBy,
      required: Math.max(...rules.map((rule) => rule.metadata.requiredReviewers)),
      approved: Math.max(...rules.map((rule) => rule.metadata.approvedReviewers ?? 0)),
      requiresCodeowners: rules.some((rule) => rule.metadata.requiresCodeowners),
      codeownersPending: reasons.includes("code_owner_review_required"),
      reasons,
      waitingOn: [...new Set(rules.flatMap((rule) => parseWaitingOn(rule.message)))],
      message: rules.map((rule) => stripTags(rule.message)).filter(Boolean).join(" "),
    };
  };

  // The merge method to evaluate rules for: MERGE when allowed, else the repo's default allowed one. Null when MERGE is fine or nothing says.
  const allowedMergeMethod = (mergeBox) => {
    const conditions = mergeBox?.mergeRequirements?.conditions ?? [];
    if (!conditions.some((c) => c.type === "PULL_REQUEST_MERGE_METHOD" && c.result === "FAILED")) return null;
    const methods = (mergeBox.pullRequest?.viewerMergeActions ?? []).flatMap((action) => action.mergeMethods ?? []).filter((m) => m.name !== "MERGE");
    return (methods.find((m) => m.isDefault && m.allowableStatus !== "DISALLOWED") ?? methods.find((m) => m.allowableStatus !== "DISALLOWED"))?.name ?? "SQUASH";
  };

  // GitHub skips the review rules while a PR has merge conflicts (ruleRollups comes back empty), so nothing about reviews can be trusted then.
  const hasMergeConflict = (mergeBox) =>
    (mergeBox?.mergeRequirements?.conditions ?? []).some((c) => c.type === "PULL_REQUEST_MERGE_CONFLICT_STATE" && c.result === "FAILED");

  // The teams a review counted for. merge_box's onBehalfOf holds display names ("CoCoNext App Code Owners"); review_requests
  // has the same review, by id, with onBehalfOfTeams carrying the org/slug login. A display name is also slugified as a fallback.
  const onBehalfOfNames = (review, completedReviews = []) => {
    const names = (review.onBehalfOf ?? []).flatMap((team) =>
      typeof team === "string"
        ? [team, team.trim().toLowerCase().replace(/[^a-z0-9_]+/g, "-").replace(/^-+|-+$/g, "")]
        : [team.combinedSlug, team.slug, team.name, team.login].filter(Boolean),
    );
    const completed = completedReviews.find((c) => review.id != null && String(c.id) === String(review.id));
    for (const team of completed?.onBehalfOfTeams ?? []) names.push(...[team.displayLogin, team.login, team.slug].filter(Boolean));
    return names;
  };

  const reviewerName = (reviewer) => reviewer?.displayLogin ?? reviewer?.login ?? reviewer?.combinedSlug ?? reviewer?.slug ?? reviewer?.name;

  // Groups changed files by the owners of their last matching CODEOWNERS line; one approval from any owner in a group covers it.
  // Status: approved, changes (an owner requested changes), waiting (still needed), covered (GitHub's code owner requirement is met without this group's own approval),
  // satisfied (GitHub isn't waiting on it while waiting on others, e.g. an owner without write access), optional (code owner review isn't required).
  // author: the PR's author, who can't approve their own PR, so they're left out of each group's owners.
  // A group the author alone owns keeps no owners and is marked onlyAuthor: no approval can clear it.
  const codeOwnerGroups = ({ paths, codeowners, mergeBox, reviewRequests, author }) => {
    const requirement = reviewRequirement(mergeBox);
    const reviews = mergeBox?.pullRequest?.latestOpinionatedReviews ?? [];
    const requests = [...(reviewRequests?.pendingReviewRequests ?? []), ...(mergeBox?.pullRequest?.pendingReviewRequests ?? [])]
      .map((request) => reviewerName(request.reviewer))
      .filter(Boolean);
    const groups = new Map();
    for (const path of paths) {
      const rule = codeowners?.findLast((r) => r.re.test(path));
      if (!rule?.owners.length) continue;
      const key = [...rule.owners].sort().join(" ");
      if (!groups.has(key)) {
        const owners = rule.owners.filter((owner) => !(author && !owner.includes("/") && ownerMatches(owner, author)));
        groups.set(key, { owners, files: [], ...(owners.length ? {} : { onlyAuthor: true, author }) });
      }
      groups.get(key).files.push(path);
    }
    const trustWaiting = requirement?.codeownersPending && requirement.waitingOn.length > 0;
    return [...groups.values()].map((group) => {
      const by = (state) =>
        reviews
          .filter((review) => review.state === state)
          .filter((review) => group.owners.some((owner) => ownerMatches(owner, review.author?.login) || onBehalfOfNames(review, reviewRequests?.completedReviews).some((team) => ownerMatches(owner, team))))
          .map((review) => review.author?.login);
      const approvedBy = by("APPROVED");
      const changesBy = by("CHANGES_REQUESTED");
      const requested = group.owners.filter((owner) => requests.some((name) => ownerMatches(owner, name)));
      let status;
      if (approvedBy.length) status = "approved";
      else if (changesBy.length) status = "changes";
      else if (!requirement?.requiresCodeowners) status = "optional";
      else if (!requirement.codeownersPending) status = "covered";
      else if (trustWaiting) status = group.owners.some((owner) => requirement.waitingOn.some((name) => ownerMatches(owner, name))) ? "waiting" : "satisfied";
      else status = "waiting";
      return { ...group, status, approvedBy, changesBy, requested };
    });
  };

  // Owners GitHub says it's waiting on that no open group names: the toolkit's CODEOWNERS view has drifted from GitHub's
  // (a different branch's file, a pattern read differently), and GitHub's list is the one that blocks the merge.
  const unmatchedWaiting = (requirement, groups) =>
    requirement?.codeownersPending
      ? requirement.waitingOn.filter((name) => !groups.some((g) => (g.status === "waiting" || g.status === "changes") && g.owners.some((owner) => ownerMatches(owner, name))))
      : [];
  // The fewest approvals that clear every group: each step is a set of interchangeable owners (any one of them will do) and the groups that step clears.
  // Exact for up to maxExact approvals, greedy beyond that.
  const fastestPath = (allGroups, maxExact = 4) => {
    const groups = allGroups.filter((g) => g.owners.length);
    if (!groups.length) return [];
    const owners = [...new Set(groups.flatMap((g) => g.owners))];
    const covers = new Map(owners.map((o) => [o, groups.filter((g) => g.owners.includes(o))]));
    const clearsAll = (picks) => groups.every((g) => g.owners.some((o) => picks.includes(o)));
    let best = null;
    const search = (start, size, picks) => {
      if (best) return;
      if (picks.length === size) {
        if (clearsAll(picks)) best = [...picks];
        return;
      }
      for (let i = start; i < owners.length && !best; i++) search(i + 1, size, [...picks, owners[i]]);
    };
    for (let size = 1; size <= Math.min(maxExact, owners.length) && !best; size++) search(0, size, []);
    if (!best) {
      best = [];
      const left = new Set(groups);
      while (left.size) {
        const pick = owners.reduce((a, b) => (covers.get(b).filter((g) => left.has(g)).length > covers.get(a).filter((g) => left.has(g)).length ? b : a));
        best.push(pick);
        covers.get(pick).forEach((g) => left.delete(g));
      }
    }
    best.sort((a, b) => covers.get(b).length - covers.get(a).length);
    const done = new Set();
    const steps = [];
    for (const pick of best) {
      const clears = covers.get(pick).filter((g) => !done.has(g));
      if (!clears.length) continue;
      clears.forEach((g) => done.add(g));
      steps.push({ owners: owners.filter((o) => clears.every((g) => g.owners.includes(o))), groups: clears });
    }
    return steps;
  };

  // The code-owner approvals still needed: the fastest path through the open groups, then any owners GitHub waits on
  // that no open group names. GitHub's "and/or" means any one of those will do, so they share one step.
  const stepsToUnblock = (requirement, groups) => {
    const open = groups.filter((g) => g.status === "waiting" || g.status === "changes");
    const unmatched = unmatchedWaiting(requirement, groups);
    return [...fastestPath(open), ...(unmatched.length ? [{ owners: unmatched, groups: [], fromGitHub: true }] : [])];
  };

  // Where the viewer stands, from merge_box's viewer* flags. Dismissing reviews takes write access, so it stands in for
  // "their approval counts"; where a rule limits who can dismiss, it reads false and the dialog just says less.
  const viewerStanding = (mergeBox, login) => {
    const pr = mergeBox?.pullRequest ?? {};
    const author = pr.viewerDidAuthor === true;
    const approved = Boolean(login) && (pr.latestOpinionatedReviews ?? []).some((review) => review.state === "APPROVED" && normOwner(review.author?.login) === normOwner(login));
    return { author, approved, canApprove: !author && !approved && pr.viewerCanDismissReviews === true, canBypass: pr.viewerCanAdminBypassMergeRequirements === true };
  };

  // Approvals still needed once the viewer approves; null when their approval wouldn't count. A code owner's approval also
  // counts toward the overall number, so clearing every waiting group takes one off it too.
  const leftAfterMine = ({ short, ownersNeeded, clearsAll, canApprove }) =>
    canApprove || clearsAll ? Math.max(short - 1, clearsAll ? 0 : ownersNeeded) : null;
  // #endregion required-reviews-core

  const PAGE_DATA_HEADERS = { Accept: "application/json", "X-Requested-With": "XMLHttpRequest", "GitHub-Verified-Fetch": "true" };

  const fetchJson = async (url, headers = PAGE_DATA_HEADERS) => {
    const text = await fetchText(url, headers);
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  };

  // The PR page's own merge box and reviewers data. Undocumented endpoints; null when either is missing or changes shape.
  const loadReviewData = async (pr) => {
    const base = `https://github.com/${pr.owner}/${pr.repo}/pull/${pr.number}/page_data`;
    const mergeBoxFor = (method) => fetchJson(`${base}/merge_box?merge_method=${method}&bypass_requirements=false`);
    // Rules are checked for the chosen merge method; where it isn't allowed, ask again with the repo's default.
    // The method that worked is remembered per repo, so later PRs there need one merge_box call, not two.
    const methodKey = `v3:mergeMethod:${pr.owner}/${pr.repo}`.toLowerCase();
    const tried = store.get(methodKey, "MERGE");
    let [mergeBox, reviewRequests] = await Promise.all([mergeBoxFor(tried), fetchJson(`${base}/review_requests`)]);
    const method = allowedMergeMethod(mergeBox);
    if (method && method !== tried) {
      mergeBox = (await mergeBoxFor(method)) ?? mergeBox;
      store.set(methodKey, method);
    }
    // merge_box doesn't always say a PR is closed, and then it has no rules to report; the header's state label does.
    if (prDoneOnPage() || (mergeBox?.pullRequest?.state && mergeBox.pullRequest.state !== "OPEN")) return null;
    if (!mergeBox?.mergeRequirements) return { error: true };
    return hasMergeConflict(mergeBox) ? { conflict: true } : { mergeBox, reviewRequests };
  };

  const sha256Hex = async (text) => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  };

  let currentLoad = Promise.resolve();
  const loadData = (pr) => (currentLoad = loadDataNow(pr));
  const loadDataNow = async (pr) => {
    const [diffText, codeowners, commitOids, reviewData] = await Promise.all([
      fetchText(`https://github.com/${pr.owner}/${pr.repo}/pull/${pr.number}.diff`),
      loadCodeowners(pr),
      config.features.sinceLastLook ? loadCommitOids(pr) : null,
      config.features.requiredReviews ? loadReviewData(pr) : null,
    ]);
    const files = diffText?.startsWith("diff --git") ? parseDiff(diffText, compileLeftoverRules(config.leftoverPatterns)) : null;
    const hashToPath = new Map(
      await Promise.all((files ?? []).map(async (f) => [`diff-${await sha256Hex(f.filename)}`, f.filename])),
    );
    if (state.pr?.key !== pr.key) return;
    Object.assign(state, {
      hashToPath,
      files,
      codeowners,
      shas: new Map((files ?? []).map((f) => [f.filename, f.sha])),
      version: state.version + 1,
      loadedAt: Date.now(),
      byPath: new Map((files ?? []).map((f) => [f.filename, f])),
      pathToId: new Map([...hashToPath].map(([id, path]) => [path, id])),
      commitOids,
      reviewData,
      reviewLoadedAt: Date.now(),
    });
    leftoverCursor = -1;
    uncoveredCursor = -1;
    applyChangedFilter();
    renderPanel(true);
    refreshCoverage(pr);
  };

  const resetState = (pr) => {
    Object.assign(state, {
      pr,
      files: null,
      shas: new Map(),
      codeowners: null,
      hashToPath: new Map(),
      loadedAt: 0,
      version: state.version + 1,
      byPath: new Map(),
      pathToId: new Map(),
      commitOids: null,
      coverage: null,
      reviewData: null,
      reviewLoadedAt: 0,
    });
    clearTimeout(coveragePoll);
    userExpanded.clear();
    threadCursor = -1;
    leftoverCursor = -1;
    uncoveredCursor = -1;
    coverageExpanded = false;
    applyNoiseDefault();
  };

  const CLASSIC_FILE_SEL = "div.file[data-tagsearch-path]";
  const VIEWED_CONTROL_SEL = [
    "input.js-reviewed-checkbox",
    "input[type='checkbox'][name='viewed']",
    "input[type='checkbox'][aria-label*='viewed' i]",
    "button[aria-pressed][aria-label*='viewed' i]",
  ].join(", ");

  const isViewed = (control) =>
    control.matches("input") ? control.checked : control.getAttribute("aria-pressed") === "true";

  // The newer diff's Viewed button flips aria-pressed after its click handler runs, so the new state is observed rather than read on click.
  const onViewedChange = (control, callback) => {
    if (control.matches("input")) {
      control.addEventListener("change", callback);
      return;
    }
    control.addEventListener("click", () => {
      const observer = new MutationObserver(callback);
      observer.observe(control, { attributes: true, attributeFilter: ["aria-pressed"] });
      setTimeout(() => observer.disconnect(), 5000);
    });
  };

  const distinctPaths = (el) =>
    new Set([...el.querySelectorAll("[data-file-path]")].map((node) => node.dataset.filePath)).size;

  const fileContainer = (anchor) => {
    let best = null;
    for (let el = anchor.closest("[id^='diff-']"); el; el = el.parentElement?.closest("[id^='diff-']")) {
      if (distinctPaths(el) === 1) best = el;
    }
    if (best) return best;
    let el = anchor.parentElement;
    for (let depth = 0; depth < 6 && el.parentElement && distinctPaths(el.parentElement) === 1; depth++) {
      el = el.parentElement;
    }
    return el;
  };

  const CHEVRON_SEL =
    "button[aria-expanded], button:has(svg.octicon-chevron-down), button:has(svg.octicon-chevron-right)";

  const FILE_ID = /^diff-[0-9a-f]{64}$/;
  const domPaths = new Map();
  const pendingIds = new Set();
  const attempts = new Map();

  const pathCandidates = (el) => {
    const candidates = new Set();
    for (const node of [...el.querySelectorAll("*")].slice(0, 60)) {
      const raws = [
        node.children.length ? "" : node.textContent,
        node.getAttribute("aria-label"),
        node.getAttribute("title"),
        node.dataset.path,
        node.dataset.filePath,
      ];
      for (const raw of raws) {
        const text = raw?.replace(/[\u200e\u200f\u202a-\u202e]/g, "").trim();
        if (!text || text.length > 500) continue;
        candidates.add(text);
        const afterColon = text.split(": ").slice(1).join(": ");
        if (afterColon) candidates.add(afterColon);
      }
    }
    return [...candidates];
  };

  const resolveDomPaths = () => {
    for (const el of document.querySelectorAll("[id^='diff-']")) {
      const { id } = el;
      if (!FILE_ID.test(id) || domPaths.has(id) || pendingIds.has(id) || state.hashToPath.has(id)) continue;
      if ((attempts.get(id) ?? 0) >= 3 || !el.querySelector(CHEVRON_SEL)) continue;
      attempts.set(id, (attempts.get(id) ?? 0) + 1);
      pendingIds.add(id);
      (async () => {
        for (const candidate of pathCandidates(el)) {
          if (`diff-${await sha256Hex(candidate)}` === id) {
            domPaths.set(id, candidate);
            break;
          }
        }
        pendingIds.delete(id);
        if (domPaths.has(id)) scan();
      })();
    }
  };

  const fileEntries = () => {
    const entries = new Map();
    for (const el of document.querySelectorAll(CLASSIC_FILE_SEL)) {
      const header = el.querySelector(".file-header");
      entries.set(el, { el, path: el.dataset.tagsearchPath, actions: header?.querySelector(".file-actions") ?? header });
    }
    for (const anchor of document.querySelectorAll("[data-file-path]")) {
      const el = fileContainer(anchor);
      if (el && !entries.has(el)) entries.set(el, { el, path: anchor.dataset.filePath, actions: anchor.parentElement });
    }
    for (const [id, path] of new Map([...domPaths, ...state.hashToPath])) {
      const el = document.getElementById(id);
      const actions = el?.querySelector(CHEVRON_SEL)?.parentElement;
      if (el && actions && !entries.has(el)) entries.set(el, { el, path, actions });
    }
    return [...entries.values()].filter((entry) => entry.path && entry.actions);
  };
  const findFileEl = (path) => fileEntries().find((entry) => entry.path === path)?.el;

  const isGenerated = (path) => config.generatedPatterns.some((p) => new RegExp(p).test(path));

  const categoryOf = (path) => {
    if (isGenerated(path)) return "generated";
    if (/(^|\/)(tests?|__tests__)\/|\.(test|spec)\.[jt]sx?$|_test\.py$|(^|\/)test_[^/]*\.py$/.test(path)) return "tests";
    if (/^docs\/|\.mdx?$/.test(path)) return "docs";
    if (/^\.github\/|Dockerfile|\.ya?ml$|\.toml$|\.json$|\.tf$|(^|\/)(infra|helm)\//.test(path)) return "config";
    return "source";
  };

  const knownPaths = () => (state.files ? state.files.map((f) => f.filename) : fileEntries().map((entry) => entry.path));

  const myOwnerSet = () =>
    new Set(
      [...config.myOwners, document.querySelector("meta[name='user-login']")?.content]
        .filter(Boolean)
        .map((owner) => owner.toLowerCase().replace(/^@/, "")),
    );

  const isMine = (path) => {
    if (config.minePatterns.some((pattern) => new RegExp(pattern).test(path))) return true;
    if (!state.codeowners) return config.minePatterns.length ? false : null;
    const rule = state.codeowners.findLast((r) => r.re.test(path));
    if (!rule) return false;
    const mine = myOwnerSet();
    return rule.owners.some((owner) => mine.has(owner));
  };

  const viewedKey = () => `v3:viewed:${digest(state.pr.key)}`;
  const viewedRecords = () => store.get(viewedKey(), {});

  const lastLookKey = (pr = state.pr) => `v3:lastLook:${digest(pr.key)}`;

  const recordLastLook = () => {
    const head = state.commitOids?.at(-1);
    if (head) store.set(lastLookKey(), head);
  };

  const sinceLastLook = (pr = state.pr, oids = state.commitOids) => {
    const seen = config.features.sinceLastLook && pr && oids ? store.get(lastLookKey(pr), "") : "";
    if (!seen || seen === oids.at(-1)) return null;
    const index = oids.indexOf(seen);
    return { seen, head: oids.at(-1), count: oids.length - 1 - index, rewritten: index < 0 };
  };

  // A force-pushed SHA is no longer in the PR, so GitHub's PR range view 404s; a plain compare still renders.
  const lastLookHref = ({ seen, head, rewritten }, pr = state.pr) => {
    const { owner, repo, number } = pr;
    return rewritten ? `/${owner}/${repo}/compare/${seen}..${head}` : `/${owner}/${repo}/pull/${number}/files/${seen}..${head}`;
  };

  const badge = (text, tone) => h("span", { class: `prr-badge prr-${tone}` }, text);

  const TRIVIAL_REASONS = { renamed: "Renamed", whitespace: "Whitespace only" };

  const trivialReason = (path) => (config.features.collapseTrivial && TRIVIAL_REASONS[state.byPath.get(path)?.trivial]) || "";

  const readyCoverage = () => (config.features.coverage && state.coverage?.status === "ready" ? state.coverage : null);

  const COVERAGE_BADGE_TONES = { ok: "done", warn: "warn", bad: "bad" };
  const coverageBadgeTone = (covered, measured) =>
    measured ? COVERAGE_BADGE_TONES[coverageTone((100 * covered) / measured, config.coverageThreshold, config.coverageWarnMargin)] : "bad";
  const coverageBadge = (text, covered, measured) => badge(text, coverageBadgeTone(covered, measured));

  const fileLeftovers = (path) => (config.features.leftovers && !isGenerated(path) && state.byPath.get(path)?.leftovers) || [];

  const setCollapsed = ({ el, actions }, collapsed) => {
    for (const child of el.children) child.classList.toggle("prr-body-hidden", collapsed && !child.contains(actions));
  };

  const findChevron = ({ el }) => el.querySelector(CHEVRON_SEL);

  const isChevronExpanded = (btn) =>
    btn.hasAttribute("aria-expanded")
      ? btn.getAttribute("aria-expanded") === "true"
      : Boolean(btn.querySelector("svg.octicon-chevron-down"));

  let clickingChevron = false;

  const collapseNatively = (chevron, path) => {
    if (!chevron.dataset.prrBound) {
      chevron.dataset.prrBound = "1";
      chevron.addEventListener("click", () => {
        if (clickingChevron) return;
        if (isChevronExpanded(chevron)) userExpanded.delete(path);
        else userExpanded.add(path);
      });
    }
    if (isChevronExpanded(chevron) && !userExpanded.has(path)) {
      clickingChevron = true;
      chevron.click();
      clickingChevron = false;
    }
  };

  const processFile = (entry) => {
    const { el, path, actions } = entry;
    if (el.dataset.prrVersion === String(state.version) && actions.querySelector(".prr-marker")) return;
    el.dataset.prrVersion = String(state.version);

    el.querySelectorAll(".prr-badge, .prr-btn, .prr-marker").forEach((node) => node.remove());
    setCollapsed(entry, false);
    actions.prepend(h("span", { class: "prr-marker", hidden: true }));

    const collapseReason =
      (config.features.collapseGenerated && isGenerated(path) && "Generated") ||
      (config.features.collapseTests && categoryOf(path) === "tests" && "Tests") ||
      trivialReason(path);
    if (trivialReason(path)) actions.prepend(badge(trivialReason(path).toLowerCase(), "muted"));
    const leftovers = fileLeftovers(path);
    if (leftovers.length) {
      const title = leftovers.map((item) => `L${item.line} ${item.label}: ${item.text}`).join("\n");
      actions.prepend(Object.assign(badge(`${leftovers.length} leftover${leftovers.length === 1 ? "" : "s"}`, "warn"), { title }));
    }
    const coverage = readyCoverage();
    const covered = coverage?.files.get(path);
    if (covered?.measured) {
      const { measured, missed } = covered;
      const title = missed.length ? `Missed new lines: ${missed.join(", ")}` : "All measured new lines covered";
      actions.prepend(Object.assign(coverageBadge(`${formatPct(measured - missed.length, measured)} covered`, measured - missed.length, measured), { title }));
    } else if (coverage?.noData.includes(path)) {
      actions.prepend(Object.assign(badge("no coverage data", "bad"), { title: "Changed source file not found in any coverage report" }));
    }
    if (collapseReason) {
      const chevron = findChevron(entry);
      if (chevron) {
        collapseNatively(chevron, path);
      } else {
        let collapsed = !userExpanded.has(path);
        setCollapsed(entry, collapsed);
        actions.prepend(
          h(
            "button",
            {
              class: "prr-btn",
              type: "button",
              onclick: (e) => {
                e.preventDefault();
                e.stopPropagation();
                collapsed = !collapsed;
                if (collapsed) userExpanded.delete(path);
                else userExpanded.add(path);
                setCollapsed(entry, collapsed);
              },
            },
            `${collapseReason}: toggle`,
          ),
        );
      }
    }

    if (config.features.viewedAcrossPushes) {
      const recorded = viewedRecords()[digest(path)];
      const current = state.shas.get(path);
      if (recorded && current && recorded !== current) {
        actions.prepend(badge("changed since you viewed it", "warn"));
      }
    }

    // The progress meter reads these records off the Files tab, so they are kept while either feature is on.
    if (config.features.viewedAcrossPushes || config.features.reviewProgress) {
      const control = el.querySelector(VIEWED_CONTROL_SEL);
      if (control && !control.dataset.prrBound) {
        control.dataset.prrBound = "1";
        onViewedChange(control, () => {
          const records = viewedRecords();
          const sha = state.shas.get(path);
          if (isViewed(control) && sha) records[digest(path)] = sha;
          else delete records[digest(path)];
          store.set(viewedKey(), records);
          applyChangedFilter();
          renderPanel(true);
        });
      }
    }

    if (config.features.sinceLastLook) {
      const control = el.querySelector(VIEWED_CONTROL_SEL);
      if (control && !control.dataset.prrLookBound) {
        control.dataset.prrLookBound = "1";
        onViewedChange(control, () => {
          if (!isViewed(control)) return;
          recordLastLook();
          renderPanel(true);
        });
      }
    }
  };

  const treeLabel = (item) => item.querySelector(":scope > div")?.textContent.replace(/\s+/g, " ").trim() ?? "";

  const treePath = (item) => {
    const label = item.getAttribute("aria-label") ?? "";
    if (item.id && label && (item.id === label || item.id.endsWith(`/${label}`))) return item.id;
    const parts = [];
    for (let el = item; el; el = el.parentElement?.closest("[role='treeitem']")) parts.unshift(treeLabel(el));
    return parts.join("/");
  };

  const isTreeFolder = (item) => item.hasAttribute("aria-expanded") || Boolean(item.querySelector(":scope > [role='group']"));

  const setTreeMark = (item, kind, title, marked) => {
    const row = item.querySelector(":scope > div");
    const content = row?.querySelector(":scope > [class*='TreeView-item-content']") ?? row;
    if (!content) return;
    const existing = content.querySelector(`:scope > .prr-tree-dot-${kind}`);
    if (marked && !existing) {
      content.append(h("span", { class: `prr-tree-dot prr-tree-dot-${kind}`, title }));
    } else if (!marked && existing) {
      existing.remove();
    }
  };

  const outsideChangedSet = (path, folder, changedPaths) =>
    folder ? !changedPaths.some((changed) => changed.startsWith(`${path}/`)) : !changedPaths.includes(path);

  const processTree = () => {
    const dimTests = config.features.dimTestsInTree;
    const ownership = config.features.ownership;
    const changedPaths = config.features.viewedAcrossPushes && state.pr ? changedSinceViewed() : [];
    const filterByChanged = changedFilterActive();
    const coverage = readyCoverage();
    for (const item of document.querySelectorAll("[role='tree'] [role='treeitem']")) {
      const folder = isTreeFolder(item);
      const path = dimTests || ownership || changedPaths.length || coverage ? treePath(item) : "";
      const isTest = dimTests && categoryOf(folder ? `${path}/_` : path) === "tests";
      const notMine = ownership && !folder && isMine(path) === false;
      item.classList.toggle("prr-tree-dim", isTest);
      item.classList.toggle("prr-tree-notmine", notMine);
      setTreeMark(item, "notmine", "Not mine (CODEOWNERS)", notMine);
      setTreeMark(item, "changed", "Changed since you viewed it", !folder && changedPaths.includes(path));
      const missed = !folder && coverage ? (coverage.files.get(path)?.missed.length ?? 0) : 0;
      const noData = !folder && Boolean(coverage?.noData.includes(path));
      setTreeMark(item, "uncovered", noData ? "No coverage data" : `${plural(missed, "uncovered new line")}`, missed > 0 || noData);
      item.classList.toggle("prr-tree-hide", filterByChanged && outsideChangedSet(path, folder, changedPaths));
    }
  };

  // Classic timeline: a.author. Overview (React) timeline: avatar-link, whose hovercard type is "user" even for apps, so the /apps/ href is what tells bots apart.
  const isBotAuthor = (item) => {
    const author = item.querySelector("a.author, a[data-hovercard-type='app'], a[data-testid='avatar-link']");
    const name = author?.textContent?.trim() ?? "";
    return /\[bot\]$/i.test(name) || /^copilot/i.test(name) || author?.getAttribute("href")?.startsWith("/apps/");
  };

  const applyNoiseDefault = () => document.body.classList.toggle("prr-hide-noise", config.features.hideNoise);

  const TIMELINE_ITEM = ".js-timeline-item, [data-testid='timeline-item']";

  const processNoise = () => {
    for (const item of document.querySelectorAll(`:is(${TIMELINE_ITEM}):not([data-prr-noise])`)) {
      // The overview renders an item's author a beat after the item itself; leave it unmarked until it does.
      if (item.matches("[data-testid='timeline-item']") && !item.querySelector("a[data-testid='avatar-link']") && !item.querySelector("[data-testid='timeline-commit-group']")) continue;
      item.dataset.prrNoise = "1";
      if (isBotAuthor(item)) item.classList.add("prr-noise");
    }
  };

  // Classic: data-resolved on the thread. Overview: an open thread offers Resolve and a resolved one offers Unresolve; a review's <article> can wrap several thread <article>s, so the innermost one is the thread.
  const OVERVIEW_RESOLVE = "[data-dd-action-name='pull_requests.thread.resolve']";
  const unresolvedThreads = () => {
    const classic = [...document.querySelectorAll("[data-resolved='false']")].filter((el) => !el.parentElement?.closest("[data-resolved='false']"));
    const overview = [...document.querySelectorAll(OVERVIEW_RESOLVE)].map((button) => button.closest("article, [data-testid='timeline-item']"));
    return [...new Set([...classic, ...overview.filter(Boolean)])];
  };

  const flash = (el) => {
    el.classList.add("prr-flash");
    setTimeout(() => el.classList.remove("prr-flash"), 1500);
  };

  const toast = (message, ms = 2000, action = null) => {
    document.getElementById("prr-toast")?.remove();
    const el = h(
      "div",
      { id: "prr-toast", class: action ? "prr-toast-action" : "" },
      message,
      action ? h("button", { type: "button", onclick: () => { el.remove(); action.run(); } }, action.label) : null,
    );
    document.body.append(el);
    setTimeout(() => el.remove(), ms);
  };

  const stepThread = (direction) => {
    const threads = unresolvedThreads();
    if (!threads.length) return;
    threadCursor = (threadCursor + direction + threads.length) % threads.length;
    const target = threads[threadCursor];
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    flash(target);
  };

  // The overview's merge box has no Checks heading, only a collapsible Checks row.
  const OVERVIEW_CHECKS_TOGGLE = "[data-dd-action-name='pull_requests.checks.expand']";
  const findChecksHeading = () =>
    document.querySelector(OVERVIEW_CHECKS_TOGGLE)?.closest("[data-testid='mini-status']") ??
    [...document.querySelectorAll("h2, h3")].find(
      (el) => el.textContent.length < 80 && /\bchecks?\b/i.test(el.textContent) && !el.closest(".timeline-comment, .js-comment") && el.getClientRects().length,
    );

  const JUMP_WAIT_MS = 10_000;

  const onConversationTab = () => currentTab()?.suffix === "";

  // No trailing \b: the newer Files view renders a long and a short label in the same button ("Submit reviewReview") and hides one with CSS.
  const REVIEW_LABEL = /^(review changes|submit review|finish (your )?review)/i;

  // The dialog's own "Submit review" button shares the label, so anything inside a form or dialog is skipped: we only ever open the dialog, never submit it.
  const findReviewButton = () =>
    [...document.querySelectorAll("summary, button")].find(
      (el) =>
        !el.closest("#prr-panel, form, dialog, [role='dialog'], details-dialog") &&
        el.getAttribute("type") !== "submit" &&
        (/\bReviewMenuButton__/.test(el.className) ||
          REVIEW_LABEL.test((el.getAttribute("aria-label") || el.textContent).replace(/\s+/g, " ").trim())) &&
        el.getClientRects().length,
    );

  const CHECKS_VIEWPORT_OFFSET = 0.3;
  const CHECKS_SETTLE_MS = 2500;
  const CHECKS_SETTLE_TOLERANCE_PX = 4;
  const USER_SCROLL_EVENTS = ["wheel", "touchstart", "keydown", "mousedown"];

  // Lazy timeline content and GitHub's own scroll restoration move the merge box after we land, so the position is re-applied until it stops drifting or the user takes over.
  const scrollToChecks = (heading) => {
    const toggle = heading.querySelector(OVERVIEW_CHECKS_TOGGLE);
    if (toggle?.getAttribute("aria-expanded") === "false") toggle.click();
    const topOffset = () => window.innerHeight * CHECKS_VIEWPORT_OFFSET;
    const drift = () => heading.getBoundingClientRect().top - topOffset();
    heading.scrollIntoView({ block: "start", behavior: "auto" });
    scrollBy({ top: drift(), behavior: "auto" });
    flash(heading.closest("section, .merge-status-list, li, div") ?? heading);

    const stop = () => {
      clearInterval(timer);
      USER_SCROLL_EVENTS.forEach((type) => removeEventListener(type, stop, true));
    };
    const timer = setInterval(() => {
      if (!heading.isConnected) return stop();
      if (Math.abs(drift()) > CHECKS_SETTLE_TOLERANCE_PX) scrollBy({ top: drift(), behavior: "auto" });
    }, 100);
    setTimeout(stop, CHECKS_SETTLE_MS);
    USER_SCROLL_EVENTS.forEach((type) => addEventListener(type, stop, { capture: true, once: true }));
  };

  // The target path is kept beside the jump's deadline so it survives the full-load fallback too.
  const FILE_TARGET_KEY = "prr-jump-file-target";
  let fileTargetMemo = {};

  const fileTarget = () => {
    try {
      return JSON.parse(sessionStorage.getItem(FILE_TARGET_KEY)) ?? fileTargetMemo;
    } catch {
      return fileTargetMemo;
    }
  };

  const findFileTarget = () => {
    const { path, id } = fileTarget();
    return (id && document.getElementById(id)) || (path && findFileEl(path)) || null;
  };

  const STICKY_GAP_PX = 8;
  const isPinned = (el) => ["sticky", "fixed"].includes(getComputedStyle(el).position);

  // GitHub pins its PR header and the diff toolbar to the top; a file's own sticky header doesn't count, since it moves with the file.
  const stickyTop = () => {
    const files = fileEntries().map((entry) => entry.el);
    let bottom = 0;
    for (let pass = 0; pass < 4; pass++) {
      let next = bottom;
      for (const hit of document.elementsFromPoint(innerWidth / 2, bottom + 1)) {
        for (let el = hit; el && el !== document.body; el = el.parentElement) {
          if (!isPinned(el) || el.closest("#prr-panel, #prr-toast") || files.some((file) => file.contains(el))) continue;
          next = Math.max(next, el.getBoundingClientRect().bottom);
        }
      }
      if (next <= bottom) break;
      bottom = next;
    }
    return bottom;
  };

  const fileOffset = (el) => el.getBoundingClientRect().top - stickyTop() - STICKY_GAP_PX;

  // A smooth scroll aims at a position fixed when it starts, but lazy-rendered files above and GitHub's collapsing header shift the layout
  // on the way, so it is corrected once it ends. The timeout drops the listener when the scroll never starts or the user takes over.
  const scrollToFile = (el, behavior = "auto") => {
    scrollTo({ top: scrollY + fileOffset(el), behavior });
    if (behavior !== "smooth") return;
    const settle = () => {
      clearTimeout(timer);
      const offset = el.isConnected ? fileOffset(el) : 0;
      if (Math.abs(offset) > 1 && Math.abs(offset) < innerHeight / 2) scrollTo({ top: scrollY + offset, behavior: "auto" });
    };
    const timer = setTimeout(() => removeEventListener("scrollend", settle), 2000);
    addEventListener("scrollend", settle, { once: true });
  };

  const landOnFile = (el) => {
    const { path } = fileTarget();
    try {
      sessionStorage.removeItem(FILE_TARGET_KEY);
    } catch {}
    if (path) expandFile(fileEntries().find((entry) => entry.el === el) ?? { el, path });
    if (!el.getClientRects().length) {
      toast("That file is hidden by a filter");
      return;
    }
    scrollToFile(el);
    flash(el);
    // Expanding and lazy-rendered files above shift the layout, so settle once more.
    setTimeout(() => el.isConnected && scrollToFile(el), 400);
  };

  // A jump goes to a tab, waits for something on it to render, then acts on it.
  const JUMPS = {
    checks: {
      key: "prr-jump-checks",
      here: onConversationTab,
      href: () => tabHref(NAV_TABS[0]),
      find: findChecksHeading,
      land: scrollToChecks,
      missing: "Couldn't find the checks section on this page",
    },
    review: {
      key: "prr-jump-review",
      // The overview pins GitHub's review button in its header, so the dialog opens in place there.
      here: () => FILES_PATH.test(location.pathname) || (onConversationTab() && overviewExperience()),
      href: () => tabHref(NAV_TABS[3]),
      find: findReviewButton,
      land: (button) => button.click(),
      missing: "Couldn't find GitHub's review button on this page",
    },
    file: {
      key: "prr-jump-file",
      here: () => FILES_PATH.test(location.pathname),
      href: () => `${tabHref(NAV_TABS[3])}#${fileTarget().id ?? ""}`,
      find: findFileTarget,
      land: landOnFile,
      missing: "Couldn't find that file on this page",
    },
  };

  const clearJump = (jump) => {
    try {
      sessionStorage.removeItem(jump.key);
    } catch {}
  };

  // The target renders after navigation, and the 1.5s full-load fallback in goTo wipes in-memory state, so the pending jump is persisted.
  const awaitJump = (jump, deadline) => {
    const timer = setInterval(() => {
      const target = jump.here() && jump.find();
      if (!target && Date.now() < deadline) return;
      clearInterval(timer);
      clearJump(jump);
      if (target) jump.land(target);
      else toast(jump.missing);
    }, 250);
  };

  const startJump = (jump) => {
    if (jump.here()) {
      const target = jump.find();
      if (target) jump.land(target);
      else toast(jump.missing);
      return;
    }
    const deadline = Date.now() + JUMP_WAIT_MS;
    try {
      sessionStorage.setItem(jump.key, String(deadline));
    } catch {}
    goTo(jump.href());
    awaitJump(jump, deadline);
  };

  const jumpToChecks = () => startJump(JUMPS.checks);

  const openReview = () => startJump(JUMPS.review);

  const resumeJumps = () =>
    Object.values(JUMPS).forEach((jump) => {
      let deadline = 0;
      try {
        deadline = Number(sessionStorage.getItem(jump.key));
      } catch {}
      if (deadline > Date.now()) awaitJump(jump, deadline);
      else clearJump(jump);
    });

  const nextFlaggedIndex = (flags, from, direction) => {
    const count = flags.length;
    for (let step = 1; step <= count; step++) {
      const index = (((from + direction * step) % count) + count) % count;
      if (flags[index]) return index;
    }
    return -1;
  };

  const collapsedByRule = (path) =>
    !userExpanded.has(path) &&
    ((config.features.collapseGenerated && isGenerated(path)) ||
      (config.features.collapseTests && categoryOf(path) === "tests") ||
      Boolean(trivialReason(path)));

  const isUnviewed = (el) => {
    const control = el.querySelector(VIEWED_CONTROL_SEL);
    return Boolean(control) && !isViewed(control);
  };

  // Jumps land a file below the sticky headers, so "current" tolerates that offset.
  const CURRENT_FILE_TOLERANCE_PX = 80;

  // fileEntries can return a wrapper around several files; only the innermost entries are single files.
  const renderedFiles = () => {
    const rendered = fileEntries().filter(({ el }) => el.getClientRects().length);
    return rendered
      .filter(({ el }) => !rendered.some((other) => other.el !== el && el.contains(other.el)))
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  };

  const topFileIndex = (entries) => {
    const threshold = Math.max(CURRENT_FILE_TOLERANCE_PX, stickyTop() + STICKY_GAP_PX + 2);
    return entries.findLastIndex(({ el }) => el.getBoundingClientRect().top <= threshold);
  };

  const onScreen = (el) => {
    const rect = el.getBoundingClientRect();
    return rect.bottom > stickyTop() && rect.top < innerHeight;
  };

  // The file selected in the tree wins while it is on screen: a short file near the end can't be scrolled to the top.
  const currentFile = () => {
    const entries = renderedFiles();
    const selected = document.querySelector("[role='tree'] [role='treeitem'][aria-current='true'], [role='tree'] [role='treeitem'][aria-selected='true']");
    const path = selected && !isTreeFolder(selected) ? treePath(selected) : null;
    const picked = path && entries.find((entry) => entry.path === path);
    if (picked && onScreen(picked.el)) return picked;
    const top = entries[topFileIndex(entries)];
    if (top) return top;
    return entries.find(({ el }) => onScreen(el)) ?? null;
  };

  const currentViewedControl = () => {
    const entry = currentFile();
    if (!entry) {
      toast("No file on screen");
      return {};
    }
    const control = entry.el.querySelector(VIEWED_CONTROL_SEL);
    if (!control) toast("Couldn't find this file's Viewed control");
    return { entry, control, name: entry.path.split("/").pop() };
  };

  const toggleCurrentViewed = () => {
    const { entry, control, name } = currentViewedControl();
    if (!control) return;
    const wasViewed = isViewed(control);
    control.click();
    toast(wasViewed ? `Unmarked ${name} as viewed` : `Marked ${name} viewed`);
    flash(entry.el);
  };

  const MARK_SETTLE_TIMEOUT_MS = 1500;

  // Alt+V then Alt+N, except that it never unmarks. The jump waits until the control shows the file as viewed (the newer diff's
  // button flips aria-pressed some time after the click) and GitHub has collapsed it, so Alt+N sees the page a person would.
  const markViewedAndNext = () => {
    const { control, name } = currentViewedControl();
    if (!control) return;
    if (isViewed(control)) {
      stepUnviewed(1);
      return;
    }
    control.click();
    toast(`Marked ${name} viewed`);
    const started = Date.now();
    const jump = () => {
      if (!isViewed(control) && control.isConnected && Date.now() - started < MARK_SETTLE_TIMEOUT_MS) {
        setTimeout(jump, 50);
        return;
      }
      requestAnimationFrame(() => requestAnimationFrame(() => stepUnviewed(1)));
    };
    jump();
  };

  const stepUnviewed = (direction) => {
    const entries = renderedFiles();
    const current = topFileIndex(entries);
    const flags = entries.map(({ el, path }) => isUnviewed(el) && !collapsedByRule(path));
    const target = entries[nextFlaggedIndex(flags, direction > 0 ? current : Math.max(current, 0), direction)];
    if (!target) {
      const hasControls = entries.some(({ el }) => el.querySelector(VIEWED_CONTROL_SEL));
      toast(hasControls ? "No unviewed files" : "Couldn't find the Viewed controls on this page");
      return;
    }
    scrollToFile(target.el, "smooth");
    flash(target.el);
  };

  const cellSide = (cell) => diffSideOf(cell.className, cell.dataset.diffSide);

  const rowLine = (row) => {
    const cell = [...row.querySelectorAll("[data-line-number]")].at(-1);
    return cell ? { side: cellSide(cell), n: Number(cell.dataset.lineNumber) } : null;
  };

  const lineFragment = (start, end) => {
    if (!start || !end) return "";
    if (start.side === end.side && start.n === end.n) return `${start.side}${start.n}`;
    return `${start.side}${start.n}-${end.side}${end.n}`;
  };

  const selectedRows = (range) => {
    const rowOf = (node) => (node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement)?.closest("tr");
    const first = rowOf(range.startContainer);
    let last = rowOf(range.endContainer);
    // A triple-click selection ends at offset 0 of the row after the last selected one.
    if (last && last !== first && range.endOffset === 0) last = last.previousElementSibling ?? last;
    return [first, last];
  };

  const quoteMarkdown = (path, url, fragment, text) => {
    const fence = text.includes("```") ? "````" : "```";
    const language = path.match(/\.([a-z0-9]+)$/i)?.[1] ?? "";
    return `[\`${path}\`${fragment ? ` ${fragment}` : ""}](${url})\n\n${fence}${language}\n${text}\n${fence}\n`;
  };

  const copyQuote = () => {
    const selection = getSelection();
    const text = selection?.toString().replace(/\s+$/, "");
    if (!text) {
      toast("Select code in the diff first");
      return;
    }
    const range = selection.getRangeAt(0);
    const entry = fileEntries().find(({ el }) => el.contains(range.commonAncestorContainer));
    if (!entry) {
      toast("Select lines within a single file in the diff");
      return;
    }
    const [first, last] = selectedRows(range);
    const fragment = first && last ? lineFragment(rowLine(first), rowLine(last)) : "";
    const { owner, repo, number } = state.pr;
    const anchor = entry.el.id ? `#${entry.el.id}${fragment}` : "";
    const url = `https://github.com/${owner}/${repo}/pull/${number}${filesSuffix()}${anchor}`;
    GM_setClipboard(quoteMarkdown(entry.path, url, fragment, text), "text");
    toast(fragment ? "Copied quote with link" : "Copied quote with file link (line numbers not found)");
  };

  const jumpToFile = async (path) => {
    const id = `diff-${await sha256Hex(path)}`;
    fileTargetMemo = { path, id };
    try {
      sessionStorage.setItem(FILE_TARGET_KEY, JSON.stringify(fileTargetMemo));
    } catch {}
    const jump = JUMPS.file;
    if (!jump.here() || jump.find()) {
      startJump(jump);
      return;
    }
    // Files GitHub hasn't rendered yet load when their #diff- anchor becomes the hash, as the file tree's own links do.
    if (location.hash === `#${id}`) dispatchEvent(new HashChangeEvent("hashchange"));
    else location.hash = id;
    awaitJump(jump, Date.now() + JUMP_WAIT_MS);
  };

  const subsequence = (query, text) => {
    const positions = [];
    let from = 0;
    for (const char of query) {
      const index = text.indexOf(char, from);
      if (index < 0) return null;
      positions.push(index);
      from = index + 1;
    }
    return positions;
  };

  // Lower is better: basename matches rank above whole-path ones, then substrings, tight matches and early starts.
  const fuzzyScore = (query, path) => {
    const q = query.toLowerCase().replace(/\s+/g, "");
    if (!q) return 0;
    const lower = path.toLowerCase();
    const base = lower.slice(lower.lastIndexOf("/") + 1);
    const inBase = subsequence(q, base);
    const positions = inBase ?? subsequence(q, lower);
    if (!positions) return null;
    const at = (inBase ? base : lower).indexOf(q);
    const gaps = at >= 0 ? 0 : positions.at(-1) - positions[0] + 1 - q.length;
    return (inBase ? 0 : 1e6) + (at >= 0 ? 0 : 1e5) + Math.min(gaps, 999) * 100 + Math.min(at >= 0 ? at : positions[0], 99);
  };

  const rankPaths = (query, items) =>
    items
      .map((item, index) => ({ item, index, score: fuzzyScore(query, item.path) }))
      .filter((match) => match.score !== null)
      .sort((a, b) => a.score - b.score || a.index - b.index)
      .map((match) => match.item);

  const PALETTE_LIMIT = 50;

  const paletteItems = () => {
    const stats = new Map((state.files ?? []).map((f) => [f.filename, f]));
    const elements = new Map(fileEntries().map(({ el, path }) => [path, el]));
    const changed = config.features.viewedAcrossPushes && state.pr ? new Set(changedSinceViewed()) : new Set();
    const records = state.pr ? viewedRecords() : {};
    return knownPaths().map((path) => {
      const control = elements.get(path)?.querySelector(VIEWED_CONTROL_SEL);
      const sha = state.shas.get(path);
      const category = categoryOf(path);
      return {
        path,
        file: stats.get(path),
        viewed: control ? isViewed(control) : Boolean(sha) && records[digest(path)] === sha,
        changed: changed.has(path),
        notMine: config.features.ownership && isMine(path) === false,
        tag: category === "generated" || category === "tests" ? category : "",
      };
    });
  };

  const paletteRow = (item, index, onchoose, onhover) => {
    const slash = item.path.lastIndexOf("/");
    return h(
      "li",
      { class: "prr-palette-item", role: "option", id: `prr-palette-${index}`, title: item.path, onmousedown: (e) => e.preventDefault(), onclick: onchoose, onmousemove: onhover },
      h("span", { class: "prr-palette-name" }, h("strong", {}, item.path.slice(slash + 1)), slash > 0 ? h("span", { class: "prr-muted" }, ` ${item.path.slice(0, slash)}`) : null),
      h(
        "span",
        { class: "prr-palette-meta" },
        item.changed ? h("span", { class: "prr-tree-dot prr-tree-dot-changed", title: "Changed since you viewed it" }) : null,
        item.notMine ? h("span", { class: "prr-tree-dot prr-tree-dot-notmine", title: "Not mine (CODEOWNERS)" }) : null,
        item.tag ? h("span", { class: "prr-badge prr-muted" }, item.tag === "tests" ? "test" : item.tag) : null,
        item.viewed ? h("span", { class: "prr-muted", title: "Viewed" }, "✓") : null,
        item.file ? h("span", { class: "prr-add" }, `+${item.file.additions}`) : null,
        item.file ? h("span", { class: "prr-del" }, `−${item.file.deletions}`) : null,
      ),
    );
  };

  const togglePalette = () =>
    toggleModal("palette", () => {
      const items = paletteItems();
      let matches = [];
      let cursor = 0;
      const list = h("ul", { class: "prr-palette-list", role: "listbox", id: "prr-palette-list", "aria-label": "Files" });
      const input = h("input", {
        type: "text",
        class: "prr-palette-input",
        placeholder: "Jump to file…",
        role: "combobox",
        "aria-label": "File name",
        "aria-controls": "prr-palette-list",
        "aria-expanded": "true",
        autocomplete: "off",
        spellcheck: "false",
      });
      const choose = (item) => {
        closeModal();
        jumpToFile(item.path);
      };
      const move = (index) => {
        if (!matches.length) return;
        cursor = (index + matches.length) % matches.length;
        [...list.children].forEach((row, i) => row.setAttribute("aria-selected", String(i === cursor)));
        list.children[cursor]?.scrollIntoView({ block: "nearest" });
        input.setAttribute("aria-activedescendant", `prr-palette-${cursor}`);
      };
      const render = () => {
        matches = rankPaths(input.value, items).slice(0, PALETTE_LIMIT);
        list.replaceChildren(
          ...(matches.length
            ? matches.map((item, i) => paletteRow(item, i, () => choose(item), () => cursor !== i && move(i)))
            : [h("li", { class: "prr-muted prr-palette-empty" }, items.length ? "No matching files" : "No files found yet")]),
        );
        if (!matches.length) input.removeAttribute("aria-activedescendant");
        move(0);
      };
      input.addEventListener("input", render);
      input.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          move(cursor + (event.key === "ArrowDown" ? 1 : -1));
        } else if (event.key === "Enter" && matches[cursor]) {
          event.preventDefault();
          choose(matches[cursor]);
        }
      });
      openModal("palette", "Jump to file", h("div", { class: "prr-section prr-palette" }, input, list));
      render();
      input.focus();
    });

  const longestRun = (text, char) => Math.max(0, ...(text.match(new RegExp(`${char}+`, "g")) ?? []).map((run) => run.length));

  const suggestionBlock = (text) => {
    const fence = "`".repeat(Math.max(3, longestRun(text, "`") + 1));
    return `${fence}suggestion\n${text}\n${fence}\n`;
  };

  // #region diff-line — reads diff row elements only, no toolkit state (tests/diff-line.test.mjs evaluates this block)
  // The current diff view repeats data-line-number on the code cell, so it is told apart by its code content.
  const isCodeCell = (cell) => cell.matches(".diff-text-cell, .blob-code") || !!cell.querySelector(".diff-text-inner, .blob-code-inner");
  const isNumberCell = (cell) => cell.hasAttribute("data-line-number") && !isCodeCell(cell);

  const codeCellAfter = (numberCell) => {
    let cell = numberCell.nextElementSibling;
    while (cell && isNumberCell(cell)) cell = cell.nextElementSibling;
    return cell;
  };

  // Diff markers and line numbers are drawn by CSS from data attributes in the classic view; the clone path drops marker elements elsewhere.
  const codeText = (cell) => {
    const inner = cell.matches(".blob-code-inner, .diff-text-inner") ? cell : cell.querySelector(".blob-code-inner, .diff-text-inner");
    if (inner) return inner.textContent;
    const clone = cell.cloneNode(true);
    clone.querySelectorAll("button, [class*='marker' i], .sr-only").forEach((node) => node.remove());
    return clone.textContent.replace(/\n$/, "");
  };

  const diffLine = (row) => {
    const numbered = [...row.querySelectorAll("[data-line-number]")].filter((cell) => /^\d+$/.test(cell.dataset.lineNumber) && !isCodeCell(cell));
    const cell = numbered.at(-1);
    if (!cell) return null;
    if (cellSide(cell) === "L") return { deleted: true };
    const code = codeCellAfter(cell);
    return code ? { row, cell, code, n: Number(cell.dataset.lineNumber), text: codeText(code) } : null;
  };
  // #endregion diff-line

  const selectedNewLines = (first, last) => {
    const lines = [];
    let deleted = 0;
    for (let row = first; row; row = row.nextElementSibling) {
      const line = diffLine(row);
      if (line?.deleted) deleted += 1;
      else if (line) lines.push(line);
      if (row === last) return { lines, deleted };
    }
    return null;
  };

  const waitFor = (find, ms) =>
    new Promise((resolve) => {
      const deadline = Date.now() + ms;
      const timer = setInterval(() => {
        const found = find();
        if (!found && Date.now() < deadline) return;
        clearInterval(timer);
        resolve(found || null);
      }, 100);
    });

  const fireMouse = (el, types, init = {}) =>
    types.forEach((type) => el.dispatchEvent(new MouseEvent(type, { bubbles: !/enter$/.test(type), cancelable: true, view: window, ...init })));

  const COMMENT_BUTTON_SEL = "button.js-add-line-comment, button.add-line-comment, button[aria-label*='comment' i]";
  const COMMENT_WAIT_MS = 3000;

  // GitHub inserts the line's "+" button on hover, so the hover is simulated first.
  const commentButton = (line) => {
    for (const el of [line.row, line.cell, line.code]) fireMouse(el, ["pointerover", "pointerenter", "mouseover", "mouseenter", "mousemove"]);
    return [...line.row.querySelectorAll(COMMENT_BUTTON_SEL)].find((button) => button.type !== "submit" && !button.closest("form"));
  };

  // A range is selected the way a user does it, click the first line number and shift-click the last, before pressing "+" on the last line.
  const openLineComment = async (fileEl, start, end) => {
    const before = new Set(document.querySelectorAll("textarea"));
    const wasActive = document.activeElement;
    if (start !== end) {
      fireMouse(start.cell, ["mousedown", "mouseup", "click"]);
      fireMouse(end.cell, ["mousedown", "mouseup", "click"], { shiftKey: true });
    }
    const button = await waitFor(() => commentButton(end), 600);
    if (!button) return null;
    button.click();
    return waitFor(() => {
      const active = document.activeElement;
      if (active instanceof HTMLTextAreaElement && active !== wasActive && fileEl.contains(active)) return active;
      return [...fileEl.querySelectorAll("textarea")].find((ta) => !before.has(ta) && ta.getClientRects().length);
    }, COMMENT_WAIT_MS);
  };

  const insertText = (ta, text) => {
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
    const insert = `${ta.value && !ta.value.endsWith("\n") ? "\n" : ""}${text}`;
    // Comment boxes are React-controlled, so a plain .value write is only the fallback.
    if (document.execCommand("insertText", false, insert)) return;
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(ta, ta.value + insert);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  };

  const COMMENT_RANGE = /lines?\s+[^\d\s]{0,2}(\d+)\s+(?:to|through|-|–)\s+[^\d\s]{0,2}(\d+)/i;

  const formCoversRange = (ta, fileEl, start, end) => {
    for (let el = ta.parentElement, depth = 0; el && el !== fileEl && depth < 8; el = el.parentElement, depth++) {
      const m = el.textContent.match(COMMENT_RANGE);
      if (m) return Number(m[1]) === start.n && Number(m[2]) === end.n;
    }
    return false;
  };

  const suggestFromSelection = async () => {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) {
      toast("Select lines in the diff first");
      return;
    }
    const range = selection.getRangeAt(0);
    const entry = fileEntries().find(({ el }) => el.contains(range.commonAncestorContainer));
    const [first, last] = selectedRows(range);
    const picked = entry && first && last ? selectedNewLines(first, last) : null;
    if (!picked) {
      toast("Select lines within a single file in the diff");
      return;
    }
    const { lines, deleted } = picked;
    if (!lines.length) {
      toast(deleted ? "Deleted lines can't take a suggestion; select lines on the new side" : "Couldn't read line numbers from the selection");
      return;
    }
    if (lines.some((line, i) => i && line.n !== lines[i - 1].n + 1)) {
      toast("Select lines within one hunk");
      return;
    }
    const start = lines[0];
    const end = lines.at(-1);
    const block = suggestionBlock(lines.map((line) => line.text).join("\n"));
    const where = start === end ? `line R${start.n}` : `lines R${start.n}–R${end.n}`;
    const ta = await openLineComment(entry.el, start, end);
    if (!ta) {
      GM_setClipboard(block, "text");
      toast(`Couldn't open a comment; suggestion copied. Comment on ${where} and paste it`);
      return;
    }
    insertText(ta, block);
    const skipped = deleted ? " (deleted lines left out)" : "";
    if (start !== end && !formCoversRange(ta, entry.el, start, end)) toast(`Suggestion added${skipped}; check the comment covers ${where} before posting`);
    else toast(`Suggestion added${skipped}; edit it and post when ready`);
  };

  const leftoverList = () =>
    (state.files ?? []).flatMap((file) => fileLeftovers(file.filename).map((item) => ({ path: file.filename, ...item })));

  // Classic rows carry id="<file id>R<n>"; otherwise fall back to the row whose last line number (as rowLine reads it) is the new-side line.
  const findLineRow = (entry, line) => {
    const id = entry.el.id || state.pathToId.get(entry.path);
    const cell = id && document.getElementById(`${id}R${line}`);
    if (cell) return cell.closest("tr") ?? cell;
    return [...entry.el.querySelectorAll(`[data-line-number="${line}"]`)]
      .map((node) => node.closest("tr"))
      .find((row) => row && rowLine(row)?.side === "R" && rowLine(row)?.n === line);
  };

  const expandFile = (entry) => {
    userExpanded.add(entry.path);
    const chevron = findChevron(entry);
    if (chevron && !isChevronExpanded(chevron)) {
      clickingChevron = true;
      chevron.click();
      clickingChevron = false;
    } else if ([...entry.el.children].some((child) => child.classList.contains("prr-body-hidden"))) {
      entry.el.querySelector(".prr-btn")?.click();
    }
    delete entry.el.dataset.prrVersion;
    if (entry.actions) processFile(entry);
  };

  const LINE_WAIT_MS = 3000;

  // Expanding a file or letting GitHub load it renders rows asynchronously, so the line is polled for.
  const revealLine = (item) => {
    const deadline = Date.now() + LINE_WAIT_MS;
    let seenEntry = false;
    let askedGithub = false;
    const attempt = () => {
      const entry = fileEntries().find(({ path }) => path === item.path);
      if (entry && !seenEntry) {
        seenEntry = true;
        expandFile(entry);
        entry.el.scrollIntoView({ block: "start", behavior: "auto" });
      }
      const row = entry && findLineRow(entry, item.line);
      if (row) {
        row.scrollIntoView({ block: "center", behavior: "smooth" });
        flash(row);
        return;
      }
      const id = state.pathToId.get(item.path);
      if (!entry && !askedGithub && id) {
        askedGithub = true;
        location.hash = `${id}R${item.line}`;
      }
      if (Date.now() < deadline) {
        setTimeout(attempt, 150);
      } else if (entry) {
        flash(entry.el);
        toast(`Line ${item.line} isn't rendered; the file may need "Load diff"`);
      } else {
        toast(`${item.path.split("/").at(-1)} isn't rendered yet`);
      }
    };
    attempt();
  };

  const jumpToLine = (item) => {
    const id = state.pathToId.get(item.path);
    if (FILES_PATH.test(location.pathname)) revealLine(item);
    else goTo(`${tabHref(NAV_TABS[3])}${id ? `#${id}R${item.line}` : ""}`);
  };

  const stepLeftover = (direction) => {
    const items = leftoverList();
    if (!items.length) {
      toast(state.files ? "No debug leftovers in added lines" : "PR diff not loaded yet");
      return;
    }
    leftoverCursor =
      leftoverCursor < 0 ? (direction > 0 ? 0 : items.length - 1) : (leftoverCursor + direction + items.length) % items.length;
    jumpToLine(items[leftoverCursor]);
  };

  const uncoveredList = () => {
    const coverage = readyCoverage();
    if (!coverage) return [];
    return (state.files ?? []).flatMap((file) => (coverage.files.get(file.filename)?.missed ?? []).map((line) => ({ path: file.filename, line })));
  };

  // Files with no coverage data have no lines to step to, so the chip falls back to opening the first of them.
  const stepCoverageChip = () => {
    const firstNoData = readyCoverage()?.noData[0];
    if (!uncoveredList().length && firstNoData) jumpToFile(firstNoData);
    else stepUncovered(1);
  };

  const stepUncovered = (direction) => {
    const items = uncoveredList();
    if (!items.length) {
      toast(readyCoverage() ? "No uncovered new lines" : "Coverage not loaded yet");
      return;
    }
    uncoveredCursor =
      uncoveredCursor < 0 ? (direction > 0 ? 0 : items.length - 1) : (uncoveredCursor + direction + items.length) % items.length;
    jumpToLine(items[uncoveredCursor]);
  };

  const findNewLineCell = (entry, line) => {
    const id = entry.el.id || state.pathToId.get(entry.path);
    const cell = id && document.getElementById(`${id}R${line}`);
    if (cell) return cell;
    return [...entry.el.querySelectorAll(`[data-line-number="${line}"]`)].find((node) => cellSide(node) === "R");
  };

  // The run of row cells from the new-side line number to the end: number, +/- marker and code in unified view, the right half in split view.
  const newSideCells = (numberCell) => {
    const row = numberCell.closest("tr, [role='row']");
    let start = numberCell;
    while (row && start.parentElement && start.parentElement !== row) start = start.parentElement;
    const cells = [start];
    for (let next = start.nextElementSibling; next; next = next.nextElementSibling) cells.push(next);
    return cells;
  };

  const UNCOVERED_TITLE = "New line not covered by tests";

  // GitHub renders diff rows lazily, so marks are re-applied on every scan; a new coverage result clears the old ones first.
  const markUncovered = () => {
    const coverage = readyCoverage();
    const key = coverage ? String(state.version) : "";
    if (markedVersion !== key) {
      for (const node of document.querySelectorAll(".prr-uncovered-start, .prr-uncovered-fill")) {
        node.classList.remove("prr-uncovered-start", "prr-uncovered-fill");
        if (node.title === UNCOVERED_TITLE) node.removeAttribute("title");
      }
      markedVersion = key;
    }
    if (!coverage || !FILES_PATH.test(location.pathname)) return;
    for (const entry of fileEntries()) {
      for (const line of coverage.files.get(entry.path)?.missed ?? []) {
        const numberCell = findNewLineCell(entry, line);
        if (!numberCell) continue;
        const [first, ...rest] = newSideCells(numberCell);
        if (first.classList.contains("prr-uncovered-start")) continue;
        first.classList.add("prr-uncovered-start");
        if (!first.title) first.title = UNCOVERED_TITLE;
        for (const cell of rest) cell.classList.add("prr-uncovered-fill");
      }
    }
  };

  const discoverAdoBase = () => {
    if (config.adoBase) return config.adoBase;
    const href = document.querySelector("a[href*='/_workitems/edit/']")?.href;
    const base = href?.match(/^(https:\/\/[^?#]*?)\/_workitems\/edit\//)?.[1];
    if (base) store.set("adoBase", base);
    return base ?? store.get("adoBase", "");
  };

  const prTicketSources = () => [
    { text: document.title },
    { text: document.querySelector(".js-issue-title")?.textContent },
    ...[...document.querySelectorAll(".head-ref, [class*='head-ref'], a[href*='/tree/']")]
      .slice(0, 3)
      .map((el) => ({ text: el.textContent, branch: true })),
  ];

  const ticketMatches = (allSources = prTicketSources()) => {
    const sources = allSources.filter((source) => source.text);
    const ignored = new Set(config.ticketIgnorePrefixes);
    const seen = new Map();
    for (const { pattern, url, branchIgnoreCase, ado } of config.ticketRules) {
      const adoBase = ado ? discoverAdoBase() : "";
      for (const { text, branch } of sources) {
        const re = new RegExp(pattern, branch && branchIgnoreCase ? "gi" : "g");
        for (const match of text.match(re) ?? []) {
          const id = match.toUpperCase();
          if (ignored.has(id.split("-")[0].toLowerCase()) || seen.has(id)) continue;
          const link = ado && adoBase ? `${adoBase}/_workitems/edit/${id.replace(/\D/g, "")}` : url.replace("{id}", encodeURIComponent(id));
          seen.set(id, link);
        }
      }
    }
    return [...seen];
  };

  const statsByCategory = () => {
    const totals = {};
    for (const file of state.files ?? []) {
      const cat = categoryOf(file.filename);
      totals[cat] ??= { files: 0, additions: 0, deletions: 0 };
      totals[cat].files += 1;
      totals[cat].additions += file.additions;
      totals[cat].deletions += file.deletions;
    }
    return totals;
  };

  const changedSinceViewed = () => {
    const records = viewedRecords();
    return [...state.shas]
      .filter(([path, sha]) => records[digest(path)] !== undefined && records[digest(path)] !== sha)
      .map(([path]) => path);
  };

  const changedFilterKey = () => `v3:changedFilter:${digest(state.pr.key)}`;

  const changedFilterActive = () =>
    Boolean(
      config.features.changedFilter &&
        state.pr &&
        changedSinceViewed().length &&
        store.get(changedFilterKey(), false),
    );

  const applyChangedFilter = () => {
    if (state.files && !changedSinceViewed().length) store.set(changedFilterKey(), false);
    const changedPaths = changedFilterActive() ? changedSinceViewed() : null;
    for (const { el, path } of fileEntries()) {
      el.classList.toggle("prr-filter-hide", Boolean(changedPaths) && !changedPaths.includes(path));
    }
    processTree();
  };

  const setChangedFilter = (on) => {
    store.set(changedFilterKey(), on);
    applyChangedFilter();
    injectFilterItem();
  };

  const CHANGED_ITEM_ID = "prr-changed-filter";

  // The menu is React-owned, so the row is cloned from GitHub's own "Viewed files" item to inherit its markup and theming.
  const injectFilterItem = () => {
    const existing = document.getElementById(CHANGED_ITEM_ID);
    const viewed = [...document.querySelectorAll("[data-component='ActionMenu.Overlay'] li[role='menuitemcheckbox']")].find(
      (item) => item.textContent.trim() === "Viewed files",
    );
    if (!viewed) {
      existing?.remove();
      return;
    }
    const changedCount = config.features.changedFilter && state.pr ? changedSinceViewed().length : 0;
    if (!changedCount) {
      existing?.remove();
      return;
    }
    const label = `Changed since viewed (${changedCount})`;
    const active = String(changedFilterActive());
    let item = existing;
    if (!item || item.previousElementSibling !== viewed) {
      existing?.remove();
      item = viewed.cloneNode(true);
      item.id = CHANGED_ITEM_ID;
      item.removeAttribute("aria-keyshortcuts");
      item.setAttribute("aria-labelledby", `${CHANGED_ITEM_ID}--label`);
      item.querySelector("[data-component='ActionList.Item.Label']").id = `${CHANGED_ITEM_ID}--label`;
      const toggle = () => setChangedFilter(!changedFilterActive());
      item.addEventListener("click", toggle);
      item.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        toggle();
      });
      viewed.after(item);
    }
    const labelEl = item.querySelector("[data-component='ActionList.Item.Label']");
    if (labelEl.textContent !== label) labelEl.textContent = label;
    if (item.getAttribute("aria-checked") !== active) item.setAttribute("aria-checked", active);
  };

  const viewedControls = () => {
    const controls = new Map();
    if (!FILES_PATH.test(location.pathname)) return controls;
    const entries = fileEntries();
    for (const { el, path } of entries) {
      // fileEntries can return a wrapper around several files; only the innermost entries are single files.
      if (entries.some((other) => other.el !== el && el.contains(other.el))) continue;
      const control = el.querySelector(VIEWED_CONTROL_SEL);
      if (control) controls.set(path, control);
    }
    return controls;
  };

  // GitHub unticks a file when it changes, so a ticked control means the current SHA was viewed. Records of an older SHA are left alone: that is "changed since viewed".
  const syncViewedRecords = (live) => {
    const records = viewedRecords();
    let dirty = false;
    for (const [path, viewed] of live) {
      const sha = state.shas.get(path);
      const key = digest(path);
      if (!sha || viewed === (records[key] === sha)) continue;
      if (viewed) records[key] = sha;
      else delete records[key];
      dirty = true;
    }
    if (dirty) store.set(viewedKey(), records);
  };

  const isViewedNow = (path, live, records) => {
    const sha = state.shas.get(path);
    return live.get(path) ?? (Boolean(sha) && records[digest(path)] === sha);
  };

  const progressScope = () => (store.get("progressScope", "mine") === "all" ? "all" : "mine");

  const reviewProgress = (live, records, all = progressScope() === "all") => {
    const ownership = config.features.ownership;
    const p = { files: 0, viewedFiles: 0, lines: 0, viewedLines: 0, generated: 0, notMine: 0 };
    for (const { filename, additions, deletions } of state.files) {
      const reason = isGenerated(filename) ? "generated" : ownership && isMine(filename) === false ? "notMine" : null;
      if (reason) p[reason] += 1;
      if (reason && !all) continue;
      p.files += 1;
      p.lines += additions + deletions;
      if (isViewedNow(filename, live, records)) {
        p.viewedFiles += 1;
        p.viewedLines += additions + deletions;
      }
    }
    p.pct = Math.floor(100 * (p.lines ? p.viewedLines / p.lines : p.files ? p.viewedFiles / p.files : 0));
    return p;
  };

  const BULK_GROUPS = [
    { label: "Generated", test: (path) => isGenerated(path) },
    { label: "Tests", test: (path) => categoryOf(path) === "tests" },
    { label: "Not mine", test: (path) => config.features.ownership && isMine(path) === false },
  ];
  const BULK_CLICK_GAP_MS = 150;
  let bulkRunning = false;
  let reviewSnapshot = null;

  const liveViewed = (controls) => new Map([...controls].map(([path, control]) => [path, isViewed(control)]));

  const summaryKey = (pr) => `v3:summary:${digest(pr.key)}`;

  const MAX_DEP_TITLE_LINES = 12;
  const DEP_MARKS = { added: ["+", "prr-add"], removed: ["−", "prr-del"], changed: ["~", "prr-muted"] };

  const allDeps = () => (state.files ?? []).flatMap((file) => file.deps);

  const depCounts = (deps) => ({
    added: deps.filter((dep) => dep.change === "added").length,
    removed: deps.filter((dep) => dep.change === "removed").length,
    changed: deps.filter((dep) => dep.change === "changed").length,
  });

  const depBadgeText = ({ added, removed, changed }) =>
    ["deps", added && `+${added}`, removed && `−${removed}`, changed && `~${changed}`].filter(Boolean).join(" ");

  const depLine = ({ change, name, version, from }) =>
    `${DEP_MARKS[change][0]} ${name} ${change === "changed" && from !== version ? `${from} → ${version}` : (version ?? "")}`.trim();

  const depTitleLines = (deps) => [
    ...deps.slice(0, MAX_DEP_TITLE_LINES).map(depLine),
    deps.length > MAX_DEP_TITLE_LINES ? `and ${deps.length - MAX_DEP_TITLE_LINES} more` : null,
  ].filter(Boolean);

  // PR lists only have the stored records to go on, which lack line counts, so each visit leaves a small summary behind.
  const saveSummary = (snapshot) => {
    if (!config.features.listBadges || !state.files?.length) return;
    const records = viewedRecords();
    const summary = {};
    if (Object.keys(records).length) {
      const [mine, all] =
        snapshot?.progressBoth ?? [false, true].map((everything) => reviewProgress(liveViewed(viewedControls()), records, everything));
      Object.assign(summary, { mine: mine.pct, all: all.pct, mineFiles: mine.files, files: all.files, viewedFiles: all.viewedFiles });
    }
    const deps = allDeps();
    if (deps.length) summary.deps = { ...depCounts(deps), lines: depTitleLines(deps) };
    const saved = store.get(summaryKey(state.pr));
    if (!Object.keys(summary).length) {
      if (saved) GM_deleteValue(summaryKey(state.pr));
      return;
    }
    if (JSON.stringify(saved) !== JSON.stringify(summary)) store.set(summaryKey(state.pr), summary);
  };

  const reviewData = () => {
    if (!state.files || (!panelOpen && !(config.features.reviewProgress && FILES_PATH.test(location.pathname)))) return null;
    const bulkHere = config.features.bulkViewed && FILES_PATH.test(location.pathname);
    if (!config.features.reviewProgress && !bulkHere) return null;
    const live = liveViewed(viewedControls());
    if (config.features.reviewProgress) syncViewedRecords(live);
    const records = viewedRecords();
    const unviewed = state.files.map((f) => f.filename).filter((path) => !isViewedNow(path, live, records));
    return {
      progress: config.features.reviewProgress ? reviewProgress(live, records) : null,
      progressBoth: config.features.reviewProgress ? [reviewProgress(live, records, false), reviewProgress(live, records, true)] : null,
      bulk: bulkHere ? BULK_GROUPS.map((group) => unviewed.filter(group.test).length) : null,
    };
  };

  // Clicks GitHub's own Viewed controls so GitHub persists the state. Files GitHub hasn't rendered have no control yet.
  const markViewed = async (group) => {
    if (bulkRunning || !state.files) return;
    bulkRunning = true;
    renderPanel(true);
    let controls = viewedControls();
    const live = liveViewed(controls);
    const records = viewedRecords();
    const targets = state.files.map((f) => f.filename).filter((path) => group.test(path) && !isViewedNow(path, live, records));
    let marked = 0;
    let missing = 0;
    try {
      for (const path of targets) {
        if (controls.get(path)?.isConnected === false) controls = viewedControls();
        const control = controls.get(path);
        if (!control) {
          missing += 1;
          continue;
        }
        if (isViewed(control)) continue;
        control.click();
        marked += 1;
        await new Promise((resolve) => setTimeout(resolve, BULK_CLICK_GAP_MS));
      }
    } finally {
      bulkRunning = false;
      renderPanel(true);
    }
    const notLoaded = missing ? `${missing} not loaded yet — scroll down and run again` : "";
    if (marked) toast(notLoaded ? `Marked ${marked} viewed; ${notLoaded}` : `Marked ${marked} viewed`, notLoaded ? 5000 : 2000);
    else toast(notLoaded ? `None marked; ${notLoaded}` : "Nothing to mark", notLoaded ? 5000 : 2000);
  };

  const progressSection = (p) => {
    const all = progressScope() === "all";
    const excluded = [p.generated && `${p.generated} generated`, p.notMine && `${p.notMine} not yours`].filter(Boolean);
    const scopeToggle = excluded.length
      ? h(
          "span",
          { class: "prr-seg" },
          ...["mine", "all"].map((option) =>
            h(
              "button",
              {
                class: `prr-btn${option === progressScope() ? " prr-on" : ""}`,
                type: "button",
                title: option === "mine" ? "Skip generated files and files owned by others" : "Count every file",
                onclick: () => {
                  store.set("progressScope", option);
                  renderPanel(true);
                },
              },
              option,
            ),
          ),
        )
      : null;
    return inlineSection(
      "Review progress",
      scopeToggle,
      h(
        "div",
        { class: "prr-meter", role: "progressbar", "aria-label": "Review progress", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": p.pct },
        h("div", { class: "prr-meter-fill", style: `width: ${p.pct}%` }),
      ),
      h(
        "div",
        { title: FILES_PATH.test(location.pathname) ? "" : "Off the Files tab this counts the Viewed ticks this script has recorded for the current version of each file" },
        p.files ? `${p.pct}% · ${p.viewedFiles}/${p.files} files · ${p.viewedLines}/${p.lines} lines` : "No files to review",
      ),
      excluded.length ? h("div", { class: "prr-muted" }, `${all ? "incl." : "excl."} ${excluded.join(", ")}`) : null,
    );
  };

  // GitHub's own "3 / 12 viewed" counter differs between diff views, so it is found by its text rather than a selector.
  const VIEWED_COUNTER = /^\s*\d+\s*\/\s*\d+\s+(files\s+)?viewed\s*$/i;
  let viewedCounter = null;
  let counterSearchedAt = 0;

  const findViewedCounter = () => {
    if (viewedCounter?.isConnected) return viewedCounter;
    if (Date.now() - counterSearchedAt < 1000) return null;
    counterSearchedAt = Date.now();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) => (/viewed/i.test(node.data) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
    });
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      let el = node.parentElement;
      for (let depth = 0; el && depth < 3 && !el.closest("#prr-panel, #prr-modal"); depth++, el = el.parentElement) {
        if (VIEWED_COUNTER.test(el.textContent)) return (viewedCounter = el);
      }
    }
    return null;
  };

  // Keeps one toolkit element beside GitHub's counter, rebuilding it only when its content changes.
  const syncInline = (cls, counter, key, build, side) => {
    const existing = document.querySelector(`.${cls}`);
    const placed = existing && (side === "after" ? existing.previousElementSibling : existing.nextElementSibling) === counter;
    if (placed && existing.dataset.prrKey === key) return;
    existing?.remove();
    if (!counter || !key) return;
    const el = build();
    el.dataset.prrKey = key;
    counter[side](el);
  };

  const progressText = (mine, all) => {
    const split = mine.files && (mine.files !== all.files || mine.lines !== all.lines);
    if (split) return `${mine.pct}% of your lines · ${all.pct}% of all`;
    return all.files ? `${all.pct}% of lines` : "";
  };

  const progressTitle = (mine, all) => {
    const counts = (p) => `${p.viewedFiles}/${p.files} files · ${p.viewedLines}/${p.lines} lines`;
    const excluded = [mine.generated && `${mine.generated} generated`, mine.notMine && `${mine.notMine} not yours`].filter(Boolean);
    return [
      "PR toolkit",
      mine.files && excluded.length ? `Yours: ${counts(mine)} (excl. ${excluded.join(", ")})` : null,
      `Whole PR: ${counts(all)}`,
    ]
      .filter(Boolean)
      .join("\n");
  };

  const INLINE_CLASSES = ["prr-inline-progress", "prr-inline-leftovers", "prr-inline-deps", "prr-inline-coverage"];
  const isInline = (node) => INLINE_CLASSES.some((cls) => node.classList?.contains(cls));

  const isIconOnly = (node) =>
    node &&
    !node.textContent.trim() &&
    (node.matches("svg") || Boolean(node.querySelector("svg"))) &&
    !node.matches("button, a, [role='button']") &&
    !node.querySelector("button, a, [role='button']");

  // GitHub's progress circle sits beside or around the counter text, so the leftovers badge goes before the whole group.
  const counterGroup = (counter) => {
    let el = counter;
    const text = (node) => [...node.childNodes].filter((child) => !isInline(child)).map((child) => child.textContent).join("");
    const wrapsOnlyCounter = (node) =>
      node !== document.body && VIEWED_COUNTER.test(text(node)) && !node.querySelector("button:not(.prr-inline-leftovers, .prr-inline-deps, .prr-inline-coverage), a, [role='button']");
    while (el.parentElement && wrapsOnlyCounter(el.parentElement)) el = el.parentElement;
    let prev = el.previousElementSibling;
    while (prev && isInline(prev)) prev = prev.previousElementSibling;
    while (isIconOnly(prev)) {
      el = prev;
      prev = el.previousElementSibling;
    }
    return el;
  };

  const placeInlineIndicators = (snapshot) => {
    const here = FILES_PATH.test(location.pathname);
    const both = here ? snapshot?.progressBoth : null;
    const leftovers = here && config.features.leftovers ? leftoverList() : [];
    const deps = here && config.features.depSummary ? allDeps() : [];
    const coverage = here ? readyCoverage() : null;
    const summary = coverage ? coverageSummary(coverage.files, coverage.noData) : null;
    const chip = summary ? coverageChip(summary) : null;
    // In manual mode nothing loads on its own, so the chip's spot offers the load instead.
    const idle = here && config.features.coverage && state.coverage?.status === "idle";
    const counter = both || leftovers.length || deps.length || chip || idle ? findViewedCounter() : null;
    const text = both ? progressText(...both) : "";
    const title = both ? progressTitle(...both) : "";
    syncInline("prr-inline-progress", counter, text && `${text}|${title}`, () => h("span", { class: "prr-inline-progress", title }, text), "after");
    const count = leftovers.length;
    syncInline(
      "prr-inline-leftovers",
      counter && counterGroup(counter),
      count ? String(count) : "",
      () =>
        h(
          "button",
          { class: "prr-badge prr-warn prr-inline-leftovers", type: "button", title: "Debug leftovers in added lines: jump to the next (Alt+L)", onclick: () => stepLeftover(1) },
          `${count} leftover${count === 1 ? "" : "s"}`,
        ),
      "before",
    );
    const depText = deps.length ? depBadgeText(depCounts(deps)) : "";
    const depTitle = ["Dependency changes: show them in the panel", ...depTitleLines(deps)].join("\n");
    syncInline(
      "prr-inline-deps",
      counter && (document.querySelector(".prr-inline-leftovers") ?? counterGroup(counter)),
      depText && `${depText}|${depTitle}`,
      () => h("button", { class: "prr-badge prr-muted prr-inline-deps", type: "button", title: depTitle, onclick: showDepsInPanel }, depText),
      "before",
    );
    // Each inline badge anchors on the one placed before it, so they never compete for the same spot.
    syncInline(
      "prr-inline-coverage",
      counter && (document.querySelector(".prr-inline-deps") ?? document.querySelector(".prr-inline-leftovers") ?? counterGroup(counter)),
      chip ? `${chip.text}|${chip.title}` : idle ? "idle" : "",
      () =>
        chip
          ? h(
              "button",
              { class: `prr-badge prr-${coverageBadgeTone(summary.covered, summary.measured)} prr-inline-coverage`, type: "button", title: chip.title, onclick: stepCoverageChip },
              chip.text,
            )
          : h(
              "button",
              { class: "prr-badge prr-muted prr-inline-coverage", type: "button", title: "Download this PR's coverage artifacts from CI", onclick: () => requestCoverage(state.pr) },
              "Load coverage",
            ),
      "before",
    );
  };

  const showDepsInPanel = () => {
    if (!panelOpen) {
      panelOpen = true;
      store.set("panelOpen", true);
      renderPanel(true);
    }
    document.querySelector("#prr-panel .prr-deps-section")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  const bulkSection = (counts) =>
    section(
      "Mark viewed",
      h(
        "div",
        { class: "prr-bulk" },
        ...BULK_GROUPS.map((group, i) =>
          counts[i]
            ? h(
                "button",
                {
                  class: "prr-btn",
                  type: "button",
                  disabled: bulkRunning,
                  title: `Tick Viewed on the ${counts[i]} unviewed ${group.label.toLowerCase()} files`,
                  onclick: () => markViewed(group),
                },
                `${group.label} (${counts[i]})`,
              )
            : null,
        ),
      ),
    );

  const section = (title, ...body) => h("div", { class: "prr-section" }, h("div", { class: "prr-title" }, title), ...body);

  const inlineSection = (title, control, ...detail) =>
    h(
      "div",
      { class: "prr-section" },
      h("div", { class: "prr-row" }, h("span", { class: "prr-title prr-inline-title" }, title), control),
      ...detail,
    );

  const MAX_PANEL_ROWS = 8;
  const COVERAGE_ROWS = 5;

  const OWNER_STATUS = {
    waiting: { order: 0, tone: "bad", text: "needed" },
    changes: { order: 1, tone: "bad", text: "changes requested" },
    approved: { order: 2, tone: "done", text: "approved" },
    covered: { order: 3, tone: "muted", text: "covered" },
    satisfied: { order: 3, tone: "muted", text: "not needed" },
    optional: { order: 4, tone: "muted", text: "optional" },
  };

  const ownerLabel = (owners) => owners.map((owner) => `@${owner}`).join(" or ");
  const groupLabel = (group) => (group.onlyAuthor ? `only @${group.author}, the PR's author` : ownerLabel(group.owners));

  // The PR's author, from the header: the overview's attribution line, or the classic header's author link.
  const prAuthor = () => {
    const link = document.querySelector("[class*='attribution__'] a[data-hovercard-type], .gh-header-meta a.author");
    const login = link && new URL(link.href, location.origin).pathname.split("/")[1];
    return login ? normOwner(login) : null;
  };

  const currentOwnerGroups = () => {
    const data = state.reviewData;
    if (!data || data.error || data.conflict || !state.codeowners || !state.files) return [];
    return codeOwnerGroups({ paths: state.files.map((f) => f.filename), codeowners: state.codeowners, mergeBox: data.mergeBox, reviewRequests: data.reviewRequests, author: prAuthor() });
  };

  // GitHub's Reviewers sidebar: the overview's section, or the classic Conversation sidebar item.
  const reviewersSidebar = () =>
    document.querySelector("section[aria-label='Reviewers']") ??
    [...document.querySelectorAll(".discussion-sidebar-item")].find((el) => /^\s*Reviewers\b/.test(el.querySelector(".discussion-sidebar-heading")?.textContent ?? ""));

  // Users and teams listed in the sidebar, one per row: [name, row]. Teams are org/slug.
  const sidebarReviewers = (sidebar) => {
    const rows = new Map();
    for (const link of sidebar.querySelectorAll("a[data-hovercard-type='user'], a[data-hovercard-type='team']")) {
      if (link.closest(".prr-rev-missing")) continue;
      const path = new URL(link.href, location.origin).pathname;
      const team = path.match(/^\/orgs\/([^/]+)\/teams\/([^/]+)/);
      const name = normOwner(team ? `${team[1]}/${team[2]}` : path.split("/")[1]);
      const row = link.closest("li") ?? link.closest("p, .d-flex") ?? link.parentElement;
      if (name && !rows.has(row)) rows.set(row, { name, link });
    }
    return [...rows].map(([row, { name, link }]) => ({ name, row, link }));
  };

  let sidebarNames = { key: "", names: "" };
  let reviewRefresh = 0;

  // The sidebar list changes when someone requests a reviewer or submits a review; refetch so "needed" and "not requested" stay true.
  const refreshReviewData = async (pr) => {
    const reviewData = await loadReviewData(pr);
    if (state.pr?.key !== pr.key) return;
    Object.assign(state, { reviewData, reviewLoadedAt: Date.now(), version: state.version + 1 });
    renderPanel(true);
    decorateReviewers();
  };
  const refreshReviewDataSoon = (pr) => {
    clearTimeout(reviewRefresh);
    reviewRefresh = setTimeout(() => refreshReviewData(pr), 800);
  };

  // A spinner, then a placeholder in the shape of the answer, so the dialog doesn't jump when it fills in.
  const reviewsLoading = () => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("class", "prr-spinner");
    svg.setAttribute("aria-hidden", "true");
    for (const [cls, dash] of [["prr-spinner-track", null], ["prr-spinner-arc", "11 40"]]) {
      const circle = document.createElementNS(SVG_NS, "circle");
      Object.entries({ cx: 8, cy: 8, r: 6.5, fill: "none", "stroke-width": 2, class: cls }).forEach(([k, v]) => circle.setAttribute(k, v));
      if (dash) circle.setAttribute("stroke-dasharray", dash);
      svg.append(circle);
    }
    const bar = (width, cls = "") => h("span", { class: `prr-skel ${cls}`, style: `width:${width}` });
    const row = (width) => h("div", { class: "prr-path-row" }, h("span", { class: "prr-skel prr-skel-av" }), h("span", { class: "prr-path-body" }, bar(width), bar("45%", "prr-skel-sm")));
    return h(
      "div",
      { class: "prr-section prr-explain-top", role: "status", "aria-live": "polite" },
      h("p", { class: "prr-explain-loading" }, svg, "Checking GitHub's merge requirements…"),
      h("div", { class: "prr-path prr-skel-box" }, row("62%"), row("48%")),
    );
  };

  // The ? opens at once; it waits for the toolkit's first load, and refetches review data that may be out of date
  // (a PR with conflicts, which a push may have fixed, or data older than 30 seconds).
  const showReviewsExplainer = async () => {
    const pr = state.pr;
    if (!pr) return;
    const loaded = state.loadedAt > 0;
    const stale = !loaded || state.reviewData?.conflict || Date.now() - state.reviewLoadedAt > 30_000;
    if (!stale) return openReviewsExplainer();
    openModal("reviews", "What's needed to merge", reviewsLoading());
    await currentLoad;
    if (loaded || Date.now() - state.reviewLoadedAt > 30_000) await refreshReviewData(pr);
    const modal = document.getElementById("prr-modal");
    if (state.pr?.key !== pr.key || modal?.dataset.modal !== "reviews") return;
    closeModal();
    openReviewsExplainer();
  };

  // How many approvals would unblock the PR: the larger of the overall count still short and the fewest code-owner approvals.
  const approvalsNeeded = (requirement, steps) => {
    const short = Math.max(0, requirement.required - requirement.approved);
    const ownersNeeded = requirement.codeownersPending ? steps.length : 0;
    return { short, ownersNeeded, total: Math.max(short, ownersNeeded) };
  };

  // Badges only for what's unusual: an owner still requested is the normal case and stays quiet.
  const ownerState = (group, owner, listed) => {
    const isTeam = owner.includes("/");
    if (!isTeam && group.approvedBy.some((login) => ownerMatches(owner, login))) return { text: "approved", tone: "done" };
    if (!isTeam && group.changesBy.some((login) => ownerMatches(owner, login))) return { text: "changes requested", tone: "bad" };
    if (group.requested.some((name) => ownerMatches(owner, name)) || listed.some((name) => ownerMatches(owner, name))) return null;
    return { text: "not requested", tone: "warn" };
  };

  const SVG_NS = "http://www.w3.org/2000/svg";
  // Octicon people-16, so teams read the way GitHub draws them.
  const PEOPLE_PATH =
    "M2 5.5a3.5 3.5 0 1 1 5.898 2.549 5.508 5.508 0 0 1 3.034 4.084.75.75 0 1 1-1.482.235 4 4 0 0 0-7.9 0 .75.75 0 0 1-1.482-.236A5.507 5.507 0 0 1 3.102 8.05 3.493 3.493 0 0 1 2 5.5ZM11 4a3.001 3.001 0 0 1 2.22 5.018 5.01 5.01 0 0 1 2.56 3.012.749.749 0 0 1-.885.954.752.752 0 0 1-.549-.514 3.507 3.507 0 0 0-2.522-2.372.75.75 0 0 1-.574-.73v-.352a.75.75 0 0 1 .416-.672A1.5 1.5 0 0 0 11 5.5.75.75 0 0 1 11 4Zm-5.5-.5a2 2 0 1 0-.001 3.999A2 2 0 0 0 5.5 3.5Z";
  const CHECK_CIRCLE_FILL_PATH =
    "M8 16A8 8 0 1 1 8 0a8 8 0 0 1 0 16Zm3.78-9.72a.751.751 0 0 0-.018-1.042.751.751 0 0 0-1.042-.018L6.75 9.19 5.28 7.72a.751.751 0 0 0-1.042.018.751.751 0 0 0-.018 1.042l2 2a.75.75 0 0 0 1.06 0Z";
  const checkIcon = () => {
    const svg = document.createElementNS(SVG_NS, "svg");
    Object.entries({ viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true", class: "prr-unblock-icon" }).forEach(([k, v]) => svg.setAttribute(k, v));
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", CHECK_CIRCLE_FILL_PATH);
    path.setAttribute("fill", "currentColor");
    svg.append(path);
    return svg;
  };
  const peopleIcon = () => {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 16 16");
    svg.setAttribute("width", "12");
    svg.setAttribute("height", "12");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", PEOPLE_PATH);
    path.setAttribute("fill", "currentColor");
    svg.append(path);
    return svg;
  };

  // A user's avatar, or a people icon in a rounded square for a team (GitHub draws team avatars square).
  const ownerAvatar = (owner, size = 20) =>
    owner.includes("/")
      ? h("span", { class: "prr-av prr-av-team", style: `width:${size}px;height:${size}px` }, peopleIcon())
      : h("img", { class: "prr-av", src: `https://github.com/${owner}.png?size=${size * 2}`, width: size, height: size, alt: "", loading: "lazy" });

  const ownerShort = (owner) => owner.split("/").at(-1);

  // One quiet row per group: owners joined by "or", the first step's owners in the link color, exceptions as labels, files on the right.
  const explainGroup = (group, { listed, key, mine, showStatus }) => {
    const files = group.files;
    const names = [];
    if (group.onlyAuthor) {
      names.push(
        h(
          "span",
          { class: "prr-owner", title: `@${group.author} wrote this PR and can't approve it` },
          ownerAvatar(group.author, 16),
          ownerShort(group.author),
          h("span", { class: "prr-label prr-label-bad" }, "author, can't approve"),
        ),
      );
    }
    group.owners.forEach((owner, i) => {
      if (i) names.push(h("span", { class: "prr-or" }, " or "));
      const st = showStatus ? null : ownerState(group, owner, listed);
      names.push(
        h(
          "span",
          {
            class: `prr-owner${key.some((k) => ownerMatches(owner, k)) ? " prr-owner-key" : ""}${mine.some((m) => ownerMatches(owner, m)) ? " prr-owner-mine" : ""}`,
            title: owner.includes("/") ? `@${owner}: any member's approval counts` : `@${owner}`,
          },
          ownerAvatar(owner, 16),
          ownerShort(owner),
          st ? h("span", { class: `prr-label prr-label-${st.tone}` }, st.text) : null,
        ),
      );
    });
    return h(
      "details",
      { class: "prr-explain-group" },
      h(
        "summary",
        {},
        h("span", { class: "prr-explain-owners" }, ...names),
        h(
          "span",
          { class: "prr-explain-meta" },
          showStatus ? h("span", { class: `prr-label prr-label-${OWNER_STATUS[group.status].tone}` }, OWNER_STATUS[group.status].text) : null,
          h("span", { class: "prr-explain-count" }, plural(files.length, "file")),
        ),
      ),
      h(
        "div",
        { class: "prr-explain-files" },
        group.approvedBy.length ? h("div", { class: "prr-muted" }, `Approved by ${group.approvedBy.map((l) => `@${l}`).join(", ")}`) : null,
        ...files.slice(0, 15).map((path) =>
          h(
            "a",
            {
              href: "#",
              class: "prr-block",
              title: path,
              onclick: (e) => {
                e.preventDefault();
                closeModal();
                jumpToFile(path);
              },
            },
            path,
          ),
        ),
        files.length > 15 ? h("div", { class: "prr-muted" }, `and ${files.length - 15} more`) : null,
      ),
    );
  };

  const MAX_ALTERNATIVES = 3;

  // One row per approval on the shortest route: who (avatars and names), what kind of choice it is, and what it clears.
  const pathRow = (step, { open, mine }) => {
    const files = step.groups.reduce((sum, g) => sum + g.files.length, 0);
    const owners = step.owners;
    const single = owners.length === 1;
    const team = single && owners[0].includes("/");
    const shown = owners.slice(0, MAX_ALTERNATIVES);
    const more = owners.length - shown.length;
    const you = owners.some((o) => mine.includes(o));
    const how = team ? "Any member" : single ? "This person" : `Any one of ${owners.length} ${owners.every((o) => o.includes("/")) ? "teams" : "owners"}`;
    const clears = step.fromGitHub
      ? "GitHub is waiting on this code owner review"
      : `clears ${step.groups.length === open ? "every waiting group" : `${step.groups.length} of ${open} waiting groups`}`;
    return h(
      "div",
      { class: "prr-path-row", title: owners.map((o) => `@${o}`).join("\n") },
      h("span", { class: "prr-path-avatars" }, ...shown.map((o) => ownerAvatar(o, 20))),
      h(
        "span",
        { class: "prr-path-body" },
        h(
          "span",
          { class: "prr-path-who" },
          shown.map(ownerShort).join(", "),
          more ? h("span", { class: "prr-muted" }, ` and ${more} more`) : null,
          you ? h("span", { class: "prr-label prr-label-accent" }, "You") : null,
        ),
        h("span", { class: "prr-path-how" }, `${how}, ${clears}`),
      ),
      step.fromGitHub ? null : h("span", { class: "prr-explain-count" }, plural(files, "file")),
    );
  };

  const NUMBER_WORDS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

  const openReviewsExplainer = () => {
    const data = state.reviewData;
    const requirement = data?.mergeBox ? reviewRequirement(data.mergeBox) : null;
    const groups = currentOwnerGroups().sort((a, b) => OWNER_STATUS[a.status].order - OWNER_STATUS[b.status].order || b.files.length - a.files.length);
    const sidebar = reviewersSidebar();
    const listed = sidebar ? sidebarReviewers(sidebar).map((r) => r.name) : [];
    const open = groups.filter((g) => g.status === "waiting" || g.status === "changes");
    const rest = groups.filter((g) => !open.includes(g));
    const unmatched = unmatchedWaiting(requirement, groups);
    const steps = stepsToUnblock(requirement, groups);
    const key = steps.length && steps[0].groups.length > 1 ? steps[0].owners : [];
    const authored = Boolean(data?.mergeBox?.pullRequest?.viewerDidAuthor);
    const me = [...myOwnerSet()];
    const mine = authored ? [] : open.flatMap((g) => g.owners).filter((owner, i, all) => all.indexOf(owner) === i && me.some((m) => ownerMatches(owner, m)));
    const myGroups = open.filter((g) => g.owners.some((owner) => mine.includes(owner)));
    const standing = viewerStanding(data?.mergeBox, document.querySelector("meta[name='user-login']")?.content);

    const top = [];
    if (data?.error) top.push(h("p", { class: "prr-explain-lede" }, "Couldn't read GitHub's merge requirements for this PR. Refresh the panel (↻) to try again."));
    else if (data?.conflict) {
      top.push(
        h("p", { class: "prr-explain-lede" }, "Resolve the merge conflicts first"),
        h("p", { class: "prr-muted" }, "GitHub doesn't check review rules while a PR has merge conflicts, so who still needs to approve can't be worked out yet. Once the conflicts are resolved, this shows what's needed to merge."),
      );
    } else if (!requirement) top.push(h("p", { class: "prr-explain-lede" }, "This branch has no review rules, so no approvals are required to merge."));
    else {
      const { short, ownersNeeded, total } = approvalsNeeded(requirement, steps);
      const blockers = requirement.changesBy;
      const myBlock = blockers.some((login) => me.some((m) => ownerMatches(login, m)));
      if (blockers.length) {
        const one = blockers.length === 1;
        top.push(
          h("p", { class: "prr-explain-lede" }, `Changes requested by ${blockers.map((login) => `@${login}`).join(", ")}`),
          h(
            "p",
            { class: "prr-muted" },
            `GitHub won't merge while ${one ? "that review stands" : "those reviews stand"}, however many approvals there are. ${one ? "It clears" : "Each clears"} when ${one ? "they approve" : "its reviewer approves"} or the review is dismissed.${myBlock ? " One of them is yours: approving clears it." : ""}`,
          ),
        );
      }
      if (!total && !blockers.length && !requirement.unmet) top.push(h("p", { class: "prr-explain-lede prr-explain-done" }, "Review requirements are met."));
      else if (!total && !blockers.length) top.push(h("p", { class: "prr-explain-lede" }, "GitHub still reports the review rules as unmet; see what it says below."));
      else if (total) {
        const count = NUMBER_WORDS[total] ?? String(total);
        top.push(h("p", { class: "prr-explain-lede" }, blockers.length ? `${count} more approval${total === 1 ? "" : "s"} needed too` : `${count} approval${total === 1 ? "" : "s"} will unblock this`));
        const rows = (requirement.codeownersPending ? steps : []).map((step) => pathRow(step, { open: open.length, mine }));
        if (short > ownersNeeded) {
          rows.push(
            h(
              "div",
              { class: "prr-path-row" },
              h("span", { class: "prr-path-avatars" }, h("span", { class: "prr-av prr-av-team", style: "width:20px;height:20px" }, peopleIcon())),
              h(
                "span",
                { class: "prr-path-body" },
                h(
                  "span",
                  { class: "prr-path-who" },
                  `${plural(short - ownersNeeded, "more approval")}`,
                  standing.canApprove ? h("span", { class: "prr-label prr-label-accent" }, "You") : null,
                ),
                h("span", { class: "prr-path-how" }, "From anyone with write access"),
              ),
            ),
          );
        }
        top.push(h("div", { class: "prr-path" }, ...rows));
        const notes = [];
        const clearsAll = myGroups.length > 0 && myGroups.length === open.length && !unmatched.length;
        const othersBlock = blockers.some((login) => !me.some((m) => ownerMatches(login, m)));
        const left = leftAfterMine({ short, ownersNeeded, clearsAll, canApprove: standing.canApprove });
        if (left === 0 && !othersBlock) {
          top.push(
            h(
              "div",
              { class: "prr-unblock" },
              checkIcon(),
              h("strong", {}, "Your approval would unblock this."),
            ),
          );
        } else {
          if (ownersNeeded && short <= ownersNeeded) notes.push(`These also count toward the ${plural(requirement.required, "approval")} the branch requires.`);
          if (clearsAll && othersBlock) notes.push("Your approval would clear every waiting group.");
          else if (clearsAll) notes.push(`Your approval would clear every waiting group; ${plural(left, "more approval")} from anyone with write access would unblock this.`);
          else if (myGroups.length) notes.push(`Your approval would clear ${myGroups.length} of ${plural(open.length, "waiting group")}.`);
          else if (left !== null && left < total) notes.push(othersBlock ? "Your approval counts toward these." : `Your approval counts toward these; ${plural(left, "more approval")} would unblock this.`);
          else if (left !== null && short) notes.push("Your approval wouldn't change this: it's the code owners above who are needed.");
          if (standing.author) notes.push(`You wrote this PR, so your approval doesn't count.${standing.canBypass ? " As an admin, you can bypass the rules and merge anyway." : ""}`);
          else if (standing.approved) notes.push("Your approval is already counted.");
        }
        if (notes.length) top.push(h("p", { class: "prr-explain-note" }, notes.join(" ")));
      }
    }

    const authorOnly = open.filter((g) => g.onlyAuthor);
    if (authorOnly.length) {
      const files = authorOnly.reduce((sum, g) => sum + g.files.length, 0);
      top.push(
        h(
          "p",
          { class: "prr-explain-note" },
          `${plural(files, "file")} ${files === 1 ? "is" : "are"} owned only by @${authorOnly[0].author}, who wrote this PR and can't approve it. No approval can clear ${files === 1 ? "it" : "them"}: an admin has to bypass the rule, or CODEOWNERS needs another owner for ${files === 1 ? "that file" : "those files"}.`,
        ),
      );
    }

    openModal(
      "reviews",
      "What's needed to merge",
      h("div", { class: "prr-section prr-explain-top" }, ...top),
      open.length
        ? h(
            "div",
            { class: "prr-section" },
            h(
              "div",
              { class: "prr-explain-heading" },
              h("span", {}, `Waiting on ${plural(open.length, "CODEOWNERS group")}`),
              h("span", { class: "prr-muted" }, "one approval each"),
            ),
            ...open.map((g) => explainGroup(g, { listed, key, mine, showStatus: false })),
          )
        : null,
      rest.length
        ? h(
            "div",
            { class: "prr-section" },
            h(
              "details",
              { class: "prr-explain-rest", open: !open.length },
              h("summary", { class: "prr-explain-heading" }, h("span", {}, `${open.length ? "Other groups" : "CODEOWNERS groups"} (${rest.length})`)),
              ...rest.map((g) => explainGroup(g, { listed, key: [], mine: [], showStatus: true })),
            ),
          )
        : null,
      requirement?.message
        ? h("div", { class: "prr-section prr-explain-source", title: requirement.message }, h("span", {}, "GitHub says: "), requirement.message)
        : null,
    );
  };

  const placeExplainButton = (sidebar) => {
    if (sidebar.querySelector(".prr-rev-explain")) return;
    const heading = sidebar.querySelector("h4, .discussion-sidebar-heading");
    if (!heading) return;
    heading.append(
      h(
        "button",
        {
          type: "button",
          class: "prr-rev-explain",
          title: "What's needed to merge (PR toolkit)",
          "aria-label": "What's needed to merge",
          onclick: (e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleModal("reviews", showReviewsExplainer);
          },
        },
        "?",
      ),
    );
  };

  const decorateReviewers = () => {
    const sidebar = config.features.requiredReviews && state.pr ? reviewersSidebar() : null;
    if (!sidebar) return;
    // A merged or closed PR has no merge requirements left to explain.
    if (prDoneOnPage()) {
      sidebar.querySelector(".prr-rev-explain")?.remove();
      document.querySelectorAll(".prr-rev-missing").forEach((el) => el.remove());
      return;
    }
    const listed = sidebarReviewers(sidebar);
    const names = listed.map((r) => r.name).sort().join();
    if (sidebarNames.key === state.pr.key && sidebarNames.names !== names && state.reviewData) refreshReviewDataSoon(state.pr);
    sidebarNames = { key: state.pr.key, names };

    const data = state.reviewData;
    const requirement = data?.mergeBox ? reviewRequirement(data.mergeBox) : null;
    const groups = currentOwnerGroups();
    if (!state.loadedAt || (data && (data.conflict || data.error || requirement || groups.length))) placeExplainButton(sidebar);
    else sidebar.querySelector(".prr-rev-explain")?.remove();
    const missing = groups.filter((g) => g.status === "waiting" && !g.onlyAuthor && !g.owners.some((owner) => listed.some((r) => ownerMatches(owner, r.name))));
    const anyoneShort = requirement && requirement.approved < requirement.required ? requirement.required - requirement.approved : 0;
    const sig = JSON.stringify([missing.map((g) => [g.owners, g.files.length]), anyoneShort, requirement?.codeownersPending]);
    // Looked up page-wide: an older build could leave copies outside the sidebar section.
    const placed = document.querySelectorAll(".prr-rev-missing");
    if (sidebar.dataset.prrSig === sig && placed.length === (missing.length || anyoneShort ? 1 : 0) && (!placed.length || sidebar.contains(placed[0]))) return;
    sidebar.dataset.prrSig = sig;

    placed.forEach((el) => el.remove());
    if (!missing.length && !anyoneShort) return;
    const extra = h(
      "div",
      { class: "prr-rev-missing" },
      missing.length ? h("div", { class: "prr-rev-missing-title" }, "Required, not requested") : null,
      ...missing.map((g) =>
        h(
          "a",
          {
            href: "#",
            class: "prr-rev-missing-row",
            title: `One approval from ${groupLabel(g)} covers:\n${g.files.slice(0, 20).join("\n")}${g.files.length > 20 ? `\n…and ${g.files.length - 20} more` : ""}`,
            onclick: (e) => {
              e.preventDefault();
              jumpToFile(g.files[0]);
            },
          },
          h("span", { class: "prr-owner-name" }, groupLabel(g)),
          h("span", { class: "prr-muted" }, `${g.files.length} file${g.files.length === 1 ? "" : "s"}`),
        ),
      ),
      anyoneShort && !missing.length && !groups.some((g) => g.status === "waiting") && !requirement.codeownersPending
        ? h("div", { class: "prr-muted" }, `${anyoneShort} more approval${anyoneShort === 1 ? "" : "s"} needed from anyone with write access`)
        : null,
    );
    if (!extra.childElementCount) return;
    // Under the reviewer list; with "No reviewers" there's no list, so at the end of the section. Never after the section itself,
    // where the check above wouldn't see it.
    const list = sidebar.querySelector("ul, .js-issue-sidebar-form");
    if (list) list.after(extra);
    else sidebar.append(extra);
  };

  // One line in the panel; the ? dialog has the detail, so the line opens it.
  const requiredReviewsSection = () => {
    const data = config.features.requiredReviews && !prDoneOnPage() ? state.reviewData : null;
    if (!data) return null;
    let text;
    let tone = "muted";
    if (data.error) text = "Couldn't read GitHub's merge requirements";
    else if (data.conflict) [text, tone] = ["Resolve merge conflicts first", "warn"];
    else {
      const requirement = reviewRequirement(data.mergeBox);
      const groups = currentOwnerGroups();
      if (!requirement && !groups.length) return null;
      if (!requirement) text = "No review rules on this branch";
      else {
        const { total } = approvalsNeeded(requirement, stepsToUnblock(requirement, groups));
        if (requirement.changesBy.length) [text, tone] = ["Changes requested", "bad"];
        else if (total) [text, tone] = [`${NUMBER_WORDS[total] ?? total} approval${total === 1 ? "" : "s"} needed`, "bad"];
        else [text, tone] = requirement.unmet ? ["Review rules unmet", "warn"] : ["Requirements met", "done"];
      }
    }
    return inlineSection(
      "Required reviews",
      h(
        "button",
        {
          type: "button",
          class: "prr-review-line",
          title: "What's needed to merge",
          "aria-label": "Required reviews: what's needed to merge",
          onclick: () => toggleModal("reviews", showReviewsExplainer),
        },
        badge(text, tone),
      ),
    );
  };

  const coverageSection = () => {
    const c = config.features.coverage ? state.coverage : null;
    if (!c || c.status === "quiet") return null;
    const title = "New-line coverage";
    const sha7 = c.head?.slice(0, 7) ?? "";
    const note = (text) => section(title, h("div", { class: "prr-muted" }, text));
    if (c.status === "idle") {
      return inlineSection(
        title,
        h("button", { class: "prr-btn", type: "button", title: "Download this PR's coverage artifacts from CI", onclick: () => requestCoverage(state.pr) }, "Load coverage"),
      );
    }
    if (c.status === "loading") return note(c.progress ? `Loading coverage ${c.progress[0]}/${c.progress[1]}…` : "Loading coverage…");
    if (c.status === "waiting") return note(`Waiting for CI on ${sha7}…`);
    if (c.status === "none") return note(`No coverage artifacts for ${sha7} (CI may not upload them, or they've expired)`);
    if (c.status === "error") return note(`Couldn't load coverage: ${c.error}`);

    const s = coverageSummary(c.files, c.noData);
    const rowBadge = (row) =>
      row.noData
        ? badge("no data", "bad")
        : coverageBadge(`${formatPct(row.measured - row.missed.length, row.measured)} · ${row.missed.length} missed`, row.measured - row.missed.length, row.measured);
    const rows = (coverageExpanded ? s.attention : s.attention.slice(0, COVERAGE_ROWS)).map((row) =>
      h(
        "a",
        {
          href: "#",
          class: "prr-row",
          title: row.path,
          onclick: (e) => {
            e.preventDefault();
            if (row.noData) jumpToFile(row.path);
            else jumpToLine({ path: row.path, line: row.missed[0] });
          },
        },
        h("span", { class: "prr-block" }, row.path.split("/").at(-1)),
        rowBadge(row),
      ),
    );
    const hidden = s.attention.length - COVERAGE_ROWS;
    const notMeasured = coverageFiles().filter((f) => !c.files.has(f.filename) && !c.noData.includes(f.filename)).length;
    const { owner, repo } = state.pr;
    return inlineSection(
      title,
      uncoveredList().length
        ? h(
            "span",
            { class: "prr-seg" },
            h("button", { class: "prr-btn", type: "button", title: "Alt+Shift+U", onclick: () => stepUncovered(-1) }, "◀ Prev"),
            h("button", { class: "prr-btn", type: "button", title: "Alt+U", onclick: () => stepUncovered(1) }, "Next ▶"),
          )
        : null,
      h(
        "div",
        { class: "prr-row" },
        s.measured
          ? coverageBadge(`${formatPct(s.covered, s.measured)} · ${s.covered} / ${s.measured} lines`, s.covered, s.measured)
          : h("span", { class: "prr-muted" }, "No measured new lines"),
        h("span", { class: "prr-muted" }, "CI run ", h("a", { href: `/${owner}/${repo}/actions/runs/${c.run}` }, `#${c.run}`), ` · ${sha7}`),
      ),
      c.incomplete ? h("div", { class: "prr-warn prr-coverage-note" }, "A CI job failed or an artifact couldn't be read; coverage may be incomplete") : null,
      ...rows,
      hidden > 0
        ? h(
            "button",
            {
              class: "prr-btn",
              type: "button",
              onclick: () => {
                coverageExpanded = !coverageExpanded;
                renderPanel(true);
              },
            },
            coverageExpanded ? "Show fewer" : `+ ${hidden} more`,
          )
        : null,
      h("div", { class: "prr-muted" }, `${s.fully} file${s.fully === 1 ? "" : "s"} fully covered · ${notMeasured} tests/config not measured`),
    );
  };
  const MAX_DEP_ROWS = 25;

  const SECTION_TAGS = { devDependencies: "dev", peerDependencies: "peer", optionalDependencies: "optional", dependencies: "" };

  const depRow = ({ change, name, version, from, section, fromSection }) => {
    const [mark, tone] = DEP_MARKS[change];
    const tag = SECTION_TAGS[section] ?? section;
    const detail =
      change !== "changed" ? version : from === version ? `${fromSection} → ${section}` : `${from} → ${version}`;
    return h(
      "div",
      { class: "prr-row", title: [name, section, detail].filter(Boolean).join(" · ") },
      h("span", { class: "prr-dep-name" }, h("span", { class: tone }, mark), ` ${name}`, tag ? h("span", { class: "prr-muted" }, ` ${tag}`) : null),
      h("span", { class: "prr-muted prr-dep-version" }, detail),
    );
  };

  const buildSections = () => {
    const out = [];
    if (state.loadedAt && !state.files) {
      out.push(
        section(
          "PR data unavailable",
          h("div", { class: "prr-muted" }, "Couldn't fetch this PR's diff with your GitHub session, so stats, ownership and viewed-state are off."),
        ),
      );
    }

    if (config.features.stats && state.files) {
      const totals = statsByCategory();
      out.push(
        section(
          "Changes",
          ...Object.entries(totals)
            .sort((a, b) => b[1].additions + b[1].deletions - (a[1].additions + a[1].deletions))
            .map(([cat, t]) =>
              h(
                "div",
                { class: "prr-row" },
                h("span", {}, `${cat} (${t.files})`),
                h("span", {}, h("span", { class: "prr-add" }, `+${t.additions}`), " ", h("span", { class: "prr-del" }, `−${t.deletions}`)),
              ),
            ),
        ),
      );
    }

    const required = requiredReviewsSection();
    if (required) out.push(required);

    if (config.features.viewedAcrossPushes && state.pr) {
      const changed = changedSinceViewed();
      if (changed.length) {
        out.push(
          section(
            `Changed since viewed (${changed.length})`,
            ...changed.slice(0, 8).map((path) =>
              h(
                "a",
                {
                  href: "#",
                  class: "prr-block",
                  title: path,
                  onclick: (e) => {
                    e.preventDefault();
                    const el = findFileEl(path);
                    if (el) scrollToFile(el, "smooth");
                  },
                },
                path.split("/").slice(-2).join("/"),
              ),
            ),
          ),
        );
      }
    }

    if (config.features.threads) {
      const count = unresolvedThreads().length;
      if (count) {
        out.push(
          inlineSection(
            `Unresolved threads (${count})`,
            h(
              "span",
              { class: "prr-seg" },
              h("button", { class: "prr-btn", type: "button", onclick: () => stepThread(-1) }, "◀ Prev"),
              h("button", { class: "prr-btn", type: "button", onclick: () => stepThread(1) }, "Next ▶"),
            ),
          ),
        );
      }
    }

    if (config.features.hideNoise) {
      const noise = document.querySelectorAll(".prr-noise").length;
      if (noise) {
        out.push(
          inlineSection(
            `Bot comments (${noise})`,
            h(
              "button",
              {
                class: "prr-btn",
                type: "button",
                onclick: () => {
                  document.body.classList.toggle("prr-hide-noise");
                  renderPanel(true);
                },
              },
              document.body.classList.contains("prr-hide-noise") ? "Show" : "Hide",
            ),
          ),
        );
      }
    }

    // The meter is a summary, so it goes first.
    if (reviewSnapshot?.progress) out.unshift(progressSection(reviewSnapshot.progress));
    if (reviewSnapshot?.bulk?.some(Boolean)) out.push(bulkSection(reviewSnapshot.bulk));
    if (config.features.leftovers && state.files) {
      const items = leftoverList();
      if (items.length) {
        out.push(
          inlineSection(
            `Debug leftovers (${items.length})`,
            h(
              "span",
              { class: "prr-seg" },
              h("button", { class: "prr-btn", type: "button", title: "Alt+Shift+L", onclick: () => stepLeftover(-1) }, "◀ Prev"),
              h("button", { class: "prr-btn", type: "button", title: "Alt+L", onclick: () => stepLeftover(1) }, "Next ▶"),
            ),
            ...items.slice(0, MAX_PANEL_ROWS).map((item, index) =>
              h(
                "a",
                {
                  href: "#",
                  class: "prr-block",
                  title: `${item.path}:${item.line}\n${item.text}`,
                  onclick: (e) => {
                    e.preventDefault();
                    leftoverCursor = index;
                    jumpToLine(item);
                  },
                },
                `${item.path.split("/").at(-1)}:${item.line} `,
                h("span", { class: "prr-muted" }, item.label),
              ),
            ),
            items.length > MAX_PANEL_ROWS ? h("div", { class: "prr-muted" }, `and ${items.length - MAX_PANEL_ROWS} more (Alt+L)`) : null,
          ),
        );
      }
    }

    const coverage = coverageSection();
    if (coverage) out.push(coverage);

    if (config.features.depSummary && state.files) {
      const manifests = state.files.filter((file) => file.deps.length);
      const total = manifests.reduce((sum, file) => sum + file.deps.length, 0);
      if (total) {
        let budget = MAX_DEP_ROWS;
        const body = manifests.flatMap((file) => {
          if (budget <= 0) return [];
          const rows = file.deps.slice(0, budget).map(depRow);
          budget -= rows.length;
          return [h("div", { class: "prr-block prr-muted prr-dep-file", title: file.filename }, file.filename), ...rows];
        });
        const deps = section(
          `Dependencies (${total})`,
          ...body,
          total > MAX_DEP_ROWS ? h("div", { class: "prr-muted" }, `and ${total - MAX_DEP_ROWS} more`) : null,
        );
        deps.classList.add("prr-deps-section");
        out.push(deps);
      }
    }

    const look = sinceLastLook();
    if (look) {
      out.push(
        inlineSection(
          look.rewritten ? "Force-pushed since your last look" : `${look.count} new commit${look.count === 1 ? "" : "s"} since your last look`,
          h(
            "span",
            { class: "prr-look" },
            h("a", { class: "prr-chip", href: lastLookHref(look), title: `${look.seen.slice(0, 7)}..${look.head.slice(0, 7)}` }, "View changes"),
            h(
              "button",
              {
                class: "prr-btn",
                type: "button",
                title: "Treat the current head as seen",
                onclick: () => {
                  recordLastLook();
                  renderPanel(true);
                },
              },
              "Dismiss",
            ),
          ),
          look.rewritten
            ? h("div", { class: "prr-muted" }, "The commit you last saw is no longer in this PR, so this compares it directly with the new head. After a rebase that includes base-branch changes too.")
            : null,
        ),
      );
    }

    return out;
  };

  const NAV_TABS = [
    { label: "Conversation", suffix: "" },
    { label: "Commits", suffix: "/commits" },
    { label: "Checks", suffix: "/checks", jumpsToSummary: true },
    { label: "Files", suffix: "/files" },
  ];

  const filesSuffix = () => {
    if (/\/pull\/\d+\/changes/.test(location.pathname)) store.set("filesSuffix", "/changes");
    else if (/\/pull\/\d+\/files/.test(location.pathname)) store.set("filesSuffix", "/files");
    return store.get("filesSuffix", "/files");
  };

  const jumps = (tab) => tab.jumpsToSummary && !config.features.checksTab;

  // GitHub's opt-in PR overview replaces the Conversation tab with an Overview tab at the same URL.
  const overviewExperience = () =>
    /^\s*Overview\b/.test(document.querySelector("[data-dd-action-name='pull_requests.navigation.conversation']")?.textContent ?? "");

  const activateTab = (tab) => (jumps(tab) ? jumpToChecks() : goTo(tabHref(tab)));

  const tabHref = (tab) =>
    `/${state.pr.owner}/${state.pr.repo}/pull/${state.pr.number}${tab.suffix === "/files" ? filesSuffix() : tab.suffix}`;

  const currentTab = () => {
    const segment = location.pathname.match(/\/pull\/\d+\/(commits|checks|files|changes)/)?.[1];
    const suffix = segment ? `/${segment === "changes" ? "files" : segment}` : "";
    return NAV_TABS.find((tab) => tab.suffix === suffix);
  };

  const goTo = (href) => {
    const from = location.href;
    const link = h("a", { href, hidden: true });
    document.body.append(link);
    link.click();
    setTimeout(() => {
      link.remove();
      if (location.href === from) location.assign(href);
    }, 1500);
  };

  // Outside a repo there is no per-repo list, so GitHub's global /pulls (which defaults to "Created") is the fallback.
  const myPrsHref = () => {
    const login = document.querySelector("meta[name='user-login']")?.content;
    const nwo = state.pr ? `${state.pr.owner}/${state.pr.repo}` : document.querySelector("meta[name='octolytics-dimension-repository_nwo']")?.content;
    return login && nwo ? `/${nwo}/pulls/${encodeURIComponent(login)}` : "/pulls";
  };

  const ticketChip = ([id, url]) =>
    url
      ? h("a", { class: "prr-chip", href: url, target: "_blank", rel: "noreferrer", title: `Open ${id}` }, id)
      : h("span", { class: "prr-chip", title: "No link known for this ticket; see adoBase in the config" }, id);

  const ticketChips = () => (config.features.tickets ? ticketMatches().map(ticketChip) : []);

  const ticketRow = () => {
    const chips = ticketChips();
    return chips.length ? h("div", { class: "prr-tickets" }, ...chips) : null;
  };

  const navRow = () => {
    const current = currentTab();
    return h(
      "div",
      { class: "prr-nav" },
      ...NAV_TABS.map((tab, index) =>
        h(
          "a",
          {
            class: `prr-tab${tab === current ? " prr-current" : ""}`,
            href: jumps(tab) ? "#" : tabHref(tab),
            title: `Alt+${index + 1}`,
            onclick: (e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              activateTab(tab);
            },
          },
          jumps(tab) ? `${tab.label} ↓` : tab === NAV_TABS[0] && overviewExperience() ? "Overview" : tab.label,
        ),
      ),
    );
  };

  let modalReturnFocus = null;

  const closeModal = () => {
    document.getElementById("prr-modal")?.remove();
    // renderPanel replaces the panel's buttons, so the opener may be detached by now.
    const label = modalReturnFocus?.getAttribute?.("aria-label");
    const opener = modalReturnFocus?.isConnected ? modalReturnFocus : label && document.querySelector(`#prr-panel [aria-label="${label}"]`);
    opener?.focus?.();
    modalReturnFocus = null;
  };

  const openModal = (name, title, ...body) => {
    modalReturnFocus = document.activeElement;
    const card = h(
      "div",
      { class: "prr-modal-card", role: "dialog", "aria-modal": "true", "aria-labelledby": "prr-modal-title", tabindex: "-1" },
      h(
        "div",
        { class: "prr-bar" },
        h("strong", { id: "prr-modal-title" }, title),
        h("button", { class: "prr-btn", type: "button", "aria-label": "Close", onclick: closeModal }, "✕"),
      ),
      ...body,
    );
    const backdrop = h(
      "div",
      {
        id: "prr-modal",
        "data-modal": name,
        onclick: (event) => event.target === backdrop && closeModal(),
        onkeydown: (event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          closeModal();
        },
      },
      card,
    );
    document.body.append(backdrop);
    card.focus();
  };

  const toggleModal = (name, open) => {
    const current = document.getElementById("prr-modal");
    if (!current) return open();
    const sameModal = current.dataset.modal === name;
    closeModal();
    if (!sameModal) open();
  };

  const SHORTCUTS = [
    { keys: ["Alt", "1–4"], label: "Conversation, Commits, Checks, Files", feature: "nav" },
    { keys: ["Alt", "N"], label: "Next unviewed file", feature: "nextUnviewed", filesOnly: true },
    { keys: ["Alt", "Shift", "N"], label: "Previous unviewed file", feature: "nextUnviewed", filesOnly: true },
    { keys: ["Alt", "V"], label: "Toggle Viewed on the current file", feature: "toggleViewed", filesOnly: true },
    { keys: ["Alt", "Shift", "V"], label: "Mark the current file viewed, then go to the next unviewed", feature: "toggleViewed", filesOnly: true },
    { keys: ["Alt", "C"], label: "Copy selected code as a quote with link", feature: "copyPermalink", filesOnly: true },
    { keys: ["Alt", "R"], label: "Open GitHub's review dialog", feature: "reviewButton" },
    { keys: ["Alt", "J"], label: "Next unresolved thread", feature: "threads" },
    { keys: ["Alt", "K"], label: "Previous unresolved thread", feature: "threads" },
    { keys: ["Alt", ","], label: "Open settings" },
    { keys: ["Alt", "/"], label: "Show this help" },
    { keys: ["Alt", "P"], label: "Jump to a file by name", feature: "filePalette" },
    { keys: ["Alt", "M"], label: "Open your pull requests", feature: "myPrs" },
    { keys: ["Alt", "G"], label: "Suggest a change on the selected lines", feature: "suggestFromSelection", filesOnly: true },
    { keys: ["Alt", "L"], label: "Next debug leftover", feature: "leftovers", filesOnly: true },
    { keys: ["Alt", "Shift", "L"], label: "Previous debug leftover", feature: "leftovers", filesOnly: true },
    { keys: ["Alt", "U"], label: "Next uncovered new line", feature: "coverage", filesOnly: true },
    { keys: ["Alt", "Shift", "U"], label: "Previous uncovered new line", feature: "coverage", filesOnly: true },
  ];

  const shortcutRow = ({ keys, label, filesOnly }) =>
    h(
      "div",
      { class: "prr-help-row" },
      h("span", { class: "prr-help-keys" }, ...keys.flatMap((key, i) => [i ? h("span", { class: "prr-muted" }, "+") : null, h("kbd", {}, key)])),
      h("span", {}, label, filesOnly ? h("span", { class: "prr-muted" }, " · Files tab only") : null),
    );

  const toggleHelp = () =>
    toggleModal("help", () => {
      const rows = SHORTCUTS.filter((s) => !s.feature || config.features[s.feature]).map(shortcutRow);
      openModal("help", "Keyboard shortcuts", h("div", { class: "prr-section" }, ...rows));
    });

  const applyConfigChange = () => {
    applyNoiseDefault();
    document.querySelectorAll(`[data-prr-version]`).forEach((el) => delete el.dataset.prrVersion);
    state.version += 1;
    scan();
    renderPanel(true);
    if (state.pr) refreshCoverage(state.pr);
  };

  const settingRow = ({ key, label, hint, note }) =>
    h(
      "label",
      { class: "prr-setting" },
      h("span", { class: "prr-setting-text" }, label, note ? h("span", { class: "prr-muted prr-setting-note" }, note) : null),
      hint ? h("span", { class: "prr-muted prr-setting-hint" }, hint) : null,
      h("input", {
        type: "checkbox",
        class: "prr-switch",
        role: "switch",
        checked: config.features[key],
        onchange: (e) => {
          config.features[key] = e.target.checked;
          saveConfig();
          applyConfigChange();
        },
      }),
    );

  const toggleSettings = () =>
    toggleModal("settings", () => {
      const resetDefaults = () => {
        const leftoverPatterns = JSON.stringify(config.leftoverPatterns);
        store.set("config", {});
        config = loadConfig();
        applyConfigChange();
        if (state.pr && JSON.stringify(config.leftoverPatterns) !== leftoverPatterns) loadData(state.pr);
        closeModal();
        toggleSettings();
      };
      openModal(
        "settings",
        "Settings",
        ...FEATURE_GROUPS.map((group) => h("div", { class: "prr-section" }, h("div", { class: "prr-title" }, group.title), ...group.features.map(settingRow))),
        h(
          "div",
          { class: "prr-section prr-row" },
          h("span", { class: "prr-muted prr-modal-footnote" }, "Snippets, ticket rules and patterns: Edit config (JSON) in the Tampermonkey menu."),
          h("button", { class: "prr-btn", type: "button", onclick: resetDefaults }, "Reset to defaults"),
        ),
      );
    });

  const ensurePanel = () => {
    let panel = document.getElementById("prr-panel");
    if (!panel) {
      panel = h("div", { id: "prr-panel" });
      document.body.append(panel);
    }
    return panel;
  };

  const renderPanel = (force = false) => {
    if (!state.pr) return;
    reviewSnapshot = reviewData();
    placeInlineIndicators(reviewSnapshot);
    saveSummary(reviewSnapshot);
    const signature = JSON.stringify([
      state.version,
      unresolvedThreads().length,
      document.querySelectorAll(".prr-noise").length,
      document.body.classList.contains("prr-hide-noise"),
      panelOpen,
      config.features.tickets ? ticketMatches().map(([id, url]) => id + url).join() : "",
      location.pathname,
      reviewSnapshot,
      bulkRunning,
      progressScope(),
    ]);
    if (!force && signature === lastSignature) return;
    lastSignature = signature;

    const panel = ensurePanel();
    panel.classList.toggle("prr-closed", !panelOpen);
    const bar = h(
      "div",
      { class: "prr-bar" },
      h("strong", {}, "PR toolkit"),
      h(
        "span",
        { class: "prr-tools" },
        config.features.reviewButton
          ? h("button", { class: "prr-btn prr-review", type: "button", title: "Open GitHub's review dialog (Alt+R)", onclick: openReview }, "Review")
          : null,
        h("button", { class: "prr-btn", type: "button", title: "Scroll to top", onclick: () => scrollTo({ top: 0, behavior: "smooth" }) }, "↑ Top"),
        h("button", { class: "prr-btn", type: "button", title: "Keyboard shortcuts (Alt+/)", "aria-label": "Keyboard shortcuts", onclick: toggleHelp }, "?"),
        h("button", { class: "prr-btn", type: "button", title: "Settings (Alt+,)", "aria-label": "Settings", onclick: toggleSettings }, "⚙"),
        h("button", { class: "prr-btn", type: "button", title: "Refresh data", onclick: () => state.pr && loadData(state.pr) }, "↻"),
        h("button", { class: "prr-btn", type: "button", onclick: () => { panelOpen = !panelOpen; store.set("panelOpen", panelOpen); renderPanel(true); } }, panelOpen ? "–" : "+"),
      ),
    );
    panel.replaceChildren(bar, ...[config.features.nav ? navRow() : null, ticketRow()].filter(Boolean), ...(panelOpen ? buildSections() : []));
  };

  const expandSnippet = (event) => {
    if (!config.features.snippets) return;
    const ta = event.target;
    if (!(ta instanceof HTMLTextAreaElement) || event.inputType !== "insertText" || event.data !== " ") return;
    const before = ta.value.slice(0, ta.selectionStart);
    const match = before.match(/(^|\s);(\w+) $/);
    const text = match && config.snippets[match[2]];
    if (!text) return;
    const start = ta.selectionStart - match[2].length - 2;
    ta.setSelectionRange(start, ta.selectionStart);
    // Comment boxes are React-controlled; assigning .value would not update their state.
    document.execCommand("insertText", false, text);
  };

  const redirectWithWhitespaceHidden = () => {
    if (!config.features.whitespace || !FILES_PATH.test(location.pathname)) return;
    const params = new URLSearchParams(location.search);
    const guard = `prr-w:${state.pr.key}`;
    if (params.has("w") || sessionStorage.getItem(guard)) return;
    sessionStorage.setItem(guard, "1");
    params.set("w", "1");
    allowLeaving();
    location.replace(`${location.pathname}?${params}`);
  };

  // Set before navigations that stay on the PR (or were already confirmed) so beforeunload doesn't prompt. The window covers goTo's 1.5s full-load fallback and slow in-app loads that end in a full load.
  let leavingAllowedUntil = 0;
  const allowLeaving = () => {
    leavingAllowedUntil = Date.now() + 10_000;
  };

  const findKey = (root, key) => {
    const stack = [root];
    while (stack.length) {
      const node = stack.pop();
      if (!node || typeof node !== "object") continue;
      if (Object.hasOwn(node, key)) return node[key];
      for (const value of Object.values(node)) stack.push(value);
    }
    return undefined;
  };

  // Server state at page load, from the React payload. Only trusted when that payload was rendered for this PR; null when it says nothing.
  const payloadPendingCount = () => {
    const prPath = `/${state.pr.owner}/${state.pr.repo}/pull/${state.pr.number}`.toLowerCase();
    for (const app of document.querySelectorAll("react-app[initial-path]")) {
      const initial = app.getAttribute("initial-path").toLowerCase();
      if (initial !== prPath && !initial.startsWith(`${prPath}/`)) continue;
      const json = app.querySelector("script[data-target='react-app.embeddedData']")?.textContent ?? "";
      if (!json.includes('"viewerPendingReview"')) continue;
      try {
        const review = findKey(JSON.parse(json), "viewerPendingReview");
        return review?.id ? (review.comments?.length ?? 0) : 0;
      } catch {}
    }
    return null;
  };

  // Classic Files: GitHub keeps .js-pending-review-comment-count in sync. React Files: the review button's count is the pending comment count. Null when neither is on the page.
  const livePendingCount = () => {
    const classic = [...document.querySelectorAll(".js-pending-review-comment-count")];
    const buttons = [...document.querySelectorAll("button[class*='ReviewMenuButton__']")];
    if (!classic.length && !buttons.length) return null;
    const counters = [...classic, ...buttons.map((button) => button.querySelector("[data-component='ButtonCounter']"))];
    return Math.max(0, ...counters.map((el) => parseInt(el?.textContent ?? "", 10) || 0));
  };

  // The last value read from the page sticks, so moving to a tab without a review button keeps it.
  const pendingReview = { key: "", count: 0, known: false };

  const pendingReviewCount = () => (config.features.pendingReviewGuard ? currentPendingCount() : 0);

  const currentPendingCount = () => {
    if (!state.pr) return 0;
    if (pendingReview.key !== state.pr.key) {
      const payload = payloadPendingCount();
      Object.assign(pendingReview, { key: state.pr.key, count: payload ?? 0, known: payload !== null });
    }
    const live = livePendingCount();
    if (live !== null) Object.assign(pendingReview, { count: live, known: true });
    return pendingReview.count;
  };

  // Stored under the plain PR key (unlike the hashed per-PR keys) so lists can name PRs that aren't on the current page; an entry only lives while a review is pending. No titles, so storage holds nothing the URL doesn't.
  const savePendingReview = () => {
    if (!config.features.listBadges || !state.pr) return;
    const count = currentPendingCount();
    const pending = store.get("pendingReviews", {});
    const entry = pending[state.pr.key];
    if (!count) {
      if (!entry || !pendingReview.known) return;
      delete pending[state.pr.key];
    } else {
      if (entry?.count === count && Date.now() - entry.at < DAY_MS) return;
      pending[state.pr.key] = { count, at: Date.now() };
    }
    store.set("pendingReviews", pending);
  };

  const prPathOf = (pathname) => pathname.match(/^\/[^/]+\/[^/]+\/pull\/\d+/)?.[0].toLowerCase() ?? "";

  const leavesPr = (url) => {
    const prPath = prPathOf(location.pathname);
    const path = url.pathname.toLowerCase();
    return Boolean(prPath) && path !== prPath && !path.startsWith(`${prPath}/`);
  };

  const pendingMessage = (count) =>
    `You have a pending review with ${count} comment${count === 1 ? "" : "s"} you haven't submitted. Nobody else can see ${count === 1 ? "it" : "them"} until you submit the review.\n\nLeave this pull request anyway?`;

  // Same-origin links usually navigate in-app without beforeunload, so they are confirmed here; other origins unload the page and beforeunload covers them.
  const guardLeavingClick = (event) => {
    if (!config.features.pendingReviewGuard || !state.pr) return;
    const link = event.target?.closest?.("a[href]");
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;
    if (!leavesPr(url)) {
      allowLeaving();
      return;
    }
    const count = pendingReviewCount();
    if (!count) return;
    if (confirm(pendingMessage(count))) {
      allowLeaving();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  // Submitting from the React review dialog sets location.href before the button's count re-renders, so an open dialog means "submitting", not "leaving".
  const reviewDialogOpen = () =>
    Boolean(document.querySelector("#anchored-review-title, [role='dialog'][aria-label='Review changes'], dialog[aria-label='Review changes']"));

  const guardUnload = (event) => {
    if (Date.now() < leavingAllowedUntil || reviewDialogOpen() || !pendingReviewCount()) return;
    event.preventDefault();
    event.returnValue = "";
  };

  const LIST_PAGE = /^\/(pulls|issues|search)(\/|$)|^\/[^/]+\/[^/]+\/(pulls|issues)(\/|$)/;
  const PR_HREF = /^(?:https:\/\/github\.com)?\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/;
  const OIDS_TTL_MS = 5 * 60_000;
  const OIDS_PARALLEL = 4;
  const oidsCache = new Map();
  const oidsQueue = [];
  let oidsInFlight = 0;

  const pumpOids = () => {
    while (oidsInFlight < OIDS_PARALLEL && oidsQueue.length) {
      const pr = oidsQueue.shift();
      oidsInFlight += 1;
      loadCommitOids(pr).then((oids) => {
        oidsCache.set(pr.key, { oids, at: Date.now() });
        oidsInFlight -= 1;
        pumpOids();
        decorateElsewhere();
      });
    }
  };

  // Only PRs with a recorded last look are fetched, so a list of PRs you never reviewed costs nothing.
  const cachedOids = (pr) => {
    const hit = oidsCache.get(pr.key);
    if (hit && (hit.pending || Date.now() - hit.at < OIDS_TTL_MS)) return hit.oids ?? null;
    oidsCache.set(pr.key, { ...hit, pending: true });
    oidsQueue.push(pr);
    pumpOids();
    return hit?.oids ?? null;
  };

  const listBadges = (pr) => {
    const summary = store.get(summaryKey(pr));
    const look = config.features.sinceLastLook && store.get(lastLookKey(pr)) ? sinceLastLook(pr, cachedOids(pr)) : null;
    const badges = [];
    if (summary?.files) {
      const scoped = summary.mineFiles > 0 && summary.mineFiles < summary.files;
      const pct = scoped ? summary.mine : summary.all;
      const share = scoped ? `${summary.mine}% of your lines, ${summary.all}% of all` : `${summary.all}% of lines`;
      const title = `${summary.viewedFiles}/${summary.files} files viewed · ${share} (as of your last visit)`;
      badges.push(h("span", { class: `prr-badge ${pct >= 100 ? "prr-done" : "prr-muted"}`, title }, pct >= 100 ? "✓ reviewed" : `${pct}% reviewed`));
    }
    if (summary?.deps && config.features.depSummary) {
      const title = ["Dependency changes (as of your last visit)", ...summary.deps.lines].join("\n");
      badges.push(h("span", { class: "prr-badge prr-muted", title }, depBadgeText(summary.deps)));
    }
    const pending = store.get("pendingReviews", {})[pr.key];
    if (pending) {
      const title = `Your unsubmitted review has ${pending.count} comment${pending.count === 1 ? "" : "s"} (as of your last visit)`;
      const href = `/${pr.owner}/${pr.repo}/pull/${pr.number}/files`;
      badges.push(h("a", { class: "prr-badge prr-warn", href, title }, `✎ ${pending.count} unsubmitted`));
    }
    if (look) {
      const text = look.rewritten ? "force-pushed" : `${look.count} new commit${look.count === 1 ? "" : "s"}`;
      const title = `Since your last look: ${look.seen.slice(0, 7)}..${look.head.slice(0, 7)}`;
      badges.push(h("a", { class: "prr-badge prr-new", href: lastLookHref(look, pr), title }, text));
    }
    return badges;
  };

  // React may re-render the host and drop our node, so each pass compares what it would insert with what is there.
  const placeMeta = (anchor, kids) => {
    const existing = anchor.nextElementSibling?.classList.contains("prr-meta") ? anchor.nextElementSibling : null;
    if (!kids.length) {
      existing?.remove();
      return;
    }
    const meta = h("span", { class: "prr-meta" }, ...kids);
    if (existing?.innerHTML === meta.innerHTML) return;
    if (existing) existing.replaceWith(meta);
    else anchor.after(meta);
  };

  const elsewhereTickets = (sources) =>
    config.features.tickets && config.features.ticketsElsewhere ? ticketMatches(sources).map(ticketChip) : [];

  const PR_TITLE_LINKS = "a[data-hovercard-type='pull_request'], a.js-navigation-open[href*='/pull/'], a[data-testid='listitem-title-link'][href*='/pull/']";
  const PR_ROW = "li, .js-issue-row";
  const PR_DONE_ICON = ".octicon-git-merge, .octicon-git-pull-request-closed";

  const decoratePrLinks = () => {
    const marks = markedLists();
    if (!LIST_PAGE.test(location.pathname) || !(config.features.listBadges || config.features.ticketsElsewhere || marks.length)) return;
    for (const anchor of document.querySelectorAll(PR_TITLE_LINKS)) {
      const m = anchor.getAttribute("href")?.match(PR_HREF);
      if (!m || !anchor.textContent.trim() || anchor.closest(".comment-body, .markdown-body, .prr-meta")) continue;
      const [, owner, repo, number] = m;
      const pr = { owner, repo, number: Number(number), key: `${owner}/${repo}#${number}` };
      const done = Boolean(anchor.closest(PR_ROW)?.querySelector(PR_DONE_ICON));
      if (done) notePrDone(pr);
      placeMeta(anchor, [
        ...marks.filter((name) => !(done && name === "later")).map((name) => markButton(pr, name, "prr-mark", false)),
        ...(config.features.listBadges ? listBadges(pr) : []),
        ...elsewhereTickets([{ text: anchor.textContent }]),
      ]);
    }
  };

  const BRANCHES_PAGE = /^\/([^/]+)\/([^/]+)\/branches(\/|$)/;
  const COMMITS_PAGE = /^\/([^/]+)\/([^/]+)\/(commits|commit)(\/|$)/;
  const SHA_TEXT = /^[0-9a-f]{7,40}$/i;

  const decorateBranches = () => {
    const m = location.pathname.match(BRANCHES_PAGE);
    if (!m) return;
    const prefix = `/${m[1]}/${m[2]}/tree/`;
    for (const anchor of document.querySelectorAll(`a[href^="${prefix}"]`)) {
      const name = decodeURIComponent(anchor.getAttribute("href").slice(prefix.length));
      if (anchor.textContent.trim() !== name) continue;
      placeMeta(anchor, elsewhereTickets([{ text: name, branch: true }]));
    }
  };

  const decorateCommits = () => {
    const m = location.pathname.match(COMMITS_PAGE);
    if (!m) return;
    for (const anchor of document.querySelectorAll(`a[href^="/${m[1]}/${m[2]}/commit/"]`)) {
      const text = anchor.textContent.trim();
      if (!text || SHA_TEXT.test(text) || anchor.closest(".prr-meta")) continue;
      placeMeta(anchor, elsewhereTickets([{ text }]));
    }
    // A single commit's page shows its message as plain text; GitHub also puts it at the front of the document title.
    if (m[3] !== "commit") return;
    const message = document.title.split(" · ")[0].trim();
    const heading = [...document.querySelectorAll("main h1, main .commit-title")].find(
      (el) => el.textContent.trim() && message.startsWith(el.textContent.trim().slice(0, 40)),
    );
    if (heading) placeMeta(heading, elsewhereTickets([{ text: message }]));
  };

  let pendingListOpen = false;

  const placePendingList = () => {
    const entries = Object.entries(store.get("pendingReviews", {})).sort(([, a], [, b]) => b.at - a.at);
    const existing = document.getElementById("prr-pending");
    if (!config.features.listBadges || !LIST_PAGE.test(location.pathname) || !entries.length) {
      existing?.remove();
      return;
    }
    const signature = JSON.stringify([entries, pendingListOpen]);
    if (existing?.dataset.signature === signature) return;
    const toggle = () => {
      pendingListOpen = !pendingListOpen;
      placePendingList();
    };
    const box = h(
      "div",
      { id: "prr-pending", class: pendingListOpen ? "" : "prr-closed", "data-signature": signature },
      h("button", { class: "prr-btn prr-pending-toggle", type: "button", onclick: toggle }, `✎ ${entries.length} unsubmitted review${entries.length === 1 ? "" : "s"}`),
      pendingListOpen
        ? h(
            "div",
            { class: "prr-pending-list" },
            ...entries.map(([key, { count }]) => {
              const [, owner, repo, number] = key.match(/^([^/]+)\/([^#]+)#(\d+)$/);
              return h(
                "a",
                { class: "prr-pending-row", href: `/${owner}/${repo}/pull/${number}/files` },
                h("span", { class: "prr-block" }, key),
                h("span", { class: "prr-muted" }, `${count} pending comment${count === 1 ? "" : "s"}`),
              );
            }),
            h("div", { class: "prr-muted prr-pending-note" }, "As of your last visit to each PR. Submitted elsewhere? Open the PR once to clear it."),
          )
        : null,
    );
    if (existing) existing.replaceWith(box);
    else document.body.append(box);
  };

  // Per lowercased owner/repo, PR numbers only, newest first. A list's chip is a query of #refs, which the Pull requests page ORs together.
  // GitHub also unions in a full-text match on all the terms, so a lone #7 pulls in #17 and #77; a term no PR contains empties that half.
  const EXACT_REFS = "#pr_number_exact_match";
  const PR_LISTS = {
    starred: { feature: "starredPrs", cap: 50, refuseWhenFull: true, icon: ["☆", "★"], label: ["Star", "Starred"] },
    later: { feature: "laterPrs", cap: 50, refuseWhenFull: true, icon: ["🔖", "🔖"], label: ["Save for later", "Saved for later"] },
    recent: { feature: "recentPrs", cap: 50 },
  };
  const MARKED_LISTS = ["starred", "later"];

  const prRepo = (owner, repo) => `${owner}/${repo}`.toLowerCase();
  const loadPrList = (repo, name) => store.get("prLists", {})[repo]?.[name] ?? [];
  const storePrList = (repo, name, numbers) => {
    const all = store.get("prLists", {});
    const lists = { ...all[repo], [name]: numbers };
    if (!numbers.length) delete lists[name];
    if (Object.keys(lists).length) all[repo] = lists;
    else delete all[repo];
    store.set("prLists", all);
  };
  const markedLists = () => MARKED_LISTS.filter((name) => config.features[PR_LISTS[name].feature]);

  const togglePrMark = (pr, name) => {
    const repo = prRepo(pr.owner, pr.repo);
    const list = loadPrList(repo, name);
    const { cap, label } = PR_LISTS[name];
    if (list.includes(pr.number)) {
      storePrList(repo, name, list.filter((n) => n !== pr.number));
    } else if (list.length >= cap) {
      toast(`This repo already has ${cap} ${label[1].toLowerCase()} PRs; remove one first`, 4000);
      return;
    } else {
      storePrList(repo, name, [pr.number, ...list]);
    }
    if (state.pr) placePrMarks();
    else decorateElsewhere();
  };

  const noteRecentPr = (pr) => {
    if (!config.features.recentPrs) return;
    const repo = prRepo(pr.owner, pr.repo);
    const list = loadPrList(repo, "recent");
    if (list[0] === pr.number) return;
    storePrList(repo, "recent", [pr.number, ...list.filter((n) => n !== pr.number)].slice(0, PR_LISTS.recent.cap));
  };

  // Saved for later ends at merge or close, noticed wherever the PR's state shows: its own page or a list row. Until then the chip's is:open hides it.
  const notePrDone = (pr) => {
    const repo = prRepo(pr.owner, pr.repo);
    const list = loadPrList(repo, "later");
    if (list.includes(pr.number)) storePrList(repo, "later", list.filter((n) => n !== pr.number));
  };

  const markButton = (pr, name, cls, withLabel) => {
    const { icon, label } = PR_LISTS[name];
    const on = loadPrList(prRepo(pr.owner, pr.repo), name).includes(pr.number);
    const text = on ? label[1] : label[0];
    const toggle = (event) => {
      event.preventDefault();
      event.stopPropagation();
      togglePrMark(pr, name);
    };
    return h(
      "button",
      { class: `${cls}${on ? " prr-on" : ""}`, type: "button", title: on ? `${text}; click to remove` : text, "aria-label": text, "aria-pressed": String(on), onclick: toggle },
      withLabel ? `${icon[on ? 1 : 0]} ${text}` : icon[on ? 1 : 0],
    );
  };

  // React header: StateLabel's data-status is draft, pullOpened, pullMerged or pullClosed. Classic header: .State--merged / .State--closed.
  // Both headers have a compact copy GitHub pins to the top once the real one scrolls away; .gh-header-sticky is the classic one.
  const PR_STATE_LABEL = "[data-component='StateLabel'][data-status], .gh-header-meta .State, .gh-header-sticky .State";
  const prIsDone = (label) => /merged|closed/i.test(label.dataset.status ?? label.className);
  const prDoneOnPage = () => {
    const label = document.querySelector(PR_STATE_LABEL);
    return Boolean(label && prIsDone(label));
  };

  // The first laid-out label outside the pinned copy gets the labelled buttons; every other one gets icons only.
  const isMainStateLabel = (label) => label.getClientRects().length > 0 && !label.closest(".gh-header-sticky") && ![...ancestors(label)].some(isPinned);
  function* ancestors(el) {
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) yield a;
  }

  const placePrMarks = () => {
    const labels = [...document.querySelectorAll(PR_STATE_LABEL)];
    const done = labels.length > 0 && prIsDone(labels[0]);
    if (done) notePrDone(state.pr);
    const names = markedLists().filter((name) => !(done && name === "later"));
    const targets = names.length ? labels : [];
    const main = targets.find(isMainStateLabel) ?? targets[0];
    document.querySelectorAll(".prr-marks").forEach((box) => targets.includes(box.previousElementSibling) || box.remove());
    for (const label of targets) {
      const full = label === main;
      const box = h("span", { class: `prr-marks${full ? "" : " prr-marks-compact"}` }, ...names.map((name) => markButton(state.pr, name, "prr-btn prr-mark-btn", full)));
      const existing = label.nextElementSibling?.classList.contains("prr-marks") ? label.nextElementSibling : null;
      if (existing?.outerHTML === box.outerHTML) continue;
      if (existing) existing.replaceWith(box);
      else label.after(box);
    }
  };

  const listChips = (owner, repo) => {
    const key = prRepo(owner, repo);
    const pending = config.features.pendingChip && config.features.listBadges
      ? Object.keys(store.get("pendingReviews", {}))
          .map((prKey) => prKey.match(/^([^#]+)#(\d+)$/))
          .filter((m) => m && m[1].toLowerCase() === key)
          .map((m) => Number(m[2]))
      : [];
    return [
      config.features.starredPrs && { icon: "★", name: "Starred", numbers: loadPrList(key, "starred"), only: "" },
      config.features.laterPrs && { icon: "🔖", name: "Later", numbers: loadPrList(key, "later"), only: " is:open" },
      config.features.recentPrs && { icon: "🕘", name: "Recent", numbers: loadPrList(key, "recent"), only: " is:open" },
      { icon: "✎", name: "Pending", numbers: pending, only: " is:open" },
    ]
      .filter((list) => list && list.numbers.length)
      .map(({ icon, name, numbers, only }) => ({ icon, name, count: numbers.length, q: `is:pr${only} ${numbers.map((n) => `#${n}`).join(" ")} ${EXACT_REFS}` }));
  };

  const REPO_PULLS_PAGE = /^\/([^/]+)\/([^/]+)\/pulls(\/|$)/;
  // Set while the editor is open; scans rebuild the row, so it lives outside the DOM.
  let savedSearchEdit = null;

  const normalizeQuery = (q) => q.trim().replace(/\s+/g, " ");
  // GitHub refills the box with state:open for a search run as is:open, so the two spellings count as the same search. Only for comparing; queries are stored as typed.
  const sameQuery = (a, b) => { const canon = (q) => normalizeQuery(q).split(" ").map((t) => t.replace(/^is:(open|closed)$/i, (_, s) => `state:${s.toLowerCase()}`)).join(" "); return canon(a) === canon(b); };
  // On drops every draft qualifier; off swaps any draft:false for draft:true. GitHub also reads is:draft, so it counts as on.
  const isDraftOn = (q) => q.split(/\s+/).some((t) => /^(draft:true|is:draft)$/i.test(t));
  const toggleDraftQuery = (q) => { const on = isDraftOn(q); const rest = q.split(/\s+/).filter((t) => t && !/^(draft:(true|false)|is:draft)$/i.test(t)); return (on ? rest : [...rest, "draft:true"]).join(" "); };
  // GitHub repo URLs are case-insensitive, so the list is keyed by the lowercased owner/repo.
  const savedSearchRepo = (m) => `${m[1]}/${m[2]}`.toLowerCase();
  const loadSavedSearches = (repo) => store.get("savedSearches", {})[repo] ?? [];
  const storeSavedSearches = (repo, list) => {
    const all = store.get("savedSearches", {});
    if (list.length) all[repo] = list;
    else delete all[repo];
    store.set("savedSearches", all);
    placeSavedSearches();
  };

  // The chip last clicked in this tab, so a search tweaked after opening it can offer "Update". Session storage survives goTo's full-load fallback.
  const savedFromKey = (repo) => `prr-saved-from:${repo}`;
  const savedFrom = (repo) => {
    try {
      return sessionStorage.getItem(savedFromKey(repo));
    } catch {
      return null;
    }
  };
  const setSavedFrom = (repo, q) => {
    try {
      sessionStorage.setItem(savedFromKey(repo), q);
    } catch {
      // Without session storage the chip just doesn't show as changed.
    }
  };

  const deleteSavedSearch = (repo, list, index) => {
    const removed = list[index];
    storeSavedSearches(repo, list.filter((_, i) => i !== index));
    toast(`Deleted “${removed.name}”`, 5000, {
      label: "Undo",
      run: () => {
        const now = loadSavedSearches(repo);
        storeSavedSearches(repo, [...now.slice(0, index), removed, ...now.slice(index)]);
      },
    });
  };

  const savedSearchEditor = (repo, list) => {
    const { index, name, q } = savedSearchEdit;
    const nameInput = h("input", { class: "prr-saved-input", type: "text", value: name, placeholder: "e.g. Mobile, open" });
    const queryInput = h("input", { class: "prr-saved-input", type: "text", value: q, spellcheck: "false" });
    const close = () => {
      savedSearchEdit = null;
      placeSavedSearches();
    };
    const save = (event) => {
      event.preventDefault();
      const search = { name: nameInput.value.trim(), q: normalizeQuery(queryInput.value) };
      if (!search.name || !search.q) {
        toast("Give the search a name and a query");
        return;
      }
      savedSearchEdit = null;
      storeSavedSearches(repo, index == null ? [...list, search] : list.map((item, i) => (i === index ? search : item)));
    };
    const remove = () => {
      savedSearchEdit = null;
      deleteSavedSearch(repo, list, index);
    };
    return h(
      "form",
      { class: "prr-saved-pop", onsubmit: save, onkeydown: (event) => event.key === "Escape" && close() },
      h("label", {}, "Name", nameInput),
      h("label", {}, "Query", queryInput),
      h(
        "div",
        { class: "prr-row" },
        index == null ? h("span") : h("button", { class: "prr-btn prr-danger", type: "button", onclick: remove }, "Delete"),
        h("span", {}, h("button", { class: "prr-btn", type: "button", onclick: close }, "Cancel"), h("button", { class: "prr-btn prr-primary", type: "submit" }, "Save")),
      ),
    );
  };

  const SAVED_DRAG_TYPE = "text/x-prr-saved-search";
  const EXACT_REFS_TIP = `${EXACT_REFS} is added by the PR list chips to help ensure we only match the targeted PR(s)`;

  // The search box draws its text as a highlighted overlay with a span per word, so the tag's span can be dimmed; the input on top gets the tooltip.
  const markExactRefs = (input) => {
    for (const span of input.closest(".styled-input-container")?.querySelectorAll(".styled-input-content .text-block") ?? []) {
      span.classList.toggle("prr-exact-refs", span.textContent === EXACT_REFS);
    }
    const has = input.value.split(/\s+/).includes(EXACT_REFS);
    if (has && !input.title) {
      input.title = EXACT_REFS_TIP;
    } else if (!has && input.title === EXACT_REFS_TIP) {
      input.removeAttribute("title");
    }
  };

  const placeSavedSearches = () => {
    const m = location.pathname.match(REPO_PULLS_PAGE);
    const input = document.getElementById("repo-pulls-dashboard-filter-input");
    const host = input?.closest("[role='search']");
    if (m && input) markExactRefs(input);
    const existing = document.getElementById("prr-saved");
    const saving = config.features.savedSearches;
    const chips = m ? listChips(m[1], m[2]) : [];
    const drafts = config.features.draftToggle;
    if (!m || !host || !(saving || chips.length || drafts)) {
      existing?.remove();
      return;
    }
    const repo = savedSearchRepo(m);
    const list = saving ? loadSavedSearches(repo) : [];
    const current = normalizeQuery(new URLSearchParams(location.search).get("q") ?? input.value);
    const active = list.findIndex((search) => sameQuery(search.q, current));
    const builtInActive = chips.some((c) => sameQuery(c.q, current));
    const fromQuery = savedFrom(repo);
    const from = active < 0 && fromQuery ? list.findIndex((search) => sameQuery(search.q, fromQuery)) : -1;
    const edit = savedSearchEdit?.repo === repo ? savedSearchEdit : null;
    const signature = JSON.stringify([list, chips, saving, drafts, current, from, edit]);
    if (existing?.dataset.signature === signature && existing.previousElementSibling === host) return;

    const hrefFor = (q) => `/${m[1]}/${m[2]}/pulls?q=${encodeURIComponent(q)}`;
    // A built-in chip clears the remembered saved search, so tweaking its query doesn't offer to update one.
    const open = (event, q, savedQ = q) => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      setSavedFrom(repo, savedQ);
      goTo(hrefFor(q));
    };
    const listChip = (c) =>
      h(
        "span",
        { class: `prr-saved-chip prr-list-chip${sameQuery(c.q, current) ? " prr-on" : ""}`, title: c.q },
        h("a", { href: hrefFor(c.q), onclick: (event) => open(event, c.q, "") }, `${c.icon} ${c.name}`, h("span", { class: "prr-list-count" }, String(c.count))),
      );
    const startEdit = (fields) => {
      savedSearchEdit = { repo, ...fields };
      placeSavedSearches();
    };
    const move = (from, to) => {
      if (from === to) return;
      const next = list.filter((_, i) => i !== from);
      next.splice(to, 0, list[from]);
      storeSavedSearches(repo, next);
    };
    const chip = (search, index) =>
      h(
        "span",
        {
          class: `prr-saved-chip${index === active ? " prr-on" : ""}${index === from ? " prr-dirty" : ""}`,
          draggable: "true",
          title: `${search.q}\nDrag to reorder`,
          ondragstart: (event) => {
            event.dataTransfer.setData(SAVED_DRAG_TYPE, String(index));
            event.dataTransfer.effectAllowed = "move";
          },
          ondragover: (event) => event.dataTransfer.types.includes(SAVED_DRAG_TYPE) && event.preventDefault(),
          ondrop: (event) => {
            event.preventDefault();
            move(Number(event.dataTransfer.getData(SAVED_DRAG_TYPE)), index);
          },
        },
        h("a", { href: hrefFor(search.q), draggable: "false", onclick: (event) => open(event, search.q) }, search.name),
        index === from ? h("span", { class: "prr-saved-dot", title: "Filters changed since you opened this search" }, "●") : null,
        h(
          "span",
          { class: "prr-saved-tools" },
          h("button", { class: "prr-saved-tool", type: "button", title: "Edit", "aria-label": `Edit ${search.name}`, onclick: () => startEdit({ index, name: search.name, q: search.q }) }, "✎"),
          h("button", { class: "prr-saved-tool", type: "button", title: "Delete", "aria-label": `Delete ${search.name}`, onclick: () => deleteSavedSearch(repo, list, index) }, "×"),
        ),
      );
    // "Update" saves the applied query; a new search starts from the box, which may hold text not yet submitted.
    const update = () => {
      setSavedFrom(repo, current);
      storeSavedSearches(repo, list.map((search, i) => (i === from ? { ...search, q: current } : search)));
    };
    const saveNew = () => startEdit({ index: null, name: "", q: normalizeQuery(input.value) });
    // Keeps the remembered saved search, so toggling drafts on one offers to update it.
    const draftOn = isDraftOn(current);
    const draftQ = toggleDraftQuery(current);
    const draftChip = drafts
      ? h(
          "span",
          { class: `prr-saved-chip prr-list-chip${draftOn ? " prr-on" : ""}`, title: draftOn ? "Showing drafts only; click to show all" : "Show drafts only" },
          h("a", { href: hrefFor(draftQ), role: "button", "aria-pressed": String(draftOn), onclick: (event) => open(event, draftQ, active >= 0 ? list[active].q : fromQuery ?? "") }, "◐ Is draft"),
        )
      : null;
    const box = h(
      "div",
      { id: "prr-saved", "data-signature": signature },
      draftChip,
      draftChip && (chips.length || saving) ? h("span", { class: "prr-saved-sep" }) : null,
      ...chips.map(listChip),
      chips.length && saving ? h("span", { class: "prr-saved-sep" }) : null,
      ...list.map(chip),
      from >= 0 ? h("button", { class: "prr-btn prr-saved-action", type: "button", title: current, onclick: update }, `↻ Update “${list[from].name}”`) : null,
      saving && active < 0 && !builtInActive
        ? h("button", { class: "prr-btn prr-saved-action", type: "button", onclick: saveNew }, from >= 0 ? "☆ Save as new" : "☆ Save current")
        : null,
      edit ? savedSearchEditor(repo, list) : null,
    );
    existing?.remove();
    host.after(box);
    if (edit) box.querySelector(".prr-saved-input")?.focus();
  };

  const decorateElsewhere = () => {
    if (state.pr) {
      document.getElementById("prr-pending")?.remove();
      return;
    }
    placePendingList();
    placeSavedSearches();
    decoratePrLinks();
    if (config.features.tickets && config.features.ticketsElsewhere) {
      decorateBranches();
      decorateCommits();
    }
  };

  const scan = () => {
    const pr = prContext();
    if (!pr) {
      document.getElementById("prr-panel")?.remove();
      state.pr = null;
      decorateElsewhere();
      return;
    }
    if (pr.key !== state.pr?.key) {
      resetState(pr);
      loadData(pr);
      touchPr(digest(pr.key));
      noteRecentPr(pr);
    }
    redirectWithWhitespaceHidden();
    resolveDomPaths();
    fileEntries().forEach(processFile);
    processNoise();
    applyChangedFilter();
    renderPanel();
    decorateReviewers();
    placePrMarks();
    pendingReviewCount();
    savePendingReview();
    markUncovered();
    if (state.files && config.features.coverage && config.features.coverageAuto && FILES_PATH.test(location.pathname) && !coverageRequested.has(state.pr.key)) {
      requestCoverage(state.pr);
    }
  };

  GM_addStyle(`
    #prr-panel { position: fixed; right: 16px; bottom: 16px; z-index: 90; width: 320px; max-height: 70vh; overflow: auto;
      font-size: 12px; line-height: 1.5; background: var(--overlay-bgColor, var(--bgColor-default, #fff)); color: var(--fgColor-default, #1f2328);
      border: 1px solid var(--borderColor-default, #d0d7de); border-radius: 12px; overscroll-behavior: contain;
      box-shadow: var(--shadow-floating-large, 0 8px 24px rgba(140,149,159,.2)), 0 1px 3px rgba(31,35,40,.12);
      scrollbar-width: thin; }
    #prr-panel.prr-closed { width: auto; overflow: hidden; }
    .prr-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 8px 8px 8px 14px;
      position: sticky; top: 0; z-index: 1; background: inherit; border-bottom: 1px solid var(--borderColor-muted, #d8dee4); }
    .prr-bar strong { font-size: 13px; font-weight: 600; }
    .prr-tools { display: flex; align-items: center; gap: 2px; }
    .prr-closed .prr-bar { border-bottom: 0; padding: 6px 6px 6px 14px; }
    .prr-nav { display: flex; gap: 2px; margin: 8px 10px; padding: 2px; border-radius: 8px; background: var(--bgColor-muted, #f6f8fa); }
    .prr-tab { flex: 1; padding: 3px 4px; border-radius: 6px; text-align: center; white-space: nowrap;
      color: var(--fgColor-muted, #656d76); text-decoration: none; transition: background-color .12s, color .12s; }
    .prr-tab:hover { color: var(--fgColor-default, #1f2328); text-decoration: none; }
    .prr-current { color: var(--fgColor-default, #1f2328); font-weight: 600; background: var(--bgColor-default, #fff);
      box-shadow: 0 0 0 1px var(--borderColor-muted, #d8dee4), 0 1px 2px rgba(31,35,40,.08); }
    .prr-section { padding: 10px 14px; border-top: 1px solid var(--borderColor-muted, #d8dee4); }
    .prr-title { font-weight: 600; margin-bottom: 6px; color: var(--fgColor-muted, #656d76); }
    .prr-row { display: flex; justify-content: space-between; gap: 8px; align-items: center; padding: 1px 0;
      font-variant-numeric: tabular-nums; }
    .prr-block { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 1px 0; }
    .prr-muted { color: var(--fgColor-muted, #656d76); }
    .prr-add { color: var(--fgColor-success, #1a7f37); }
    .prr-del { color: var(--fgColor-danger, #cf222e); }
    .prr-btn { font: inherit; font-size: 12px; line-height: 20px; padding: 0 8px; margin-left: 4px; cursor: pointer; border-radius: 6px;
      border: 1px solid var(--borderColor-default, #d0d7de); background: var(--bgColor-muted, #f6f8fa); color: inherit;
      transition: background-color .12s, border-color .12s; }
    .prr-btn:hover { background: var(--control-bgColor-hover, #eaeef2); }
    .prr-btn:focus-visible, .prr-tab:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: 1px; }
    .prr-tools .prr-btn { margin: 0; min-width: 24px; padding: 0 6px; border-color: transparent; background: transparent; color: var(--fgColor-muted, #656d76); }
    .prr-tools .prr-btn:hover { background: var(--control-bgColor-hover, #eaeef2); color: var(--fgColor-default, #1f2328); }
    .prr-tools .prr-review { margin-right: 4px; font-weight: 500; border-color: var(--borderColor-default, #d0d7de); color: var(--fgColor-default, #1f2328); }
    .prr-section .prr-btn:first-of-type { margin-left: 0; }
    .prr-inline-title { margin-bottom: 0; }
    .prr-seg { display: flex; }
    .prr-seg .prr-btn { margin-left: 0; border-radius: 0; }
    .prr-seg .prr-btn + .prr-btn { margin-left: -1px; }
    .prr-seg .prr-btn:first-child { border-radius: 6px 0 0 6px; }
    .prr-seg .prr-btn:last-child { border-radius: 0 6px 6px 0; }
    .prr-tickets { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 10px 8px; }
    .prr-chip { display: inline-block; margin: 0; padding: 0 8px; border-radius: 999px; font-weight: 500; text-decoration: none;
      background: var(--bgColor-accent-muted, #ddf4ff); color: var(--fgColor-accent, #0969da); }
    a.prr-chip:hover { text-decoration: underline; }
    span.prr-chip { background: var(--bgColor-muted, #f6f8fa); color: var(--fgColor-muted, #656d76); }
    .prr-badge { display: inline-flex; align-items: center; align-self: center; vertical-align: middle; font-size: 11px; line-height: 16px;
      padding: 1px 6px; margin-right: 6px; border-radius: 999px; white-space: nowrap; }
    .prr-inline-progress { display: inline-flex; align-items: center; align-self: center; vertical-align: middle; margin-left: 8px; font-size: 12px;
      white-space: nowrap; color: var(--fgColor-muted, #656d76); font-variant-numeric: tabular-nums; }
    .prr-inline-leftovers, .prr-inline-deps, .prr-inline-coverage { margin: 0 8px 0 0; font-family: inherit; cursor: pointer; }
    .prr-inline-leftovers, .prr-inline-coverage { border: 0; }
    .prr-inline-deps { color: var(--fgColor-muted, #656d76); background: transparent; }
    .prr-inline-leftovers:hover, .prr-inline-deps:hover, .prr-inline-coverage:hover { text-decoration: underline; }
    .prr-meta { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-left: 6px; vertical-align: middle;
      font-size: 11px; font-weight: 400; line-height: 16px; }
    .prr-meta .prr-badge { margin-right: 0; text-decoration: none; }
    .prr-meta .prr-chip { padding: 0 6px; }
    #prr-pending { position: fixed; right: 16px; bottom: 16px; z-index: 90; width: 320px; max-height: 60vh; overflow: auto; font-size: 12px;
      line-height: 1.5; background: var(--overlay-bgColor, var(--bgColor-default, #fff)); color: var(--fgColor-default, #1f2328);
      border: 1px solid var(--borderColor-default, #d0d7de); border-radius: 12px; box-shadow: var(--shadow-floating-large, 0 8px 24px rgba(140,149,159,.2)); }
    #prr-pending.prr-closed { width: auto; }
    #prr-pending .prr-pending-toggle { margin: 6px; border-color: transparent; background: transparent; font-weight: 500; }
    .prr-pending-list { border-top: 1px solid var(--borderColor-muted, #d8dee4); padding: 4px 0; }
    .prr-pending-row { display: block; padding: 4px 14px; color: inherit; text-decoration: none; }
    .prr-pending-row:hover { background: var(--control-bgColor-hover, #eaeef2); text-decoration: none; }
    .prr-pending-note { padding: 6px 14px 4px; font-size: 11px; }
    .prr-done { background: var(--bgColor-success-muted, #dafbe1); color: var(--fgColor-success, #1a7f37); }
    a.prr-new { background: var(--bgColor-accent-muted, #ddf4ff); color: var(--fgColor-accent, #0969da); }
    a.prr-new:hover { text-decoration: underline; }
    .prr-warn { background: var(--bgColor-attention-muted, #fff8c5); color: var(--fgColor-attention, #9a6700); }
    .prr-bad { background: var(--bgColor-danger-muted, #ffebe9); color: var(--fgColor-danger, #d1242f); }
    .prr-coverage-note { padding: 2px 6px; border-radius: 6px; }
    /* GitHub paints added lines on the cells and sometimes on their children, so the tint overrides both. */
    .prr-uncovered-start, .prr-uncovered-fill, .prr-uncovered-start > *, .prr-uncovered-fill > * {
      background-color: var(--bgColor-danger-muted, #ffebe9) !important; }
    .prr-uncovered-start { color: var(--fgColor-danger, #d1242f) !important; font-weight: 600; box-shadow: inset 4px 0 0 var(--fgColor-danger, #d1242f); }
    .prr-tree-dim > div { opacity: .55; }
    .prr-on { font-weight: 600; background: var(--bgColor-accent-muted, #ddf4ff); }
    .prr-badge.prr-muted { border: 1px solid var(--borderColor-default, #d0d7de); }
    /* Overlaid just left of GitHub's gear, which lives inside the heading's own button, so nothing in the heading moves. */
    h4:has(> .prr-rev-explain), .discussion-sidebar-heading:has(> .prr-rev-explain) { position: relative; }
    .prr-rev-explain { position: absolute; right: 26px; top: 50%; transform: translateY(-50%); z-index: 1;
      display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box;
      width: 18px; height: 18px; padding: 0; border-radius: 50%; font-family: inherit; font-size: 11px; font-weight: 600; line-height: 1;
      border: 1px solid var(--borderColor-default, #d0d7de); background: var(--bgColor-default, #fff); color: var(--fgColor-muted, #656d76); cursor: pointer; }
    .prr-rev-explain:hover { color: var(--fgColor-accent, #0969da); border-color: currentColor; }
    #prr-modal[data-modal="reviews"] .prr-modal-card { width: min(580px, calc(100vw - 32px)); }
    #prr-modal[data-modal="reviews"] .prr-section { padding: 12px 16px; }
    .prr-explain-lede { margin: 0 0 10px; font-size: 16px; font-weight: 600; line-height: 1.3; }
    .prr-explain-done { margin: 0; color: var(--fgColor-success, #1a7f37); }
    .prr-path { border: 1px solid var(--borderColor-default, #d0d7de); border-radius: 6px; overflow: hidden; }
    .prr-path-row { display: flex; align-items: center; gap: 10px; padding: 8px 12px; }
    .prr-path-row + .prr-path-row { border-top: 1px solid var(--borderColor-muted, #d8dee4); }
    .prr-path-avatars { display: inline-flex; flex: none; }
    .prr-path-avatars > * + * { margin-left: -6px; box-shadow: 0 0 0 2px var(--bgColor-default, #fff); }
    .prr-path-body { display: flex; flex-direction: column; min-width: 0; flex: 1; }
    .prr-path-who { display: flex; align-items: center; gap: 6px; font-weight: 600; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .prr-path-how { font-size: 12px; color: var(--fgColor-muted, #656d76); }
    .prr-explain-count { flex: none; font-size: 12px; color: var(--fgColor-muted, #656d76); font-variant-numeric: tabular-nums; }
    .prr-explain-note { margin: 8px 0 0; font-size: 12px; color: var(--fgColor-muted, #656d76); }
    .prr-unblock { display: flex; align-items: center; justify-content: center; gap: 8px; margin-top: 10px; padding: 8px 12px; border: 1px solid var(--borderColor-success-muted, #4ac26b66); border-radius: 6px; background: var(--bgColor-success-muted, #dafbe1); font-size: 13px; line-height: 20px; }
    .prr-unblock-icon { flex: none; color: var(--fgColor-success, #1a7f37); }
    .prr-av { flex: none; border-radius: 50%; vertical-align: middle; background: var(--bgColor-muted, #f6f8fa); }
    .prr-av-team { display: inline-flex; align-items: center; justify-content: center; border-radius: 4px; color: var(--fgColor-muted, #656d76);
      box-shadow: inset 0 0 0 1px var(--borderColor-default, #d0d7de); }
    .prr-explain-heading { display: flex; align-items: baseline; gap: 8px; margin-bottom: 2px; font-weight: 600; }
    .prr-explain-heading .prr-muted { font-weight: 400; font-size: 12px; }
    .prr-explain-rest > summary { cursor: pointer; list-style: none; margin-bottom: 0; }
    .prr-explain-rest > summary::-webkit-details-marker { display: none; }
    .prr-explain-rest > summary::before { content: ""; width: 0; height: 0; margin: 0 2px 1px 0; align-self: center;
      border-style: solid; border-width: 4px 0 4px 6px; border-color: transparent transparent transparent currentColor; transition: transform .1s; }
    .prr-explain-rest[open] > summary::before { transform: rotate(90deg); }
    .prr-explain-rest[open] > summary { margin-bottom: 2px; }
    .prr-explain-loading { display: flex; align-items: center; gap: 8px; margin: 0 0 12px; color: var(--fgColor-muted, #59636e); }
    .prr-spinner { width: 16px; height: 16px; flex: none; animation: prr-spin 0.9s linear infinite; }
    .prr-spinner-track { stroke: var(--borderColor-muted, #d1d9e0b3); }
    .prr-spinner-arc { stroke: var(--fgColor-accent, #0969da); stroke-linecap: round; }
    .prr-skel { display: block; height: 10px; border-radius: 5px; background: var(--bgColor-neutral-muted, #818b981f); animation: prr-skel 1.4s ease-in-out infinite; }
    .prr-skel-sm { height: 8px; margin-top: 6px; animation-delay: 0.2s; }
    .prr-skel-av { width: 20px; height: 20px; border-radius: 50%; flex: none; }
    .prr-skel-box .prr-path-row + .prr-path-row .prr-skel { animation-delay: 0.35s; }
    @keyframes prr-spin { to { transform: rotate(360deg); } }
    @keyframes prr-skel { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }
    @media (prefers-reduced-motion: reduce) {
      .prr-explain-rest > summary::before { transition: none; }
      .prr-spinner { animation-duration: 2.4s; }
      .prr-skel { animation: none; }
    }
    .prr-explain-group > summary { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0; cursor: pointer; list-style: none; }
    .prr-explain-group > summary::-webkit-details-marker { display: none; }
    .prr-explain-group + .prr-explain-group, .prr-explain-rest .prr-explain-group { border-top: 1px solid var(--borderColor-muted, #d8dee4); }
    .prr-explain-group > summary:hover .prr-explain-count { color: var(--fgColor-accent, #0969da); }
    .prr-explain-group[open] > summary .prr-explain-count { color: var(--fgColor-default, #1f2328); }
    .prr-explain-owners { display: flex; flex-wrap: wrap; align-items: center; row-gap: 2px; min-width: 0; }
    .prr-explain-meta { display: inline-flex; align-items: center; gap: 8px; flex: none; }
    .prr-owner { display: inline-flex; align-items: center; gap: 5px; }
    .prr-owner-key { color: var(--fgColor-accent, #0969da); }
    .prr-owner-mine { font-weight: 600; }
    .prr-or { padding: 0 5px; color: var(--fgColor-muted, #656d76); font-size: 12px; }
    .prr-explain-files { margin: 0 0 8px 21px; font-size: 12px; }
    .prr-label { display: inline-block; padding: 0 7px; border: 1px solid var(--borderColor-default, #d0d7de); border-radius: 2em;
      font-size: 12px; font-weight: 500; line-height: 18px; white-space: nowrap; color: var(--fgColor-muted, #656d76); }
    .prr-label-warn { border-color: var(--borderColor-attention-emphasis, #bf8700); color: var(--fgColor-attention, #9a6700); }
    .prr-label-bad { border-color: var(--borderColor-danger-emphasis, #cf222e); color: var(--fgColor-danger, #d1242f); }
    .prr-label-done { border-color: var(--borderColor-success-emphasis, #1a7f37); color: var(--fgColor-success, #1a7f37); }
    .prr-label-accent { border-color: var(--borderColor-accent-emphasis, #0969da); color: var(--fgColor-accent, #0969da); font-weight: 500; }
    .prr-explain-source { font-size: 12px; color: var(--fgColor-muted, #656d76); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .prr-rev-missing { margin-top: 6px; padding-top: 6px; border-top: 1px dashed var(--borderColor-muted, #d8dee4); font-size: 12px; }
    .prr-rev-missing-title { font-weight: 600; color: var(--fgColor-danger, #d1242f); margin-bottom: 2px; }
    .prr-rev-missing-row { display: flex; justify-content: space-between; gap: 8px; color: inherit; text-decoration: none; padding: 2px 0; }
    .prr-rev-missing-row:hover .prr-owner-name { text-decoration: underline; }
    .prr-review-line { padding: 0; border: 0; background: none; cursor: pointer; font: inherit; }
    .prr-review-line:hover .prr-badge { text-decoration: underline; }
    .prr-owner-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .prr-tree-hide { display: none !important; }
    .prr-tree-dot { flex: none; align-self: center; width: 7px; height: 7px; margin: 0 8px 0 6px; border-radius: 50%; }
    .prr-tree-dot-notmine { background: var(--fgColor-attention, #9a6700); }
    .prr-tree-dot-changed { background: var(--fgColor-accent, #0969da); }
    .prr-tree-dot-uncovered { background: var(--fgColor-danger, #d1242f); }
    .prr-body-hidden, .prr-filter-hide { display: none !important; }
    #prr-toast { position: fixed; left: 50%; bottom: 24px; z-index: 100; transform: translateX(-50%); padding: 6px 14px;
      font-size: 12px; border-radius: 8px; background: var(--bgColor-emphasis, #24292f); color: var(--fgColor-onEmphasis, #fff);
      box-shadow: 0 4px 12px rgba(31,35,40,.25); pointer-events: none; }
    #prr-saved { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; line-height: 20px; }
    .prr-saved-chip { display: inline-flex; align-items: center; padding: 0 10px; border-radius: 999px; cursor: grab;
      border: 1px solid var(--borderColor-default, #d0d7de); transition: padding-right .12s; }
    .prr-saved-chip:hover, .prr-saved-chip:focus-within { padding-right: 4px; }
    .prr-saved-chip a { color: var(--fgColor-default, #1f2328); text-decoration: none; }
    .prr-saved-chip a:hover { text-decoration: underline; }
    .prr-saved-chip.prr-on, .prr-saved-chip.prr-dirty { border-color: var(--borderColor-accent-emphasis, #0969da); }
    .prr-saved-chip.prr-on a, .prr-saved-chip.prr-dirty a { color: var(--fgColor-accent, #0969da); }
    .prr-saved-chip.prr-dirty { border-style: dashed; }
    .prr-saved-dot { margin-left: 4px; font-size: 10px; color: var(--fgColor-attention, #9a6700); }
    .prr-saved-tools { display: inline-flex; max-width: 0; margin-left: 0; overflow: hidden; opacity: 0;
      transition: max-width .12s, margin-left .12s, opacity .12s; }
    .prr-saved-chip:hover .prr-saved-tools, .prr-saved-chip:focus-within .prr-saved-tools { max-width: 48px; margin-left: 4px; opacity: 1; }
    .prr-saved-tool { padding: 0 3px; font: inherit; line-height: 18px; cursor: pointer; border: 0; border-radius: 999px;
      background: transparent; color: var(--fgColor-muted, #656d76); }
    .prr-saved-tool:hover { color: var(--fgColor-default, #1f2328); background: var(--control-bgColor-hover, #eaeef2); }
    .prr-list-chip { cursor: default; background: var(--bgColor-muted, #f6f8fa); }
    .prr-list-chip:hover, .prr-list-chip:focus-within { padding-right: 10px; }
    .prr-list-count { margin-left: 5px; color: var(--fgColor-muted, #656d76); font-variant-numeric: tabular-nums; }
    .prr-exact-refs { color: var(--fgColor-muted, #656d76); opacity: 0.6; }
    .prr-saved-sep { width: 1px; height: 16px; margin: 0 2px; background: var(--borderColor-default, #d0d7de); }
    .prr-marks { display: inline-flex; align-items: center; gap: 6px; margin-left: 8px; vertical-align: middle; }
    .prr-marks .prr-mark-btn { margin: 0; line-height: 22px; }
    .prr-marks-compact { gap: 4px; }
    .prr-marks-compact .prr-mark-btn { padding: 0 6px; line-height: 20px; }
    .prr-mark-btn.prr-on { border-color: var(--borderColor-accent-emphasis, #0969da); color: var(--fgColor-accent, #0969da); }
    .prr-mark { padding: 0 2px; font: inherit; font-size: 13px; line-height: 16px; cursor: pointer; border: 0; border-radius: 4px; background: transparent;
      color: var(--fgColor-muted, #656d76); opacity: 0; filter: grayscale(1); transition: opacity .12s; }
    .prr-mark.prr-on { opacity: 1; filter: none; color: var(--fgColor-attention, #9a6700); }
    li:hover .prr-mark, .js-issue-row:hover .prr-mark, .prr-mark:focus-visible { opacity: 1; }
    .prr-mark:hover { background: var(--control-bgColor-hover, #eaeef2); }
    #prr-saved .prr-saved-action { margin: 0; border-radius: 999px; border-style: dashed; color: var(--fgColor-muted, #656d76); background: transparent; }
    #prr-saved .prr-saved-action:hover { color: var(--fgColor-default, #1f2328); }
    .prr-saved-pop { position: absolute; top: calc(100% + 4px); left: 0; z-index: 30; display: flex; flex-direction: column; gap: 8px;
      width: min(420px, 100%); padding: 12px; border-radius: 8px; background: var(--overlay-bgColor, var(--bgColor-default, #fff));
      border: 1px solid var(--borderColor-default, #d0d7de); box-shadow: var(--shadow-floating-large, 0 8px 24px rgba(140,149,159,.2)); }
    .prr-saved-pop label { display: flex; flex-direction: column; gap: 2px; font-size: 11px; font-weight: 600; color: var(--fgColor-muted, #656d76); }
    .prr-saved-input { font: inherit; font-size: 13px; font-weight: 400; padding: 4px 8px; border-radius: 6px; color: var(--fgColor-default, #1f2328);
      background: var(--bgColor-default, #fff); border: 1px solid var(--borderColor-default, #d0d7de); }
    .prr-danger { color: var(--fgColor-danger, #cf222e); }
    .prr-btn.prr-primary { color: var(--button-primary-fgColor-rest, #fff); background: var(--button-primary-bgColor-rest, #1f883d);
      border-color: var(--button-primary-borderColor-rest, rgba(31,35,40,.15)); }
    #prr-toast.prr-toast-action { display: flex; align-items: center; gap: 12px; pointer-events: auto; }
    #prr-toast button { padding: 0; font: inherit; font-weight: 600; cursor: pointer; border: 0; background: none; color: inherit; text-decoration: underline; }
    #prr-modal { position: fixed; inset: 0; z-index: 110; display: flex; align-items: center; justify-content: center;
      background: rgba(31,35,40,.45); }
    .prr-modal-card { width: min(420px, calc(100vw - 32px)); max-height: 90vh; overflow: auto; font-size: 13px; line-height: 1.5; outline: none;
      background: var(--overlay-bgColor, var(--bgColor-default, #fff)); color: var(--fgColor-default, #1f2328);
      border: 1px solid var(--borderColor-default, #d0d7de); border-radius: 12px;
      box-shadow: var(--shadow-floating-large, 0 8px 24px rgba(140,149,159,.2)), 0 1px 3px rgba(31,35,40,.12); }
    .prr-modal-card .prr-bar { border-bottom: 0; }
    .prr-modal-card .prr-section { padding: 10px 14px 12px; }
    .prr-modal-card .prr-row { gap: 16px; }
    .prr-modal-footnote { flex: 1; font-size: 11px; }
    .prr-modal-card .prr-row .prr-btn { flex: none; margin: 0; white-space: nowrap; }
    .prr-setting { display: flex; align-items: center; gap: 12px; margin: 0 -8px; padding: 6px 8px; border-radius: 8px; cursor: pointer; font-weight: 400; }
    .prr-setting:hover { background: var(--bgColor-muted, #f6f8fa); }
    .prr-setting-text { flex: 1; min-width: 0; }
    .prr-setting-note { display: block; font-size: 11px; }
    .prr-setting-hint { flex: none; font-size: 11px; }
    .prr-switch { appearance: none; -webkit-appearance: none; flex: none; position: relative; width: 28px; height: 16px; margin: 0; cursor: pointer;
      border-radius: 999px; background: var(--bgColor-neutral-muted, #afb8c1); transition: background-color .12s; }
    .prr-switch::after { content: ""; position: absolute; top: 2px; left: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff;
      box-shadow: 0 1px 2px rgba(31,35,40,.3); transition: transform .12s; }
    .prr-switch:checked { background: var(--bgColor-accent-emphasis, #0969da); }
    .prr-switch:checked::after { transform: translateX(12px); }
    .prr-switch:focus-visible { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: 2px; }
    .prr-help-row { display: flex; align-items: baseline; gap: 12px; padding: 4px 0; }
    .prr-help-keys { flex: 0 0 150px; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
    .prr-modal-card kbd { padding: 1px 6px; font: 11px/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; border-radius: 6px;
      border: 1px solid var(--borderColor-default, #d0d7de); border-bottom-width: 2px; background: var(--bgColor-muted, #f6f8fa); }
    body.prr-hide-noise .prr-noise { display: none !important; }
    .prr-flash { outline: 3px solid var(--borderColor-accent-emphasis, #0969da); outline-offset: 2px; }
    .prr-meter { height: 6px; margin: 6px 0 4px; border-radius: 999px; overflow: hidden; background: var(--bgColor-neutral-muted, #afb8c133); }
    .prr-meter-fill { height: 100%; border-radius: inherit; background: var(--bgColor-success-emphasis, #1f883d); transition: width .2s; }
    .prr-bulk { display: flex; flex-wrap: wrap; gap: 4px; }
    .prr-bulk .prr-btn { margin-left: 0; }
    .prr-btn:disabled { opacity: .6; cursor: progress; }
    #prr-modal[data-modal="palette"] { align-items: flex-start; padding-top: 12vh; }
    #prr-modal[data-modal="palette"] .prr-modal-card { width: min(640px, calc(100vw - 32px)); }
    .prr-palette-input { width: 100%; box-sizing: border-box; padding: 6px 10px; font: inherit; border-radius: 6px; color: inherit;
      border: 1px solid var(--borderColor-default, #d0d7de); background: var(--bgColor-default, #fff); }
    .prr-palette-input:focus { outline: 2px solid var(--focus-outlineColor, #0969da); outline-offset: -1px; }
    .prr-palette-list { list-style: none; margin: 8px -8px 0; padding: 0; max-height: 50vh; overflow: auto; }
    .prr-palette-item { display: flex; align-items: center; gap: 12px; padding: 4px 8px; border-radius: 6px; cursor: pointer; }
    .prr-palette-item[aria-selected="true"] { background: var(--bgColor-accent-muted, #ddf4ff); }
    .prr-palette-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .prr-palette-meta { flex: none; display: flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; }
    .prr-palette-meta .prr-tree-dot, .prr-palette-meta .prr-badge { margin: 0; }
    .prr-palette-empty { padding: 4px 8px; }
    .prr-dep-file { margin-top: 4px; font-size: 11px; }
    .prr-dep-name, .prr-dep-version { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .prr-dep-version { flex: 0 1 auto; max-width: 55%; }
    .prr-look { display: flex; align-items: center; gap: 6px; flex: none; }
    .prr-look .prr-btn { margin: 0; }
  `);

  GM_registerMenuCommand("Edit config (JSON)", () => {
    const edited = prompt("Config JSON (snippets, ticketRules, ticketIgnorePrefixes, adoBase, generatedPatterns, myOwners, minePatterns, leftoverPatterns, features):", JSON.stringify(config));
    if (edited === null) return;
    try {
      const leftoverPatterns = JSON.stringify(config.leftoverPatterns);
      config = { ...DEFAULTS, ...JSON.parse(edited) };
      config.features = { ...DEFAULTS.features, ...config.features };
      saveConfig();
      state.version += 1;
      scan();
      renderPanel(true);
      // Leftovers are found while parsing the diff, so new patterns need a re-fetch.
      if (state.pr && JSON.stringify(config.leftoverPatterns) !== leftoverPatterns) loadData(state.pr);
      else if (state.pr) refreshCoverage(state.pr);
    } catch (err) {
      alert(`Invalid JSON: ${err.message}`);
    }
  });
  GM_registerMenuCommand("Reset config", () => {
    const leftoverPatterns = JSON.stringify(config.leftoverPatterns);
    store.set("config", {});
    config = loadConfig();
    state.version += 1;
    scan();
    renderPanel(true);
    if (state.pr && JSON.stringify(config.leftoverPatterns) !== leftoverPatterns) loadData(state.pr);
  });

  document.addEventListener("input", expandSnippet, true);
  document.addEventListener("keydown", (event) => {
    if (config.features.nav && state.pr && event.altKey && !event.ctrlKey && !event.metaKey) {
      const tab = NAV_TABS[Number(event.code.replace("Digit", "")) - 1];
      if (tab) {
        event.preventDefault();
        activateTab(tab);
        return;
      }
    }
    const altOnly = event.altKey && !event.ctrlKey && !event.metaKey;
    if (altOnly && state.pr && event.code === "Slash") {
      event.preventDefault();
      toggleHelp();
      return;
    }
    if (altOnly && state.pr && config.features.reviewButton && event.code === "KeyR") {
      event.preventDefault();
      openReview();
      return;
    }
    if (altOnly && state.pr && event.code === "Comma") {
      event.preventDefault();
      toggleSettings();
      return;
    }
    if (altOnly && config.features.myPrs && event.code === "KeyM") {
      event.preventDefault();
      goTo(myPrsHref());
      return;
    }
    if (altOnly && state.pr && config.features.filePalette && event.code === "KeyP") {
      event.preventDefault();
      togglePalette();
      return;
    }
    if (altOnly && state.pr && FILES_PATH.test(location.pathname)) {
      if (config.features.nextUnviewed && event.code === "KeyN") {
        event.preventDefault();
        stepUnviewed(event.shiftKey ? -1 : 1);
        return;
      }
      if (config.features.toggleViewed && event.code === "KeyV") {
        event.preventDefault();
        if (event.shiftKey) markViewedAndNext();
        else toggleCurrentViewed();
        return;
      }
      if (config.features.copyPermalink && event.code === "KeyC") {
        event.preventDefault();
        copyQuote();
        return;
      }
      if (config.features.suggestFromSelection && event.code === "KeyG") {
        event.preventDefault();
        suggestFromSelection();
        return;
      }
      if (config.features.leftovers && event.code === "KeyL") {
        event.preventDefault();
        stepLeftover(event.shiftKey ? -1 : 1);
        return;
      }
      if (config.features.coverage && event.code === "KeyU") {
        event.preventDefault();
        stepUncovered(event.shiftKey ? -1 : 1);
        return;
      }
    }
    if (!config.features.threads || !altOnly) return;
    if (event.code === "KeyJ") stepThread(1);
    else if (event.code === "KeyK") stepThread(-1);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.pr && Date.now() - state.loadedAt > 60_000) loadData(state.pr);
  });
  addEventListener("click", guardLeavingClick, true);
  addEventListener("submit", allowLeaving, true);
  addEventListener("beforeunload", guardUnload);
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "F5" || ((event.ctrlKey || event.metaKey) && event.code === "KeyR")) allowLeaving();
    },
    true,
  );

  let filterItemQueued = false;
  const scheduleFilterItem = () => {
    if (filterItemQueued) return;
    filterItemQueued = true;
    requestAnimationFrame(() => {
      filterItemQueued = false;
      injectFilterItem();
      // Not left to the debounced scan: React drops the row when it re-renders, and putting it back before the next paint avoids a visible jump.
      if (!state.pr) placeSavedSearches();
    });
  };

  new MutationObserver(debounce(scan, 300)).observe(document.body, { childList: true, subtree: true });
  // React re-renders the PR header while it loads, dropping the marks; the debounced scan would leave them gone for a visible moment, so put them back before paint.
  const touches = (nodes, selector) => [...nodes].some((node) => node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector)));
  new MutationObserver((records) => {
    if (state.pr && records.some((r) => touches(r.removedNodes, ".prr-marks") || touches(r.addedNodes, PR_STATE_LABEL))) placePrMarks();
  }).observe(document.body, { childList: true, subtree: true });
  new MutationObserver(scheduleFilterItem).observe(document.body, { childList: true, subtree: true });
  scan();
  resumeJumps();
})();

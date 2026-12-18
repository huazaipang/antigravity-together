/**
 * Self-contained browser-serializable theme injector & restorer.
 * IMPORTANT: Do not reference outer-scope variables inside installMetroTheme,
 * because it is serialized via Function.prototype.toString() into the host CDP runtime.
 * @param {{ owner: string, ownerPid?: number | null, forceTakeover?: boolean, payloadVersion?: number, css: string, backdropDataUri: string, backdropOpacity: number, canvasBg?: string, chatMode: string, mode: string }} config
 */
export function installMetroTheme(config) {
  const KEY = "__agyMetroTheme";
  if (window[KEY]) {
    if (window[KEY].owner !== config.owner) {
      if (config.forceTakeover) {
        window[KEY].destroy();
      } else {
        throw new Error("皮肤由另一个运行实例管理");
      }
    } else {
      const sameVersion = !config.payloadVersion || window[KEY].payloadVersion === config.payloadVersion;
      if (sameVersion && window[KEY].status().applied) {
        window[KEY].update(config);
        return window[KEY].status();
      }
      window[KEY].destroy();
    }
  }

  const root = document.querySelector("#root") || document.querySelector("#app");
  if (!root) {
    return { applied: false, reason: "unsupported-root" };
  }

  const saved = [];
  const savedKeys = new WeakMap();
  const seen = new WeakSet();
  const protectSelector =
    ".monaco-editor,.cm-editor,.xterm,.integrated-terminal,.view-lines,.shiki,pre,canvas,video";

  const layer = document.createElement("div");
  layer.id = "agy-metro-backdrop";
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    position: "fixed",
    inset: "0",
    zIndex: "0",
    pointerEvents: "none",
    willChange: "transform",
    transform: "translateZ(0)",
    contain: "strict"
  });

  const patternLayer = document.createElement("div");
  patternLayer.id = "agy-metro-backdrop-pattern";
  patternLayer.setAttribute("aria-hidden", "true");
  Object.assign(patternLayer.style, {
    position: "absolute",
    inset: "0",
    pointerEvents: "none",
    backgroundRepeat: "repeat",
    backgroundPosition: "top left",
    backgroundSize: "auto",
    contain: "strict"
  });
  layer.append(patternLayer);

  const style = document.createElement("style");
  style.id = "agy-metro-style";

  function rememberSaved(el, key, originalValue, priority = "") {
    if (!el) return;
    let keys = savedKeys.get(el);
    if (!keys) {
      keys = new Set();
      savedKeys.set(el, keys);
    }
    if (keys.has(key)) return;
    keys.add(key);
    saved.push([el, key, originalValue, priority]);
  }

  function mark(el, attribute, value = "") {
    if (!el) return;
    if (!el.hasAttribute(attribute)) {
      rememberSaved(el, attribute, null);
      el.setAttribute(attribute, value);
    } else if (el.getAttribute(attribute) !== value) {
      rememberSaved(el, attribute, el.getAttribute(attribute));
      el.setAttribute(attribute, value);
    }
  }

  function unmark(el, attribute) {
    if (!el || !el.hasAttribute(attribute)) return;
    rememberSaved(el, attribute, el.getAttribute(attribute));
    el.removeAttribute(attribute);
  }

  function setVar(el, key, value) {
    if (!el) return;
    if (el.style.getPropertyValue(key) === value) return;
    rememberSaved(
      el,
      "style:" + key,
      el.style.getPropertyValue(key),
      el.style.getPropertyPriority(key)
    );
    el.style.setProperty(key, value);
  }

  function restoreEntry([el, attr, value, priority]) {
    if (!el) return;
    if (attr.startsWith("style:")) {
      const k = attr.slice(6);
      if (value) {
        el.style.setProperty(k, value, priority || "");
      } else {
        el.style.removeProperty(k);
      }
    } else if (value === null) {
      el.removeAttribute(attr);
    } else {
      el.setAttribute(attr, value);
    }
  }

  const nativeBackgrounds = new WeakMap([[root, getComputedStyle(root).backgroundColor]]);
  const nativeColors = new WeakMap();
  function parseRgbLuminance(color) {
    if (!color || color === "transparent") return null;
    const match = color.match(/rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?/i);
    if (!match) return null;
    const alpha = match[4] !== undefined ? Number(match[4]) : 1;
    if (!Number.isFinite(alpha) || alpha <= 0.05) return null;
    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function isCoolGreyLight(color) {
    if (config.mode !== "light" || !color || color === "transparent") return false;
    const match = color.match(/rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?/i);
    if (!match) return false;
    const alpha = match[4] !== undefined ? Number(match[4]) : 1;
    if (!Number.isFinite(alpha) || alpha <= 0.25) return false;
    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    return lum >= 175 && lum <= 245 && spread <= 18 && b >= r - 2;
  }

  function surfaceBackground(el) {
    for (let node = el; node && node !== root; node = node.parentElement) {
      if (node.hasAttribute?.("data-agy-metro-clear")) continue;
      const bg = nativeBackgrounds.get(node) || getComputedStyle(node).backgroundColor;
      if (parseRgbLuminance(bg) !== null) {
        return bg;
      }
    }
    return null;
  }

  mark(root, "data-agy-metro-root", "");
  mark(root, "data-agy-metro-clear", "");

  let active = true;
  let fastTimer = null;
  let fastTimerIsRaf = false;
  let heavyTimer = null;
  let geometrySettleTimer = null;
  let observer = null;
  let resize = null;
  let geometryTarget = null;
  let geometryParentTarget = null;
  let chatPaneEl = null;
  let cachedSidebar = null;
  let lastArea = { scope: root, width: 0, height: 0 };
  const lastGeom = { left: NaN, top: NaN, width: NaN, height: NaN };
  const observedDialogs = new WeakSet();
  const scannedTurns = new WeakSet();
  const dirtyTurns = new Set();
  const dirtyPortalNodes = new Set();
  const pending = {
    geometry: false,
    sidebar: false,
    sidebarFull: false,
    sidebarTrays: false,
    chat: false,
    fullChat: false,
    chrome: false,
    dialogs: false,
    popovers: false,
    topbarPopovers: false,
    protect: false,
    compact: false
  };

  function compactSaved() {
    const kept = [];
    for (let i = saved.length - 1; i >= 0; i--) {
      const entry = saved[i];
      if (!entry[0] || !entry[0].isConnected) {
        restoreEntry(entry);
        seen.delete(entry[0]);
        savedKeys.delete(entry[0]);
      } else {
        kept.push(entry);
      }
    }
    saved.length = 0;
    for (let i = kept.length - 1; i >= 0; i--) {
      saved.push(kept[i]);
    }
  }

  function walkPruned(startNode, shouldSkipSubtree, visitor) {
    if (!startNode || !startNode.children) return;
    const stack = [];
    const firstChildren = startNode.children;
    for (let i = firstChildren.length - 1; i >= 0; i--) {
      stack.push(firstChildren[i]);
    }
    while (stack.length > 0) {
      const node = stack.pop();
      if (!node || shouldSkipSubtree(node)) continue;
      visitor(node);
      const kids = node.children;
      if (kids && kids.length > 0) {
        for (let i = kids.length - 1; i >= 0; i--) {
          stack.push(kids[i]);
        }
      }
    }
  }

  function hasBrowserHole(el) {
    if (!el) return false;
    if (el.getAttribute?.("data-has-browser-hole") === "true") return true;
    const bh = el.getAttribute?.("data-browser-hole");
    if (bh !== null && bh !== undefined && bh !== "false") return true;
    return Boolean(
      el.querySelector?.("[data-has-browser-hole='true'], [data-browser-hole]:not([data-browser-hole='false'])")
    );
  }

  function isBrowserOrEditorSheet(el) {
    if (!el) return false;
    if (hasBrowserHole(el)) return true;
    if (el.querySelector("webview, iframe, [data-wcv-proxy='true']")) return true;
    for (const ed of el.querySelectorAll(".monaco-editor, .cm-editor, .xterm")) {
      if (!ed.closest(".scroll-mt-4, [role='article'], .prose, .markdown-body, [data-agy-metro-turn]")) {
        return true;
      }
    }
    for (const inp of el.querySelectorAll("input")) {
      if (inp.closest(".surface-composer, [data-agy-metro-composer], [role='dialog'], .scroll-mt-4, [role='article']")) continue;
      const r = inp.getBoundingClientRect();
      if (r.width === 0 || r.top <= 160) return true;
    }
    return false;
  }

  function hasChatContent(el) {
    return Boolean(
      el &&
      el.querySelector(".surface-composer, [data-agy-metro-composer], .scroll-mt-4, [role='article'], textarea, [contenteditable='true']")
    );
  }

  function updateGeometry() {
    let region = null;
    const mainBody = document.querySelector("[data-main-content-body]");
    if (mainBody && !hasBrowserHole(mainBody)) {
      region = mainBody;
    } else {
      const sheets = [...document.querySelectorAll(".agy-sheet")];
      const nonBrowserSheets = sheets.filter((s) => !isBrowserOrEditorSheet(s));
      const candidates = nonBrowserSheets.length > 0 ? nonBrowserSheets : sheets;
      let pane = candidates.sort((a, b) => {
        const chatDiff = Number(hasChatContent(b)) - Number(hasChatContent(a));
        if (chatDiff !== 0) return chatDiff;
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        if (Math.abs(ra.left - rb.left) > 24) return ra.left - rb.left;
        return rb.width * rb.height - ra.width * ra.height;
      })[0];

      region = pane || root;
      if (region && isBrowserOrEditorSheet(region) && hasChatContent(region)) {
        const anchor = region.querySelector(".surface-composer, [data-agy-metro-composer], .scroll-mt-4, [role='article'], textarea, [contenteditable='true']");
        let cur = anchor;
        while (cur && cur !== region && cur.parentElement && !isBrowserOrEditorSheet(cur.parentElement)) {
          cur = cur.parentElement;
        }
        if (cur && cur !== anchor && !isBrowserOrEditorSheet(cur)) {
          region = cur;
        }
      }
    }

    if (chatPaneEl && chatPaneEl !== region) {
      unmark(chatPaneEl, "data-agy-metro-chat-pane");
    }
    chatPaneEl = region;
    mark(region, "data-agy-metro-chat-pane", "");
    mark(region, "data-agy-metro-clear", "");
    if (region !== root && root.contains(region)) {
      for (let anc = region.parentElement; anc && anc !== root; anc = anc.parentElement) {
        if (!isBrowserOrEditorSheet(anc)) {
          mark(anc, "data-agy-metro-clear", "");
        }
      }
    }

    if (hasBrowserHole(region)) {
      layer.style.display = "none";
      const hr = region.getBoundingClientRect();
      lastArea = { scope: region, width: hr.width, height: hr.height };
      return lastArea;
    }
    layer.style.display = "";

    const r = region.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      if (
        Number.isNaN(lastGeom.width) ||
        Math.abs(r.left - lastGeom.left) >= 1 ||
        Math.abs(r.top - lastGeom.top) >= 1 ||
        Math.abs(r.width - lastGeom.width) >= 1 ||
        Math.abs(r.height - lastGeom.height) >= 1
      ) {
        lastGeom.left = r.left;
        lastGeom.top = r.top;
        lastGeom.width = r.width;
        lastGeom.height = r.height;
        Object.assign(layer.style, {
          inset: "auto",
          left: r.left + "px",
          top: r.top + "px",
          width: r.width + "px",
          height: r.height + "px"
        });
      }
    } else if (lastGeom.width !== 0 || Number.isNaN(lastGeom.width)) {
      lastGeom.left = 0;
      lastGeom.top = 0;
      lastGeom.width = 0;
      lastGeom.height = 0;
      Object.assign(layer.style, {
        inset: "0",
        left: "0",
        top: "0",
        width: "100%",
        height: "100%"
      });
    }
    if (resize) {
      if (geometryTarget !== region) {
        if (geometryTarget && geometryTarget !== root) {
          resize.unobserve(geometryTarget);
        }
        resize.observe(region);
        geometryTarget = region;
      }
      const nextParent = region && region !== root ? region.parentElement : null;
      if (geometryParentTarget !== nextParent) {
        if (geometryParentTarget && geometryParentTarget !== root && geometryParentTarget !== geometryTarget) {
          resize.unobserve(geometryParentTarget);
        }
        if (nextParent && nextParent !== root && nextParent !== region) {
          resize.observe(nextParent);
        }
        geometryParentTarget = nextParent;
      }
    }
    lastArea = { scope: region, width: r.width, height: r.height };
    return lastArea;
  }

  function hasActiveState(el) {
    if (!el) return false;
    const tokens = new Set(
      (typeof el.className === "string" ? el.className : "").split(/\s+/).filter(Boolean)
    );
    return (
      el.getAttribute("data-selected") === "true" ||
      el.getAttribute("aria-selected") === "true" ||
      el.getAttribute("aria-current") === "true" ||
      el.getAttribute("aria-current") === "page" ||
      el.getAttribute("data-active") === "true" ||
      el.getAttribute("data-state") === "active" ||
      tokens.has("bg-sidebar-muted") ||
      tokens.has("bg-sidebar-secondary") ||
      tokens.has("bg-sidebar-accent") ||
      tokens.has("bg-accent")
    );
  }

  function findPrimarySidebar() {
    const candidates = [...document.querySelectorAll(".bg-sidebar, aside")];
    for (const el of candidates) {
      if (el.closest("header, .titlebar, [role='menubar'], .agy-sheet")) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        return el;
      }
      if (r.left <= 30 && r.height >= 240 && r.width >= 140 && r.width <= 480) {
        return el;
      }
    }
    return candidates.find((el) => !el.closest("header, .titlebar, [role='menubar'], .agy-sheet")) || null;
  }

  const utilityRe = /^(automations|customizations|settings|自动化|自定义|设置)(\s*\d*|\s*skills|\s*app)?$/i;
  const settingsRe = /^(settings|设置)(\s*app)?$/i;
  const turnCycle = ["1", "2", "3", "4", "5"];
  const footerRe = /give\s*feedback|@|show\s*all/i;

  function scanSidebar(fullSidebar) {
    if (!active) return null;
    const sidebar = findPrimarySidebar();
    cachedSidebar = sidebar;
    if (!sidebar) return null;

    mark(sidebar, "data-agy-metro-sidebar", "");
    const rawNavItems = [...sidebar.querySelectorAll("button, a, [role='treeitem']")];

    // Read phase: measure geometry before writing any attributes inside the sidebar.
    // Collapse inner anchor/buttons inside `.agy-sidebar-row` to the single row wrapper.
    const seenTargets = new Set();
    const navEntries = [];
    for (const rawItem of rawNavItems) {
      if (rawItem.closest(protectSelector)) continue;
      if (rawItem.closest("header, .titlebar, [role='menubar']")) continue;
      if (rawItem.closest(".agy-row-actions, [data-agy-metro-row-actions]")) continue;

      const rowHost = rawItem.closest?.(".agy-sidebar-row, [data-testid='conversation-row-sidebar']");
      const item = rowHost || rawItem;
      if (rowHost && item.hasAttribute?.("data-agy-metro-tile")) {
        unmark(rawItem, "data-agy-metro-tile");
        unmark(rawItem, "data-agy-metro-idx");
      } else if (rowHost && rawItem !== rowHost) {
        unmark(rawItem, "data-agy-metro-tile");
        unmark(rawItem, "data-agy-metro-idx");
        unmark(rawItem, "data-agy-metro-active-tile");
      }
      if (seenTargets.has(item)) continue;
      seenTargets.add(item);

      const r = item.getBoundingClientRect();
      const parentRow = item.parentElement;
      const parentIsRowWrapper =
        Boolean(parentRow) &&
        parentRow !== sidebar &&
        !parentRow.hasAttribute("data-agy-metro-sidebar") &&
        parentRow.querySelectorAll("button, a").length <= 3;
      const isGroupHeader =
        !rowHost &&
        (item.hasAttribute("aria-expanded") ||
          item.getAttribute("data-state") === "open" ||
          item.getAttribute("data-state") === "closed" ||
          Boolean(item.querySelector("svg.lucide-folder, [data-folder-icon]")));
      const rawLabel = (item.textContent || "").trim();
      const isActive =
        hasActiveState(item) ||
        (parentIsRowWrapper && hasActiveState(parentRow));
      navEntries.push({
        item,
        rect: r,
        parentRow,
        parentIsRowWrapper,
        isGroupHeader,
        rawLabel,
        isActive,
        isRowHost: Boolean(rowHost)
      });
    }

    // Pick at most ONE Hero Tile (primary New Conversation button).
    let heroEntry = navEntries.find(
      (e) =>
        !e.isRowHost &&
        !e.item.hasAttribute("aria-expanded") &&
        /new\s*conversation|新建对话/i.test(e.rawLabel)
    );
    if (!heroEntry) {
      heroEntry = navEntries.find((e) => {
        if (e.isRowHost || e.item.hasAttribute("aria-expanded")) return false;
        const r = e.rect;
        if (r.width === 0 && r.height === 0) return true;
        return r.width >= 120 && r.top >= 36;
      });
    }

    // Write phase for sidebar navigation items.
    if (heroEntry) {
      mark(heroEntry.item, "data-agy-metro-hero-tile", "");
    }

    let groupIdx = 0;
    let tileIdx = 0;
    const heroItem = heroEntry ? heroEntry.item : null;

    for (const entry of navEntries) {
      const { item, rect: r, parentRow, parentIsRowWrapper, isGroupHeader, rawLabel, isActive } = entry;
      if (item === heroItem) continue;
      if (r.width > 0 && r.top < 36) continue;
      if (r.width > 0 && r.width < 110) continue;

      if (isGroupHeader) {
        groupIdx = (groupIdx % 5) + 1;
        unmark(item, "data-agy-metro-hero-tile");
        unmark(item, "data-agy-metro-tile");
        unmark(item, "data-agy-metro-utility");
        unmark(item, "data-agy-metro-active-tile");
        unmark(item, "data-agy-metro-settings-row");
        mark(item, "data-agy-metro-group", "");
        mark(item, "data-agy-metro-idx", String(groupIdx));
        continue;
      }

      const isUtilityRow =
        !entry.isRowHost &&
        (utilityRe.test(rawLabel) ||
          /^(automations|customizations|settings|自动化|自定义|设置)\b/i.test(rawLabel));

      unmark(item, "data-agy-metro-group");
      if (isUtilityRow) {
        unmark(item, "data-agy-metro-tile");
        unmark(item, "data-agy-metro-idx");
        mark(item, "data-agy-metro-utility", "");
        if (settingsRe.test(rawLabel) || /^(settings|设置)\b/i.test(rawLabel)) {
          mark(item, "data-agy-metro-settings-row", "");
        } else {
          unmark(item, "data-agy-metro-settings-row");
        }
      } else {
        tileIdx = (tileIdx % 5) + 1;
        unmark(item, "data-agy-metro-utility");
        unmark(item, "data-agy-metro-settings-row");
        mark(item, "data-agy-metro-tile", "");
        mark(item, "data-agy-metro-idx", String(tileIdx));
      }

      if (isActive) {
        mark(item, "data-agy-metro-active-tile", "");
      } else {
        unmark(item, "data-agy-metro-active-tile");
      }

      if (parentIsRowWrapper && parentRow.hasAttribute("data-agy-metro-row-wrap")) {
        if (isActive) {
          mark(parentRow, "data-agy-metro-row-active", "true");
        } else {
          unmark(parentRow, "data-agy-metro-row-active");
        }
      }
      if (item.hasAttribute("data-agy-metro-row-wrap")) {
        if (isActive) {
          mark(item, "data-agy-metro-row-active", "true");
        } else {
          unmark(item, "data-agy-metro-row-active");
        }
      }
    }

    if (fullSidebar) {
      // Keep sticky sidebar section headers opaque without re-computing styles on tagged nodes.
      const stickyHeaders = [];
      for (const node of sidebar.querySelectorAll("div, header, section")) {
        if (
          node === sidebar ||
          node.hasAttribute("data-agy-metro-sticky-header") ||
          node.hasAttribute("data-agy-metro-hero-tile") ||
          node.hasAttribute("data-agy-metro-tile") ||
          node.hasAttribute("data-agy-metro-active-tile") ||
          node.hasAttribute("data-agy-metro-utility") ||
          node.hasAttribute("data-agy-metro-group") ||
          node.hasAttribute("data-agy-metro-settings-row") ||
          node.hasAttribute("data-agy-metro-row-actions") ||
          node.closest(protectSelector)
        ) {
          continue;
        }
        const cls = typeof node.className === "string" ? node.className : "";
        if (cls.includes("sticky") || getComputedStyle(node).position === "sticky") {
          stickyHeaders.push(node);
        }
      }
      for (const node of stickyHeaders) {
        mark(node, "data-agy-metro-sticky-header", "");
      }

      // Suppress ONLY empty bottom scroll-fade masks/overlays inside the left sidebar; never hide text/title nodes.
      const fadeCandidates = [];
      for (const node of sidebar.querySelectorAll("div, .pointer-events-none")) {
        if (node.hasAttribute("data-agy-metro-fade")) continue;
        if ((node.textContent || "").trim() !== "") continue;
        if (node.children.length > 0) continue;
        if (node.closest(protectSelector)) continue;
        const cls = typeof node.className === "string" ? node.className : "";
        const nr = node.getBoundingClientRect();
        const withinOverlaySize = nr.height === 0 || (nr.height > 0 && nr.height <= 80 && nr.width >= 100);
        if (!withinOverlaySize) continue;
        const hasOverlayMarker =
          cls.includes("pointer-events-none") ||
          cls.includes("bg-gradient-to-") ||
          (getComputedStyle(node).backgroundImage || "").includes("gradient");
        if (hasOverlayMarker) {
          fadeCandidates.push(node);
        }
      }
      for (const node of fadeCandidates) {
        mark(node, "data-agy-metro-fade", "");
      }

      scanSidebarTrays(sidebar);
    }

    return sidebar;
  }

  function scanSidebarTrays(sidebar) {
    if (!active || !sidebar) return;
    // Fast-path: Antigravity's native `.agy-row-actions` is styled directly in CSS without layout reads.
    if (sidebar.querySelector(".agy-row-actions")) return;

    // Fallback for preview mock / legacy DOM without `.agy-row-actions`.
    const trayCandidates = [];
    for (const el of sidebar.querySelectorAll("div, span")) {
      if (
        el === sidebar ||
        el.hasAttribute("data-agy-metro-hero-tile") ||
        el.hasAttribute("data-agy-metro-tile") ||
        el.hasAttribute("data-agy-metro-active-tile") ||
        el.hasAttribute("data-agy-metro-utility") ||
        el.hasAttribute("data-agy-metro-group") ||
        el.hasAttribute("data-agy-metro-settings-row") ||
        el.hasAttribute("data-agy-metro-sticky-header") ||
        el.parentElement?.closest("[data-agy-metro-row-actions]") ||
        el.closest(protectSelector)
      ) {
        continue;
      }
      const btnCount = el.querySelectorAll("button").length;
      if (btnCount === 0) continue;
      const er = el.getBoundingClientRect();
      const withinTraySize =
        (er.height === 0 || (er.height > 0 && er.height <= 44)) &&
        (er.width === 0 || (er.width > 0 && er.width <= 200));
      if (!withinTraySize) continue;
      const cls = typeof el.className === "string" ? el.className : "";
      const hasGrad =
        cls.includes("bg-gradient") ||
        cls.includes("bg-linear") ||
        cls.includes("from-") ||
        cls.includes("to-") ||
        cls.includes("via-") ||
        (btnCount === 1 && (getComputedStyle(el).backgroundImage || "").includes("gradient"));
      if (btnCount >= 2 || (hasGrad && btnCount >= 1)) {
        trayCandidates.push(el);
      }
    }
    const candidateSet = new Set(trayCandidates);
    for (const tray of trayCandidates) {
      if (tray.querySelector("[data-agy-metro-row-actions]")) continue;
      let hasDescendantCandidate = false;
      for (const other of candidateSet) {
        if (other !== tray && tray.contains(other)) {
          hasDescendantCandidate = true;
          break;
        }
      }
      if (hasDescendantCandidate) continue;
      mark(tray, "data-agy-metro-row-actions", "");
      const wrap = tray.parentElement;
      if (wrap && wrap.children) {
        const kids = wrap.children;
        for (let idx = 1; idx < kids.length; idx++) {
          if (kids[idx] === tray) {
            const prev = kids[idx - 1];
            if (prev && (!prev.children || prev.children.length === 0) && (prev.textContent || "").trim() === "") {
              mark(prev, "data-agy-metro-fade", "");
            }
            break;
          }
        }
      }
      if (wrap && wrap !== sidebar && !wrap.hasAttribute("data-agy-metro-sidebar")) {
        mark(wrap, "data-agy-metro-row-wrap", "");
        if (wrap.hasAttribute("data-agy-metro-active-tile") || Boolean(wrap.querySelector("[data-agy-metro-active-tile]"))) {
          mark(wrap, "data-agy-metro-row-active", "true");
        } else {
          unmark(wrap, "data-agy-metro-row-active");
        }
      }
    }
  }

  function skipFadeAndQueueSubtree(node) {
    const tag = node.tagName;
    if (
      tag === "SVG" ||
      tag === "PRE" ||
      tag === "CODE" ||
      tag === "CANVAS" ||
      tag === "VIDEO" ||
      tag === "TABLE"
    ) {
      return true;
    }
    return (
      node === layer ||
      node === style ||
      node.hasAttribute("data-agy-metro-turn") ||
      node.hasAttribute("data-agy-metro-composer") ||
      node.matches(protectSelector)
    );
  }

  function skipClearSubtree(node) {
    const tag = node.tagName;
    if (
      tag === "SVG" ||
      tag === "PRE" ||
      tag === "CODE" ||
      tag === "CANVAS" ||
      tag === "VIDEO" ||
      tag === "TABLE" ||
      tag === "P" ||
      tag === "SPAN" ||
      tag === "BUTTON" ||
      tag === "A"
    ) {
      return true;
    }
    return (
      node === layer ||
      node === style ||
      node.hasAttribute("data-agy-metro-turn") ||
      node.hasAttribute("data-agy-metro-composer") ||
      node.hasAttribute("data-agy-metro-composer-inner") ||
      node.hasAttribute("data-agy-metro-sidecard") ||
      node.hasAttribute("data-side-panel-body") ||
      node.matches(protectSelector)
    );
  }

  function scanChat(area, { fullChat = false, targetTurns = null, checkProtect = false } = {}) {
    if (!active || !area || !area.scope) return;

    // Clear transparent ancestors around the main chat canvas so the Metro backdrop breathes through.
    for (let parent = area.scope; parent && root.contains(parent); parent = parent.parentElement) {
      if (!nativeBackgrounds.has(parent)) {
        nativeBackgrounds.set(parent, getComputedStyle(parent).backgroundColor);
      }
      mark(parent, "data-agy-metro-clear", "");
      if (parent === root) break;
    }

    // Mark sticky message bleed wrappers so 40-chat-tiles.css needs zero :has() rules.
    const stickyWraps = [];
    for (const bleed of area.scope.querySelectorAll(".md-sticky-message-bleed")) {
      if (bleed.parentElement && bleed.parentElement !== root) {
        stickyWraps.push(bleed.parentElement);
      }
    }
    for (const sw of stickyWraps) {
      mark(sw, "data-agy-metro-sticky-wrap", "");
    }

    // Remove empty top/bottom gradient fades inside reading panes without hiding real text lines.
    if (fullChat) {
      const chatFades = [];
      walkPruned(area.scope, skipFadeAndQueueSubtree, (node) => {
        if (node.tagName !== "DIV" && !node.classList?.contains("pointer-events-none")) return;
        if (node.children.length > 0) return;
        if ((node.textContent || "").trim() !== "") return;
        const nr = node.getBoundingClientRect();
        if (!(nr.height === 0 || (nr.height > 0 && nr.height <= 80))) return;
        const cls = typeof node.className === "string" ? node.className : "";
        const hasOverlayMarker =
          cls.includes("pointer-events-none") ||
          cls.includes("bg-gradient-to-") ||
          (getComputedStyle(node).backgroundImage || "").includes("gradient");
        if (hasOverlayMarker) {
          chatFades.push(node);
        }
      });
      for (const node of chatFades) {
        mark(node, "data-agy-metro-fade", "");
      }
    }

    // Mark reading turns cleanly with harmonic alternating accent index (1, 2, 4, 3).
    let turnCount = 0;
    const markedTurns = [];
    for (const turn of area.scope.querySelectorAll(".scroll-mt-4, [role='article'], .prose, .markdown-body")) {
      const plate = turn.closest(".scroll-mt-4") || turn;
      if (!plate.parentElement?.closest("[data-agy-metro-turn]")) {
        mark(plate, "data-agy-metro-turn", "");
        mark(plate, "data-agy-metro-idx", turnCycle[turnCount % turnCycle.length]);
        markedTurns.push(plate);
        turnCount++;
      }
    }

    // Classify right-aligned user prompt bubbles and light-mode cool-grey cards/buttons only for newly added or dirty turns.
    const bubbleMarks = [];
    const warmChipMarks = [];
    const warmBtnMarks = [];
    const isLightMode = config.mode === "light";
    for (const turn of markedTurns) {
      if (!fullChat && scannedTurns.has(turn) && (!targetTurns || !targetTurns.has(turn))) {
        continue;
      }
      const turnBg = getComputedStyle(turn).backgroundColor;
      const tr = turn.getBoundingClientRect();
      for (const el of turn.querySelectorAll("div, section")) {
        if (
          el.closest(protectSelector) ||
          el.closest("[data-agy-metro-user-bubble], pre, button, table, blockquote") ||
          el.querySelector("pre, .monaco-editor, .cm-editor, .xterm, .shiki")
        ) {
          continue;
        }
        if ((el.textContent || "").trim().length === 0) continue;
        const bg = getComputedStyle(el).backgroundColor;
        const er = el.getBoundingClientRect();
        const fitsBubble =
          tr.width === 0 ||
          (er.width >= 40 && er.width <= tr.width * 0.94 && er.height >= 24);
        if (
          bg &&
          bg !== "transparent" &&
          bg !== "rgba(0, 0, 0, 0)" &&
          bg !== turnBg &&
          fitsBubble
        ) {
          bubbleMarks.push(el);
        } else if (
          isLightMode &&
          !fitsBubble &&
          (er.height === 0 || (er.height >= 20 && er.height <= 96)) &&
          isCoolGreyLight(bg)
        ) {
          warmChipMarks.push(el);
        }
      }
      if (isLightMode) {
        for (const btn of turn.querySelectorAll("button")) {
          if (btn.closest(protectSelector) || btn.closest("pre")) continue;
          const br = btn.getBoundingClientRect();
          if (br.height > 44) continue;
          if (isCoolGreyLight(getComputedStyle(btn).backgroundColor)) {
            warmBtnMarks.push(btn);
          }
        }
      }
      scannedTurns.add(turn);
    }
    for (const bm of bubbleMarks) {
      mark(bm, "data-agy-metro-user-bubble", "");
    }
    for (const wm of warmChipMarks) {
      mark(wm, "data-agy-metro-warm-chip", "");
    }
    for (const wb of warmBtnMarks) {
      mark(wb, "data-agy-metro-warm-btn", "");
    }

    const firstTurn = markedTurns[0] || area.scope.querySelector("[data-agy-metro-turn]");
    for (let sc = firstTurn?.parentElement; sc && sc !== root; sc = sc.parentElement) {
      if (sc.hasAttribute("data-agy-metro-chat-scroll")) break;
      const cls = typeof sc.className === "string" ? sc.className : "";
      const cs = getComputedStyle(sc);
      if (
        cs.overflowY === "auto" ||
        cs.overflowY === "scroll" ||
        cls.includes("overflow-y-auto") ||
        cls.includes("overflow-auto") ||
        cls.includes("thread-scroll")
      ) {
        mark(sc, "data-agy-metro-chat-scroll", "");
        break;
      }
    }

    // Mark ONLY the single outermost composer dock; any nested card/form becomes inner so borders never double.
    for (const composer of area.scope.querySelectorAll(".surface-composer")) {
      if (!composer.parentElement?.closest("[data-agy-metro-composer]")) {
        mark(composer, "data-agy-metro-composer", "");
        for (const innerEl of composer.querySelectorAll(".surface-composer-card, form")) {
          mark(innerEl, "data-agy-metro-composer-inner", "");
        }
      }
    }
    for (const formEl of area.scope.querySelectorAll("form, .surface-composer-card")) {
      if (!formEl.closest("[data-agy-metro-composer]")) {
        mark(formEl, "data-agy-metro-composer", "");
        for (const innerEl of formEl.querySelectorAll(".surface-composer-card, form")) {
          if (innerEl !== formEl) {
            mark(innerEl, "data-agy-metro-composer-inner", "");
          }
        }
      }
    }

    // Harmonize action buttons (Voice Mode, Send, Stop) inside the composer dock (read before write).
    const compActions = [];
    for (const comp of area.scope.querySelectorAll("[data-agy-metro-composer]")) {
      for (const btn of comp.querySelectorAll("button")) {
        const label = (
          (btn.getAttribute("aria-label") || "") +
          " " +
          (btn.getAttribute("title") || "") +
          " " +
          (btn.textContent || "")
        ).trim();
        const cls = typeof btn.className === "string" ? btn.className : "";
        const bg = getComputedStyle(btn).backgroundColor;
        const isFilled = Boolean(bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)");
        const w = btn.getBoundingClientRect().width;
        const isStopBtn =
          /stop|cancel|abort|interrupt|停止|取消/i.test(label) ||
          (!label && Boolean(btn.querySelector("rect")) && w <= 48);

        if (isStopBtn) {
          compActions.push([btn, "stop"]);
        } else if (
          /voice\s*mode|live|语音模式/i.test(label) ||
          (isFilled && /voice|audio|语音/i.test(label))
        ) {
          compActions.push([btn, "voice"]);
        } else if (
          btn.getAttribute("type") === "submit" ||
          /send|submit|发送/i.test(label) ||
          /bg-(purple|violet|indigo|blue|primary)/i.test(cls)
        ) {
          compActions.push([btn, "send"]);
        } else if (
          isFilled &&
          !btn.closest("[role='combobox']") &&
          btn.querySelector("svg") &&
          w <= 48
        ) {
          compActions.push([btn, "voice"]);
        }
      }
    }
    for (const [btn, kind] of compActions) {
      if (kind === "stop") {
        unmark(btn, "data-agy-metro-voice");
        unmark(btn, "data-agy-metro-send");
        mark(btn, "data-agy-metro-stop", "");
      } else if (kind === "voice") {
        unmark(btn, "data-agy-metro-stop");
        unmark(btn, "data-agy-metro-send");
        mark(btn, "data-agy-metro-voice", "");
      } else {
        unmark(btn, "data-agy-metro-stop");
        unmark(btn, "data-agy-metro-voice");
        mark(btn, "data-agy-metro-send", "");
      }
    }

    // Mark the Queued Messages drawer directly above the composer via pruned walk.
    const queueCandidates = [];
    walkPruned(area.scope, skipFadeAndQueueSubtree, (qEl) => {
      if (qEl.tagName !== "DIV" && qEl.tagName !== "SECTION") return;
      if (qEl.closest("[data-agy-metro-queue]")) return;
      if (qEl.querySelector("[data-agy-metro-turn], [data-agy-metro-composer], .scroll-mt-4, .surface-composer")) {
        return;
      }
      const txt = (qEl.textContent || "").trim();
      if (!/queued\s*messages|排队消息/i.test(txt)) return;
      const qr = qEl.getBoundingClientRect();
      if (qr.height === 0 || (qr.height >= 36 && qr.height <= 340)) {
        queueCandidates.push(qEl);
      }
    });
    for (const qEl of queueCandidates) {
      mark(qEl, "data-agy-metro-queue", "");
    }

    // Protect block code editors, terminals, and <pre> elements (batch reads before writes).
    if (checkProtect) {
      const hostIsDark = Boolean(
        document.body?.classList?.contains("dark") ||
        document.body?.classList?.contains("theme-dark")
      );
      const protectUpdates = [];
      for (const el of root.querySelectorAll(protectSelector)) {
        if (el.tagName === "CANVAS" || el.tagName === "VIDEO") {
          unmark(el, "data-agy-metro-protect");
          unmark(el, "data-agy-metro-dark-code");
          seen.add(el);
          continue;
        }
        const isMarkdownPre =
          el.tagName === "PRE" &&
          !el.closest(".monaco-editor, .cm-editor, .xterm, .integrated-terminal");
        if (isMarkdownPre) {
          if (config.mode === "light") {
            protectUpdates.push([el, false, "var(--editor-code-block-background, #F6F8FC)"]);
          } else {
            protectUpdates.push([el, true, "var(--editor-code-block-background, #0D131D)"]);
          }
          continue;
        }
        const cs = getComputedStyle(el);
        if (!nativeBackgrounds.has(el)) {
          nativeBackgrounds.set(el, cs.backgroundColor);
        }
        if (!nativeColors.has(el)) {
          nativeColors.set(el, cs.color);
        }
        const resolvedBg = surfaceBackground(el);
        const bgLum = parseRgbLuminance(resolvedBg);
        const textLum = parseRgbLuminance(nativeColors.get(el));

        if (bgLum !== null && bgLum < 100 && (textLum === null || textLum >= 120)) {
          protectUpdates.push([el, true, resolvedBg]);
        } else if (bgLum !== null && bgLum >= 100) {
          protectUpdates.push([el, false, resolvedBg]);
        } else if (hostIsDark && el.matches("pre, .shiki, .monaco-editor, .cm-editor, .xterm, .integrated-terminal")) {
          protectUpdates.push([el, true, "#141A24"]);
        } else if (config.mode === "light" || (textLum !== null && textLum < 120)) {
          protectUpdates.push([el, false, "var(--metro-tile-hover-bg)"]);
        } else {
          protectUpdates.push([el, true, "#16181e"]);
        }
      }
      for (const [el, darkCode, oldBg] of protectUpdates) {
        mark(el, "data-agy-metro-protect", "");
        if (darkCode) {
          mark(el, "data-agy-metro-dark-code", "true");
        } else {
          unmark(el, "data-agy-metro-dark-code");
        }
        setVar(el, "--agy-metro-old-bg", oldBg);
        seen.add(el);
      }
    }

    // Mark large intermediate containers inside the reading pane as transparent via pruned walk.
    if (fullChat) {
      const clearNodes = [];
      walkPruned(area.scope, skipClearSubtree, (el) => {
        const tag = el.tagName;
        if (tag !== "DIV" && tag !== "MAIN" && tag !== "SECTION") return;
        if (seen.has(el)) return;
        const rect = el.getBoundingClientRect();
        if (rect.width > (area.width || 0) * 0.45 && rect.height > (area.height || 0) * 0.35) {
          clearNodes.push(el);
        }
      });
      for (const el of clearNodes) {
        mark(el, "data-agy-metro-clear", "");
        seen.add(el);
      }
    }
  }

  function skipAuxSubtree(node) {
    const tag = node.tagName;
    if (
      tag === "SVG" ||
      tag === "PRE" ||
      tag === "CODE" ||
      tag === "CANVAS" ||
      tag === "VIDEO" ||
      tag === "SCRIPT" ||
      tag === "STYLE" ||
      tag === "LINK" ||
      tag === "P" ||
      tag === "SPAN" ||
      tag === "TABLE"
    ) {
      return true;
    }
    return (
      node === layer ||
      node === style ||
      node === cachedSidebar ||
      node.hasAttribute("data-agy-metro-sidebar") ||
      node.hasAttribute("data-agy-metro-topbar") ||
      node.hasAttribute("data-agy-metro-turn") ||
      node.hasAttribute("data-agy-metro-composer") ||
      node.hasAttribute("data-agy-metro-chat-scroll") ||
      node.getAttribute("role") === "dialog" ||
      node.matches(protectSelector)
    );
  }

  function skipTopbarSubtree(node) {
    if (skipAuxSubtree(node)) return true;
    return (
      node.hasAttribute("data-agy-metro-urlbar") ||
      node.hasAttribute("data-agy-metro-aux-pane")
    );
  }

  function hasDiffLines(el) {
    if (!el) return false;
    for (const sideEl of el.querySelectorAll("[data-side]")) {
      if (!sideEl.closest("[data-radix-popper-content-wrapper], [data-floating-ui-portal]")) {
        return true;
      }
    }
    return false;
  }

  function isDiffPaneCandidate(candidate, combinedText) {
    if (hasDiffLines(candidate)) return true;
    return /\+\d+\s+more\s+lines|\bfor\s+turn\b|\+\d+\s+-\d+|unified\s+view|split\s+view/i.test(combinedText);
  }

  const launcherPatterns = [
    /open\s*file/i,
    /\bterminal\b/i,
    /\bbrowser\b/i,
    /\bsubagents\b/i,
    /background\s*tasks/i,
    /side\s*question/i,
    /\bplugins\b/i,
    /search\s+or\s+enter\s+a\s+url/i,
    /\breview\b/i
  ];

  function countLauncherLandmarks(candidate, combinedText) {
    let textWithPlaceholders = combinedText;
    for (const inp of candidate.querySelectorAll("input")) {
      const ph = inp.getAttribute("placeholder") || "";
      if (ph) textWithPlaceholders += " " + ph;
    }
    let hits = 0;
    for (const re of launcherPatterns) {
      if (re.test(textWithPlaceholders)) hits++;
    }
    return hits;
  }

  function scanChrome(area, sidebar) {
    if (!active) return;
    const scopeEl = area?.scope || root;
    const viewW = window.innerWidth || area?.width || 1200;

    // Mark browser top URL address bars and parent toolbars so URL chrome styles warmly without text overlap.
    const inputEntries = [];
    for (const inp of document.querySelectorAll("input")) {
      if (inp.closest("[data-agy-metro-composer], [data-agy-metro-sidebar], [role='dialog'], [data-agy-metro-turn], [data-agy-metro-aux-pane]")) {
        continue;
      }
      const ir = inp.getBoundingClientRect();
      if (ir.width === 0 || (ir.height > 0 && ir.height <= 44 && ir.top <= 160)) {
        const urlWrap = inp.closest("form") || inp.parentElement;
        let rowEl = null;
        let cur = urlWrap ? urlWrap.parentElement : null;
        for (let hop = 0; hop < 3 && cur && cur !== root && cur !== document.body; hop++) {
          if (cur.matches?.(".agy-sheet") || cur.querySelector("[role='tab'], .scroll-mt-4, webview, iframe")) {
            break;
          }
          const cr = cur.getBoundingClientRect();
          if (cr.height === 0 || (cr.height > 0 && cr.height <= 56)) {
            rowEl = cur;
          } else {
            break;
          }
          cur = cur.parentElement;
        }
        const barWrap = inp.closest("header, .titlebar");
        if (
          barWrap &&
          barWrap !== root &&
          barWrap !== document.body &&
          !barWrap.matches?.(".agy-sheet") &&
          !barWrap.querySelector("[role='tab'], .scroll-mt-4, webview, iframe")
        ) {
          const br = barWrap.getBoundingClientRect();
          if (br.height === 0 || (br.height > 0 && br.height <= 56)) {
            rowEl = barWrap;
          }
        }
        if (!rowEl && urlWrap && urlWrap !== root && urlWrap !== document.body) {
          rowEl = urlWrap;
        }
        inputEntries.push({ urlWrap, rowEl });
      }
    }
    for (const entry of inputEntries) {
      const { urlWrap, rowEl } = entry;
      if (urlWrap && urlWrap !== root && urlWrap !== document.body) {
        mark(urlWrap, "data-agy-metro-urlbar", "");
      }
      if (rowEl && rowEl !== root && rowEl !== document.body) {
        mark(rowEl, "data-agy-metro-urlbar", "");
        mark(rowEl, "data-agy-metro-urlbar-row", "");
      }
      if (urlWrap && rowEl && urlWrap !== rowEl) {
        unmark(urlWrap, "data-agy-metro-urlbar-row");
      }
    }

    // Separate right-side Review Code Diff panes from Overview/Launcher panes via pruned shell walk (read before write).
    const prevAuxPanes = new Set(document.querySelectorAll("[data-agy-metro-aux-pane]"));
    const prevDiffPanes = new Set(document.querySelectorAll("[data-agy-metro-diff-pane]"));
    const auxCandidates = [];
    walkPruned(root, skipAuxSubtree, (candidate) => {
      const tag = candidate.tagName;
      if (
        tag !== "DIV" &&
        tag !== "MAIN" &&
        tag !== "SECTION" &&
        tag !== "ASIDE" &&
        !candidate.matches?.(".agy-sheet")
      ) {
        return;
      }
      if (
        candidate === scopeEl ||
        candidate.contains(scopeEl) ||
        scopeEl.contains(candidate) ||
        candidate.querySelector("webview, iframe, .monaco-editor, .cm-editor, .xterm")
      ) {
        return;
      }
      const ar = candidate.getBoundingClientRect();
      if (ar.left < viewW * 0.35 || ar.width < 240 || ar.height < 240) return;
      auxCandidates.push(candidate);
    });

    const auxEntries = [];
    for (const candidate of auxCandidates) {
      const actionItems = [...candidate.querySelectorAll("button, a, [role='button'], [role='option']")];
      const combinedText = (
        (candidate.textContent || "") +
        " " +
        actionItems.map((item) => item.textContent || "").join(" ")
      ).trim();
      const hasDiff = isDiffPaneCandidate(candidate, combinedText);
      const hasTablist = Boolean(candidate.querySelector("[role='tablist']"));
      auxEntries.push({ candidate, actionItems, combinedText, hasDiff, hasTablist });
    }

    const nextAuxPanes = new Set();
    const nextDiffPanes = new Set();
    for (const entry of auxEntries) {
      const { candidate, actionItems, combinedText, hasDiff, hasTablist } = entry;
      if (hasDiff) {
        if ([...nextDiffPanes].some((p) => p.contains(candidate))) continue;
        if (
          hasTablist &&
          auxEntries.some(
            (other) =>
              other !== entry &&
              other.hasDiff &&
              !other.hasTablist &&
              candidate.contains(other.candidate)
          )
        ) {
          continue;
        }
        nextDiffPanes.add(candidate);
        continue;
      }
      if (combinedText.length < 20) continue;
      if ([...nextAuxPanes].some((p) => p.contains(candidate))) continue;
      const launcherHits = countLauncherLandmarks(candidate, combinedText);
      if (launcherHits < 2) continue;
      const itemRects = actionItems.map((item) => item.getBoundingClientRect());
      let bodyCount = 0;
      for (const ir of itemRects) {
        if (ir.top > 110 || (ir.top === 0 && launcherHits >= 2)) bodyCount++;
      }
      if (bodyCount >= 3) {
        nextAuxPanes.add(candidate);
      }
    }
    for (const prev of prevAuxPanes) {
      if (!nextAuxPanes.has(prev)) {
        unmark(prev, "data-agy-metro-aux-pane");
      }
    }
    for (const nextAux of nextAuxPanes) {
      mark(nextAux, "data-agy-metro-aux-pane", "");
      for (const inp of nextAux.querySelectorAll("input")) {
        if (inp.parentElement && inp.parentElement !== nextAux) {
          mark(inp.parentElement, "data-agy-metro-aux-input-wrap", "");
        }
      }
    }
    for (const prev of prevDiffPanes) {
      if (!nextDiffPanes.has(prev)) {
        unmark(prev, "data-agy-metro-diff-pane");
      }
    }
    const diffWarmChips = [];
    const diffWarmBtns = [];
    for (const diffPane of nextDiffPanes) {
      mark(diffPane, "data-agy-metro-diff-pane", "");
      if (config.mode === "light") {
        for (const el of diffPane.querySelectorAll("div, section, button")) {
          if (
            el.hasAttribute("data-side") ||
            el.closest("[data-side], table, pre, code, [data-agy-metro-topbar]") ||
            el.querySelector("[data-side], table, pre, .monaco-editor")
          ) {
            continue;
          }
          const er = el.getBoundingClientRect();
          if (er.height > 64) continue;
          const bg = getComputedStyle(el).backgroundColor;
          if (!isCoolGreyLight(bg)) continue;
          if (el.tagName === "BUTTON") {
            diffWarmBtns.push(el);
          } else {
            diffWarmChips.push(el);
          }
        }
      }
    }
    for (const wm of diffWarmChips) {
      mark(wm, "data-agy-metro-warm-chip", "");
    }
    for (const wb of diffWarmBtns) {
      mark(wb, "data-agy-metro-warm-btn", "");
    }

    // Mark top window menu bars & breadcrumb/toolbar strips via explicit tags + pruned shell walk (read before write).
    const topbarSet = new Set(document.querySelectorAll("header, .titlebar, [role='menubar'], [role='tablist']"));
    walkPruned(root, skipTopbarSubtree, (el) => {
      if (el.tagName === "DIV") {
        topbarSet.add(el);
      }
    });

    const topbarReads = [];
    for (const bar of topbarSet) {
      if (
        !bar ||
        bar === layer ||
        bar === patternLayer ||
        bar === style ||
        bar === root ||
        bar.tagName === "NAV" ||
        bar.hasAttribute("data-agy-metro-urlbar") ||
        bar.closest("[data-agy-metro-sidebar], [data-agy-metro-turn], [data-agy-metro-composer], [role='dialog'], [data-agy-metro-urlbar], [data-agy-metro-aux-pane]") ||
        bar.closest(protectSelector) ||
        bar.querySelector("input, .scroll-mt-4, [role='article'], .surface-composer, textarea") ||
        bar.parentElement?.closest("[data-agy-metro-topbar], [data-main-content-header], [data-side-panel-strip]")
      ) {
        continue;
      }
      const isExplicitBar = bar.matches("header, .titlebar, [role='menubar'], [role='tablist']");
      const br = bar.getBoundingClientRect();
      const hasInteractiveOrText = Boolean(
        isExplicitBar ||
        bar.querySelector("button, a, [role='tab'], svg") ||
        (bar.textContent || "").trim().length > 0
      );
      topbarReads.push({ bar, br, isExplicitBar, hasInteractiveOrText });
    }
    for (const { bar, br, isExplicitBar, hasInteractiveOrText } of topbarReads) {
      if (bar.parentElement?.closest("[data-agy-metro-topbar], [data-main-content-header], [data-side-panel-strip]")) continue;
      const isWindowTitleBar =
        br.top >= -2 &&
        br.top <= 8 &&
        br.height >= 20 &&
        br.height <= 48 &&
        (br.width >= 72 || (br.width >= 24 && hasInteractiveOrText));
      const isPaneHeaderBar =
        br.top >= 20 &&
        br.top <= 52 &&
        br.height >= 20 &&
        br.height <= 48 &&
        br.width >= 24 &&
        hasInteractiveOrText;
      if (isExplicitBar || isWindowTitleBar || isPaneHeaderBar) {
        mark(bar, "data-agy-metro-topbar", "");
        if (isWindowTitleBar && br.width >= Math.max(320, window.innerWidth * 0.6)) {
          mark(bar, "data-agy-metro-window-titlebar", "");
        }
      }
    }

    // Mark right-side floating Overview / sidecard panels cleanly (read before write).
    const sidecardMarks = [];
    for (const candidate of root.querySelectorAll("aside, [data-agy-metro-panel], .rounded-xl, .rounded-lg")) {
      if (
        candidate === sidebar ||
        candidate.closest("[data-agy-metro-sidebar], [data-agy-metro-turn], [data-agy-metro-composer], header, .titlebar") ||
        candidate.closest(protectSelector)
      ) {
        continue;
      }
      const r = candidate.getBoundingClientRect();
      if (r.width >= 140 && r.width <= 420 && r.height >= 90 && r.left > viewW * 0.55) {
        sidecardMarks.push(candidate);
      }
    }
    for (const card of sidecardMarks) {
      mark(card, "data-agy-metro-sidecard", "");
    }
  }

  function scanDialogs() {
    if (!active) return;
    const dialogs = document.querySelectorAll("[role='dialog']");
    if (dialogs.length === 0) return;

    for (const dlg of dialogs) {
      if (resize && !observedDialogs.has(dlg)) {
        observedDialogs.add(dlg);
        resize.observe(dlg);
      }
      mark(dlg, "data-agy-metro-dialog", "");
      const dlgRect = dlg.getBoundingClientRect();

      let navCol = null;
      const navCandidates = [];
      for (const col of dlg.querySelectorAll("aside, nav, [role='navigation'], div")) {
        if (col.parentElement?.closest("[data-agy-metro-dialog-nav]")) continue;
        if (col.querySelectorAll("button, a").length < 3) continue;
        navCandidates.push({ col, dr: col.getBoundingClientRect() });
      }
      for (const { col, dr } of navCandidates) {
        const fitsLeft = dlgRect.width === 0 || dr.left - dlgRect.left <= 48;
        const fitsHeight = dlgRect.height === 0 || dr.height >= Math.max(120, dlgRect.height * 0.55);
        if (fitsLeft && fitsHeight && dr.width >= 110 && dr.width <= 300) {
          navCol = col;
          break;
        }
      }

      const mainCandidates = [];
      const minW = dlgRect.width > 0 ? dlgRect.width * 0.45 : 220;
      const minH = dlgRect.height > 0 ? Math.max(120, dlgRect.height * 0.55) : 120;
      for (const col of dlg.querySelectorAll("main, section, div")) {
        if (col === navCol) continue;
        if (navCol && (navCol.contains(col) || col.contains(navCol))) continue;
        if (col.parentElement?.closest("[data-agy-metro-dialog-main]")) continue;
        mainCandidates.push({ col, cr: col.getBoundingClientRect() });
      }
      for (const { col, cr } of mainCandidates) {
        if (cr.width >= minW && cr.height >= minH) {
          // Detect primary modal buttons before marking dialog-main so native button styles are intact.
          const primaryReads = [];
          const hadMainAttr = col.hasAttribute("data-agy-metro-dialog-main");
          if (hadMainAttr) col.removeAttribute("data-agy-metro-dialog-main");
          for (const btn of dlg.querySelectorAll("button")) {
            if (navCol && navCol.contains(btn)) continue;
            if (btn.hasAttribute("data-agy-metro-dialog-active")) continue;
            const role = btn.getAttribute("role") || "";
            if (
              role === "checkbox" ||
              role === "switch" ||
              role === "radio" ||
              role === "tab" ||
              btn.hasAttribute("aria-pressed") ||
              btn.hasAttribute("aria-selected")
            ) {
              continue;
            }
            const label = (btn.getAttribute("aria-label") || "").trim();
            const txt = (btn.textContent || "").trim();
            const br = btn.getBoundingClientRect();
            if ((br.width > 0 && br.width <= 38 && txt === "") || /^(close|dismiss|关闭)$/i.test(label)) {
              continue;
            }
            const wasPrimary = btn.hasAttribute("data-agy-metro-dialog-primary");
            if (wasPrimary) btn.removeAttribute("data-agy-metro-dialog-primary");
            const cs = getComputedStyle(btn);
            const bgLum = parseRgbLuminance(cs.backgroundColor);
            const textLum = parseRgbLuminance(cs.color);
            if (wasPrimary) btn.setAttribute("data-agy-metro-dialog-primary", "true");
            const isDisabled = btn.hasAttribute("disabled") || btn.getAttribute("aria-disabled") === "true";
            const isSubmit = btn.getAttribute("type") === "submit";
            const looksPrimary =
              !isDisabled &&
              (isSubmit ||
                (textLum !== null && textLum >= 200 && (bgLum === null || bgLum < 170)) ||
                (bgLum !== null && bgLum < 120 && (textLum === null || textLum >= 160)));
            primaryReads.push([btn, looksPrimary]);
          }
          if (hadMainAttr) col.setAttribute("data-agy-metro-dialog-main", "");
          mark(col, "data-agy-metro-dialog-main", "");
          for (const [btn, looksPrimary] of primaryReads) {
            if (looksPrimary) {
              mark(btn, "data-agy-metro-dialog-primary", "true");
            } else {
              unmark(btn, "data-agy-metro-dialog-primary");
            }
          }
          break;
        }
      }

      if (navCol) {
        const navBtns = [...navCol.querySelectorAll("button, a")];
        const explicitBtns = navBtns.filter(
          (b) => !footerRe.test(b.textContent || "") && hasActiveState(b)
        );
        if (explicitBtns.length > 0) {
          mark(navCol, "data-agy-metro-dialog-nav", "");
          for (const btn of navBtns) {
            if (explicitBtns.includes(btn)) {
              mark(btn, "data-agy-metro-dialog-active", "");
            } else {
              unmark(btn, "data-agy-metro-dialog-active");
            }
          }
        } else if (navBtns.length >= 2) {
          const hadNavAttr = navCol.hasAttribute("data-agy-metro-dialog-nav");
          const hadAttr = new Set(
            navBtns.filter((b) => b.hasAttribute("data-agy-metro-dialog-active"))
          );
          if (hadNavAttr) navCol.removeAttribute("data-agy-metro-dialog-nav");
          for (const b of hadAttr) b.removeAttribute("data-agy-metro-dialog-active");
          const navBg = getComputedStyle(navCol).backgroundColor;
          const bgs = navBtns.map((b) => getComputedStyle(b).backgroundColor || "transparent");
          if (hadNavAttr) navCol.setAttribute("data-agy-metro-dialog-nav", "");
          for (const b of hadAttr) b.setAttribute("data-agy-metro-dialog-active", "");
          mark(navCol, "data-agy-metro-dialog-nav", "");

          const counts = new Map();
          for (const bg of bgs) {
            counts.set(bg, (counts.get(bg) || 0) + 1);
          }
          for (let i = 0; i < navBtns.length; i++) {
            const btn = navBtns[i];
            const btnBg = bgs[i];
            const isFooter = footerRe.test(btn.textContent || "");
            const isUniqueBg =
              !isFooter &&
              btnBg &&
              btnBg !== "transparent" &&
              btnBg !== "rgba(0, 0, 0, 0)" &&
              btnBg !== navBg &&
              counts.get(btnBg) === 1;
            if (isUniqueBg) {
              mark(btn, "data-agy-metro-dialog-active", "");
            } else {
              unmark(btn, "data-agy-metro-dialog-active");
            }
          }
        } else {
          mark(navCol, "data-agy-metro-dialog-nav", "");
        }
      }
    }
  }

  function isHiddenPopup(el) {
    if (!el || !el.getAttribute) return false;
    return (
      el.getAttribute("data-state") === "closed" ||
      el.hasAttribute("data-closed") ||
      el.hasAttribute("data-ending-style") ||
      el.getAttribute("aria-hidden") === "true" ||
      el.hasAttribute("hidden") ||
      Boolean(el.closest?.("[data-closed], [data-ending-style], [data-state='closed'], [aria-hidden='true'], [hidden]"))
    );
  }

  function isVisibleOpaqueCard(el) {
    if (!el || isHiddenPopup(el)) return false;
    if ((el.textContent || "").trim().length === 0) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    if (parseFloat(cs.opacity || "1") <= 0.05) return false;
    return parseRgbLuminance(cs.backgroundColor) !== null;
  }

  const popupRoleSel =
    "[role='menu'], [role='listbox'], [role='tooltip'], menu, [popover]";

  function isRealSidePopover(el) {
    if (!el || !el.hasAttribute?.("data-side")) return false;
    if (el.getAttribute("role") === "presentation" || el.parentElement?.hasAttribute?.("data-base-ui-portal")) {
      return false;
    }
    if (el.closest?.("table, pre, code, .monaco-editor, .cm-editor, .xterm, [data-agy-metro-diff-pane]")) {
      return false;
    }
    const insideRoot = root.contains ? root.contains(el) : el === root;
    if (!insideRoot) return true;
    if (el.closest?.("[data-radix-popper-content-wrapper], [data-floating-ui-portal], [data-base-ui-portal]")) {
      return true;
    }
    if (el.hasAttribute("data-align")) {
      const pos = getComputedStyle(el).position;
      return pos === "fixed" || pos === "absolute" || el.hasAttribute("data-state");
    }
    return false;
  }

  function scanPopovers(onlyNodes = null, scanTopbars = true) {
    if (!active) return;
    const toMark = [];

    function collectFromScope(scopeEl) {
      if (!scopeEl || !scopeEl.matches || isHiddenPopup(scopeEl)) return;
      if (scopeEl.closest?.("[role='dialog']")) return;
      if (scopeEl.matches(popupRoleSel) && isVisibleOpaqueCard(scopeEl)) {
        toMark.push(scopeEl);
      }
      for (const el of scopeEl.querySelectorAll(popupRoleSel)) {
        if (el.closest("[role='dialog']")) continue;
        if (isVisibleOpaqueCard(el)) {
          toMark.push(el);
        }
      }
      if (isRealSidePopover(scopeEl) && isVisibleOpaqueCard(scopeEl)) {
        toMark.push(scopeEl);
      }
      for (const el of scopeEl.querySelectorAll("[data-side]")) {
        if (el.closest("[role='dialog']")) continue;
        if (isRealSidePopover(el) && isVisibleOpaqueCard(el)) {
          toMark.push(el);
        }
      }
    }

    function checkPortalTree(portalEl) {
      if (
        !portalEl ||
        !portalEl.matches ||
        portalEl === root ||
        portalEl === layer ||
        portalEl === style ||
        portalEl.matches("script, link, style, [role='dialog']") ||
        portalEl.hasAttribute("data-agy-metro-popover") ||
        isHiddenPopup(portalEl)
      ) {
        return;
      }
      if (portalEl.parentElement?.closest?.("[data-agy-metro-popover], [role='dialog']")) {
        return;
      }
      if (portalEl.querySelector?.("[data-agy-metro-popover]")) {
        return;
      }
      for (const candidate of [portalEl, ...portalEl.querySelectorAll("div, ul, menu")]) {
        if (
          !candidate ||
          candidate.hasAttribute("data-agy-metro-popover") ||
          candidate.getAttribute("role") === "presentation" ||
          candidate.parentElement?.hasAttribute?.("data-base-ui-portal") ||
          isHiddenPopup(candidate) ||
          candidate.closest("[role='dialog']") ||
          candidate.parentElement?.closest("[data-agy-metro-popover]")
        ) {
          continue;
        }
        if ((candidate.textContent || "").trim().length === 0) continue;
        const cr = candidate.getBoundingClientRect();
        if (cr.width < 72 || cr.width > 560 || cr.height < 24 || cr.height > 640) continue;
        const cs = getComputedStyle(candidate);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        if (parseFloat(cs.opacity || "1") <= 0.05) continue;
        if (parseRgbLuminance(cs.backgroundColor) !== null) {
          toMark.push(candidate);
          break;
        }
      }
    }

    if (onlyNodes) {
      for (const node of onlyNodes) {
        if (!node || (typeof node.isConnected === "boolean" && !node.isConnected)) continue;
        if (node.closest?.("[data-agy-metro-popover], [role='dialog']")) continue;
        collectFromScope(node);
        const insideRoot = root.contains ? root.contains(node) : node === root;
        if (!insideRoot) {
          checkPortalTree(node);
        }
      }
    } else {
      collectFromScope(document);
      for (const bodyChild of document.body?.children || []) {
        if (!bodyChild) continue;
        checkPortalTree(bodyChild);
      }
    }

    if (scanTopbars) {
      for (const tb of document.querySelectorAll("[data-agy-metro-topbar]")) {
        for (const drop of tb.querySelectorAll("div, ul, menu")) {
          if (
            drop.hasAttribute("data-agy-metro-popover") ||
            isHiddenPopup(drop) ||
            drop.parentElement?.closest("[data-agy-metro-popover]")
          ) {
            continue;
          }
          if ((drop.textContent || "").trim().length === 0) continue;
          const dCls = typeof drop.className === "string" ? drop.className : "";
          const dr = drop.getBoundingClientRect();
          if (dr.height < 40 || dr.width < 100) continue;
          const cs = getComputedStyle(drop);
          if (cs.display === "none" || cs.visibility === "hidden") continue;
          if (parseFloat(cs.opacity || "1") <= 0.05) continue;
          if (parseRgbLuminance(cs.backgroundColor) === null) continue;
          const pos = cs.position;
          const isFloating = pos === "absolute" || pos === "fixed" || dCls.includes("absolute") || dCls.includes("fixed");
          if (isFloating) {
            toMark.push(drop);
          }
        }
      }
    }

    for (const p of toMark) {
      mark(p, "data-agy-metro-popover", "");
    }
  }

  function scanAll() {
    if (!active) return;
    if (saved.length > 0) compactSaved();
    const area = updateGeometry();
    const sidebar = scanSidebar(true);
    scanChat(area, { fullChat: true, checkProtect: true });
    scanChrome(area, sidebar);
    scanDialogs();
    scanPopovers(null, true);
    pending.geometry = false;
    pending.sidebar = false;
    pending.sidebarFull = false;
    pending.sidebarTrays = false;
    pending.chat = false;
    pending.fullChat = false;
    pending.chrome = false;
    pending.dialogs = false;
    pending.popovers = false;
    pending.topbarPopovers = false;
    pending.protect = false;
    pending.compact = false;
    dirtyTurns.clear();
    dirtyPortalNodes.clear();
  }

  function clearFastTimer() {
    if (!fastTimer) return;
    if (fastTimerIsRaf && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(fastTimer);
    } else {
      clearTimeout(fastTimer);
    }
    fastTimer = null;
    fastTimerIsRaf = false;
  }

  function flushFast() {
    fastTimer = null;
    fastTimerIsRaf = false;
    if (!active) return;
    if (pending.compact && saved.length > 600) {
      pending.compact = false;
      compactSaved();
    }
    if (pending.geometry) {
      pending.geometry = false;
      updateGeometry();
    }
    if (pending.sidebar && !pending.sidebarFull) {
      pending.sidebar = false;
      scanSidebar(false);
    }
    if (pending.sidebarTrays && cachedSidebar && !pending.sidebarFull) {
      pending.sidebarTrays = false;
      scanSidebarTrays(cachedSidebar);
    }
    if (pending.dialogs) {
      pending.dialogs = false;
      scanDialogs();
    }
    if (pending.popovers) {
      const scanTopbars = pending.topbarPopovers;
      pending.popovers = false;
      pending.topbarPopovers = false;
      const nodesCopy = dirtyPortalNodes.size > 0 ? new Set(dirtyPortalNodes) : null;
      dirtyPortalNodes.clear();
      if (nodesCopy || scanTopbars) {
        scanPopovers(nodesCopy, scanTopbars);
      }
    }
  }

  function flushHeavy() {
    heavyTimer = null;
    if (!active) return;
    if (pending.compact && saved.length > 600) {
      pending.compact = false;
      compactSaved();
    }
    let area = lastArea;
    const liveMainBody = document.querySelector("[data-main-content-body]");
    let needGeomSync =
      pending.geometry ||
      (geometryTarget && !geometryTarget.isConnected) ||
      (liveMainBody && liveMainBody !== geometryTarget && !hasBrowserHole(liveMainBody));
    if (!needGeomSync && geometryTarget) {
      const gr = geometryTarget.getBoundingClientRect();
      if (
        Number.isNaN(lastGeom.width) ||
        Math.abs(gr.left - lastGeom.left) >= 1 ||
        Math.abs(gr.top - lastGeom.top) >= 1 ||
        Math.abs(gr.width - lastGeom.width) >= 1 ||
        Math.abs(gr.height - lastGeom.height) >= 1
      ) {
        needGeomSync = true;
      }
    }
    if (needGeomSync) {
      pending.geometry = false;
      area = updateGeometry();
    }
    let sidebar = cachedSidebar;
    if (pending.sidebar || pending.sidebarFull || pending.sidebarTrays) {
      const full = pending.sidebarFull;
      pending.sidebar = false;
      pending.sidebarFull = false;
      pending.sidebarTrays = false;
      sidebar = scanSidebar(full);
    }
    if (pending.chat || pending.protect) {
      const fullChat = pending.fullChat;
      const checkProtect = pending.protect;
      pending.chat = false;
      pending.fullChat = false;
      pending.protect = false;
      const turnsCopy = dirtyTurns.size > 0 ? new Set(dirtyTurns) : null;
      dirtyTurns.clear();
      scanChat(area, { fullChat, targetTurns: turnsCopy, checkProtect });
    }
    if (pending.chrome) {
      pending.chrome = false;
      scanChrome(area, sidebar);
    }
    if (pending.dialogs) {
      pending.dialogs = false;
      scanDialogs();
    }
    if (pending.popovers) {
      const scanTopbars = pending.topbarPopovers;
      pending.popovers = false;
      pending.topbarPopovers = false;
      dirtyPortalNodes.clear();
      scanPopovers(null, scanTopbars);
    }
  }

  function scheduleFast() {
    if (fastTimer || !active) return;
    if (typeof requestAnimationFrame === "function") {
      fastTimerIsRaf = true;
      fastTimer = requestAnimationFrame(flushFast);
    } else {
      fastTimerIsRaf = false;
      fastTimer = setTimeout(flushFast, 16);
    }
  }

  function scheduleHeavy() {
    if (!active) return;
    clearTimeout(heavyTimer);
    heavyTimer = setTimeout(flushHeavy, 160);
  }

  function hasDialogSignal(node) {
    if (!node || !node.matches) return false;
    return node.matches("[role='dialog']") || Boolean(node.querySelector?.("[role='dialog']"));
  }

  function isTooltipNode(node) {
    if (!node) return false;
    const role = node.getAttribute?.("role");
    if (role === "tooltip") return true;
    const cls = typeof node.className === "string" ? node.className : "";
    if (cls.includes("compact-tooltip") || cls.includes("reactTooltip")) return true;
    return Boolean(node.closest?.("[role='tooltip'], .compact-tooltip, .reactTooltipComponenttooltip"));
  }

  function hasProtectedNode(node) {
    if (!node || !node.matches) return false;
    return node.matches(protectSelector) || Boolean(node.querySelector?.(protectSelector));
  }

  function scheduleGeometrySettle() {
    if (!active) return;
    clearTimeout(geometrySettleTimer);
    geometrySettleTimer = setTimeout(() => {
      geometrySettleTimer = null;
      if (active) {
        updateGeometry();
      }
    }, 320);
  }

  function isLayoutShellMutation(node) {
    if (!node || node.nodeType !== 1 || !node.matches) return false;
    return (
      node.matches(".agy-sheet, [data-main-content-body], [data-side-panel-body], [data-testid='aux-pane-split'], [data-split-panes], [data-split-sash], [data-pane-id], aside, header, [role='tablist'], .bg-sidebar, [data-browser-hole], [data-testid='browser-url-input']") ||
      node.parentElement === root ||
      Boolean(node.querySelector?.(".agy-sheet, [data-main-content-body], [data-side-panel-body], [data-testid='aux-pane-split'], [data-split-sash], [data-pane-id], aside, header, [role='tablist'], .bg-sidebar, [data-browser-hole], [data-testid='browser-url-input']"))
    );
  }

  function update(next) {
    config = next;
    style.textContent = config.css || "";
    const modeVal = config.mode === "light" ? "light" : "dark";
    const paletteVal = typeof config.paletteId === "string" ? config.paletteId : "";
    mark(root, "data-agy-metro-chat-mode", config.chatMode === "clean" ? "clean" : "tiled");
    mark(root, "data-agy-metro-mode", modeVal);
    mark(document.documentElement, "data-agy-metro-mode", modeVal);
    mark(root, "data-agy-metro-palette", paletteVal);
    mark(document.documentElement, "data-agy-metro-palette", paletteVal);
    layer.style.backgroundColor = config.canvasBg || "transparent";
    patternLayer.style.opacity = String(config.backdropOpacity ?? 0.18);
    patternLayer.style.backgroundImage = config.backdropDataUri
      ? 'url("' + config.backdropDataUri + '")'
      : "none";
    scanAll();
  }

  function destroy() {
    active = false;
    clearFastTimer();
    clearTimeout(heavyTimer);
    clearTimeout(geometrySettleTimer);
    observer?.disconnect();
    resize?.disconnect();
    if (typeof window.removeEventListener === "function") {
      window.removeEventListener("resize", onWindowResize);
    }
    if (typeof root.removeEventListener === "function") {
      root.removeEventListener("transitionend", onLayoutTransitionEnd, true);
    }
    layer.remove();
    style.remove();
    document.documentElement.classList.remove("agy-metro-active");
    for (let i = saved.length - 1; i >= 0; i--) {
      restoreEntry(saved[i]);
    }
    saved.length = 0;
    delete window[KEY];
    return { removed: true };
  }

  function onWindowResize() {
    pending.geometry = true;
    pending.chrome = true;
    scheduleFast();
    scheduleHeavy();
    scheduleGeometrySettle();
  }

  function onLayoutTransitionEnd(e) {
    if (!active) return;
    const t = e?.target;
    if (
      t &&
      t.nodeType === 1 &&
      t.matches?.("[data-main-content-body], [data-side-panel-body], [data-testid='aux-pane-split'], [data-split-panes], [data-pane-id], .agy-sheet")
    ) {
      pending.geometry = true;
      scheduleFast();
    }
  }

  document.head.append(style);
  document.body.prepend(layer);
  document.documentElement.classList.add("agy-metro-active");

  if (typeof MutationObserver === "function") {
    observer = new MutationObserver((mutations) => {
      if (!active) return;
      let needFast = false;
      let needHeavy = false;

      for (const m of mutations) {
        const target = m.target;
        if (
          !target ||
          target === layer ||
          target === patternLayer ||
          target === style ||
          target === document.head
        ) {
          continue;
        }

        const isChildList = m.type === "childList";
        if (isChildList && m.removedNodes && m.removedNodes.length > 0) {
          pending.compact = true;
        }

        const insideRoot = root.contains ? root.contains(target) : target === root;
        if (!insideRoot) {
          if (isTooltipNode(target)) {
            continue;
          }
          if (m.type === "attributes") {
            if (m.attributeName === "data-has-browser-hole" || m.attributeName === "data-browser-hole") {
              pending.geometry = true;
              needFast = true;
              continue;
            }
            if (isHiddenPopup(target)) {
              if (target.hasAttribute?.("data-agy-metro-popover")) {
                unmark(target, "data-agy-metro-popover");
              }
              for (const markedPop of target.querySelectorAll?.("[data-agy-metro-popover]") || []) {
                unmark(markedPop, "data-agy-metro-popover");
              }
              continue;
            }
            if (target.closest?.("[role='dialog']")) {
              pending.dialogs = true;
              needFast = true;
              continue;
            }
            if (target.closest?.("[data-agy-metro-popover], [role='menu'], [role='listbox']")) {
              continue;
            }
            if (
              (m.attributeName === "data-state" && target.getAttribute?.("data-state") === "open") ||
              (m.attributeName === "data-open" && target.hasAttribute?.("data-open")) ||
              m.attributeName === "open" ||
              (m.attributeName === "aria-hidden" && target.getAttribute?.("aria-hidden") !== "true")
            ) {
              dirtyPortalNodes.add(target);
              pending.popovers = true;
              needFast = true;
            }
            continue;
          }

          if (isChildList && m.removedNodes && m.removedNodes.length > 0) {
            const pop = target.closest?.("[data-agy-metro-popover]");
            if (pop && ((pop.textContent || "").trim() === "" || isHiddenPopup(pop))) {
              unmark(pop, "data-agy-metro-popover");
            }
          }

          if (isChildList && m.addedNodes && m.addedNodes.length > 0) {
            for (const added of m.addedNodes) {
              if (
                !added ||
                added === layer ||
                added === patternLayer ||
                added === style ||
                !added.matches ||
                isTooltipNode(added)
              ) {
                continue;
              }
              if (hasDialogSignal(added)) {
                pending.dialogs = true;
                needFast = true;
              } else if (!isHiddenPopup(added)) {
                dirtyPortalNodes.add(added);
                pending.popovers = true;
                needFast = true;
              }
            }
          }
          continue;
        }

        if (m.type === "attributes" && (m.attributeName === "data-has-browser-hole" || m.attributeName === "data-browser-hole")) {
          pending.geometry = true;
          needFast = true;
          continue;
        }

        if (cachedSidebar && cachedSidebar.contains?.(target)) {
          if (target.closest?.(".agy-row-actions, .agy-row-status")) {
            continue;
          }
          if (isChildList) {
            let sawStructuralChange = false;
            for (const node of m.addedNodes || []) {
              if (node && node.nodeType === 1 && !node.matches?.("svg, path, span") && !isTooltipNode(node)) {
                sawStructuralChange = true;
                break;
              }
            }
            if (!sawStructuralChange) {
              for (const node of m.removedNodes || []) {
                if (node && node.nodeType === 1 && !node.matches?.("svg, path, span") && !isTooltipNode(node)) {
                  sawStructuralChange = true;
                  break;
                }
              }
            }
            if (sawStructuralChange) {
              pending.sidebar = true;
              if (!cachedSidebar.querySelector?.(".agy-row-actions") && !cachedSidebar.querySelector?.("[data-agy-metro-tile]")) {
                pending.sidebarFull = true;
              }
              needHeavy = true;
            }
          } else if (
            m.attributeName === "data-selected" ||
            m.attributeName === "aria-selected" ||
            m.attributeName === "aria-current" ||
            m.attributeName === "data-active"
          ) {
            pending.sidebar = true;
            needFast = true;
          }
          continue;
        }

        const turn = target.closest?.("[data-agy-metro-turn]");
        if (turn) {
          if (isChildList) {
            dirtyTurns.add(turn);
            pending.chat = true;
            for (const added of m.addedNodes || []) {
              if (hasProtectedNode(added)) {
                pending.protect = true;
                break;
              }
            }
            needHeavy = true;
          }
          continue;
        }

        if (target.closest?.("[data-agy-metro-topbar]")) {
          if (
            isChildList ||
            (m.attributeName === "data-state" && target.getAttribute?.("data-state") === "open") ||
            (m.attributeName === "aria-expanded" && target.getAttribute?.("aria-expanded") === "true")
          ) {
            pending.popovers = true;
            pending.topbarPopovers = true;
            needFast = true;
          }
          if (isChildList || m.attributeName === "aria-selected") {
            pending.chrome = true;
            needHeavy = true;
          }
          continue;
        }

        if (target.closest?.("[role='dialog']")) {
          if (
            isChildList ||
            m.attributeName === "aria-selected" ||
            m.attributeName === "aria-pressed" ||
            m.attributeName === "aria-current" ||
            m.attributeName === "data-state" ||
            m.attributeName === "data-active" ||
            m.attributeName === "open"
          ) {
            pending.dialogs = true;
            needFast = true;
          }
          continue;
        }

        if (target.closest?.("[data-agy-metro-composer]")) {
          if (isChildList) {
            pending.chat = true;
            needHeavy = true;
          }
          continue;
        }

        if (isChildList) {
          let sawElement = false;
          let sawShellLayout = false;
          let sawProtected = false;
          for (const node of m.addedNodes || []) {
            if (!node || node.nodeType !== 1 || isTooltipNode(node) || node.tagName === "SVG" || node.tagName === "PATH") {
              continue;
            }
            sawElement = true;
            if (isLayoutShellMutation(node)) sawShellLayout = true;
            if (hasProtectedNode(node)) sawProtected = true;
          }
          for (const node of m.removedNodes || []) {
            if (!node || node.nodeType !== 1 || isTooltipNode(node) || node.tagName === "SVG" || node.tagName === "PATH") {
              continue;
            }
            sawElement = true;
            if (isLayoutShellMutation(node)) sawShellLayout = true;
          }
          if (!sawElement) continue;

          if (sawShellLayout) {
            pending.geometry = true;
            pending.chrome = true;
            pending.chat = true;
            pending.fullChat = true;
            pending.sidebar = true;
            pending.sidebarFull = true;
            if (sawProtected) pending.protect = true;
            needFast = true;
            needHeavy = true;
            scheduleGeometrySettle();
          } else if (chatPaneEl && (chatPaneEl === target || chatPaneEl.contains?.(target) || target.closest?.(".agy-sheet"))) {
            pending.chat = true;
            if (sawProtected) pending.protect = true;
            needHeavy = true;
          } else {
            pending.chat = true;
            if (sawProtected) pending.protect = true;
            needHeavy = true;
          }
        }
      }

      if (needFast) scheduleFast();
      if (needHeavy) scheduleHeavy();
    });
    observer.observe(document.body || root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-selected", "data-state", "data-open", "data-closed", "data-has-browser-hole", "data-browser-hole", "open", "aria-hidden", "aria-selected", "aria-current", "data-active"]
    });
  }
  if (typeof ResizeObserver === "function") {
    resize = new ResizeObserver((entries) => {
      if (!active) return;
      let sawDialog = false;
      let sawGeometry = false;
      for (const entry of entries || []) {
        const t = entry?.target;
        if (t && (t.getAttribute?.("role") === "dialog" || t.closest?.("[role='dialog']"))) {
          sawDialog = true;
        } else {
          const probe = document.querySelector("[data-main-content-body]") || geometryTarget || root;
          const rect = probe.getBoundingClientRect();
          if (
            probe !== geometryTarget ||
            Number.isNaN(lastGeom.width) ||
            Math.abs(rect.width - lastGeom.width) >= 1 ||
            Math.abs(rect.height - lastGeom.height) >= 1 ||
            Math.abs(rect.left - lastGeom.left) >= 1 ||
            Math.abs(rect.top - lastGeom.top) >= 1
          ) {
            sawGeometry = true;
          }
        }
      }
      if (sawDialog) {
        pending.dialogs = true;
        scheduleFast();
      }
      if (sawGeometry) {
        pending.geometry = true;
        pending.chrome = true;
        scheduleFast();
        scheduleHeavy();
        scheduleGeometrySettle();
      }
    });
    resize.observe(root);
  }
  if (typeof window.addEventListener === "function") {
    window.addEventListener("resize", onWindowResize);
  }
  if (typeof root.addEventListener === "function") {
    root.addEventListener("transitionend", onLayoutTransitionEnd, true);
  }

  update(config);

  const isApplied = () => active && root.isConnected && layer.isConnected && style.isConnected;

  const status = () => ({
    applied: isApplied(),
    owner: config.owner,
    payloadVersion: config.payloadVersion || 1,
    protectedCount: root.querySelectorAll("[data-agy-metro-protect]").length,
    tileCount: root.querySelectorAll("[data-agy-metro-tile]").length,
    turnCount: root.querySelectorAll("[data-agy-metro-turn]").length,
    trackedChanges: saved.length,
    coexistingDreamSkin: Boolean(window.__agyDreamSkinV2?.status?.()?.applied)
  });

  window[KEY] = {
    isApplied,
    update,
    destroy,
    status,
    owner: config.owner,
    ownerPid: config.ownerPid ?? null,
    payloadVersion: config.payloadVersion || 1
  };
  return status();
}

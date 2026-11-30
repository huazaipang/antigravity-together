/**
 * @module pet-runtime/renderer/renderer
 * Browser renderer controller for the transparent Star Companion widget window.
 * Manages 4-page speech/quota/token bubbles, drag/pet interaction, expression
 * animations, WAV sound feedback, and cross-module suite notifications.
 */

(async () => {
  const api = window.widgetApi;
  const $ = (id) => document.getElementById(id);
  const mascot = $("mascot");
  const motion = $("motion");

  const PAGES = ["quota", "talk", "today", "latest"];
  const formatNum = (v) => (typeof v === "number" ? v.toLocaleString() : "—");

  let snapshot = null;
  let selected = "quota";
  let closed = true;
  let temporary = null;
  let timeout = null;
  let pointer = null;
  let gesture = 0;
  let currentSound = null;
  let petAt = 0;
  let hoverCount = 0;
  let hoverTime = 0;
  let hit = null;

  let personality = null;
  let talkState = null;
  let talkLine = "";
  let eggTimer = null;
  let autoHide = null;
  let hideAnimation = null;
  let lastBubbleOpen = null;
  let lastQuotaRefreshAt = 0;

  function armBubble() {
    clearTimeout(autoHide);
    if (!closed) {
      autoHide = setTimeout(() => {
        closed = true;
        render();
      }, 6500);
    }
  }

  function setBubbleVisibility(open) {
    const bubble = $("bubble");
    if (lastBubbleOpen === open) return;
    lastBubbleOpen = open;
    clearTimeout(hideAnimation);
    bubble.inert = !open;
    bubble.setAttribute("aria-hidden", String(!open));

    if (open) {
      bubble.hidden = false;
      void bubble.offsetWidth;
      requestAnimationFrame(() => {
        if (lastBubbleOpen) bubble.dataset.open = "true";
      });
    } else {
      bubble.dataset.open = "false";
      hideAnimation = setTimeout(
        () => {
          if (!lastBubbleOpen) bubble.hidden = true;
        },
        snapshot?.settings.reducedMotion ? 0 : 180
      );
    }
  }

  function stopReaction() {
    clearTimeout(eggTimer);
    if (mascot.dataset.expression) {
      delete mascot.dataset.expression;
      talkState = null;
    }
  }

  function stopSound() {
    gesture++;
    if (currentSound) {
      currentSound.pause();
      currentSound.currentTime = 0;
      currentSound = null;
    }
  }

  async function play(kind) {
    const token = ++gesture;
    if (currentSound) currentSound.pause();
    if (!snapshot?.settings.sound || snapshot.settings.volume === 0) return;
    const payload = await api.audio(kind);
    if (token !== gesture || !payload || !snapshot.settings.sound) return;
    currentSound = new Audio(payload.url);
    currentSound.volume = payload.effectiveVolume;
    currentSound.play().catch(() => {});
  }

  function render() {
    if (!snapshot) return;
    const s = snapshot.settings;
    const l = snapshot.ledger;

    mascot.style.setProperty("--agy-width", `${snapshot.displayScale || s.scale}px`);
    mascot.style.setProperty("--agy-shift", `${snapshot.artShift || 0}px`);
    mascot.dataset.state = snapshot.state;
    mascot.dataset.dock = snapshot.dockSide || "";
    mascot.dataset.facing = snapshot.facing || "left";
    mascot.dataset.reducedMotion = String(s.reducedMotion);

    setBubbleVisibility(!closed && s.bubbleOn);
    for (const id of ["quota", "value", "detail"]) {
      $(id).hidden = true;
    }

    $("title").textContent = "Gemini Models";
    $("meta").textContent = "";
    $("page").textContent = `${PAGES.indexOf(selected) + 1} / 4`;

    if (temporary) {
      $("title").textContent = temporary.title;
      $("value").hidden = false;
      $("value").classList.toggle("agy-phrase", temporary.isPhrase === true);
      $("value").textContent = temporary.body;
      $("detail").hidden = !temporary.detail;
      $("detail").textContent = temporary.detail || "";
      $("meta").textContent = temporary.meta || "";
      return;
    }

    if (selected === "quota") {
      $("quota").hidden = false;
      const windows = [
        ["", s.manualQuota ? s.manualPercent : snapshot.quotaWindows?.fiveHour],
        ["-week", s.manualQuota ? s.manualWeeklyPercent : snapshot.quotaWindows?.weekly],
      ];
      for (const [suffix, value] of windows) {
        const known = typeof value === "number";
        $(`percent${suffix}`).textContent = known ? `${Math.round(value)}%` : "—";
        $(`fill${suffix}`).style.width = known ? `${value}%` : "100%";
        $(`track${suffix}`).dataset.known = String(known);
        const level = !known
          ? "unknown"
          : value <= 10
            ? "critical"
            : value <= 30
              ? "low"
              : "normal";
        $(`track${suffix}`).dataset.level = level;
        $(`percent${suffix}`).dataset.level = level;
        if (known) {
          $(`track${suffix}`).setAttribute("aria-valuenow", String(value));
        } else {
          $(`track${suffix}`).removeAttribute("aria-valuenow");
        }
      }
      $("caption").textContent = s.manualQuota
        ? "手动记录"
        : snapshot.quotaWindows?.stale
          ? "上次读取 · 待更新"
          : snapshot.quotaWindows?.cached
            ? "上次读取"
            : "";
      $("meta").textContent = "";
    } else if (selected === "today") {
      $("title").textContent = "今日用量 · 本机";
      $("value").hidden = false;
      $("value").textContent = formatNum(l.todayTokens.total);
      $("detail").hidden = false;
      $("detail").textContent = `输入 ${formatNum(l.todayTokens.prompt)} · 缓存 ${formatNum(l.todayTokens.cache)} · 输出 ${formatNum(l.todayTokens.output)}`;
      $("meta").textContent = `${l.todaySteps} 个模型步骤 · ${
        l.partial ? "部分字段缺失" : snapshot.source.coverage || "只读日志"
      }`;
    } else if (selected === "latest") {
      const r = l.latest;
      $("title").textContent = "最近模型步骤";
      $("value").hidden = false;
      $("value").textContent = formatNum(r?.tokens.total);
      $("detail").hidden = false;
      $("detail").textContent = r
        ? `输入 ${formatNum(r.tokens.input)} · 输出 ${formatNum(r.tokens.output)}`
        : "尚无数值记录";
      $("meta").textContent = r ? "本机记录 · 费用 —（无价格来源）" : "等待真实会话记录";
    } else {
      $("title").textContent = "喵言喵语";
      $("value").hidden = false;
      $("value").classList.add("agy-phrase");
      const currentKey = snapshot.persistentState || snapshot.state;
      if (talkState !== currentKey) {
        talkState = currentKey;
        talkLine = personality.say(talkState === "offline" ? "idle" : talkState);
      }
      $("value").textContent = talkLine;
      $("meta").textContent = "点点本喵，再聊一句";
    }

    if (selected !== "talk") {
      $("value").classList.remove("agy-phrase");
    }
  }

  function showMessage(title, body, detail = "", ms = 4500, meta = "", isPhrase = false) {
    clearTimeout(timeout);
    temporary = { title, body, detail, meta, isPhrase };
    closed = false;
    armBubble();
    render();
    if (ms > 0) {
      timeout = setTimeout(() => {
        temporary = null;
        render();
      }, ms);
    }
  }

  function maybeRefreshQuota() {
    if (!snapshot || snapshot.settings?.manualQuota) return;
    const q = snapshot.quotaWindows;
    const needsRefresh =
      !q ||
      typeof q.fiveHour !== "number" ||
      typeof q.weekly !== "number" ||
      q.stale === true ||
      q.status !== "ready";
    const now = Date.now();
    if (needsRefresh && now - lastQuotaRefreshAt > 3000) {
      lastQuotaRefreshAt = now;
      api.command("quota-refresh");
    }
  }

  function selectPage(delta) {
    armBubble();
    clearTimeout(timeout);
    temporary = null;
    closed = false;
    selected = PAGES[(PAGES.indexOf(selected) + delta + PAGES.length) % PAGES.length];
    api.save({ bubblePage: selected });
    if (selected === "quota") {
      maybeRefreshQuota();
    }
    render();
  }

  function showQuota() {
    clearTimeout(timeout);
    temporary = null;
    closed = false;
    armBubble();
    selected = "quota";
    api.save({ bubblePage: "quota", bubbleOn: true });
    maybeRefreshQuota();
    render();
  }

  function activate() {
    if (selected !== "talk") {
      showQuota();
      return;
    }
    if (temporary) return;
    closed = false;
    armBubble();
    talkState = snapshot.persistentState || snapshot.state;
    talkLine = personality.say(talkState === "offline" ? "idle" : talkState);
    render();
  }

  function triggerExpression(kind) {
    mascot.dataset.expression = kind;
    if (selected === "talk") {
      talkLine = personality.say(kind);
      render();
    }
    clearTimeout(eggTimer);
    eggTimer = setTimeout(() => {
      delete mascot.dataset.expression;
      talkState = null;
      render();
    }, 3200);
  }

  function reaction(manual = false, clicked = false) {
    if (!snapshot || !personality) return;
    const kind = personality.reaction(
      {
        enabled: snapshot.settings.easterEggs,
        hidden: document.hidden || closed || !snapshot.settings.bubbleOn,
        busy:
          Boolean(temporary) ||
          Boolean(pointer) ||
          (clicked && Boolean(mascot.dataset.expression)),
        state: clicked ? snapshot.persistentState : snapshot.state,
      },
      manual,
      clicked
    );
    if (!kind) return;
    triggerExpression(kind);
  }

  $("prev").onclick = () => selectPage(-1);
  $("next").onclick = () => selectPage(1);
  $("close").onclick = () => {
    clearTimeout(autoHide);
    closed = true;
    render();
  };
  $("toggle").onclick = () => {
    closed = !closed;
    if (!snapshot.settings.bubbleOn) api.save({ bubbleOn: true });
    armBubble();
    if (!closed && selected === "quota") {
      maybeRefreshQuota();
    }
    render();
  };
  $("settings").onclick = () => api.command("settings");

  window.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    api.command("menu");
  });
  $("bubble").addEventListener("pointerenter", () => clearTimeout(autoHide));
  $("bubble").addEventListener("pointerleave", armBubble);

  motion.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    pointer = { id: e.pointerId, x: e.screenX, y: e.screenY, moved: false };
    motion.setPointerCapture(e.pointerId);
    motion.dataset.pressed = "true";
    api.pointer({ action: "down", point: { x: e.screenX, y: e.screenY } });
    play("press");
  });

  motion.addEventListener("pointermove", (e) => {
    if (pointer) {
      if (Math.hypot(e.screenX - pointer.x, e.screenY - pointer.y) > 8) {
        pointer.moved = true;
      }
      api.pointer({ action: "move", point: { x: e.screenX, y: e.screenY } });
      return;
    }
    const now = Date.now();
    hoverCount = now - hoverTime < 250 ? hoverCount + 1 : 1;
    hoverTime = now;
    if (hoverCount > 16 && now - petAt > 12000) {
      hoverCount = 0;
      petAt = now;
      api.pointer("pet");
    }
  });

  async function release(cancel = false) {
    if (!pointer) return;
    pointer = null;
    const result = await api.pointer(cancel ? "cancel" : "up");
    motion.dataset.pressed = "false";
    play("release");
    if (!result?.moved && !cancel) {
      activate();
      reaction(false, true);
    }
  }

  motion.addEventListener("pointerup", () => release(false));
  motion.addEventListener("pointercancel", () => release(true));
  motion.addEventListener("lostpointercapture", () => release(true));
  window.addEventListener("blur", () => release(true));
  motion.addEventListener("keydown", (e) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      activate();
      reaction(false, true);
    }
  });

  window.addEventListener("mousemove", (e) => {
    const active = Boolean(e.target.closest(".interactive"));
    if (hit !== active) {
      hit = active;
      api.hit(active);
    }
  });
  window.addEventListener("mouseleave", () => {
    hit = false;
    api.hit(false);
  });

  api.subscribe((data) => {
    if (
      snapshot &&
      (!data.settings.sound ||
        data.settings.soundSet !== snapshot.settings.soundSet ||
        data.settings.volume !== snapshot.settings.volume)
    ) {
      stopSound();
    }
    snapshot = data;
    if (
      !data.settings.easterEggs ||
      !["idle", "offline", "pressed", "release"].includes(data.state)
    ) {
      stopReaction();
    }
    render();
  });

  api.onStep((step) => {
    if (!closed && snapshot?.settings.turnCostOn) {
      showMessage(
        "模型步骤完成",
        `${formatNum(step.tokens.total)} tokens`,
        `输入 ${formatNum(step.tokens.input)} · 输出 ${formatNum(step.tokens.output)}`,
        snapshot.settings.turnCostDurationMs,
        "真实本机记录 · 非整轮计费"
      );
      play("release");
    }
  });

  api.onReaction(() => reaction(true, false));

  api.onNotification((notif) => {
    if (!notif || !snapshot?.settings.bubbleOn) return;
    showMessage(
      notif.title || "Antigravity Together",
      notif.body || "",
      notif.detail || "",
      notif.durationMs ?? 4500,
      notif.meta || "Antigravity Together 中枢联动",
      true
    );
    if (notif.expression && snapshot.settings.easterEggs) {
      triggerExpression(notif.expression);
    }
    play("release");
  });

  const ambientTimer = setInterval(() => reaction(false, false), 30000);
  snapshot = await api.get();
  personality = new window.StarPersonality(snapshot.dialogue);
  selected = snapshot.settings.bubblePage || "quota";
  render();

  window.addEventListener("beforeunload", () => {
    clearTimeout(timeout);
    clearTimeout(autoHide);
    clearTimeout(hideAnimation);
    clearTimeout(eggTimer);
    clearInterval(ambientTimer);
    stopSound();
  });
})();

// pomodoro.js — shared UI for popup.html (embedded) and pomodoro.html (standalone prompt window).
// State lives in chrome.storage.local under "pomodoro":
//   null                                                  -> idle (ask for a goal)
//   { goal, minutes, startedAt, endsAt, status: "running" } -> counting down
//   { goal, minutes, startedAt, endsAt, status: "review" }  -> timer done, ask if goal was reached
// Finished sessions are appended to "pomodoroLog" ({ ..., reached: bool }).
// "pomodoroDailyGoal" is the number of pomodoros you aim to hit (goal reached) per day.
(() => {
  const root = document.getElementById("pomodoro");
  if (!root) return;
  const standalone = document.body.dataset.standalone === "true";
  const DEFAULT_MINUTES = 25;
  const DEFAULT_DAILY_GOAL = 8;
  let state = null;
  let tick = null;

  const getState = () =>
    new Promise((r) => chrome.storage.local.get(["pomodoro"], (res) => r(res.pomodoro || null)));
  const setState = (pomodoro) =>
    new Promise((r) => chrome.storage.local.set({ pomodoro }, r));

  function el(tag, props = {}, ...children) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    for (const c of children) e.append(c);
    return e;
  }

  function fmt(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  async function start(goal, minutes) {
    const now = Date.now();
    await setState({ goal, minutes, startedAt: now, endsAt: now + minutes * 60000, status: "running" });
    chrome.alarms.create("pomodoro-end", { when: now + minutes * 60000 });
    if (standalone) window.close();
  }

  async function cancel() {
    chrome.alarms.clear("pomodoro-end");
    await setState(null);
  }

  async function answer(reached) {
    const [{ pomodoroLog = [] }, target] = await Promise.all([
      new Promise((r) => chrome.storage.local.get(["pomodoroLog"], r)),
      getDailyGoal(),
    ]);
    const before = PomoGame.compute(pomodoroLog, target);
    pomodoroLog.push({
      goal: state.goal,
      minutes: state.minutes,
      startedAt: state.startedAt,
      endedAt: state.endsAt,
      reached,
    });
    // Streak milestone / daily goal / level up -> celebrate on every open surface.
    const message = PomoGame.celebration(before, PomoGame.compute(pomodoroLog, target));
    await new Promise((r) =>
      chrome.storage.local.set(
        message ? { pomodoroLog, pomodoroCelebrate: { at: Date.now(), message } } : { pomodoroLog },
        r
      )
    );
    await setState(null);
    if (standalone) setTimeout(() => window.close(), message ? 4000 : 0);
  }


  // ---- Confetti (self-contained canvas; extension pages can't load remote scripts) ----
  function confetti() {
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:99999";
    document.body.append(canvas);
    const ctx = canvas.getContext("2d");
    const W = (canvas.width = innerWidth * devicePixelRatio);
    const H = (canvas.height = innerHeight * devicePixelRatio);
    const colors = ["#1a73e8", "#34a853", "#fbbc04", "#ea4335", "#a142f4", "#24c1e0"];
    const parts = Array.from({ length: 180 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.3,
      y: H * 0.35,
      vx: (Math.random() - 0.5) * 22 * devicePixelRatio,
      vy: (-Math.random() * 18 - 6) * devicePixelRatio,
      w: (6 + Math.random() * 6) * devicePixelRatio,
      h: (3 + Math.random() * 4) * devicePixelRatio,
      r: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 0.4,
      c: colors[(Math.random() * colors.length) | 0],
    }));
    const start = performance.now();
    (function frame(t) {
      const age = t - start;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, age - 2500) / 1000);
      for (const p of parts) {
        p.vy += 0.5 * devicePixelRatio;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      if (age < 3500) requestAnimationFrame(frame);
      else canvas.remove();
    })(start);
  }

  function celebrateBanner(message) {
    const b = el("div", { textContent: message });
    b.style.cssText =
      "position:fixed;left:50%;top:30%;transform:translate(-50%,-50%);z-index:100000;pointer-events:none;" +
      "background:#188038;color:#fff;font:bold 18px Arial,sans-serif;padding:10px 18px;border-radius:8px;" +
      "box-shadow:0 4px 16px rgba(0,0,0,.3);transition:opacity .6s";
    document.body.append(b);
    setTimeout(() => (b.style.opacity = "0"), 3000);
    setTimeout(() => b.remove(), 3700);
  }


  // ---- Stats: hits vs. daily goal ----
  const dayKey = (t) => new Date(t).toLocaleDateString("en-CA"); // local YYYY-MM-DD
  const getLog = () =>
    new Promise((r) => chrome.storage.local.get(["pomodoroLog"], (res) => r(res.pomodoroLog || [])));
  const getDailyGoal = () =>
    new Promise((r) =>
      chrome.storage.local.get(["pomodoroDailyGoal"], (res) =>
        r(res.pomodoroDailyGoal || DEFAULT_DAILY_GOAL)
      )
    );

  // Styles for the game UI, injected once so popup, prompt window and side panel share them.
  // Colors use currentColor/opacity so they read on both the light popup and the dark panel.
  if (!document.getElementById("pomo-game-css")) {
    const css = document.createElement("style");
    css.id = "pomo-game-css";
    css.textContent = `
      .game { display: flex; align-items: center; gap: 14px; font-weight: 700; font-size: 1.05em; margin: 2px 0 6px; }
      .game .cold { filter: grayscale(1); opacity: .45; }
      .game .lvl { display: flex; align-items: center; gap: 6px; flex: 1; justify-content: flex-end; }
      .xpbar { width: 60px; height: 6px; border-radius: 3px; background: rgba(128,128,128,.3); overflow: hidden; }
      .xpbar > div { height: 100%; background: #fbbc04; }
      .week { display: flex; gap: 4px; margin: 4px 0 8px; }
      .week > div { flex: 1; text-align: center; font-size: .7em; opacity: .7; }
      .week .dot { width: 22px; height: 22px; margin: 2px auto 0; border-radius: 50%; display: flex;
        align-items: center; justify-content: center; font-size: 12px; background: rgba(128,128,128,.18); }
      .week .hit .dot { background: #ff9600; }
      .week .frozen .dot { background: #84d8ff; }
      .week .today .dot { outline: 2px dashed rgba(255,150,0,.8); }
      .week .hit, .week .frozen, .week .today { opacity: 1; }
      .risk { color: #ea4335 !important; font-weight: 700; }
    `;
    document.head.append(css);
  }

  async function renderStats() {
    const [log, target] = await Promise.all([getLog(), getDailyGoal()]);
    const g = PomoGame.compute(log, target);
    const today = g.today;

    const flame = el("span", {
      textContent: `\u{1F525} ${g.streak}`,
      title: g.extendedToday
        ? `${g.streak}-day streak (best ${g.best})`
        : `${g.streak}-day streak \u2014 hit one pomodoro today to extend it (best ${g.best})`,
    });
    if (!g.extendedToday) flame.className = "cold";
    const freeze = el("span", {
      textContent: `\u2744\uFE0F ${g.freezes}`,
      title: "Streak freezes: earned by hitting your daily goal (max 2). A day with no hits uses one automatically.",
    });
    const xpbar = el("div", { className: "xpbar" }, el("div"));
    xpbar.firstChild.style.width = `${g.levelProgress * 100}%`;
    const lvl = el("span", { className: "lvl", title: `${g.xp} XP total` },
      el("span", { textContent: `\u2B50 Lv ${g.level}` }), xpbar);

    const week = el("div", { className: "week" });
    for (const d of PomoGame.week(g)) {
      const icon = { hit: "\u{1F525}", frozen: "\u2744\uFE0F" }[d.state] || "";
      week.append(el("div", { className: d.state, title: `${d.key}: ${d.state}` },
        el("span", { textContent: d.label }), el("div", { className: "dot", textContent: icon })));
    }

    const bar = el("div", { className: "bar" }, el("div", { className: "fill" }));
    bar.firstChild.style.width = `${Math.min(100, (today.hit / target) * 100)}%`;
    if (today.hit >= target) bar.firstChild.classList.add("met");

    const input = el("input", { type: "number", min: 1, max: 48, value: target });
    input.style.cssText = "flex:none;width:48px";
    input.addEventListener("change", () => {
      const v = Math.min(48, Math.max(1, parseInt(input.value, 10) || DEFAULT_DAILY_GOAL));
      chrome.storage.local.set({ pomodoroDailyGoal: v });
    });

    const missed = today.done - today.hit;
    return el(
      "div",
      { className: "stats" },
      el("div", { className: "game" }, flame, freeze, lvl),
      week,
      g.atRisk
        ? el("p", { className: "risk", textContent: `Your ${g.streak}-day streak is at risk! Hit one pomodoro today to keep it.` })
        : "",
      el("p", { className: "goal", textContent: `Today: ${today.hit} / ${target} pomodoros hit` }),
      bar,
      el("p", {
        textContent:
          `${today.done} finished, ${missed} missed \u00b7 +${g.xpToday} XP` +
          (today.hit >= target ? " \u2014 daily goal met!" : ""),
      }),
      el("div", { className: "row" }, el("span", { textContent: "Daily goal:" }), input, el("span", { textContent: "pomodoros" }))
    );
  }

  function renderIdle() {
    const goal = el("input", { type: "text", placeholder: "e.g. Finish the outline for chapter 2" });
    const mins = el("input", { type: "number", min: 1, max: 180, value: DEFAULT_MINUTES });
    mins.style.cssText = "flex:none;width:56px";
    const go = el("button", { className: "primary", textContent: "Start" });
    const submit = () => {
      const g = goal.value.trim();
      const m = Math.min(180, Math.max(1, parseInt(mins.value, 10) || DEFAULT_MINUTES));
      if (!g) return goal.focus();
      start(g, m);
    };
    go.addEventListener("click", submit);
    goal.addEventListener("keydown", (e) => e.key === "Enter" && submit());
    root.replaceChildren(
      el("p", { textContent: "No active pomodoro. What is your goal for this session?" }),
      el("div", { className: "row" }, goal),
      el("div", { className: "row" }, mins, el("span", { textContent: "min" }), go)
    );
    goal.focus();
  }

  function renderRunning() {
    const time = el("div", { className: "timer" });
    const update = () => {
      const left = state.endsAt - Date.now();
      time.textContent = fmt(left);
      if (left <= -1500) refresh(); // background should have flipped to review by now
    };
    update();
    tick = setInterval(update, 500);
    const stop = el("button", { textContent: "Cancel pomodoro" });
    stop.addEventListener("click", cancel);
    root.replaceChildren(
      el("p", { textContent: "Goal:" }),
      el("p", { className: "goal", textContent: state.goal }),
      time,
      stop
    );
  }

  function renderReview() {
    const yes = el("button", { className: "primary", textContent: "Yes, real progress" });
    const no = el("button", { textContent: "Not really" });
    yes.addEventListener("click", () => answer(true));
    no.addEventListener("click", () => answer(false));
    root.replaceChildren(
      el("p", { textContent: "Time's up! Your goal was:" }),
      el("p", { className: "goal", textContent: state.goal }),
      el("p", { textContent: "Did you make real progress on it? Getting most of the way counts, even if something came up." }),
      el("div", { className: "row" }, yes, no)
    );
  }

  async function refresh() {
    clearInterval(tick);
    await draw();
    const stats = await renderStats();
    root.querySelector(".stats")?.remove();
    root.append(stats);
  }

  async function draw() {
    state = await getState();
    if (!state) return renderIdle();
    if (state.status === "running" && Date.now() >= state.endsAt) {
      // Alarm missed (e.g. browser was closed). Flip to review ourselves.
      state = { ...state, status: "review" };
      await setState(state);
    }
    if (state.status === "review") return renderReview();
    renderRunning();
  }

  // Re-render on external changes, but don't clobber a half-typed goal.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.pomodoroCelebrate?.newValue) {
      confetti();
      celebrateBanner(changes.pomodoroCelebrate.newValue.message);
    }
    if (changes.pomodoro) {
      const typing = root.querySelector("input:focus");
      if (!typing || changes.pomodoro.newValue) refresh();
    } else if (changes.pomodoroLog || changes.pomodoroDailyGoal) {
      renderStats().then((stats) => {
        root.querySelector(".stats")?.remove();
        root.append(stats);
      });
    }
  });

  refresh();
})();

// pomodoro.js — shared UI for popup.html (embedded) and pomodoro.html (standalone prompt window).
// State lives in chrome.storage.local under "pomodoro":
//   null                                                  -> idle (ask for a goal)
//   { goal, minutes, startedAt, endsAt, status: "running" } -> counting down
//   { goal, minutes, startedAt, endsAt, status: "review" }  -> timer done, ask if goal was reached
// Finished sessions are appended to "pomodoroLog".
(() => {
  const root = document.getElementById("pomodoro");
  if (!root) return;
  const standalone = document.body.dataset.standalone === "true";
  const DEFAULT_MINUTES = 25;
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
    const { pomodoroLog = [] } = await new Promise((r) =>
      chrome.storage.local.get(["pomodoroLog"], r)
    );
    pomodoroLog.push({
      goal: state.goal,
      minutes: state.minutes,
      startedAt: state.startedAt,
      endedAt: state.endsAt,
      reached,
    });
    await new Promise((r) => chrome.storage.local.set({ pomodoroLog }, r));
    await setState(null);
    if (standalone) window.close();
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
    const yes = el("button", { className: "primary", textContent: "Yes, I did" });
    const no = el("button", { textContent: "No" });
    yes.addEventListener("click", () => answer(true));
    no.addEventListener("click", () => answer(false));
    root.replaceChildren(
      el("p", { textContent: "Time's up! Your goal was:" }),
      el("p", { className: "goal", textContent: state.goal }),
      el("p", { textContent: "Did you actually reach it?" }),
      el("div", { className: "row" }, yes, no)
    );
  }

  async function refresh() {
    clearInterval(tick);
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
    if (area === "local" && changes.pomodoro) {
      const typing = root.querySelector("input:focus");
      if (!typing || changes.pomodoro.newValue) refresh();
    }
  });

  refresh();
})();

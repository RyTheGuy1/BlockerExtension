// Glue for the pomodoro strip in the notes side panel (the UI itself is pomodoro.js).
(() => {
  const bar = document.getElementById("pomo-bar");
  const summary = document.getElementById("pomo-summary");
  const dayKey = (t) => new Date(t).toLocaleDateString("en-CA");

  // One-line status in the always-visible header: "12:34 · 3/8 hit" or "3/8 hit today".
  let tick = null;
  async function updateSummary() {
    clearInterval(tick);
    const { pomodoro, pomodoroLog = [], pomodoroDailyGoal = 8 } = await chrome.storage.local.get([
      "pomodoro",
      "pomodoroLog",
      "pomodoroDailyGoal",
    ]);
    const g = PomoGame.compute(pomodoroLog, pomodoroDailyGoal);
    const stats = `\u{1F525}${g.streak} \u00b7 ${g.today.hit}/${pomodoroDailyGoal} hit today` + (g.atRisk ? " \u2014 streak at risk!" : "");
    if (pomodoro && pomodoro.status === "running") {
      const draw = () => {
        const s = Math.max(0, Math.ceil((pomodoro.endsAt - Date.now()) / 1000));
        summary.textContent = `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")} · ${stats}`;
      };
      draw();
      tick = setInterval(draw, 1000);
    } else if (pomodoro && pomodoro.status === "review") {
      summary.textContent = `Time's up — how did it go? · ${stats}`;
    } else {
      summary.textContent = stats;
    }
  }
  chrome.storage.onChanged.addListener((c, a) => {
    if (a === "local" && (c.pomodoro || c.pomodoroLog || c.pomodoroDailyGoal)) updateSummary();
  });
  updateSummary();

  // Collapse state is a per-viewer convenience; ignore storage failures.
  const toggle = document.getElementById("pomo-toggle");
  try {
    if (localStorage.getItem("pomoCollapsed") === "1") bar.classList.add("collapsed");
  } catch (e) {}
  toggle.addEventListener("click", () => {
    const c = bar.classList.toggle("collapsed");
    try {
      localStorage.setItem("pomoCollapsed", c ? "1" : "0");
    } catch (e) {}
  });

  document.getElementById("pomo-report").addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("report.html") });
  });
})();

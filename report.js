// Report over "pomodoroLog" + "pomodoroDailyGoal" (see pomodoro.js).
(() => {
  const out = document.getElementById("out");
  let days = 7;
  let text = "";
  const dayKey = (t) => new Date(t).toLocaleDateString("en-CA");
  const el = (tag, props = {}, ...kids) => {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
  };

  async function render() {
    const { pomodoroLog = [], pomodoroDailyGoal = 8 } = await chrome.storage.local.get([
      "pomodoroLog",
      "pomodoroDailyGoal",
    ]);
    const target = pomodoroDailyGoal;
    const keys = [];
    const d = new Date();
    for (let i = 0; i < days; i++) {
      keys.unshift(dayKey(d));
      d.setDate(d.getDate() - 1);
    }
    const byDay = Object.fromEntries(keys.map((k) => [k, { done: 0, hit: 0, mins: 0 }]));
    const sessions = [];
    for (const e of pomodoroLog) {
      const b = byDay[dayKey(e.endedAt)];
      if (!b) continue;
      b.done++;
      b.mins += e.minutes || 0;
      if (e.reached) b.hit++;
      sessions.push(e);
    }
    const vals = keys.map((k) => byDay[k]);
    const done = vals.reduce((a, v) => a + v.done, 0);
    const hit = vals.reduce((a, v) => a + v.hit, 0);
    const mins = vals.reduce((a, v) => a + v.mins, 0);
    const metDays = vals.filter((v) => v.hit >= target).length;
    const rate = done ? Math.round((hit / done) * 100) : 0;
    const best = Math.max(0, ...vals.map((v) => v.hit));

    const game = PomoGame.compute(pomodoroLog, target);
    const card = (n, label) =>
      el("div", { className: "card" }, el("strong", { textContent: n }), el("span", { textContent: label }));
    const max = Math.max(target, best, 1);
    const chart = el("div", { className: "chart" });
    keys.forEach((k, i) => {
      const c = el("div", {
        className: "col" + (vals[i].hit >= target ? " met" : ""),
        title: `${k}: ${vals[i].hit} hit / ${vals[i].done} finished`,
      });
      c.style.height = `${(vals[i].hit / max) * 100}%`;
      chart.append(c);
    });
    const line = el("div", { className: "line" });
    line.style.bottom = `${(target / max) * 100}%`;
    chart.append(line);

    const rows = sessions
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, 50)
      .map((s) =>
        el(
          "tr",
          {},
          el("td", {
            textContent: new Date(s.endedAt).toLocaleString([], {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            }),
          }),
          el("td", { textContent: s.goal }),
          el("td", { textContent: `${s.minutes}m` }),
          el("td", { className: s.reached ? "yes" : "no", textContent: s.reached ? "Hit" : "Missed" })
        )
      );

    out.replaceChildren(
      el(
        "div",
        { className: "cards" },
        card(`${hit}`, `hit of ${done} finished (${rate}%)`),
        card(`${metDays}/${days}`, `days at daily goal (${target})`),
        card(`${(mins / 60).toFixed(1)}h`, "focused time"),
        card(`${best}`, "best day")
      ),
      el(
        "div",
        { className: "cards", style: "margin-top:10px" },
        card(`\u{1F525} ${game.streak}`, `day streak (best ${game.best})`),
        card(`\u2744\uFE0F ${game.freezes}`, "streak freezes"),
        card(`\u2B50 ${game.level}`, `level (${game.xp} XP total)`)
      ),
      el("h2", { textContent: "Hits per day (dashed line = daily goal)" }),
      chart,
      el(
        "div",
        { className: "axis" },
        el("span", { textContent: keys[0] }),
        el("span", { textContent: keys[keys.length - 1] })
      ),
      el("h2", { textContent: "Sessions" }),
      rows.length
        ? el(
            "table",
            {},
            el("tr", {}, ...["When", "Goal", "Length", "Result"].map((h) => el("th", { textContent: h }))),
            ...rows
          )
        : el("p", { textContent: "No sessions in this range yet." })
    );

    text =
      `Pomodoro report: last ${days} days\n\n` +
      `Hit ${hit} of ${done} finished (${rate}%)\n` +
      `Days at daily goal (${target}): ${metDays}/${days}\n` +
      `Focused time: ${(mins / 60).toFixed(1)}h\n` +
      `Streak: ${game.streak} days (best ${game.best}), level ${game.level} (${game.xp} XP)\n\n` +
      keys.map((k, i) => `${k}: ${vals[i].hit}/${target} hit, ${vals[i].done} finished`).join("\n");
  }

  document.querySelectorAll("[data-days]").forEach((b) =>
    b.addEventListener("click", () => {
      days = +b.dataset.days;
      document.querySelectorAll("[data-days]").forEach((x) => x.classList.toggle("on", x === b));
      render();
    })
  );
  // mailto opens the default mail app; nothing is sent from the extension itself.
  document.getElementById("email").addEventListener("click", () => {
    location.href = `mailto:?subject=${encodeURIComponent(`Pomodoro report (${days} days)`)}&body=${encodeURIComponent(text)}`;
  });
  chrome.storage.onChanged.addListener(
    (c, a) => a === "local" && (c.pomodoroLog || c.pomodoroDailyGoal) && render()
  );
  render();
})();

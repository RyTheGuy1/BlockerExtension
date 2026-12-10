// game.js — Duolingo-style gamification, derived purely from "pomodoroLog" + daily goal.
// Nothing here writes storage: streaks, freezes and XP are recomputed from the log every time,
// so every surface (popup, prompt window, side panel, report) always agrees.
//
// Rules
//   Streak:   +1 for each day with at least one hit (a pomodoro where you reached your goal).
//             Today counts as soon as you get one hit; until then the streak is "at risk".
//   Freezes:  hitting your full daily goal earns a streak freeze (hold at most 2).
//             A day with zero hits automatically uses a freeze instead of breaking the streak.
//   XP:       10 per hit, 3 per finished-but-missed pomodoro, +20 bonus for meeting the daily goal.
//   Levels:   every 100 XP.
//   Milestones: streaks of 3, 7, 14, 30, 50, 100, 200, 365 days get a celebration.
const PomoGame = (() => {
  const MAX_FREEZES = 2;
  const XP_HIT = 10;
  const XP_MISS = 3;
  const XP_GOAL_BONUS = 20;
  const XP_PER_LEVEL = 100;
  const MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365];
  const AT_RISK_HOUR = 18;
  const GROW_DAYS = 7; // streak days to fully grow one plant; then it joins the garden and a new seed starts
  const KINDS = ["daisy", "sunflower", "tulip", "cactus", "bonsai"];

  // Looks random, but the same start date always gives the same kind, so a plant never changes mid-growth.
  const kindFor = (key) => {
    let h = 2166136261;
    for (const ch of key) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    h ^= h >>> 15;
    return KINDS[(h >>> 0) % KINDS.length];
  };

  const dayKey = (t) => new Date(t).toLocaleDateString("en-CA"); // local YYYY-MM-DD
  const nextDay = (key) => {
    const [y, m, d] = key.split("-").map(Number);
    return dayKey(new Date(y, m - 1, d + 1));
  };

  function compute(log, target, now = Date.now()) {
    const byDay = {};
    for (const e of log) {
      const b = (byDay[dayKey(e.endedAt)] ||= { done: 0, hit: 0 });
      b.done++;
      if (e.reached) b.hit++;
    }
    const today = dayKey(now);
    const todayStats = byDay[today] || { done: 0, hit: 0 };
    const dayXp = (b) => b.hit * XP_HIT + (b.done - b.hit) * XP_MISS + (b.hit >= target ? XP_GOAL_BONUS : 0);

    // Walk every day from the first logged day up to yesterday.
    const status = {}; // day -> "hit" | "frozen" | "missed"
    let streak = 0;
    let best = 0;
    let freezes = 0;
    let xp = 0;
    const first = Object.keys(byDay).sort()[0];
    const plants = []; // fully grown: { kind, started, finished }
    let seeded = null; // day the current plant was started
    const grow = (k) => {
      if ((streak - 1) % GROW_DAYS === 0) seeded = k;
      if (streak % GROW_DAYS === 0) plants.push({ kind: kindFor(seeded), started: seeded, finished: k });
    };
    for (let k = first; k && k < today; k = nextDay(k)) {
      const b = byDay[k] || { done: 0, hit: 0 };
      xp += dayXp(b);
      if (b.hit > 0) {
        streak++;
        grow(k);
        status[k] = "hit";
      } else if (streak > 0 && freezes > 0) {
        freezes--;
        status[k] = "frozen";
      } else {
        streak = 0;
        status[k] = "missed";
      }
      if (b.hit >= target) freezes = Math.min(MAX_FREEZES, freezes + 1);
      best = Math.max(best, streak);
    }

    // Today.
    const xpToday = dayXp(todayStats);
    xp += xpToday;
    const extendedToday = todayStats.hit > 0;
    if (extendedToday) {
      streak++;
      grow(today);
      status[today] = "hit";
    }
    if (todayStats.hit >= target) freezes = Math.min(MAX_FREEZES, freezes + 1);
    best = Math.max(best, streak);

    const atRisk = !extendedToday && streak > 0 && new Date(now).getHours() >= AT_RISK_HOUR;
    // The plant on the windowsill. A finished one stays on show for the day it finished.
    const growth = streak === 0 ? 0 : ((streak - 1) % GROW_DAYS) + 1;
    return {
      plants,
      growth,
      kind: kindFor(growth ? seeded : today),
      streak,
      best,
      extendedToday,
      atRisk,
      freezes,
      xp,
      xpToday,
      level: Math.floor(xp / XP_PER_LEVEL) + 1,
      levelProgress: (xp % XP_PER_LEVEL) / XP_PER_LEVEL,
      today: todayStats,
      target,
      status,
    };
  }

  // Last n days (oldest first) as { key, label, state }; state is hit|frozen|missed|today|none.
  function week(game, n = 7, now = Date.now()) {
    const out = [];
    const d = new Date(now);
    d.setDate(d.getDate() - (n - 1));
    for (let i = 0; i < n; i++) {
      const key = dayKey(d);
      out.push({
        key,
        label: d.toLocaleDateString([], { weekday: "narrow" }),
        state: game.status[key] || (i === n - 1 ? "today" : "none"),
      });
      d.setDate(d.getDate() + 1);
    }
    return out;
  }

  // What (if anything) to celebrate when moving from game state `before` to `after`.
  function celebration(before, after) {
    const msgs = [];
    if (after.streak > before.streak && MILESTONES.includes(after.streak)) {
      msgs.push(`\u{1F525} ${after.streak}-day streak!`);
    }
    if (before.today.hit < after.target && after.today.hit >= after.target) {
      msgs.push("\u{1F389} Daily goal hit!" + (after.freezes > before.freezes ? " +1 ❄️" : ""));
    }
    if (after.plants.length > before.plants.length) {
      msgs.push("\u{1FAB4} New plant in your garden!");
    }
    if (after.level > before.level) msgs.push(`⭐ Level ${after.level}!`);
    return msgs.length ? msgs.join("   ") : null;
  }

  return { compute, week, celebration, dayKey, GROW_DAYS, KINDS };
})();
if (typeof module !== "undefined") module.exports = PomoGame;

// companion.js — a potted plant in the notes side panel that mirrors your streak.
// Derived from PomoGame (see game.js). Fully grown plants are also saved to "pomodoroGarden",
// so they stay yours even if a later change (e.g. a new daily goal) recomputes old streaks.
//   Kind:  random per plant (daisy, sunflower, tulip, cactus, bonsai)
//   Size:  seed (0) -> sprout (1) -> small (2) -> bushy (3) -> budding (5) -> flowering (7), then into the garden
//   Mood:  happy (hit today), waiting (not yet), droopy (at risk), sad (streak lost)
(() => {
  const STAGES = [0, 1, 2, 3, 5, 7]; // streak needed for each size
  const NAMES = ["seed", "sprout", "seedling", "bush", "budding plant", "flowering plant"];

  const stageFor = (streak) => STAGES.reduce((s, min, i) => (streak >= min ? i : s), 0);
  function moodFor(g) {
    if (g.extendedToday) return "happy";
    if (g.atRisk) return "droopy";
    return g.streak === 0 && g.best > 0 ? "sad" : "waiting";
  }

  function line(g, mood) {
    const next = STAGES.find((s) => s > g.growth);
    if (mood === "droopy") return `I'm wilting… one pomodoro saves our ${g.streak}-day streak.`;
    if (mood === "sad") return "We lost the streak. One pomodoro and I'll sprout again.";
    if (mood === "waiting") return g.streak ? "Thirsty! Water me with a pomodoro today." : "Plant me! Finish one pomodoro.";
    if (g.growth === PomoGame.GROW_DAYS) return `Fully grown! This ${g.kind} is in your garden now.`;
    if (g.today.hit >= g.target) return "Daily goal! I have never felt so leafy.";
    return `Ahh, refreshing. I grow again in ${next - g.growth} day${next - g.growth > 1 ? "s" : ""}.`;
  }

  function svg(stage, mood, kind = "daisy") {
    const wilt = mood === "droopy" || mood === "sad";
    const green = mood === "sad" ? "#8a8450" : mood === "droopy" ? "#9aa83a" : "#34a853";
    const bloom = (c) => (wilt ? "#a86b7a" : c);
    const droop = wilt ? 38 : 0; // degrees each leaf sags
    const top = [62, 50, 40, 30, 22, 20][stage]; // y of the stem tip
    const tipX = wilt ? 50 : 40;
    const tipY = wilt ? top + 8 : top;
    const leaf = (x, y, side, size) =>
      `<ellipse cx="${x + side * size}" cy="${y}" rx="${size}" ry="${size * 0.5}" fill="${green}"
        transform="rotate(${side * (droop - 25)} ${x} ${y})"/>`;
    const curve = (d, c, w) => `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
    const stem = () => curve(`M40 64 Q40 ${top + 8} ${tipX} ${tipY}`, green, 3);
    const petals = (n, rx, ry, color) => {
      let out = "";
      for (let a = 0; a < 360; a += 360 / n) {
        out += `<ellipse cx="${tipX}" cy="${tipY - ry + 1}" rx="${rx}" ry="${ry}" fill="${color}" transform="rotate(${a} ${tipX} ${tipY + 3})"/>`;
      }
      return out;
    };
    let plant = "";
    if (stage === 0) {
      plant = `<ellipse cx="40" cy="62" rx="6" ry="4" fill="#a1774a"/>`;
    } else if (stage === 1) {
      plant = stem() + leaf(tipX, tipY, -1, 8) + leaf(tipX, tipY, 1, 8);
    } else if (kind === "cactus") {
      const h = [0, 0, 20, 30, 38, 40][stage];
      plant = `<rect x="32" y="${64 - h}" width="16" height="${h + 2}" rx="8" fill="${green}"/>`;
      if (stage >= 3) plant += curve(`M33 50 H24 V${wilt ? 54 : 40}`, green, 7);
      if (stage >= 4) plant += curve(`M47 44 H56 V${wilt ? 48 : 33}`, green, 7);
      if (stage === 5) plant += `<circle cx="40" cy="${64 - h}" r="7" fill="${bloom("#f06292")}"/><circle cx="40" cy="${64 - h}" r="2.5" fill="#fbbc04"/>`;
    } else if (kind === "bonsai") {
      const y = [0, 0, 48, 42, 36, 32][stage] + (wilt ? 5 : 0);
      plant = curve(`M40 64 C32 56 50 50 40 ${y}`, "#8d5a34", 5);
      const puff = (cx, cy, r) => `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${r * 0.65}" fill="${green}"/>`;
      plant += puff(40, y, 8 + stage * 2);
      if (stage >= 3) plant += puff(24, y + 12, 10);
      if (stage >= 4) plant += puff(57, y + 9, 11);
      if (stage === 5) {
        for (const [dx, dy] of [[-8, -3], [6, -6], [12, 2], [-18, 11], [17, 8], [0, 3]]) {
          plant += `<circle cx="${40 + dx}" cy="${y + dy}" r="2.6" fill="${bloom("#ffc1d9")}"/>`;
        }
      }
    } else {
      plant = stem() + leaf(tipX, tipY, -1, 8) + leaf(tipX, tipY, 1, 8) + leaf(40, 52, -1, 10) + leaf(40, 48, 1, 10);
      if (stage >= 3) plant += leaf(40, 60, -1, 12) + leaf(40, 58, 1, 12);
      if (stage >= 3 && kind !== "tulip") plant += leaf(40, 40, -1, 10) + leaf(40, 36, 1, 10);
      if (stage === 4) plant += `<ellipse cx="${tipX}" cy="${tipY - 5}" rx="5" ry="7" fill="${bloom({ daisy: "#f06292", sunflower: "#fbbc04", tulip: "#ea4335" }[kind])}"/>`;
      if (stage === 5) {
        if (kind === "tulip") {
          plant += `<path d="M${tipX - 10} ${tipY - 15} l5 6 l5 -8 l5 8 l5 -6 q2 18 -10 18 q-12 0 -10 -18 z" fill="${bloom("#ea4335")}"/>`;
        } else if (kind === "sunflower") {
          plant += petals(12, 3.5, 8, bloom("#fbbc04")) + `<circle cx="${tipX}" cy="${tipY + 3}" r="7" fill="#6d4324"/>`;
        } else {
          plant += petals(6, 4.5, 8, bloom("#f06292")) + `<circle cx="${tipX}" cy="${tipY + 3}" r="5" fill="#fbbc04"/>`;
        }
      }
    }
    const ink = "#3b2314";
    const eyes =
      mood === "happy"
        ? `<path d="M30 76 q3 -4 6 0 M44 76 q3 -4 6 0" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>`
        : `<circle cx="33" cy="76" r="2.2" fill="${ink}"/><circle cx="47" cy="76" r="2.2" fill="${ink}"/>`;
    const mouth = { happy: "M35 82 q5 6 10 0", waiting: "M36 83 h8", droopy: "M35 85 q5 -5 10 0", sad: "M35 85 q5 -5 10 0" }[mood];
    const tear = wilt ? `<path d="M50 79 q3 5 0 6 q-3 -1 0 -6" fill="#84d8ff"/>` : "";
    return `<svg viewBox="0 0 80 94" width="72" height="85" role="img" aria-label="${kind} ${NAMES[stage]}, ${mood}">
      ${plant}
      <path d="M20 68 h40 l-6 24 h-28 z" fill="#c8693f"/><rect x="17" y="63" width="46" height="8" rx="2" fill="#e07b4c"/>
      ${eyes}<path d="${mouth}" stroke="${ink}" stroke-width="2" fill="none" stroke-linecap="round"/>${tear}
    </svg>`;
  }

  const box = document.getElementById("companion");
  if (!box) return;

  async function render() {
    const { pomodoroLog = [], pomodoroDailyGoal = 8, pomodoroGarden = [] } = await chrome.storage.local.get([
      "pomodoroLog",
      "pomodoroDailyGoal",
      "pomodoroGarden",
    ]);
    const g = PomoGame.compute(pomodoroLog, pomodoroDailyGoal);
    const stage = stageFor(g.growth);
    const mood = moodFor(g);
    box.innerHTML = `${svg(stage, mood, g.kind)}<div class="bubble"></div>`; // only our own constants in here
    box.querySelector(".bubble").textContent = line(g, mood);
    box.title = `${stage > 1 ? g.kind + " · " : ""}${NAMES[stage]} · ${g.growth}/${PomoGame.GROW_DAYS} days grown`;

    const fresh = g.plants.filter((p) => !pomodoroGarden.some((q) => q.finished === p.finished));
    const garden = [...pomodoroGarden, ...fresh].sort((a, b) => a.finished.localeCompare(b.finished));
    if (fresh.length) chrome.storage.local.set({ pomodoroGarden: garden });
    renderGarden(garden);
  }

  function renderGarden(garden) {
    const shelf = document.getElementById("garden");
    shelf.innerHTML = `<div class="label">Your garden (${garden.length})</div><div class="shelf"></div>`;
    const row = shelf.querySelector(".shelf");
    if (!garden.length) row.textContent = `Empty for now. A plant moves here after ${PomoGame.GROW_DAYS} streak days.`;
    for (const p of garden) {
      const pot = document.createElement("span");
      pot.innerHTML = svg(STAGES.length - 1, "happy", PomoGame.KINDS.includes(p.kind) ? p.kind : "daisy");
      pot.title = `${p.kind}, grown ${p.started} to ${p.finished}`;
      row.append(pot);
    }
  }

  chrome.storage.onChanged.addListener((c, a) => {
    if (a === "local" && (c.pomodoroLog || c.pomodoroDailyGoal)) render();
  });
  setInterval(render, 60000); // so it droops in the evening and resets at midnight with the panel left open
  render();
})();

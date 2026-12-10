// background.js
importScripts("config.js");

const MAX_TABS = 4;
const MUSIC_HOSTS = [
  "music.youtube.com",
  "open.spotify.com",
  "music.apple.com",
  "soundcloud.com",
  "music.amazon.com",
  "tidal.com",
  "listen.tidal.com",
  "pandora.com",
  "deezer.com",
  "bandcamp.com",
];
const EMAIL_HOSTS = [
  "mail.google.com",
  "outlook.live.com",
  "outlook.office.com",
  "outlook.office365.com",
  "mail.yahoo.com",
  "mail.aol.com",
  "mail.proton.me",
  "app.fastmail.com",
  "mail.zoho.com",
];
const MUSIC_GROUP_TITLE = "🎵";
const EMAIL_GROUP_TITLE = "📮";
const ADVISOR_GROUP_TITLE = "🧭";
const DRIVE_GROUP_TITLE = "📁";
const ADVISOR_PORT = "4747";
const DRIVE_HOSTS = ["drive.google.com", "docs.google.com", "sheets.google.com", "slides.google.com"];

function isMusicUrl(url) {
  try {
    const u = new URL(url);
    const host = u.hostname;
    if (MUSIC_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true;
    return (
      host.endsWith("youtube.com") &&
      (u.pathname === "/watch" || u.pathname === "/playlist") &&
      YOUTUBE_PLAYLIST_ALLOWLIST.has(u.searchParams.get("list"))
    );
  } catch (e) {
    return false;
  }
}

function isEmailUrl(url) {
  try {
    const host = new URL(url).hostname;
    return EMAIL_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch (e) {
    return false;
  }
}

function isAdvisorUrl(url) {
  try {
    const u = new URL(url);
    return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) && u.port === ADVISOR_PORT;
  } catch (e) {
    return false;
  }
}

function isDriveUrl(url) {
  try {
    const host = new URL(url).hostname;
    return DRIVE_HOSTS.includes(host);
  } catch (e) {
    return false;
  }
}

// Each special group holds a single tab; extra matching tabs count as misc tabs.
const GROUPS = [
  { title: MUSIC_GROUP_TITLE, color: "blue", matches: isMusicUrl },
  { title: EMAIL_GROUP_TITLE, color: "red", matches: isEmailUrl },
  { title: ADVISOR_GROUP_TITLE, color: "green", matches: isAdvisorUrl },
  { title: DRIVE_GROUP_TITLE, color: "yellow", matches: isDriveUrl },
];

// Tabs opened by Claude (Claude in Chrome) live in a tab group with "Claude" in its title.
// They never count toward MAX_TABS and are never auto-closed.
const CLAUDE_GROUP_RE = /claude/i;
async function claudeGroupIds() {
  const groups = await chrome.tabGroups.query({});
  return new Set(groups.filter((g) => CLAUDE_GROUP_RE.test(g.title || "")).map((g) => g.id));
}

async function getGroupId(title) {
  const groups = await chrome.tabGroups.query({ title });
  for (const g of groups) {
    const members = await chrome.tabs.query({ groupId: g.id });
    if (members.length) return g.id;
  }
  return null;
}

async function moveToGroup(tabId, group) {
  const groupId = await chrome.tabs.group({ tabIds: [tabId] });
  await chrome.tabGroups.update(groupId, { title: group.title, color: group.color });
}

// Returns the group this URL should claim (its group is currently empty), or null.
async function claimableGroup(url) {
  for (const g of GROUPS) {
    if (g.matches(url) && (await getGroupId(g.title)) === null) return g;
  }
  return null;
}

// ---- Pomodoro ----
const PROMPT_COOLDOWN_MS = 15 * 1000; // just enough to stop event-spam while the prompt is opening/closing
const POMODORO_URL = chrome.runtime.getURL("pomodoro.html");

let opening = false;
async function openPromptWindow() {
  if (opening) return;
  opening = true;
  try {
    await openPromptWindowInner();
  } finally {
    setTimeout(() => (opening = false), 1000);
  }
}

async function openPromptWindowInner() {
  const existing = await chrome.tabs.query({ url: POMODORO_URL });
  if (existing.length) {
    chrome.windows.update(existing[0].windowId, { focused: true });
    return;
  }
  await chrome.windows.create({ url: POMODORO_URL, type: "popup", width: 400, height: 480, focused: true });
}

async function getPomodoro() {
  const { pomodoro } = await chrome.storage.local.get("pomodoro");
  return pomodoro || null;
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== "pomodoro-end") return;
  const p = await getPomodoro();
  if (!p || p.status !== "running") return;
  await chrome.storage.local.set({ pomodoro: { ...p, status: "review" } });
  openPromptWindow();
});

// With no active pomodoro, interrupt with a goal prompt on any browser interaction.
async function maybePromptForGoal() {
  const p = await getPomodoro();
  if (p && p.status === "running") return;
  if (p && p.status === "review") return openPromptWindow(); // unanswered review: keep asking
  const { lastGoalPrompt = 0 } = await chrome.storage.local.get("lastGoalPrompt");
  if (Date.now() - lastGoalPrompt < PROMPT_COOLDOWN_MS) return;
  await chrome.storage.local.set({ lastGoalPrompt: Date.now() });
  openPromptWindow();
}

chrome.runtime.onStartup.addListener(maybePromptForGoal);

async function isOwnPromptTab(tabId) {
  try {
    const t = await chrome.tabs.get(tabId);
    return (t.url || t.pendingUrl || "").startsWith(POMODORO_URL);
  } catch (e) {
    return false;
  }
}

// Switching tabs
chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  if (await isOwnPromptTab(tabId)) return;
  maybePromptForGoal();
});

// Navigating / loading a page
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "loading" && !changeInfo.url) return;
  if ((tab.url || "").startsWith(POMODORO_URL)) return;
  maybePromptForGoal();
});

// Focusing a Chrome window (e.g. coming back from another app)
chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) return;
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (tab && (tab.url || "").startsWith(POMODORO_URL)) return;
  maybePromptForGoal();
});

chrome.tabs.onCreated.addListener(async (tab) => {
  const newUrl = tab.pendingUrl || tab.url || "";
  if (newUrl.startsWith(POMODORO_URL)) return; // never count/close our own prompt window
  maybePromptForGoal();

  const claim = await claimableGroup(tab.pendingUrl || tab.url);
  if (claim) {
    await moveToGroup(tab.id, claim);
    return;
  }

  // Claude in Chrome adds its tabs to its own group a moment after creating them.
  await new Promise((r) => setTimeout(r, 1500));
  let fresh;
  try {
    fresh = await chrome.tabs.get(tab.id);
  } catch (e) {
    return; // already closed
  }
  const claudeIds = await claudeGroupIds();
  if (claudeIds.has(fresh.groupId)) return;

  const special = new Set(claudeIds);
  for (const g of GROUPS) {
    const id = await getGroupId(g.title);
    if (id !== null) special.add(id);
  }
  const tabs = await chrome.tabs.query({ windowType: "normal" });
  const counted = tabs.filter((t) => !special.has(t.groupId));
  if (counted.length > MAX_TABS) chrome.tabs.remove(tab.id);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (!changeInfo.url) return;
  if (tab.groupId !== undefined && tab.groupId !== -1) return;
  const claim = await claimableGroup(changeInfo.url);
  if (claim) await moveToGroup(tabId, claim);
});

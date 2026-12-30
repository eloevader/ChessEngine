(() => {
  // storage.js
  var listeners = /* @__PURE__ */ new Set();
  var prefix = "chess-insights:";
  var get = async (keys) => Object.fromEntries([].concat(keys).map((k) => [k, JSON.parse(localStorage.getItem(prefix + k) ?? "null")]));
  async function set(values) {
    const changes = {};
    for (const [k, v] of Object.entries(values)) {
      localStorage.setItem(prefix + k, JSON.stringify(v));
      changes[k] = { newValue: structuredClone(v) };
    }
    for (const fn of listeners) fn(changes, "local");
  }
  globalThis.webStorage = { local: { get, set }, onChanged: { addListener: (fn) => listeners.add(fn) } };
  globalThis.webHistory = async ({ action, sites, since }) => {
    if (action === "status") return { running: historyRunner.running() };
    if (action === "pause") {
      historyRunner.pause();
      return {};
    }
    let state = (await get("historyJob")).historyJob;
    if (action === "start") {
      const profiles = await get(sites.map((s) => "insightsUser-" + s));
      const accounts = Object.fromEntries(sites.map((s) => [s, profiles["insightsUser-" + s]]));
      if (sites.some((s) => !/^[a-z0-9_-]{2,50}$/i.test(accounts[s]))) throw Error("Save a valid username first.");
      const end = Date.now();
      state = { sites, accounts, since, end, until: end, index: 0, done: 0, existing: 0, skipped: 0 };
    }
    if (!state?.sites?.length) throw Error("No unfinished import.");
    historyRunner.start(state, (historyJob) => set({ historyJob }));
    return {};
  };
})();

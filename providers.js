// Which league sites people can connect. The ESPN and Yahoo code is still in place but switched off.
// To bring one back, add it to `enabled` and follow "Sleeper only" in FEATURE-COVERAGE.md.
window.FFOProviders = {
  enabled: ["sleeper"],
  labels: { sleeper: "Sleeper", espn: "ESPN", yahoo: "Yahoo" },
  isOn(provider) { return this.enabled.includes(provider); },
  isPaused(provider) { return Object.hasOwn(this.labels, provider) && !this.isOn(provider); },
  // What the connection form should select: with a single provider there is nothing to choose.
  pick(provider) { return this.isOn(provider) ? provider : this.enabled.length === 1 ? this.enabled[0] : ""; }
};

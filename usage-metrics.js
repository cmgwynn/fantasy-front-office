(() => {
  const KEY = "fantasy-front-office:usage-consent:v1";
  const BETA_KEY = "fantasy-front-office:usage-beta-agreement:v1";
  const AGE_KEY = "fantasy-front-office:age-confirmed:v1";
  const EVENTS = new Set(["visit", "demo_start", "connect_start", "connect_success", "connect_failure", "tool_open", "recommendation_review", "first_recommendation_review", "return_week"]);
  const PROVIDERS = new Set(["none", "sleeper", "espn", "yahoo", "demo"]);
  const TOOLS = new Set(["none", ...[...document.querySelectorAll(".nav-btn")].map(button => button.dataset.tab)]);
  const privacySignal = navigator.globalPrivacyControl === true || navigator.doNotTrack === "1";
  const seen = new Set();
  const ONCE_PER_PAGE = new Set(["visit", "return_week", "first_recommendation_review"]);
  let preference = null;
  let agreement = false;
  let ageConfirmed = false;
  let storageBlocked = false;
  let checking = true;
  let available = false;
  let eligible = false;
  let availability;
  let enabled = false;
  let dialog;
  function report(error) {
    const message = `Usage measurement unavailable: ${error.message}`;
    console.warn(message);
    if (dialog?.open) dialog.querySelector("[role=status]").textContent = message;
  }
  try {
    preference = localStorage.getItem(KEY);
    agreement = localStorage.getItem(BETA_KEY) === "yes";
    ageConfirmed = localStorage.getItem(AGE_KEY) === "yes";
  } catch (error) { report(error); }
  // A browser privacy signal means nothing is measured, so only the 18+ confirmation is needed.
  const accepted = () => privacySignal ? ageConfirmed || (agreement && preference === "yes") : agreement && preference === "yes";
  const isAllowed = () => available && eligible && accepted();
  function accessMessage() {
    if (checking) return "Checking that you're in the US. This takes a moment.";
    if (!available) return "We couldn't check your location, so connecting is paused. Check your internet connection, turn off any content blocker for this site, then try again.";
    if (!eligible) return "Connecting only works in the US for now, and your connection looks like it's outside the US. If you use a VPN, turn it off and try again.";
    if (isAllowed()) return "Connected access enabled.";
    return privacySignal ? "Tick the box to turn on connecting." : "Accept the agreement to enable sync.";
  }
  function acceptedMessage(container) {
    const saved = storageBlocked ? "Accepted for this visit. Your browser won't save it, so you'll be asked again next time." : "Accepted.";
    if (!container.closest("#connectionForm")) return `${saved} You can continue.`;
    const provider = document.querySelector("#providerSelect")?.value;
    const next = !provider ? "Now choose your provider above." : provider === "yahoo" ? "Now choose your Yahoo file above." : "Now fill in the box above and connect.";
    return `${saved} ${next}`;
  }
  function renderConnectionChoices() {
    document.querySelectorAll("[data-usage-connect]").forEach(container => {
      if (!container.querySelector("[data-usage-connect-choice]")) {
        const choice = privacySignal
          ? "<strong>I am 18 or older</strong><small>Your browser asks sites not to track you, so we don't measure your usage. US-only.</small>"
          : "<strong>I agree to limited usage measurement (18+)</strong><small>Event, provider and tool names only. No usernames, league IDs or rosters. US-only. Withdrawing pauses tools, not saved plans.</small>";
        container.innerHTML = `<p class="usage-connect-heading">Required to sync a league</p><label class="usage-connect-choice"><input type="checkbox" data-usage-connect-choice><span>${choice}</span></label><p class="usage-connect-status" role="status"></p><button type="button" class="btn-builder-action usage-connect-retry" data-usage-retry hidden>Try again</button><button type="button" class="link-button" data-usage-settings>Read usage privacy and terms</button>`;
      }
      const input = container.querySelector("[data-usage-connect-choice]");
      const blocked = !checking && (!available || !eligible);
      input.checked = isAllowed();
      input.disabled = !available || !eligible;
      container.classList.toggle("is-agreed", isAllowed());
      container.classList.toggle("is-blocked", blocked);
      container.querySelector("[data-usage-retry]").hidden = !blocked;
      container.querySelector(".usage-connect-heading").textContent = isAllowed() ? (privacySignal ? "Age confirmed" : "Usage agreement accepted") : blocked ? "Connecting is paused" : "Required to sync a league";
      container.querySelector(".usage-connect-status").textContent = isAllowed() ? acceptedMessage(container) : accessMessage();
    });
    const requirement = document.getElementById("usageSyncRequirement");
    if (requirement) requirement.textContent = isAllowed() ? "Agreement accepted. Sync is available." : "Sync is disabled until you accept the agreement below.";
    document.querySelectorAll("#syncBtn, #yahooImportFile, [data-usage-continue]").forEach(button => {
      const provider = document.querySelector("#providerSelect")?.value;
      const providerUnavailable = button.id === "syncBtn" && !["sleeper", "espn"].includes(provider);
      button.disabled = !isAllowed() || providerUnavailable || button.dataset.syncBusy === "true";
      button.setAttribute("aria-describedby", "usageSyncRequirement");
    });
  }
  function updateAccess() {
    const wasEnabled = enabled;
    enabled = isAllowed();
    renderConnectionChoices();
    document.dispatchEvent(new CustomEvent("ffo:usage-access", { detail: { allowed: enabled } }));
    if (enabled && !wasEnabled) startVisit();
  }
  async function requestEligibility() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch("/api/usage", { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("The measurement service is temporarily unavailable; connected access is paused.");
      return response.headers.get("X-FFO-Connected-Beta") === "eligible";
    } finally { clearTimeout(timer); }
  }
  function checkAvailability() {
    if (!availability) availability = (async () => {
      checking = true;
      if (!isAllowed()) renderConnectionChoices();
      try {
        // Phones often drop the first request on a weak signal, so try twice.
        try { eligible = await requestEligibility(); }
        catch { eligible = await requestEligibility(); }
        available = true;
      } catch (error) {
        available = false;
        eligible = false;
        report(error);
      }
      checking = false;
      updateAccess();
      return isAllowed();
    })();
    return availability;
  }
  function recheck() {
    availability = null;
    return checkAvailability();
  }
  function saveAgreement(value) {
    if (value && (!available || !eligible)) throw new Error(accessMessage());
    if (value) {
      // The person has accepted, so a browser that blocks storage only loses it between visits.
      storageBlocked = false;
      try {
        if (privacySignal) localStorage.setItem(AGE_KEY, "yes");
        else {
          localStorage.setItem(KEY, "yes");
          localStorage.setItem(BETA_KEY, "yes");
        }
      } catch (error) {
        storageBlocked = true;
        console.warn(`Agreement not saved on this browser: ${error.message}`);
      }
      if (privacySignal) ageConfirmed = true;
      else { preference = "yes"; agreement = true; }
    } else {
      preference = "no";
      agreement = false;
      ageConfirmed = false;
      updateAccess();
      localStorage.removeItem(AGE_KEY);
      localStorage.removeItem(BETA_KEY);
      localStorage.setItem(KEY, "no");
      localStorage.removeItem(`${KEY}:last-visit`);
    }
    seen.clear();
    updateAccess();
  }
  async function checkAccess() {
    await checkAvailability();
    return isAllowed();
  }
  async function requireConnectionAccess({ refresh = false } = {}) {
    await (refresh ? recheck() : checkAvailability());
    if (!isAllowed()) {
      renderConnectionChoices();
      document.dispatchEvent(new CustomEvent("ffo:usage-access", { detail: { allowed: false, requested: true } }));
    }
    return isAllowed();
  }
  async function track(event, { provider = "none", tool = "none" } = {}) {
    if (privacySignal || !enabled || !EVENTS.has(event) || !PROVIDERS.has(provider) || !TOOLS.has(tool)) return;
    const key = ONCE_PER_PAGE.has(event) ? event : `${event}:${provider}:${tool}`;
    if (ONCE_PER_PAGE.has(event) && seen.has(key)) return;
    if (ONCE_PER_PAGE.has(event)) seen.add(key);
    try {
      const response = await fetch("/api/usage", {
        method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event, provider, tool })
      });
      if (!response.ok) throw new Error(`server returned ${response.status}`);
      if (event === "recommendation_review") await track("first_recommendation_review", { provider, tool });
    } catch (error) { seen.delete(key); report(error); }
  }
  function startVisit() {
    if (privacySignal) return;
    track("visit");
    try {
      const previous = Number(localStorage.getItem(`${KEY}:last-visit`));
      const week = Math.floor(Date.now() / (7 * 86400000));
      if (previous && week > previous) track("return_week");
      localStorage.setItem(`${KEY}:last-visit`, String(week));
    } catch (error) { report(error); }
  }
  async function open() {
    if (!dialog) {
      dialog = document.createElement("dialog");
      dialog.className = "share-dialog usage-dialog";
      dialog.setAttribute("aria-labelledby", "usageTitle");
      dialog.innerHTML = `<div class="share-dialog-head"><h3 id="usageTitle">Usage privacy and terms</h3><button type="button" class="share-dialog-close" aria-label="Close">×</button></div><div class="usage-dialog-body"><p>Syncing and connected tools require limited usage measurement for this US-only beta, ages 18+. This is a condition of access, not an optional feature or a claim that measurement is technically necessary to sync a league. You can decline and use the public information pages.</p><div class="usage-disclosure"><h4>What gets shared</h4><p>Event names, provider type and tool names, such as opening a tool or a connection failing.</p><h4>What stays private</h4><p>No usernames, league IDs, rosters, URL parameters or visitor IDs are included in usage events.</p></div><p class="usage-dialog-note">Separate from Cloudflare page-visit analytics. Cloudflare still handles ordinary network metadata. If your browser sends a privacy signal, nothing is measured and you only confirm you are 18 or older. Non-US or unknown locations pause connected access. Withdrawing agreement pauses syncing and connected tools but does not delete your local plans. <a href="/privacy">Full privacy notice</a> · <a href="/terms">Terms</a>.</p><label class="usage-consent" for="usageConsent"><input type="checkbox" id="usageConsent"><span><strong>${privacySignal ? 'I am 18 or older (usage is not measured)' : 'I agree to required limited usage measurement (18+)'}</strong><small>Uncheck and save to withdraw and pause connected access.</small></span></label><p class="usage-dialog-status" role="status"></p></div><div class="share-dialog-actions"><button type="button" class="btn-builder-action" data-usage-save>Save agreement</button></div>`;
      document.body.append(dialog);
      dialog.querySelector(".share-dialog-close").addEventListener("click", () => dialog.close());
      dialog.querySelector("[data-usage-save]").addEventListener("click", () => {
        try {
          saveAgreement(dialog.querySelector("#usageConsent").checked);
          dialog.querySelector("[role=status]").textContent = isAllowed() ? storageBlocked ? "Accepted for this visit. Your browser won't save it." : "Agreement saved. Sync is now available." : "Agreement withdrawn. Connected tools are paused; local plans remain on this device.";
        } catch (error) { report(error); }
      });
    }
    dialog.querySelector("#usageConsent").checked = isAllowed();
    dialog.querySelector("#usageConsent").disabled = !available || !eligible;
    dialog.querySelector("[role=status]").textContent = accessMessage();
    dialog.showModal();
    await recheck();
    dialog.querySelector("#usageConsent").disabled = !available || !eligible;
    dialog.querySelector("[role=status]").textContent = accessMessage();
  }
  document.addEventListener("click", event => {
    if (event.target.closest("[data-usage-settings]")) open();
    if (event.target.closest("[data-usage-retry]")) recheck();
  });
  // Recover without a reload once the phone is back online or the page is reopened.
  const recheckIfUnavailable = () => { if (!checking && (!available || !eligible)) recheck(); };
  window.addEventListener("online", recheckIfUnavailable);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) recheckIfUnavailable(); });
  document.addEventListener("change", event => {
    if (!event.target.matches("[data-usage-connect-choice]")) return;
    try { saveAgreement(event.target.checked); }
    catch (error) { report(error); renderConnectionChoices(); }
  });
  window.FFOUsage = Object.freeze({ track, isAllowed, checkAccess, requireConnectionAccess, accessMessage, mountConnectionChoices: renderConnectionChoices });
  renderConnectionChoices();
  checkAvailability();
})();

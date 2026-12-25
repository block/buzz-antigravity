import { activityFixtures, groupedCatalog, longCatalog, longProject, visualCatalog } from "./visual-data.mjs";

const state = globalThis.__BUZZ_VISUAL_STATE__;
const config = { scope: "channel" };

const auth = (method, project = "", location = "") => ({ method, project, location });
const google = auth("oauth-personal");
const apiKey = auth("gemini-api-key");
const enterprise = auth("oauth-business", "lantern-demo", "us-central1");
const platform = auth("agent-platform", "lantern-demo", "us-central1");
const signedIn = (method, models = true) => ({ auth: method, signedIn: true, models });
const signedOut = (method) => ({ auth: method, signedIn: false, models: false });
const fresh = { account: null };
const out = (method, more) => ({ account: signedOut(method), ...more });

const states = {
  "settings-checking": { version: "checking" },
  "settings-missing": { version: null, ...fresh },
  "create-missing": { version: null, ...fresh },
  "settings-installing": { version: null, install: "pending", ...fresh },
  "settings-install-failed": { version: null, install: "failed", ...fresh },
  "settings-install-binary-missing": { version: null, install: "not-found", ...fresh },
  "settings-install-succeeded": { version: null, install: "ok", ...fresh },
  "settings-outdated": { version: "1.5.0", ...fresh },
  "update-available": { version: "1.5.12", releaseVersion: "1.5.15" },

  "create-signed-out": fresh,
  "create-signed-in": {},
  "create-instructions-long": {},
  "create-sign-in-dialog": fresh,
  "create-sign-in-dialog-method-menu": fresh,
  "create-sign-in-dialog-api-key-missing": out(apiKey, { shellKey: "" }),
  "thread-sign-in-required": { prompt: "expired" },

  "settings-models-signed-in": {},
  "settings-models-signed-out": fresh,
  "settings-models-empty": { account: signedIn(apiKey, false) },
  "settings-models-long": { account: signedIn(apiKey, longCatalog) },
  "settings-models-long-open": { account: signedIn(apiKey, longCatalog) },
  "settings-models-grouped-open": { account: signedIn(apiKey, groupedCatalog) },
  "settings-model-unavailable": { config: { model: "lantern-classic", effort: "retired" }, account: signedIn(apiKey, visualCatalog) },

  "account-method-menu": fresh,
  "account-signed-out-google": out(google),
  "account-signed-out-api-key": out(apiKey),
  "account-signed-out-platform": out(platform),
  "account-signed-out-enterprise": out(enterprise),
  "account-platform-needs-project": out(auth("agent-platform")),
  "account-enterprise-needs-project": out(auth("oauth-business")),
  "account-browser": out(enterprise, { authenticate: "pending" }),
  "account-browser-google": out(google, { authenticate: "pending" }),
  "account-verifying": out(apiKey, { authenticate: "pending" }),
  "account-refreshing": { account: signedIn(apiKey), authenticate: "pending" },
  "account-api-key-missing": out(apiKey, { shellKey: "" }),
  "account-shell-read-failed": out(apiKey, { shellKey: null }),
  "account-credentials-rejected": out(platform, { authenticate: "rejected" }),
  "account-verification-required": out(google, { authenticate: "verification" }),
  "account-no-models": out(apiKey, { models: "none" }),
  "account-profile-failed": out(apiKey, { profile: "failed" }),
  "account-signed-in": { account: signedIn(apiKey) },
  "account-signed-in-google": { account: signedIn(google) },
  "account-signed-in-enterprise": { account: signedIn(auth("oauth-business", "lantern-demo", "global")) },
  "account-signed-in-platform": { account: signedIn(platform) },
  "account-long-project": { account: signedIn(auth("agent-platform", longProject, "us-central1")) },
  "account-sign-out-confirm": { account: signedIn(apiKey) },
  "account-signing-out": { account: signedIn(apiKey), logout: "pending" },
  "account-logout-unsupported": { account: signedIn(apiKey), logout: "unsupported" },
  "account-signed-out-after-sign-out": { account: signedIn(apiKey) },
  "account-from-agent-settings": fresh,

  "settings-saving": { save: "pending" },
  "settings-save-failed": { save: "failed" },
  "activity-working": { prompt: "working" },
  ...Object.fromEntries(
    Object.entries(activityFixtures).map(([name, activity]) => [
      name,
      { activity, ...(name === "activity-subagent" && { subagent: true }) },
    ]),
  ),
  "thread-reply": { config: { scope: "thread" } },
};

const fixture = states[state] ?? {};
globalThis.__AGY_DEMO_FIXTURE__ = { ...fixture, config: { ...config, ...fixture.config } };
await import("./mocks.mjs");

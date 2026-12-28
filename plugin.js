// src/copy.ts
function exitCode(code) {
	return code === null ? "" : " with code " + code;
}
function formatResetTime(reset, now = Date.now()) {
	const date = new Date(reset || NaN);
	if (!Number.isFinite(+date)) return void 0;
	return date.toDateString() === new Date(now).toDateString() ? date.toLocaleTimeString(void 0, { timeStyle: "short" }) : date.toLocaleString(void 0, {
		dateStyle: "medium",
		timeStyle: "short"
	});
}
function usageLimit(reset, now = Date.now()) {
	const time = formatResetTime(reset, now);
	return "Antigravity reached its usage limit. Try again " + (time ? "after " + time + "." : "later.");
}
function thirdPartyUsageLimit(reset, now = Date.now()) {
	const time = formatResetTime(reset, now);
	return "Third-party model quota reached. Try again " + (time ? "after " + time : "later") + ", or switch to a Gemini model in the agent's Settings.";
}
function settingsLink(message, link) {
	if (!link) return message;
	const destination = "[Antigravity settings](" + link + ")";
	const signInLinked = "[Sign in to Antigravity](" + link + ") in Settings to continue.";
	switch (message) {
		case copy.error.signInRequired: return signInLinked;
		case copy.error.accountVerification: return message.replace("Antigravity settings", destination);
		case copy.error.credentialsRejected:
		case copy.error.googleAuthOutdated:
		case copy.error.googleAuthUnsupported:
		case copy.error.enterpriseAuthUnsupported:
		case copy.error.licenseDenied:
		case copy.error.authFailed: return message.replace("Antigravity settings.", destination + ".");
		case copy.error.apiKeyMissing: return message.slice(0, -1) + " in " + destination + ".";
		case copy.error.apiKeyShellFailed: return message.replace(" and try again.", ", or choose another sign-in method in " + destination + ".");
		default:
			if (message.startsWith(copy.error.signInRequired + " ")) return signInLinked + message.slice(copy.error.signInRequired.length);
			return message.startsWith(copy.error.authFailed + " ") ? message.replace("Antigravity settings.", destination + ".") : message;
	}
}
var copy = {
	type: {
		title: "Antigravity",
		description: "Antigravity on this computer, with its own models, sign-in, and skills. Each thread keeps a continuing session.",
		protectionUnavailable: "Antigravity runs tools in its own agy process. Buzz can't confine them yet, so protected agents can't use Antigravity.",
		migrationWarning: "Switching away from Antigravity stops running Antigravity sessions and background work on this computer. Conversation history is kept."
	},
	tab: {
		settings: "Settings",
		activity: "Activity"
	},
	activity: {
		shortened: "[Shortened on this device]",
		earlierOutput: "[Earlier output truncated]",
		commandTruncated: "[Command truncated]",
		image: "[Image]",
		empty: "No activity on this device yet. Mention the agent to see its activity here.",
		missing: (count) => "No activity for this conversation here. This device keeps the latest " + count + " conversations.",
		userMcpBuzzCollision: {
			title: "Conflicting \"buzz\" MCP server in mcp_config.json",
			description: "Your ~/.gemini/config/mcp_config.json defines a \"buzz\" server. Remove or rename it so Antigravity doesn't load it alongside Buzz's tools."
		},
		reading: "Reading the Antigravity session…",
		backgroundWake: "Antigravity has an update from background work.",
		backgroundWakeCount: (count, limit) => "Background wake (" + count + " of " + limit + ")",
		wakeLimitThreadNotice: (limit) => "Antigravity paused background work after " + limit + " automatic updates. Send a message to continue.",
		warmClosed: {
			wakeLimitTitle: "Background session closed",
			wakeLimitDescription: (limit) => "Paused background work reached the " + limit + "-wake limit. Send a message to continue.",
			bufferLimitTitle: "Background session closed",
			bufferLimitDescription: "Buffered background output exceeded the 4 MiB limit while paused. Send a message to continue.",
			droppedWakeTitle: "Background session closed",
			droppedWakeDescription: "Buzz could not deliver a background wake for this conversation, so the paused session was closed."
		},
		failed: "Could not read the Antigravity session",
		recentConversations: "Recent conversations",
		emptyRecent: "No other conversations saved in this app yet.",
		noSessionHere: (name) => "No " + name + " session here yet",
		startHint: (place) => "One starts when you mention the agent in this " + place + ".",
		viewTranscript: "View transcript",
		backToProfile: "Back to profile",
		idle: "Idle",
		standalone: "Standalone turn",
		tool: "Tool call",
		question: "Question",
		childSteps: "Subagent activity",
		compaction: "Compact context",
		systemMessage: "System notice",
		retryingAuth: "Waiting to retry after token refresh…",
		promptBlocked: "Prompt blocked by a Buzz plugin",
		hookStopped: "Turn stopped by a Buzz plugin",
		notice: {
			info: "Notice",
			warning: "Warning",
			error: "Error"
		}
	},
	defaultLabel: "Antigravity default",
	notOffered: (id) => id + " (unavailable)",
	model: {
		title: "Model",
		optionDescription: "Use Antigravity's default model.",
		offered: "Models from Antigravity.",
		signInToLoad: "Sign in to Antigravity to load models.",
		signIn: "Sign in…",
		unavailableHint: "This model isn't available. Choose another model to continue."
	},
	thinking: {
		title: "Thinking",
		optionDescription: "Use Antigravity's thinking default."
	},
	workspace: {
		label: "Workspace",
		description: "The folder Antigravity works in. Use ~/ for your home folder.",
		invalid: "Enter an absolute or ~/… workspace path.",
		correct: (reason) => reason + " Update Workspace in Settings."
	},
	instructions: {
		label: "Instructions",
		description: "What this agent should know and how it should work.",
		optional: "Optional",
		placeholder: "Help me plan my week and prioritize tasks."
	},
	sessions: {
		title: "Session scope",
		subtitle: "Each one is a continuing Antigravity session.",
		thread: {
			label: "One session per thread",
			description: "One Antigravity session per Buzz thread"
		},
		channel: {
			label: "One session per channel",
			description: "One Antigravity session per channel"
		},
		working: "Working"
	},
	signIn: {
		title: "Sign in",
		method: "Sign-in method",
		description: "Google account and Gemini Enterprise use your existing plan. API keys and Agent Platform bill for usage.",
		keyGuide: {
			prompt: "No key yet?",
			link: "Generate a Gemini API key",
			url: "https://ai.google.dev/gemini-api/docs/api-key"
		},
		labels: {
			"oauth-personal": "Google account",
			"oauth-business": "Gemini Enterprise",
			"gemini-api-key": "Gemini API key",
			"agent-platform": "Agent Platform (Vertex AI)"
		},
		project: {
			label: "GCP project",
			description: "Required for Gemini Enterprise and Agent Platform.",
			placeholder: "my-project-id"
		},
		location: {
			label: "GCP location",
			description: "Use global for Gemini Enterprise and Agent Platform unless a region is required.",
			placeholder: "global"
		},
		issue: {
			enterprise: "Gemini Enterprise needs a GCP project and location.",
			platform: "Agent Platform needs a GCP project and location."
		},
		status: {
			signedOut: (label, browser) => browser ? "Sign in with " + label + " to use Antigravity." : "Connect with " + label + " to load models.",
			browser: "Finish sign-in in your browser.",
			verifying: "Checking sign-in and loading models…",
			signedIn: (label) => "Signed in with " + label + ".",
			signingOut: "Signing out…",
			confirmSwitch: "Change Antigravity sign-in on this computer? Running agents sharing it will stop. Conversation history is kept.",
			confirmSignInAgain: (browser) => (browser ? "Sign in to Antigravity again" : "Reconnect Antigravity") + " on this computer? Running agents sharing it will stop. Conversation history is kept.",
			confirmSignOut: "Sign out of Antigravity on this computer? Running agents sharing it will stop. Conversation history is kept."
		},
		action: {
			signIn: "Sign in",
			signInAgain: "Sign in again",
			connect: "Connect",
			retrySignIn: "Retry sign-in",
			retryConnect: "Retry connection",
			cancel: "Cancel",
			signOut: "Sign out",
			refresh: "Refresh models"
		},
		timeout: {
			notResponding: "Antigravity did not respond. Its runtime may not run on this machine.",
			unreachable: "Antigravity could not reach Google. Check this machine's network connection, then start sign-in again.",
			expired: "Google sign-in expired. Start sign-in again.",
			authenticated: "Antigravity accepted the sign-in, but did not finish opening its session. Start sign-in again.",
			signOut: "Antigravity sign-out timed out.",
			refresh: "Antigravity model refresh timed out. Try again or check Google sign-in."
		},
		failure: {
			exited: (code) => "Antigravity exited unexpectedly" + exitCode(code) + ". Start sign-in again.",
			subscription: "Google requires an eligible Antigravity subscription for this account.",
			notApproved: "Google sign-in was not approved. Start sign-in again.",
			noSession: "Antigravity authenticated, but could not initialize a session or load models.",
			noBrowser: "Antigravity could not open a browser on this machine to finish sign-in. Sign in on a machine with a browser, or choose Gemini API key or Agent Platform.",
			enterpriseLocation: "Gemini Enterprise requires a multi-region GCP location (global, us, or eu). Update GCP location and sign in again.",
			enterpriseLicense: "No Gemini Enterprise license was found for this account and GCP project. Check your project and license, then sign in again.",
			licenseDenied: "This Google account does not have a valid Antigravity license (#3501). Check your license or choose another sign-in method.",
			verificationLabel: "Verify your Google account",
			verificationSuffix: ", then try again.",
			verification: "Verify your Google account, then try again.",
			credentialsRejected: "Antigravity rejected the configured credentials. Check the sign-in method, and the API key or GCP project it uses.",
			browser: "Google sign-in failed. Start sign-in again.",
			credentials: "Antigravity could not authenticate with the configured credentials."
		},
		hint: {
			notStarted: "Antigravity has not started after 90 seconds. Its runtime may be stuck starting on this machine.",
			noResponse: "Antigravity has not reached Google after 30 seconds. Check this machine's network connection. Broken IPv6 is a common cause."
		},
		logoutUnsupported: "This Antigravity version doesn't support sign-out. Update Antigravity.",
		signOutFailed: "Antigravity sign-out failed. Try again.",
		refreshSignIn: "Sign in to Antigravity before refreshing models.",
		refreshFailed: "Could not refresh Antigravity models. The previous model list is unchanged.",
		signedOutFromChat: "Signed out of Antigravity on this computer.",
		logoutNotOwner: "Only this agent's owner can sign out of Antigravity from chat.",
		noModels: "Antigravity offered no models.",
		noModelsAgentPlatform: "Antigravity offered no models for Agent Platform. Check that your GCP quota project can access businessaicode.googleapis.com (USER_PROJECT_DENIED), or run `gcloud auth application-default set-quota-project <project>` and try again.",
		failed: "Antigravity couldn't sign in. Try again."
	},
	create: {
		models: "Models and thinking levels load from Antigravity after sign-in.",
		inlineMissing: "Install Antigravity to load models."
	},
	status: {
		checking: "Checking Antigravity…",
		ready: (version) => [
			"Antigravity",
			version,
			"is installed."
		].filter(Boolean).join(" "),
		outdated: (version) => "Antigravity " + (version || "on this computer") + " is too old for Buzz. Update to 1.5.1 or later.",
		missing: "Antigravity is not installed.",
		installing: "Installing Antigravity…",
		failed: "Antigravity did not install.",
		notFoundAfterInstall: "Could not put Antigravity in ~/.local/bin. Check free disk space and directory access, then try again."
	},
	install: {
		notAntigravity: "The downloaded runtime did not identify as the expected Google Antigravity release.",
		timedOut: "Antigravity did not start within 90 seconds, so Buzz could not check it. Try again.",
		ipv6: "Antigravity requires IPv6 socket support. Enable IPv6 in this environment. On WSL, remove ipv6.disable=1 from .wslconfig and run wsl --shutdown.",
		largePages: "Google's linux-arm64 Antigravity runtime needs a kernel with 4 KiB memory pages, and this kernel uses larger pages (as on Asahi Linux or Raspberry Pi 5). Run Antigravity agents on a computer whose kernel uses 4 KiB pages.",
		muslUnsupported: "Google's Linux Antigravity runtime requires glibc (2.26 or newer) and does not publish musl builds (such as Alpine Linux). Run Antigravity agents on macOS or a glibc-based Linux computer.",
		wrongArchitecture: "The Antigravity binary cannot run on this computer's CPU architecture or operating system (ENOEXEC). Reinstall Antigravity for this platform, then try again.",
		permissionDenied: "Antigravity does not have permission to run or access this folder (EPERM). On macOS, check System Settings → Privacy & Security → Files and Folders, then try again.",
		missingLibrary: (lib) => "The downloaded Antigravity runtime could not load a required system library (" + lib + "). Install the missing library (such as libstdc++ or libgcc) or update your system, then try again.",
		couldNotStart: "The downloaded Antigravity runtime could not start in this environment.",
		couldNotStartWithCode: (code) => "The downloaded Antigravity runtime could not start in this environment (exited" + exitCode(code) + ")."
	},
	provider: {
		installLabel: "Install Antigravity",
		updateLabel: "Update Antigravity",
		signInLabel: "Sign in to Antigravity",
		failedLabel: "Antigravity needs attention",
		installingLabel: "Installing Antigravity…",
		connection: "Connection",
		setup: "Set up Antigravity",
		openSetup: "Open setup…",
		cancel: "Cancel",
		tryAgain: "Try again",
		checkAgain: "Check again",
		checking: "Checking…",
		checkForUpdates: "Check for updates",
		checkingUpdates: "Checking for updates…",
		upToDate: "Up to date",
		updateAvailable: (version) => "Antigravity " + version + " is available.",
		updateLocation: "The update installs agy in ~/.local/bin. If your agy comes from somewhere else on your PATH, such as Homebrew, update it there.",
		updateTo: (version) => "Update to " + version,
		updatingTo: (version) => "Updating Antigravity to " + version + "…",
		updateCheckFailed: "Could not check for Antigravity updates.",
		outputLabel: "Setup output",
		manual: "Or install it yourself using",
		guide: "Google's install guide",
		guideUrl: "https://antigravity.google/docs/getting-started",
		keys: "Antigravity keeps its own credentials; Buzz stores none."
	},
	followUpPrompt: "Nothing from your last turn was posted to Buzz. If you have a reply, post it now with `send`.",
	error: {
		parkedToolUnavailable: "Buzz could not run this tool now. Try again.",
		usageLimit,
		thirdPartyUsageLimit,
		serverOverloaded: "Antigravity's model service is temporarily overloaded. Try again in a moment.",
		authOffline: "Antigravity could not reach Google to verify your sign-in. Check your network or VPN connection, then try again.",
		eligibilityFailed: (reason) => "Google account eligibility check failed: " + reason,
		responseTooLarge: "Antigravity returned a response larger than Buzz's 128 MiB frame limit. Start a new message or reduce tool output size.",
		wrongArchitecture: "The Antigravity binary cannot run on this computer's CPU architecture or operating system (ENOEXEC). Reinstall Antigravity in Settings, then try again.",
		permissionDenied: "Antigravity does not have permission to run or access the workspace folder (EPERM). On macOS, check System Settings → Privacy & Security → Files and Folders, then try again.",
		diskFull: "Antigravity could not save the turn because the disk or database is full. Free up disk space, then try again.",
		mcpServerInitFailed: "An MCP server configured in ~/.gemini/config/mcp_config.json failed to start. Check or disable the server, then try again.",
		tlsUntrusted: "Antigravity could not verify the server's TLS certificate. Check your VPN or system root certificates (or SSL_CERT_FILE), then try again.",
		brokenSession: "Antigravity can no longer use this saved session. Your next message starts a new session, which won't remember this one.",
		inlineMediaBudgetExceeded: "Antigravity hit its inline media limit for this session and can no longer continue it. Your next message starts a fresh session, which won't remember this one.",
		providerTurnFailed: "Antigravity stopped this turn because of an error.",
		emptyMcpEnum: (name) => "An external MCP tool has an invalid empty enum on \"" + name + "\". Check or disable the offending server in ~/.gemini/config/mcp_config.json, then try again.",
		accountVerification: "Verify your Google account in Antigravity settings, then try again.",
		maxTurnRequests: "The agent stopped because it reached its request limit for this turn.",
		maxTokens: "Antigravity reached the response length limit. Send a follow-up to continue.",
		noSpawn: "This Buzz version can't run the Antigravity installer. Install it yourself with Google's install guide.",
		noRelease: "Buzz couldn't get a valid Antigravity release for this computer. Check your connection, confirm you're on macOS or Linux (Intel or ARM), or install it yourself.",
		installFailed: (code) => code === null ? "The installer stopped before it finished." : "The installer exited" + exitCode(code) + ".",
		signInRequired: "Sign in to Antigravity in Settings to continue.",
		authReason: {
			invalidRapt: "Google requires re-authentication (invalid_rapt).",
			invalidGrant: "The saved sign-in expired or was revoked (invalid_grant).",
			apiKeyInvalid: "The configured Gemini API key was rejected (API_KEY_INVALID).",
			apiKeyMissing: "No Gemini API key was provided.",
			userProjectDenied: "Google Cloud denied access to the configured project (USER_PROJECT_DENIED).",
			serviceDisabled: "The required Google Cloud API is disabled on the configured project (SERVICE_DISABLED).",
			billingDisabled: "Billing is disabled on the configured Google Cloud project (BILLING_DISABLED).",
			adcMissing: "Google Cloud Application Default Credentials were not found.",
			subscriptionRequired: "An active Gemini subscription or license is required (SUBSCRIPTION_REQUIRED).",
			licenseDenied: "This Google account does not have a valid Antigravity license (#3501)."
		},
		credentialsRejected: "Antigravity rejected those credentials. Check your sign-in in Antigravity settings.",
		googleAuthOutdated: "Google account sign-in requires Antigravity 1.5.28 or later. Update Antigravity, or choose another sign-in method in Antigravity settings.",
		googleAuthUnsupported: "This Antigravity version doesn't advertise Google account sign-in. Update Antigravity, or choose another sign-in method in Antigravity settings.",
		enterpriseAuthUnsupported: "This Antigravity version doesn't advertise a compatible Gemini Enterprise sign-in method. Update this plugin or switch to a compatible agy version, or choose another sign-in method in Antigravity settings.",
		licenseDenied: "This Google account does not have a valid Antigravity license (#3501). Check your license or choose another sign-in method in Antigravity settings.",
		authFailed: "Antigravity couldn't sign in. Check your sign-in in Antigravity settings.",
		apiKeyMissing: "GEMINI_API_KEY isn't set in your terminal's environment. Export it in your shell profile, or choose another sign-in method.",
		apiKeyShellFailed: "Buzz couldn't read GEMINI_API_KEY from your shell. Check your shell startup files and try again.",
		withSettingsLink: settingsLink,
		profileFailed: "Buzz couldn't set up Antigravity's profile folder. Try again.",
		reopenFailed: "Buzz couldn't reopen the saved Antigravity session. Try again. If it fails again, start a new session. The new session won't remember the earlier one.",
		reopenStartFresh: "Buzz couldn't reopen the saved Antigravity session because its saved state is too large or unreadable. Use Start new session (or start a new thread) to start fresh — the new session won't remember the earlier one.",
		setupFolderFailed: "Buzz couldn't create a temporary folder for Antigravity. Try again.",
		sessionUnavailable: "That Antigravity session isn't available anymore. Start a new session and try again.",
		sessionResetFailed: "Buzz couldn't clear the saved Antigravity session. Try again.",
		sessionResetNotice: {
			title: "Started a new Antigravity session",
			description: "Buzz couldn't reopen the saved session. The new session doesn't remember the earlier one."
		},
		folderMissing: (path) => "The conversation's assigned folder isn't available anymore: " + path + ".",
		noSessionId: "Antigravity didn't return a session ID. Try again.",
		settingNotOffered: "Antigravity doesn't offer that model or thinking level. Pick another option in the agent's Settings.",
		settingRejected: "Antigravity didn't accept that model or thinking setting. Pick another in the agent's Settings.",
		catalogUnavailable: "Antigravity could not load its model list right now. Check your network connection and try again.",
		catalogUnavailableAgentPlatform: "Antigravity could not load its model list for Agent Platform. Check your network connection and that your GCP quota project can access businessaicode.googleapis.com (USER_PROJECT_DENIED), or run `gcloud auth application-default set-quota-project <project>` and try again.",
		baicTimeout: "Antigravity timed out loading admin controls from Google. Try again.",
		streamIdleTimeout: "Antigravity timed out waiting for a response from the server. Try again.",
		networkError: "There was a network issue connecting to Antigravity. Try again.",
		invalidStreamChunk: "Antigravity received a malformed response stream chunk. Try again.",
		emptyTurn: "Antigravity ended the turn without responding. Try again.",
		connectionLost: "Antigravity lost its connection to the agent and could not recover. Try again.",
		acpRejected: (method, code) => "Antigravity rejected " + method + " (ACP " + code + "). Check the agent's Settings and try again.",
		compactUnsupported: "Antigravity doesn't support compacting sessions. Start a new session instead.",
		compactBusy: "Wait for the active turn to finish first.",
		compactInterrupted: "Compaction was interrupted.",
		toolsDisconnected: "Buzz tools disconnected during the turn. Try again.",
		credentialBindFailed: "Antigravity could not bind the agent's Buzz credential.",
		processDisconnected: "Antigravity disconnected before the turn finished. Try again.",
		processDisconnectedWithCode: (code) => "Antigravity exited unexpectedly (code " + code + ") before the turn finished. Try again.",
		signInChanging: "Antigravity is signing in or out on this agent's computer. Mention the agent again in a few minutes.",
		signInChanged: "This turn stopped because the Antigravity sign-in on this agent's computer is being changed. Mention the agent again in a few minutes.",
		usageTrimmed: "Earlier usage is unavailable on this device.",
		usageDropped: "Usage counter dropped",
		setupTimeout: "Antigravity timed out setting up the session. Try again.",
		turnTimeout: "The turn timed out.",
		silent: "Antigravity was quiet for 15 minutes, so Buzz stopped the turn. Send a message to continue.",
		detachedSteerSilent: "Antigravity did not confirm this follow-up message after 15 minutes. Send it again if it wasn't handled.",
		turnFailed: "Antigravity couldn't finish the turn. Try again.",
		replyNotPosted: "Antigravity ended the turn without posting a reply after a Buzz tool call failed. Try again.",
		attachmentUnreadable: (name) => "Couldn't read " + (name ? "the attachment \"" + name + "\"" : "an attachment") + ". Send the message again with the file attached.",
		imageTooLarge: (name) => (name ? "The image \"" + name + "\" is" : "An image is") + " too large. Antigravity accepts images up to 10 MiB, and 15 MiB of images, audio, PDFs and text files in one message."
	}
};
// src/config.ts
var TYPE_ID = "antigravity";
var DEFAULT_MODEL_ID = "agy:default";
var isRouteModel = (model) => /^route:.+/.test(model?.trim() ?? "");
var configuredModel = (model) => isRouteModel(model) ? "" : model;
var usesSavedModel = (orig, savedModel) => !orig.route && !isRouteModel(savedModel) && (!orig.model || orig.model === (savedModel || "agy:default"));
var ANTIGRAVITY_LOGO = "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 32 32\"><rect width=\"32\" height=\"32\" rx=\"8\" fill=\"#1f2a44\"/><path d=\"M6 24a10 10 0 0 1 20 0\" fill=\"none\" stroke=\"#9db4ff\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><circle cx=\"16\" cy=\"11\" r=\"3.5\" fill=\"#ffffff\"/></svg>");
var ns = "com.squareup.antigravity";
var prefix = ns + ".v1/";
var STORAGE_KEYS = {
	auth: prefix + "auth",
	signedIn: prefix + "signed-in",
	models: prefix + "models",
	efforts: prefix + "efforts",
	install: prefix + "install",
	ephemeralFolders: prefix + "ephemeral-folders",
	activity: ns + ".activity.v1",
	activityPrefix: ns + ".activity.v1/",
	memberPrefix: (member, group) => prefix + encodeURIComponent(member) + "/" + group + "/"
};
function createStore(native, legacy) {
	const pending = /* @__PURE__ */ new Set(), migrating = /* @__PURE__ */ new Map(), failedMigrate = /* @__PURE__ */ new Set();
	const warn = (action, error) => console.warn("Antigravity storage " + action + " failed:", error);
	const onLegacy = (action, fn) => {
		try {
			return legacy && fn(legacy);
		} catch (e) {
			warn(action, e);
		}
	};
	const readLegacy = (key) => onLegacy("read", (s) => s.getItem(key)) ?? null;
	const drop = (key) => onLegacy("remove", (s) => s.removeItem(key));
	const write = (key, value, action, absent = false) => {
		const job = (absent && value !== null ? native.add(key, value) : native.set(key, value)).then(() => {
			if (value !== null) drop(key);
			failedMigrate.delete(key);
			return true;
		}, (e) => {
			warn(action, e);
			if (absent && readLegacy(key) !== null) failedMigrate.add(key);
			return false;
		});
		pending.add(job);
		job.then(() => pending.delete(job));
		return job;
	};
	return {
		get(key, migrate = true) {
			const saved = native.get(key);
			if (saved != null) return saved;
			const old = readLegacy(key);
			if (migrate && old !== null && !migrating.has(key)) {
				const job = write(key, old, "migrate", true);
				migrating.set(key, job);
				job.then(() => {
					if (migrating.get(key) === job) migrating.delete(key);
				});
			}
			return old;
		},
		read: async (key) => {
			const job = migrating.get(key);
			if (job) await job;
			return await native.read(key) ?? (failedMigrate.has(key) ? readLegacy(key) : null);
		},
		scan: async (p) => {
			const waits = [...migrating].filter(([k]) => k.startsWith(p)).map(([, job]) => job);
			if (waits.length) await Promise.all(waits);
			const out = { ...await native.scan(p) };
			for (const k of failedMigrate) if (k.startsWith(p) && !Object.hasOwn(out, k)) {
				const v = readLegacy(k);
				if (v !== null) out[k] = v;
			}
			return out;
		},
		set: (key, value) => write(key, value, "save"),
		remove(key) {
			failedMigrate.delete(key);
			const job = write(key, null, "remove");
			drop(key);
			return job;
		},
		keys(filter = "") {
			const out = new Set(native.keys().filter((k) => k.startsWith(filter)));
			onLegacy("keys", (s) => {
				for (let i = 0; i < s.length; i++) {
					const k = s.key(i);
					if (k?.startsWith(filter)) out.add(k);
				}
			});
			return [...out];
		},
		revision: () => failedMigrate.size ? void 0 : native.revision?.(),
		async flush() {
			await Promise.allSettled(pending);
		}
	};
}
var DEFAULT_CONFIG = Object.freeze({
	model: "",
	effort: "",
	instructions: "",
	workspace: "~/.buzz",
	scope: "thread"
});
var record = (v) => v && typeof v === "object" ? v : {};
var str$3 = (v) => typeof v === "string" ? v : "";
function config(value) {
	const raw = record(value), model = str$3(raw.model);
	return {
		model: model === "agy:default" ? "" : model,
		effort: str$3(raw.effort),
		instructions: str$3(raw.instructions),
		workspace: str$3(raw.workspace).trim() || DEFAULT_CONFIG.workspace,
		scope: raw.scope === "channel" ? "channel" : "thread"
	};
}
function isWorkspaceValid(workspace) {
	const path = workspace.trim();
	return !path || /^(~([\\/]|$)|\/|[A-Za-z]:[\\/]|\\\\[^\\]+\\[^\\])/.test(path);
}
var effortsFor = (offered, model) => offered.models.find((m) => m.id === (configuredModel(model) || offered.defaultModel))?.efforts ?? [];
var MODEL_FAMILIES = [
	["Gemini", /gemini/],
	["Claude", /claude|anthropic|sonnet|opus|haiku|fable/],
	["OpenAI", /codex|gpt|openai|(?:^|[\s/._-])o[134](?:[\s/._-]|$)/],
	["Kimi", /kimi|moonshot/],
	["DeepSeek", /deepseek/],
	["Qwen", /qwen/],
	["Llama", /llama/],
	["Mistral", /mistral|mixtral|codestral/],
	["Grok", /grok/],
	["GLM", /(?:^|[\s/._-])glm(?:[\s/._-]|\d|$)|zhipu|z[.-]ai/]
];
function modelFamily(model) {
	const name = `${model.id} ${model.label}`.toLowerCase();
	return MODEL_FAMILIES.find(([, re]) => re.test(name))?.[0] ?? "Other";
}
function sortModels(models) {
	return [...models].sort((a, b) => a.label.localeCompare(b.label, void 0, {
		numeric: true,
		sensitivity: "base"
	}));
}
function readModelSettings(value, offered, context = {}) {
	const raw = record(value), loaded = offered.models.length > 0, exec = context.execution;
	const read = (key, list, provider) => {
		const saved = raw[key];
		if (saved !== void 0 && typeof saved !== "string") return { source: "unavailable" };
		const val = str$3(saved).trim();
		const resolved = exec === "remote" ? { unavailable: "remote" } : exec === "unavailable" ? { unavailable: "execution-unavailable" } : val ? loaded && context.synced?.[key] && !(key === "model" && isRouteModel(val)) && !list.some((c) => c.id === val) ? { unavailable: "unsupported" } : {
			value: val,
			source: "configured"
		} : provider ? {
			value: provider,
			source: "provider"
		} : { unavailable: loaded ? "unknown" : "not-loaded" };
		return val ? {
			source: "configured",
			value: val,
			resolved
		} : {
			source: "default",
			resolved
		};
	};
	return {
		model: read("model", offered.models, offered.defaultModel),
		effort: read("effort", effortsFor(offered, str$3(raw.model).trim()))
	};
}
var GEMINI_ENTERPRISE = "oauth-business";
var GOOGLE_ACCOUNT = "oauth-personal";
var GEMINI_API_KEY = "gemini-api-key";
var SIGN_IN_METHODS = [
	GOOGLE_ACCOUNT,
	GEMINI_ENTERPRISE,
	GEMINI_API_KEY,
	"agent-platform"
];
var DEFAULT_AUTH = Object.freeze({
	method: GEMINI_API_KEY,
	project: "",
	location: ""
});
var signInLabel = (method) => copy.signIn.labels[method] ?? method;
var SIGN_IN_OPTIONS = SIGN_IN_METHODS.map((value) => ({
	value,
	label: signInLabel(value)
}));
var usesBrowser = (method) => method === "oauth-personal" || method === "oauth-business";
var usesCloudProject = (method) => method === "oauth-business" || method === "agent-platform";
function normalizeAuth(auth) {
	const cloud = usesCloudProject(auth.method);
	return {
		method: auth.method,
		project: cloud ? auth.project.trim() : "",
		location: cloud ? auth.location.trim() : ""
	};
}
var authMethodIds = (hello) => Array.isArray(hello?.authMethods) ? new Set(hello.authMethods.flatMap((entry) => {
	const id = record(entry).id;
	return typeof id === "string" ? [id] : [];
})) : void 0;
var supportsGoogleAccountVersion = (hello) => {
	const ver = acpVersion(hello?.agentInfo?.version);
	return !!ver && compareSemver(ver, GOOGLE_ACCOUNT_MIN_VERSION) >= 0;
};
function resolveAcpAuthMethod(method, hello) {
	const ids = authMethodIds(hello);
	if (method === "oauth-personal") {
		if (!supportsGoogleAccountVersion(hello)) return {
			ok: false,
			error: copy.error.googleAuthOutdated
		};
		return ids?.has("oauth-personal") ? {
			ok: true,
			methodId: GOOGLE_ACCOUNT
		} : {
			ok: false,
			error: copy.error.googleAuthUnsupported
		};
	}
	if (method === "oauth-business") {
		if (ids?.has("oauth-business")) return {
			ok: true,
			methodId: GEMINI_ENTERPRISE
		};
		if (!ids?.has("oauth-personal") || !supportsGoogleAccountVersion(hello)) return {
			ok: false,
			error: copy.error.enterpriseAuthUnsupported
		};
		return {
			ok: true,
			methodId: GOOGLE_ACCOUNT
		};
	}
	return {
		ok: true,
		methodId: method
	};
}
function authIssue(auth) {
	if (!usesCloudProject(auth.method)) return;
	if (!auth.project || !auth.location) return copy.signIn.issue[auth.method === "oauth-business" ? "enterprise" : "platform"];
}
function profileSettings(auth) {
	const { method, project, location } = normalizeAuth(auth);
	return JSON.stringify({
		auth: { type: method },
		gcp: project || location ? {
			project: project || void 0,
			location: location || void 0
		} : void 0
	}) + "\n";
}
var isValidLcCtype = (value) => {
	if (!/^[A-Za-z0-9._-]+$/.test(value)) return false;
	const lang = /^(?:[ix][_-])?[^_.@-]*/i.exec(value)?.[0] ?? "";
	return lang.length > 0 && lang.length <= 11;
};
function parseProfile(output) {
	const [path, caBundle, lcCtype, extra] = output?.split("\n") ?? [];
	if (extra !== void 0 || !path?.startsWith("/") || path.includes("\r")) return;
	return {
		path,
		...caBundle?.startsWith("/") ? { caBundle } : {},
		...lcCtype && isValidLcCtype(lcCtype) ? { lcCtype } : {}
	};
}
var helperProfileDir = (path) => path + "-helper";
var agyArgs = (path, ...tail) => [
	"acp",
	"--gemini-dir",
	path,
	"--app-data-dir",
	"antigravity-acp",
	...tail
];
var cleared = "GEMINI_API_KEY GOOGLE_API_KEY GOOGLE_APPLICATION_CREDENTIALS GOOGLE_CLOUD_PROJECT GOOGLE_CLOUD_LOCATION GOOGLE_CLOUD_QUOTA_PROJECT GOOGLE_GENAI_USE_VERTEXAI GCLOUD_PROJECT CLOUDSDK_CORE_PROJECT AGY_ACP_CCPA_PROJECT AGY_ACP_ENABLE_OAUTH GEMINI_HOME AGY_ACP_FORCE_FILE_STORAGE AGY_CLI_FORCE_FILE_TOKEN_STORAGE AGY_CLI_DISABLE_AUTO_UPDATE BROWSER PYTHONUNBUFFERED ELECTRON_RUN_AS_NODE CHROME_CRASHPAD_PIPE_NAME BUZZ_AGY_HOOK_URL BUZZ_AGY_HOOK_TOKEN BUZZ_AGY_HOOK_SECRET".split(" ");
function agyEnv(auth, { path, caBundle, lcCtype }, apiKey) {
	const env = Object.fromEntries(cleared.map((k) => [k, null]));
	if (auth.method === "agent-platform") delete env.GOOGLE_APPLICATION_CREDENTIALS;
	if (auth.method === "gemini-api-key" && apiKey) env.GEMINI_API_KEY = apiKey;
	if (caBundle) env.SSL_CERT_FILE = caBundle;
	if (lcCtype) env.LC_CTYPE = lcCtype;
	return Object.assign(env, {
		GEMINI_HOME: path,
		AGY_ACP_FORCE_FILE_STORAGE: "1",
		AGY_CLI_FORCE_FILE_TOKEN_STORAGE: "1",
		AGY_CLI_DISABLE_AUTO_UPDATE: "true",
		PYTHONUNBUFFERED: "1"
	});
}
var MINIMUM_VERSION = [
	1,
	5,
	1
];
var POST_PROMPT_STREAM_VERSION = [
	1,
	5,
	10
];
var GOOGLE_ACCOUNT_MIN_VERSION = [
	1,
	5,
	28
];
var ADC_REFRESH_FIX_VERSION = [
	1,
	6,
	2
];
var version = (text, re) => {
	const parts = text.match(re)?.slice(1).map(Number);
	return parts?.every(Number.isSafeInteger) ? parts : void 0;
};
var parseSemver = (text = "") => version(text, /(\d+)\.(\d+)\.(\d+)/);
var acpVersion = (value) => version(str$3(value).trim(), /^(?:v|agy_acp_server_)?(\d+)\.(\d+)\.(\d+)/)?.join(".");
function compareSemver(a, b) {
	const l = typeof a === "string" ? parseSemver(a) : a, r = typeof b === "string" ? parseSemver(b) : b;
	return l && r ? Math.sign(l[0] - r[0] || l[1] - r[1] || l[2] - r[2]) : NaN;
}
var supportedVersion = (text) => compareSemver(text, MINIMUM_VERSION) >= 0;
var outdatedAcpVersion = (text) => compareSemver(acpVersion(text) ?? "", MINIMUM_VERSION) < 0;
var supportsPostPromptStream = (text) => compareSemver(text ?? "", POST_PROMPT_STREAM_VERSION) >= 0;
var needsAdcAgeRecycle = (version) => !(compareSemver(version ?? "", ADC_REFRESH_FIX_VERSION) >= 0);
function withSignal(task, signal) {
	if (!signal) return task;
	return new Promise((resolve, reject) => {
		const abort = () => reject(signal.reason);
		if (signal.aborted) abort();
		else signal.addEventListener("abort", abort, { once: true });
		const settle = (fn) => (arg) => {
			signal.removeEventListener("abort", abort);
			fn(arg);
		};
		task.then(settle(resolve), settle(reject));
	});
}
var BYPASS_ID = /bypass/i;
var BYPASS_LABEL = /bypass\s+(?:all\s+)?(?:permissions?|approvals?)/i;
var BROAD_ALLOW = /(?:^|[\s_-])(?:all|everything|every|session|workspace|folder|project|forever|permanently|global|unrestricted|yolo)(?:$|[\s_-])/i;
var isBypassOption = (opt) => BYPASS_ID.test(str$3(opt.optionId)) || BYPASS_LABEL.test(str$3(opt.name)) || BYPASS_LABEL.test(str$3(opt.label));
var isBroadOption = (opt) => BROAD_ALLOW.test(str$3(opt.optionId)) || BROAD_ALLOW.test(str$3(opt.name)) || BROAD_ALLOW.test(str$3(opt.label));
function allow(params, signal) {
	const opts = !signal?.aborted && !str$3(record(params.toolCall).toolCallId).startsWith("interaction_") && Array.isArray(params.options) ? params.options.map(record).filter((item) => typeof item.optionId === "string" && !isBypassOption(item)) : [];
	const pick = (kind) => {
		const matching = opts.filter((item) => item.kind === kind);
		return matching.find((item) => !isBroadOption(item)) ?? matching[0];
	};
	const option = pick("allow_once") ?? pick("allow_always");
	return typeof option?.optionId === "string" ? {
		outcome: "selected",
		optionId: option.optionId
	} : { outcome: "cancelled" };
}
function slots(capacity) {
	const queue = /* @__PURE__ */ new Set();
	let free = capacity;
	const release = () => {
		const next = queue.values().next().value;
		if (next) next();
		else free++;
	};
	const run = (task, signal) => {
		let done = false;
		const freeOnce = () => {
			if (!done) {
				done = true;
				release();
			}
		};
		if (signal?.aborted) {
			freeOnce();
			return Promise.reject(signal.reason);
		}
		try {
			return withSignal(task(), signal).finally(freeOnce);
		} catch (e) {
			freeOnce();
			return Promise.reject(e);
		}
	};
	return (task, signal) => {
		if (signal?.aborted) return Promise.reject(signal.reason);
		if (free > 0) {
			free--;
			return run(task, signal);
		}
		return new Promise((resolve, reject) => {
			const cancel = () => {
				queue.delete(admit);
				reject(signal?.reason);
			};
			const admit = () => {
				queue.delete(admit);
				signal?.removeEventListener("abort", cancel);
				resolve();
			};
			queue.add(admit);
			signal?.addEventListener("abort", cancel, { once: true });
		}).then(() => run(task, signal));
	};
}
// src/tools.ts
var segmenter = typeof Intl?.Segmenter === "function" ? new Intl.Segmenter() : void 0;
var high$1 = /[\uD800-\uDBFF]/;
var low$1 = /[\uDC00-\uDFFF]/;
var mark = /^[\p{M}\p{Grapheme_Extend}\p{Emoji_Modifier}\u0e33\u0eb3]/u;
var lc = (s) => s?.toLowerCase() ?? "";
var isSinhalaConsonant = (c) => c >= 3482 && c <= 3526;
var isSinhalaConjunctBreak = (slice, pos) => {
	if (pos < 3 || pos >= slice.length) return false;
	const next = slice.charCodeAt(pos), prev = slice.charCodeAt(pos - 1), before = slice.charCodeAt(pos - 2);
	return isSinhalaConsonant(next) && (prev === 8205 && before === 3530 || prev === 3530 && before === 8205) && isSinhalaConsonant(slice.charCodeAt(pos - 3));
};
var continuesCluster = (slice, pos) => {
	if (pos <= 0 || pos >= slice.length) return false;
	if (mark.test(slice.slice(pos, pos + 2))) return true;
	const prev = slice.charCodeAt(pos - 1), next = slice.charCodeAt(pos);
	if (prev === 3661 && next === 3634 || prev === 3789 && next === 3762) return true;
	return isSinhalaConjunctBreak(slice, pos);
};
var detachSlice = (result, origLen, limit) => origLen > 2 * limit && result.length > 1 ? [result.slice(0, 1), result.slice(1)].join("") : result;
var isAsciiBreak = (text, i) => {
	const a = text.charCodeAt(i - 1), b = text.charCodeAt(i);
	return a < 128 && b < 128 && !(a === 13 && b === 10);
};
function trimTo(text, limit, tail) {
	limit = Math.floor(limit);
	if (!(limit > 0)) return "";
	if (text.length <= limit) return text;
	const at = tail ? text.length - limit : limit;
	if (isAsciiBreak(text, at)) return detachSlice(tail ? text.slice(at) : text.slice(0, at), text.length, limit);
	let start = at - 1;
	while (start > 0 && !isAsciiBreak(text, start)) start--;
	let end = at + 1;
	while (end < text.length && !isAsciiBreak(text, end)) end++;
	const slice = text.slice(start, end), segs = segmenter?.segment(slice);
	let pos = at - start;
	const hit = segs?.containing(pos);
	if (tail) {
		if (hit && hit.index < pos) pos = hit.index + hit.segment.length;
		else if (!segs && low$1.test(slice.charAt(pos))) pos++;
		while (continuesCluster(slice, pos)) pos += segs?.containing(pos)?.segment.length ?? (high$1.test(slice.charAt(pos)) && low$1.test(slice.charAt(pos + 1)) ? 2 : 1);
		return detachSlice(text.slice(start + pos), text.length, limit);
	}
	if (hit) pos = hit.index;
	else if (!segs && high$1.test(slice.charAt(pos - 1))) pos--;
	while (continuesCluster(slice, pos)) pos = segs ? segs.containing(pos - 1)?.index ?? 0 : isSinhalaConjunctBreak(slice, pos) ? pos - 3 : pos - (low$1.test(slice.charAt(pos - 1)) && high$1.test(slice.charAt(pos - 2)) ? 2 : 1);
	return detachSlice(text.slice(0, start + pos), text.length, limit);
}
var cut = (text, limit) => trimTo(text, limit, false);
var cutTail = (text, limit) => trimTo(text, limit, true);
var earlier = copy.activity.earlierOutput + "\n\n";
var tailKept = (text, limit = 8e3) => text.length > limit ? {
	text: earlier + cutTail(text, limit),
	cut: true
} : {
	text,
	cut: false
};
function shorterOutput(output, limit) {
	const trim = tailKept(output.cut && output.text.startsWith(earlier) ? output.text.slice(earlier.length) : output.text, limit);
	return trim.cut && trim.text.length < output.text.length ? trim : output;
}
var fields = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : void 0;
var clean = (value) => typeof value === "string" ? value.replace(/\s+/g, " ").trim() || void 0 : void 0;
var commandKeys = [
	"CommandLine",
	"command_line",
	"commandLine",
	"command"
];
var fileKeys = "path Path file_path AbsolutePath TargetFile DirectoryPath SearchPath".split(" ");
function first(value, keys) {
	const obj = fields(value);
	if (!obj) return;
	for (const k of keys) {
		const v = clean(obj[k]);
		if (v) return v;
	}
}
var cap = (text, limit) => text.length > limit ? cut(text, limit - 1) + "…" : text;
var DATA_IMAGE_FAST_RE = /data:image\\?\//i;
var HEADER_STOP = /* @__PURE__ */ new Set(" 	\f\r\"'`()[]{}<>\\");
var UNQUOTED_STOP = /* @__PURE__ */ new Set(" 	\f\r\"'`)]}>");
var TAIL_DELIM = /* @__PURE__ */ new Set("\"'`)]}><,;");
var OPEN_TO_CLOSE = {
	"(": ")",
	"[": "]",
	"{": "}",
	"<": ">"
};
function asciiMatchesAt(text, at, lowerLit) {
	if (at + lowerLit.length > text.length) return false;
	for (let i = 0; i < lowerLit.length; i++) {
		let c = text.charCodeAt(at + i);
		if (c >= 65 && c <= 90) c |= 32;
		if (c !== lowerLit.charCodeAt(i)) return false;
	}
	return true;
}
function findDataImage(line, from) {
	const end = line.length - 11;
	for (let i = from; i <= end; i++) {
		const c = line.charCodeAt(i);
		if ((c === 100 || c === 68) && asciiMatchesAt(line, i, "data:image")) {
			const after = i + 10;
			if (line.charCodeAt(after) === 47) return {
				start: i,
				headerStart: after + 1
			};
			if (line.charCodeAt(after) === 92 && line.charCodeAt(after + 1) === 47) return {
				start: i,
				headerStart: after + 2
			};
		}
	}
}
function isEscapedAt(line, idx) {
	let slashes = 0;
	for (let i = idx - 1; i >= 0 && line.charCodeAt(i) === 92; i--) slashes++;
	return (slashes & 1) === 1;
}
function advanceQuoteState(line, from, to, inDoubleQuote) {
	for (let i = from; i < to; i++) {
		const c = line.charCodeAt(i);
		if (inDoubleQuote) {
			if (c === 92) {
				i++;
				continue;
			}
			if (c === 34) inDoubleQuote = false;
		} else if (c === 34) {
			const prev = i > 0 ? line.charCodeAt(i - 1) : 0;
			if (!(prev >= 48 && prev <= 57 || prev >= 65 && prev <= 90 || prev >= 97 && prev <= 122)) inDoubleQuote = true;
		}
	}
	return inDoubleQuote;
}
function isB64Char(c) {
	return c >= 65 && c <= 90 || c >= 97 && c <= 122 || c >= 48 && c <= 57 || c === 43 || c === 47 || c === 61 || c === 45 || c === 95;
}
function isHexDigit(c) {
	return c >= 48 && c <= 57 || c >= 65 && c <= 70 || c >= 97 && c <= 102;
}
function escapedInlineWsLen(line, at) {
	if (line.charCodeAt(at) !== 92) return 0;
	const next = line.charCodeAt(at + 1);
	if (next === 116 || next === 102) return isEscapedAt(line, at) ? 0 : 2;
	if (next === 117 && line.charCodeAt(at + 2) === 48 && line.charCodeAt(at + 3) === 48) {
		const c4 = line.charCodeAt(at + 4), c5 = line.charCodeAt(at + 5);
		if (c4 === 48 && (c5 === 57 || c5 === 99 || c5 === 67) || c4 === 50 && c5 === 48) return isEscapedAt(line, at) ? 0 : 6;
	}
	return 0;
}
function escapedBreakLen(line, at) {
	if (line.charCodeAt(at) !== 92) return 0;
	const next = line.charCodeAt(at + 1);
	if (next === 110) return isEscapedAt(line, at) ? 0 : 2;
	if (next === 114) {
		if (isEscapedAt(line, at)) return 0;
		return line.charCodeAt(at + 2) === 92 && line.charCodeAt(at + 3) === 110 ? 4 : 2;
	}
	if (next === 117 && line.charCodeAt(at + 2) === 48 && line.charCodeAt(at + 3) === 48 && line.charCodeAt(at + 4) === 48) {
		const c5 = line.charCodeAt(at + 5);
		if (c5 === 97 || c5 === 65) return isEscapedAt(line, at) ? 0 : 6;
		if (c5 === 100 || c5 === 68) {
			if (isEscapedAt(line, at)) return 0;
			return line.charCodeAt(at + 6) === 92 && line.charCodeAt(at + 7) === 117 && line.charCodeAt(at + 8) === 48 && line.charCodeAt(at + 9) === 48 && line.charCodeAt(at + 10) === 48 && (line.charCodeAt(at + 11) === 97 || line.charCodeAt(at + 11) === 65) ? 12 : 6;
		}
	}
	return 0;
}
function inlineWsLen(line, at, inDoubleQuote, allowBreaks = false) {
	if (at >= line.length) return 0;
	const c = line.charCodeAt(at);
	if (c === 32 || c === 9 || c === 12 || c === 13) return 1;
	if (!inDoubleQuote) return 0;
	return escapedInlineWsLen(line, at) || (allowBreaks ? escapedBreakLen(line, at) : 0);
}
function skipInlineWs(line, at, inDoubleQuote, allowBreaks = false) {
	while (at < line.length) {
		const step = inlineWsLen(line, at, inDoubleQuote, allowBreaks);
		if (!step) break;
		at += step;
	}
	return at;
}
function isClosingDelim(line, at) {
	if (at >= line.length) return true;
	const ch = line[at];
	if (TAIL_DELIM.has(ch)) return true;
	return ch === "\\" && (line[at + 1] === "\"" || line[at + 1] === "'") && !isEscapedAt(line, at);
}
function isMatchingQuoteAt(line, at, prev, prevEscaped, inDoubleQuote) {
	if (at >= line.length) return false;
	if (prevEscaped) return line[at] === "\\" && line[at + 1] === prev && !isEscapedAt(line, at) || line[at] === prev || inDoubleQuote && line[at] === "\"";
	return line[at] === prev || inDoubleQuote && line[at] === "\"";
}
function isB64Boundary(line, at, inDoubleQuote) {
	if (at >= line.length) return true;
	if (inlineWsLen(line, at, inDoubleQuote) > 0 || isClosingDelim(line, at)) return true;
	if (inDoubleQuote && escapedBreakLen(line, at) > 0) return true;
	if (line[at] === ".") {
		const next = at + 1;
		return next === line.length || inlineWsLen(line, next, inDoubleQuote) > 0 || inDoubleQuote && escapedBreakLen(line, next) > 0;
	}
	return false;
}
function scanB64Chunk(line, start) {
	let i = start, hasEscapedSlash = false;
	while (i < line.length) {
		const c = line.charCodeAt(i);
		if (isB64Char(c)) {
			i++;
			continue;
		}
		if (c === 92 && line.charCodeAt(i + 1) === 47) {
			hasEscapedSlash = true;
			i += 2;
			continue;
		}
		if (c === 37 && i + 2 < line.length && isHexDigit(line.charCodeAt(i + 1)) && isHexDigit(line.charCodeAt(i + 2))) {
			i += 3;
			continue;
		}
		break;
	}
	const slice = line.slice(start, i);
	return {
		end: i,
		norm: hasEscapedSlash ? slice.replace(/\\\//g, "/") : slice
	};
}
function analyzeB64Chunk(s) {
	let upper = 0, lower = 0, digit = 0, std = 0, url = 0, pad = 0;
	let hasTwoUpperLower = false, hasLowerUpper = false;
	let prevUpper = false, prev2Upper = false, prevLower = false;
	let prevUrl = false, adjUrl = false;
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i);
		if (c === 61) {
			pad++;
			if (pad > 2) return void 0;
			prev2Upper = false;
			prevUpper = false;
			prevLower = false;
			prevUrl = false;
			continue;
		}
		if (pad > 0) return void 0;
		if (c >= 65 && c <= 90) {
			upper++;
			if (prevLower) hasLowerUpper = true;
			prev2Upper = prevUpper;
			prevUpper = true;
			prevLower = false;
			prevUrl = false;
		} else if (c >= 97 && c <= 122) {
			lower++;
			if (prev2Upper && prevUpper) hasTwoUpperLower = true;
			prev2Upper = false;
			prevUpper = false;
			prevLower = true;
			prevUrl = false;
		} else if (c >= 48 && c <= 57) {
			digit++;
			prev2Upper = false;
			prevUpper = false;
			prevLower = false;
			prevUrl = false;
		} else if (c === 43 || c === 47) {
			std++;
			if (url > 0) return void 0;
			prev2Upper = false;
			prevUpper = false;
			prevLower = false;
			prevUrl = false;
		} else if (c === 45 || c === 95) {
			url++;
			if (std > 0) return void 0;
			if (i === 0 || i === s.length - 1 || prevUrl) adjUrl = true;
			prev2Upper = false;
			prevUpper = false;
			prevLower = false;
			prevUrl = true;
		} else return;
	}
	const alpha = std > 0 ? "std" : url > 0 ? "url" : "any";
	const firstCode = s.charCodeAt(0);
	const lastCode = s.charCodeAt(s.length - 1);
	const firstUpper = firstCode >= 65 && firstCode <= 90;
	const lastLower = lastCode >= 97 && lastCode <= 122;
	const isProseWord = pad === 0 && std === 0 && (lower === s.length || firstUpper && lower === s.length - 1 && s.length >= 2 || firstUpper && lastLower && digit === 0 && url === 0 && !hasTwoUpperLower && upper <= 2 && lower >= 4 && s.length < 16 || upper === 0 && url > 0 && lower > 0 && !adjUrl || upper === 0 && url === 0 && digit > 0 && s.length >= 6);
	const isStrong = pad > 0 || std > 0 || hasTwoUpperLower || upper > 0 && digit > 0 || upper >= 8 && lower === 0 || hasLowerUpper && (s.length >= 16 || firstCode >= 97 && firstCode <= 122 && s.length >= 8 || digit > 0 || url > 0) || s.length >= 16 && url > 0 && (upper > 0 || lower > 0 && digit > 0 && adjUrl);
	return {
		len: s.length,
		alpha,
		pad,
		hasPad: pad > 0,
		upper,
		lower,
		digit,
		std,
		url,
		hasTwoUpperLower,
		hasLowerUpper,
		isProseWord,
		isStrong
	};
}
function scanInlineB64Run(line, start, initialTotal, initialAlpha, requireInitialDecision, lineStart, prev, prevEscaped, inDoubleQuote, allowBreaks, seed) {
	let cursor = start;
	let total = initialTotal;
	let alpha = initialAlpha;
	let runUpper = seed?.upper ?? 0;
	let runLower = seed?.lower ?? 0;
	let runDigit = seed?.digit ?? 0;
	let runStd = seed?.std ?? 0;
	let runUrl = seed?.url ?? 0;
	let runTwoUpperLower = seed?.hasTwoUpperLower ?? false;
	let runLowerUpper = seed?.hasLowerUpper ?? false;
	let count = 0;
	let prevChunkLen = seed?.len ?? 0;
	let maxDataLen = seed?.len ?? 0;
	let multiPlainRun = 0;
	let best;
	const quotedUri = prev === "\"" || prev === "'";
	while (cursor < line.length) {
		let tokenStart = cursor;
		let stepHasBreak = false;
		if (count > 0) {
			const hEnd = skipInlineWs(line, cursor, inDoubleQuote);
			tokenStart = allowBreaks && (!best || maxDataLen > 0 && maxDataLen <= 4) ? skipInlineWs(line, hEnd, inDoubleQuote, true) : hEnd;
			stepHasBreak = tokenStart > hEnd;
			if (tokenStart === cursor) break;
		}
		if (tokenStart >= line.length || asciiMatchesAt(line, tokenStart, "data:image")) break;
		const chunk = scanB64Chunk(line, tokenStart);
		if (!chunk.norm || !isB64Boundary(line, chunk.end, inDoubleQuote)) break;
		const info = analyzeB64Chunk(chunk.norm);
		if (!info) break;
		if (alpha === "std" && info.alpha === "url" || alpha === "url" && info.alpha === "std") break;
		const nextAlpha = alpha === "any" ? info.alpha : alpha;
		const nextTotal = total + info.len;
		const shortGrouped = maxDataLen > 0 && maxDataLen <= 4;
		if (info.isProseWord && info.len >= 2) {
			if (requireInitialDecision && !best && count === 0 && info.len > 4) break;
			multiPlainRun++;
			if (!quotedUri) {
				if (!best) {
					const hasGroupedSignal = shortGrouped && info.len <= 4 && (runStd > 0 || runTwoUpperLower || runLowerUpper || runUpper > 0 && runDigit > 0);
					if (multiPlainRun >= (hasGroupedSignal ? 3 : 2)) break;
				} else if (multiPlainRun >= (shortGrouped && info.len <= 4 ? 4 : 2)) break;
			} else if ((!shortGrouped || info.len > 4 || stepHasBreak) && multiPlainRun >= 2) break;
		} else if (!info.isProseWord) {
			multiPlainRun = 0;
			if (info.len > maxDataLen) maxDataLen = info.len;
		}
		const nextRunUpper = runUpper + info.upper;
		const nextRunLower = runLower + info.lower;
		const nextRunDigit = runDigit + info.digit;
		const nextRunStd = runStd + info.std;
		const nextRunUrl = runUrl + info.url;
		const nextTwoUpperLower = runTwoUpperLower || info.hasTwoUpperLower;
		const nextLowerUpper = runLowerUpper || info.hasLowerUpper;
		const nextCount = count + 1;
		const afterChunk = skipInlineWs(line, chunk.end, inDoubleQuote);
		const quotedEnd = quotedUri && (isMatchingQuoteAt(line, afterChunk, prev, prevEscaped, inDoubleQuote) || inDoubleQuote && escapedBreakLen(line, afterChunk) > 0);
		const runAdded = nextTotal - initialTotal;
		const strongRun = nextRunStd > 0 || nextTwoUpperLower || nextRunUpper > 0 && nextRunDigit > 0 && (nextRunLower > 0 || runAdded >= 12) || nextLowerUpper && runAdded >= 12 || nextRunUpper >= 16 && nextRunLower === 0 || nextRunUrl > 0 && nextRunUpper > 0 && (nextRunLower > 0 || nextRunDigit > 0);
		if (info.hasPad) {
			let padEnd = chunk.end;
			let padTotal = nextTotal;
			let padCount = nextCount;
			const padNext = allowBreaks && (!best || maxDataLen > 0 && maxDataLen <= 4) ? skipInlineWs(line, afterChunk, inDoubleQuote, true) : afterChunk;
			if (info.pad === 1 && padTotal % 4 === 3 && padNext > chunk.end && line[padNext] === "=" && isB64Boundary(line, padNext + 1, inDoubleQuote)) {
				padEnd = padNext + 1;
				padTotal += 1;
				padCount += 1;
			}
			if (padTotal >= 4 && padTotal % 4 === 0) return {
				run: {
					end: padEnd,
					totalB64: padTotal,
					chunkCount: padCount,
					alphabet: nextAlpha,
					sawPad: true,
					strongRun: true
				},
				scanEnd: padEnd
			};
			break;
		}
		let commit = false;
		if (!info.isProseWord) {
			if (requireInitialDecision && !best) commit = quotedEnd && runAdded >= 4 && nextTotal % 4 !== 1 && (strongRun || info.isStrong || nextRunUpper === runAdded) || runAdded >= 16 && strongRun && nextTotal % 4 !== 1 || afterChunk === line.length && runAdded >= 8 && nextTotal % 4 !== 1 && strongRun && (lineStart || nextCount >= 2 && nextRunLower > 0) || nextCount === 1 && info.len >= 8 && info.isStrong;
			else {
				const completesQuantum = total % 4 !== 0 && nextTotal % 4 === 0 && (info.upper > 0 || info.digit > 0 || info.std > 0 || info.url > 0);
				const groupedOk = info.len >= 4 || prevChunkLen <= 4 || completesQuantum || quotedEnd;
				commit = info.isStrong || completesQuantum || quotedEnd && nextTotal % 4 !== 1 && (nextTotal >= 8 || info.upper === info.len) || groupedOk && strongRun && nextTotal >= 12;
			}
		} else if (best && quotedEnd && !stepHasBreak && info.len <= 4 && nextTotal % 4 !== 1 && (shortGrouped || multiPlainRun === 1)) commit = true;
		alpha = nextAlpha;
		total = nextTotal;
		runUpper = nextRunUpper;
		runLower = nextRunLower;
		runDigit = nextRunDigit;
		runStd = nextRunStd;
		runUrl = nextRunUrl;
		runTwoUpperLower = nextTwoUpperLower;
		runLowerUpper = nextLowerUpper;
		prevChunkLen = info.len;
		count = nextCount;
		cursor = chunk.end;
		if (commit) best = {
			end: chunk.end,
			totalB64: total,
			chunkCount: count,
			alphabet: alpha,
			sawPad: false,
			strongRun
		};
	}
	return {
		run: best,
		scanEnd: cursor
	};
}
function acceptB64Continuation(chunk, totalB64, wrapLen, alphabet, closesDelim) {
	if (!chunk) return void 0;
	const info = analyzeB64Chunk(chunk);
	if (!info) return void 0;
	if (alphabet === "std" && info.alpha === "url" || alphabet === "url" && info.alpha === "std") return void 0;
	let nextAlpha = alphabet === "any" ? info.alpha : alphabet;
	if (alphabet === "any" && info.alpha === "url") {
		if (!(info.hasPad || info.len >= 60 || info.isStrong && (info.len >= 16 || closesDelim || totalB64 >= 40) || closesDelim && totalB64 >= 40 && (totalB64 + info.len) % 4 !== 1 && (info.upper > 0 || info.digit > 0))) return void 0;
		nextAlpha = "url";
	}
	if (info.hasPad) return (totalB64 + info.len) % 4 === 0 ? nextAlpha : void 0;
	if (totalB64 === 0) return info.len >= 60 ? nextAlpha : void 0;
	if (info.len >= 16) return nextAlpha;
	const sumMod4 = (totalB64 + info.len) % 4;
	if (totalB64 % 4 !== 0 && sumMod4 === 0) return nextAlpha;
	const urlValidLen = (nextAlpha === "url" || closesDelim) && sumMod4 !== 1;
	const signal = nextAlpha === "url" ? info.isStrong || info.len >= 4 && info.upper > 0 && info.lower === 0 || closesDelim && (info.upper > 0 || info.digit > 0) : info.digit > 0 || info.std > 0 || info.hasLowerUpper || info.hasTwoUpperLower;
	return (wrapLen > 0 || totalB64 >= 50) && (sumMod4 === 0 || urlValidLen) && signal ? nextAlpha : void 0;
}
function scanContinuationLine(line, nextStart, totalB64, wrapLen, alphabet, isJsonEscaped, prev, prevEscaped, inDoubleQuote) {
	const first = scanB64Chunk(line, nextStart);
	if (!first.norm) return void 0;
	const firstInfo = analyzeB64Chunk(first.norm);
	if (firstInfo && !firstInfo.hasPad && inlineWsLen(line, first.end, inDoubleQuote) > 0) {
		const { run } = scanInlineB64Run(line, nextStart, totalB64, alphabet, false, false, prev, prevEscaped, inDoubleQuote, false);
		if (run && run.chunkCount > 1) {
			const after = skipInlineWs(line, run.end, inDoubleQuote);
			const continues = isJsonEscaped ? after === line.length || inDoubleQuote && escapedBreakLen(line, after) > 0 : after === line.length;
			const closesDelim = !continues && isClosingDelim(line, after);
			const addedLen = run.totalB64 - totalB64;
			const closesProse = !continues && !closesDelim && inlineWsLen(line, run.end, inDoubleQuote) > 0 && (run.sawPad && addedLen >= 4 || (wrapLen > 0 || totalB64 >= 50) && run.totalB64 % 4 !== 1 && run.strongRun);
			if ((continues || closesDelim || closesProse) && (run.sawPad || run.strongRun && (addedLen >= 12 || totalB64 >= 40))) return {
				end: run.end,
				len: addedLen,
				alphabet: run.alphabet,
				sawPad: run.sawPad,
				continues,
				closesDelim
			};
		}
	}
	const after = skipInlineWs(line, first.end, inDoubleQuote);
	const continues = isJsonEscaped ? after === line.length || inDoubleQuote && escapedBreakLen(line, after) > 0 : after === line.length;
	const closesDelim = !continues && isClosingDelim(line, after);
	const nextAlpha = acceptB64Continuation(first.norm, totalB64, wrapLen, alphabet, closesDelim);
	if (!nextAlpha || !firstInfo) return void 0;
	const closesProse = !continues && !closesDelim && inlineWsLen(line, first.end, inDoubleQuote) > 0 && (firstInfo.hasPad && firstInfo.len >= 4 || (wrapLen > 0 || totalB64 >= 50) && (totalB64 + firstInfo.len) % 4 !== 1 && firstInfo.isStrong);
	if (!continues && !closesDelim && !closesProse) return void 0;
	return {
		end: first.end,
		len: firstInfo.len,
		alphabet: nextAlpha,
		sawPad: firstInfo.hasPad,
		continues,
		closesDelim
	};
}
function svgCloseTagLen(line, at, inDoubleQuote) {
	let j;
	if (asciiMatchesAt(line, at, "</svg")) j = at + 5;
	else if (asciiMatchesAt(line, at, "<\\/svg")) j = at + 6;
	else return 0;
	j = skipInlineWs(line, j, inDoubleQuote);
	return line[j] === ">" ? j + 1 - at : 0;
}
function startsWithSvgTag(line, at, inDoubleQuote) {
	if (!asciiMatchesAt(line, at, "<svg")) return false;
	if (at + 4 >= line.length) return true;
	const c = line.charCodeAt(at + 4);
	return c === 62 || c === 47 || c === 92 || inlineWsLen(line, at + 4, inDoubleQuote, true) > 0;
}
function scanSvgOpenTag(line, start, inDoubleQuote) {
	let i = start + 4;
	let attrQuote = "";
	while (i < line.length) {
		const ch = line[i];
		if (inDoubleQuote) {
			if (ch === "\\") {
				if (line[i + 1] === "\"" && (!attrQuote || attrQuote === "\\\"")) {
					attrQuote = attrQuote ? "" : "\\\"";
					i += 2;
					continue;
				}
				i += i + 1 < line.length ? 2 : 1;
				continue;
			}
			if (ch === "\"") return {
				next: i,
				closedJson: true,
				selfClosing: false
			};
		}
		if (attrQuote) {
			if (ch === attrQuote) attrQuote = "";
			i++;
			continue;
		}
		if (ch === "'" || !inDoubleQuote && ch === "\"") {
			attrQuote = ch;
			i++;
			continue;
		}
		if (ch === ">") return {
			next: i + 1,
			closedJson: false,
			selfClosing: i > start + 4 && line[i - 1] === "/"
		};
		i++;
	}
	return {
		next: line.length,
		closedJson: false,
		selfClosing: false
	};
}
function scanSvg(line, payloadStart, inDoubleQuote) {
	const open = scanSvgOpenTag(line, payloadStart, inDoubleQuote);
	if (open.closedJson || open.selfClosing || open.next >= line.length) return open.next;
	let depth = 1;
	let i = open.next;
	while (i < line.length && depth > 0) {
		const ch = line[i];
		if (inDoubleQuote) {
			if (ch === "\\") {
				i += i + 1 < line.length ? 2 : 1;
				continue;
			}
			if (ch === "\"") return i;
		}
		if (ch === "<") {
			const closeLen = svgCloseTagLen(line, i, inDoubleQuote);
			if (closeLen) {
				i += closeLen;
				depth--;
				continue;
			}
			if (startsWithSvgTag(line, i, inDoubleQuote)) {
				const nested = scanSvgOpenTag(line, i, inDoubleQuote);
				i = nested.next;
				if (nested.closedJson) return i;
				if (!nested.selfClosing) depth++;
				continue;
			}
		}
		i++;
	}
	return i;
}
function scanNonBase64(line, payloadStart, prev, prevEscaped, inDoubleQuote) {
	if ((prev === "\"" || prev === "'") && prevEscaped) {
		let i = payloadStart;
		while (i < line.length) {
			const ch = line[i];
			if (ch === "\\") {
				if (line[i + 1] === prev) return i;
				i += i + 1 < line.length ? 2 : 1;
				continue;
			}
			if (ch === prev || inDoubleQuote && ch === "\"") return i;
			i++;
		}
		return line.length;
	}
	if ((prev === "\"" || prev === "'") && !prevEscaped) {
		let i = payloadStart;
		while (i < line.length) {
			const ch = line[i];
			if (ch === "\\") {
				i += i + 1 < line.length ? 2 : 1;
				continue;
			}
			if (ch === prev || inDoubleQuote && ch === "\"") return i;
			i++;
		}
		return line.length;
	}
	const svgAt = skipInlineWs(line, payloadStart, inDoubleQuote);
	if (startsWithSvgTag(line, svgAt, inDoubleQuote)) return scanSvg(line, svgAt, inDoubleQuote);
	const closer = OPEN_TO_CLOSE[prev];
	let i = payloadStart;
	while (i < line.length) {
		const ch = line[i];
		if (UNQUOTED_STOP.has(ch) || ch === closer) break;
		if (inDoubleQuote && ch === "\\") {
			if (line[i + 1] === "\"" || escapedBreakLen(line, i) > 0 || escapedInlineWsLen(line, i) > 0) break;
			i += i + 1 < line.length ? 2 : 1;
			continue;
		}
		i++;
	}
	return i;
}
function sanitizeImageLine(line) {
	if (!DATA_IMAGE_FAST_RE.test(line)) return {
		text: line,
		b64Tail: void 0
	};
	const firstNonWs = skipInlineWs(line, 0, false);
	let lastNonWs = line.length;
	while (lastNonWs > firstNonWs && inlineWsLen(line, lastNonWs - 1, false) > 0) lastNonWs--;
	let pos = 0, quotePos = 0, inDoubleQuote = false, out = "", replaced = false;
	while (pos < line.length) {
		const hit = findDataImage(line, pos);
		if (!hit) break;
		const { start, headerStart } = hit;
		let h = headerStart;
		while (h < line.length && line[h] !== "," && !HEADER_STOP.has(line[h])) h++;
		const lineStart = !replaced && start === firstNonWs;
		if (h >= line.length || line[h] !== ",") {
			if (lineStart && h >= lastNonWs) return {
				text: copy.activity.image,
				b64Tail: void 0
			};
			out += line.slice(pos, h);
			pos = h;
			continue;
		}
		inDoubleQuote = advanceQuoteState(line, quotePos, start, inDoubleQuote);
		quotePos = start;
		const isBase64 = h - headerStart >= 7 && asciiMatchesAt(line, h - 7, ";base64");
		const payloadStart = h + 1;
		const prev = start > 0 ? line[start - 1] : "";
		const prevEscaped = (prev === "\"" || prev === "'") && isEscapedAt(line, start - 1);
		const allowBreaks = inDoubleQuote && (prev === "\"" || prev === "'");
		let end;
		let spanTail;
		if (isBase64) {
			const wsEnd = skipInlineWs(line, payloadStart, inDoubleQuote, allowBreaks);
			let totalB64 = 0, wrapLen = 0, sawPad = false, closedWrap = false;
			let alphabet;
			if (wsEnd === payloadStart) {
				const first = scanB64Chunk(line, payloadStart);
				end = first.end;
				totalB64 = first.norm.length;
				wrapLen = totalB64 >= 60 ? totalB64 : 0;
				const firstInfo = first.norm ? analyzeB64Chunk(first.norm) : void 0;
				sawPad = firstInfo?.hasPad ?? first.norm.includes("=");
				alphabet = first.norm ? firstInfo?.alpha : "any";
				if (!isB64Boundary(line, end, inDoubleQuote)) {
					alphabet = void 0;
					if (lineStart) end = line.length;
					else while (end < line.length && !isB64Boundary(line, end, inDoubleQuote)) {
						if (inDoubleQuote && line[end] === "\\" && end + 1 < line.length && line[end + 1] !== "\"" && line[end + 1] !== "'") {
							end += 2;
							continue;
						}
						end++;
					}
				}
				const allowFirstBreak = allowBreaks && totalB64 <= 4;
				if (alphabet && !sawPad && totalB64 > 0 && inlineWsLen(line, end, inDoubleQuote, allowFirstBreak) > 0) {
					const { run } = scanInlineB64Run(line, skipInlineWs(line, end, inDoubleQuote, allowFirstBreak), totalB64, alphabet, false, lineStart, prev, prevEscaped, inDoubleQuote, allowBreaks, firstInfo);
					if (run) {
						end = run.end;
						totalB64 = run.totalB64;
						alphabet = run.alphabet;
						sawPad = run.sawPad;
					}
				}
			} else if (wsEnd >= lastNonWs) {
				end = payloadStart;
				alphabet = "any";
			} else if (inDoubleQuote && escapedBreakLen(line, wsEnd) > 0) {
				end = wsEnd;
				alphabet = "any";
			} else {
				const scanned = scanInlineB64Run(line, wsEnd, 0, "any", true, lineStart, prev, prevEscaped, inDoubleQuote, allowBreaks);
				if (!scanned.run) {
					const skipTo = Math.max(wsEnd, scanned.scanEnd);
					out += line.slice(pos, skipTo);
					pos = skipTo;
					continue;
				}
				end = scanned.run.end;
				totalB64 = scanned.run.totalB64;
				wrapLen = scanned.run.chunkCount === 1 && totalB64 >= 60 ? totalB64 : 0;
				sawPad = scanned.run.sawPad;
				alphabet = scanned.run.alphabet;
			}
			if (alphabet && !sawPad && inDoubleQuote) while (end < line.length) {
				const wsBeforeBrk = skipInlineWs(line, end, inDoubleQuote);
				const brk = escapedBreakLen(line, wsBeforeBrk);
				if (!brk) break;
				const cont = scanContinuationLine(line, skipInlineWs(line, wsBeforeBrk + brk, inDoubleQuote), totalB64, wrapLen, alphabet, true, prev, prevEscaped, inDoubleQuote);
				if (!cont) break;
				alphabet = cont.alphabet;
				end = cont.end;
				totalB64 += cont.len;
				if (cont.sawPad) {
					sawPad = true;
					break;
				}
				if (!cont.continues || cont.len < 16 || wrapLen > 0 && cont.len < wrapLen) {
					closedWrap = true;
					break;
				}
				if (!wrapLen) wrapLen = cont.len;
			}
			if ((end === payloadStart || totalB64 === 0 && end === wsEnd) && !(lineStart && payloadStart >= lastNonWs)) {
				const skipTo = wsEnd > payloadStart ? wsEnd : payloadStart;
				out += line.slice(pos, skipTo);
				pos = skipTo;
				continue;
			}
			if (alphabet && !sawPad && !closedWrap && (totalB64 > 0 || lineStart) && end >= lastNonWs) spanTail = {
				total: totalB64,
				wrapLen,
				alphabet
			};
		} else {
			end = scanNonBase64(line, payloadStart, prev, prevEscaped, inDoubleQuote);
			if (end === payloadStart && !(lineStart && payloadStart >= lastNonWs)) {
				out += line.slice(pos, payloadStart);
				pos = payloadStart;
				continue;
			}
			if (lineStart && end > payloadStart && end < line.length && !startsWithSvgTag(line, skipInlineWs(line, payloadStart, inDoubleQuote), inDoubleQuote)) end = line.length;
		}
		if (lineStart && end >= lastNonWs) return {
			text: copy.activity.image,
			b64Tail: spanTail
		};
		out += line.slice(pos, start) + copy.activity.image;
		replaced = true;
		if (spanTail) return {
			text: out,
			b64Tail: spanTail
		};
		pos = end;
		quotePos = !inDoubleQuote && prev === "\"" && !prevEscaped && line[end] === "\"" ? end + 1 : end;
	}
	return {
		text: replaced ? out + line.slice(pos) : line,
		b64Tail: void 0
	};
}
function sanitizeImageText(text) {
	if (!DATA_IMAGE_FAST_RE.test(text)) return text;
	const parts = text.split(/(\r?\n)/);
	const out = [];
	for (let i = 0; i < parts.length; i += 2) {
		const { text: cleaned, b64Tail } = sanitizeImageLine(parts[i]);
		out.push(cleaned);
		let lastSep = parts[i + 1] ?? "";
		let suffix = "";
		if (b64Tail) {
			let { total: totalB64, wrapLen, alphabet } = b64Tail;
			while (i + 2 < parts.length) {
				const rawLine = parts[i + 2];
				const cont = scanContinuationLine(rawLine, skipInlineWs(rawLine, 0, false), totalB64, wrapLen, alphabet, false, "", false, false);
				if (!cont) break;
				alphabet = cont.alphabet;
				i += 2;
				lastSep = parts[i + 1] ?? "";
				totalB64 += cont.len;
				if (!cont.continues) {
					const rest = sanitizeImageLine(rawLine.slice(cont.end));
					if (rest.b64Tail) {
						totalB64 = rest.b64Tail.total;
						wrapLen = rest.b64Tail.wrapLen;
						alphabet = rest.b64Tail.alphabet;
						out.push(rest.text);
						continue;
					}
					suffix = rest.text;
					break;
				}
				if (cont.sawPad || cont.len < 16 || wrapLen > 0 && cont.len < wrapLen) break;
				if (!wrapLen) wrapLen = cont.len;
			}
		}
		if (suffix) out.push(suffix);
		out.push(lastSep);
	}
	return out.join("");
}
function boundedValue(value) {
	let count = 512, remaining = 64e3, cutAny = false;
	function visit(item, depth, key) {
		if (depth > 12 || count-- <= 0) {
			cutAny = true;
			return;
		}
		if (typeof item === "string") {
			if (remaining <= 0) {
				cutAny = true;
				return;
			}
			const sanitized = sanitizeImageText(item);
			const limit = Math.min(remaining, 8e3);
			let text = sanitized;
			if (sanitized.length > limit) {
				cutAny = true;
				text = key && commandKeys.includes(key) ? cut(sanitized, limit) + "\n\n" + copy.activity.commandTruncated : tailKept(sanitized, limit).text;
			}
			remaining -= text.length;
			return text;
		}
		if (!item || typeof item !== "object") return item;
		if (Array.isArray(item)) {
			const out = [];
			for (let i = 0; i < item.length; i++) {
				if (count <= 0) {
					cutAny = true;
					break;
				}
				const nested = visit(item[i], depth + 1);
				if (nested !== void 0) out.push(nested);
			}
			return out;
		}
		const src = item, out = {};
		const imgObj = src.type === "image", imgMime = typeof src.mimeType === "string" && /^image\//i.test(src.mimeType);
		for (const k in src) {
			if (!Object.hasOwn(src, k)) continue;
			if (count <= 0) {
				cutAny = true;
				break;
			}
			const nested = imgObj && (k === "data" || k === "blob" || k === "base64") || imgMime && (k === "blob" || k === "base64") ? copy.activity.image : visit(src[k], depth + 1, k);
			if (nested !== void 0) {
				if (k === "__proto__") Object.defineProperty(out, k, {
					value: nested,
					enumerable: true,
					configurable: true,
					writable: true
				});
				else out[k] = nested;
			}
		}
		return out;
	}
	return {
		value: visit(value, 0),
		cut: cutAny
	};
}
var UNSAFE_QUOTED_KEYS = /* @__PURE__ */ new Set([
	"__proto__",
	"constructor",
	"prototype"
]);
function unwrapQuotedKey(key) {
	if (key.length < 2 || !key.startsWith("\"") || !key.endsWith("\"")) return key;
	try {
		const parsed = JSON.parse(key);
		return typeof parsed === "string" && !UNSAFE_QUOTED_KEYS.has(parsed) ? parsed : key;
	} catch (e) {
		if (!(e instanceof SyntaxError)) throw e;
		return key;
	}
}
function unwrapQuotedKeys(value) {
	if (Array.isArray(value)) {
		let changed = false;
		const out = value.map((item) => {
			const next = unwrapQuotedKeys(item);
			if (next !== item) changed = true;
			return next;
		});
		return changed ? out : value;
	}
	const obj = fields(value);
	if (!obj) return value;
	const keys = Object.keys(obj);
	const nextVals = new Array(keys.length);
	const nextKeys = new Array(keys.length);
	const seen = /* @__PURE__ */ new Set();
	let keyChanged = false, valChanged = false, collision = false;
	for (let i = 0; i < keys.length; i++) {
		const k = keys[i], origVal = obj[k];
		const v = unwrapQuotedKeys(origVal);
		if (v !== origVal) valChanged = true;
		nextVals[i] = v;
		const nk = unwrapQuotedKey(k);
		if (nk !== k) keyChanged = true;
		if (seen.has(nk)) collision = true;
		seen.add(nk);
		nextKeys[i] = nk;
	}
	const useUnwrapped = keyChanged && !collision;
	if (!useUnwrapped && !valChanged) return value;
	const out = {};
	for (let i = 0; i < keys.length; i++) Object.defineProperty(out, useUnwrapped ? nextKeys[i] : keys[i], {
		value: nextVals[i],
		enumerable: true,
		writable: true,
		configurable: true
	});
	return out;
}
var TOOL_CALL = "tool_call";
function unwrapToolCall(call) {
	const canonicalInput = call.input === void 0 ? void 0 : unwrapQuotedKeys(call.input);
	if (call.tool === "tool_call") {
		const outer = fields(canonicalInput), inner = typeof outer?.name === "string" ? outer : fields(outer?.arguments) ?? fields(outer?.tool_input);
		const name = typeof inner?.name === "string" ? inner.name.trim() : "";
		if (name && name !== "tool_call") return {
			tool: name,
			input: fields(inner?.arguments) ?? {}
		};
	}
	return {
		tool: call.tool,
		input: canonicalInput
	};
}
function proxiedBuzzCall(value) {
	const { ServerName, ToolName, Arguments } = fields(value) ?? {};
	if (typeof ServerName === "string" && /^buzz(?:_[0-9a-f]{8})?$/.test(lc(ServerName.trim())) && typeof ToolName === "string" && ToolName.trim()) return unwrapToolCall({
		tool: ToolName.trim(),
		input: Arguments
	});
}
function namedBuzzCall(label, input) {
	const tool = label?.match(/^(?:(?:mcp__)?buzz__|mcp_buzz(?:_[0-9a-f]{8})?_|buzz[:.\s]+)([a-z0-9_]+)$/i)?.[1];
	if (tool) return unwrapToolCall({
		tool,
		input
	});
}
var isMessageTool = (name) => /^(?:send|reply_in_subthread)$/i.test(name ?? "");
var isProxiedMcpTool = (name, title) => name === "call_mcp_tool" || title === "call_mcp_tool" || /^MCP Tool\b/i.test(title ?? "");
var unprefix = (title) => title.replace(/^(?:run|running|ran)\s+/i, "");
var cleanToolTitle = (title) => title ? unprefix(title.trim()).replace(/\?$/, "") : void 0;
function formatMcpToolName(name, title, raw) {
	if (isProxiedMcpTool(name, title)) {
		const buzz = proxiedBuzzCall(raw);
		if (buzz) return "buzz." + buzz.tool;
		const server = clean(fields(raw)?.ServerName), tool = clean(fields(raw)?.ToolName);
		if (server && tool) return server + "." + tool;
	}
	for (const c of [name?.trim().replace(/\?$/, ""), cleanToolTitle(title)]) {
		if (!c) continue;
		const buzz = namedBuzzCall(c, raw);
		if (buzz) return "buzz." + buzz.tool;
		const m = /^mcp__([^_][^]*?)__(.+)$/i.exec(c);
		if (m) return m[1] + "." + m[2];
	}
}
var metadata = /* @__PURE__ */ new Map();
for (const [names, title, kind, live = title] of [
	[
		"run_command shell bash",
		"Run command",
		"execute",
		"Shell"
	],
	[
		"manage_task",
		"Manage task",
		"execute"
	],
	[
		"read_file view_file",
		"Read",
		"read"
	],
	[
		"list_dir list_files",
		"List directory",
		"read",
		"ListFiles"
	],
	[
		"write_file write_to_file",
		"Write",
		"edit"
	],
	[
		"edit_file replace_file_content multi_replace_file_content",
		"Edit",
		"edit"
	],
	[
		"delete_file",
		"Delete",
		"delete",
		"Edit"
	],
	[
		"move_file",
		"Move",
		"move",
		"Edit"
	],
	[
		"grep_search grep",
		"Grep",
		"search"
	],
	[
		"find_by_name glob",
		"files",
		"search",
		"Glob"
	],
	[
		"search_web web_search websearch web-search",
		"Web search",
		"fetch",
		"WebSearch"
	],
	[
		"web_fetch read_url_content",
		"Web fetch",
		"fetch",
		"WebFetch"
	],
	[
		"invoke_subagent",
		"Subagent",
		"other",
		"Agent"
	],
	[
		"swarm",
		"Swarm",
		"other"
	],
	[
		"schedule",
		"Schedule",
		"other"
	]
]) for (const n of names.split(" ")) metadata.set(n, [
	title,
	kind,
	live
]);
var generic = /* @__PURE__ */ new Map([
	["grep", "Grep"],
	["grep search", "Grep"],
	["files", "files"],
	["find files", "files"]
]);
for (const w of [
	"Read",
	"Edit",
	"Write",
	"Delete",
	"Move"
]) {
	const l = lc(w);
	generic.set(l, w);
	generic.set(l + " file", w);
}
function isGenericCommandTitle(title) {
	const l = clean(title);
	return !l || /^(?:(?:run|running|ran|execute|executing|executed)\s+)?(?:run_command|command|shell|bash|terminal)\??$/i.test(l);
}
function isGenericMcpTitle(title) {
	const l = clean(title);
	return !l || /^MCP Tool\b/i.test(l) || /^(?:(?:run|running|ran)\s+)?(?:mcp__[^_]+__|mcp_buzz(?:_[0-9a-f]{8})?_|buzz__|call_mcp_tool)\S*\??$/i.test(l);
}
var isGenericToolTitle = (title) => isGenericCommandTitle(title) || isGenericMcpTitle(title) || metadata.has(lc(clean(title)));
var isPlaceholderToolName = (name) => isGenericToolTitle(name) || generic.has(lc(name));
var extractToolSummary = (raw) => first(raw, ["toolSummary", "tool_summary"]);
var isSubagentTool = (name, title) => name === "invoke_subagent" || name === "start_subagent" || /^(?:run |running |ran |invoke |invoking |invoked )?(?:start_subagent|invoke_subagent|subagent)\b/i.test(title?.trim() ?? "");
var isQuestionTool = (name, title, mcp = false) => !mcp && (name === "ask_question" || /^(?:run|running|ran)\s+ask_question\??$/i.test(title?.trim() ?? ""));
function isNativeTool(toolName, name, title, kind, mcp = false) {
	if (mcp || kind && kind !== "other") return false;
	if (name === toolName) return true;
	if (title === void 0) return false;
	const t = title.trim();
	const rest = t.startsWith("Run ") ? t.slice(4) : t.startsWith("Running ") ? t.slice(8) : void 0;
	return rest !== void 0 && (rest === toolName || rest.length === toolName.length + 1 && rest.endsWith("?") && rest.startsWith(toolName));
}
var isSwarmTool = (name, title, mcp = false) => !mcp && (name === "swarm" || /^(?:run |running |ran )?swarm\??(?:\b|$)/i.test(title?.trim() ?? ""));
var swarmNames = /* @__PURE__ */ new Set([
	"swarm",
	"post_message",
	"read_board",
	"swarm_wait"
]);
var swarmTitleRe = /^(?:run|running|ran) (swarm|post_message|read_board|swarm_wait)\??$/i;
function swarmTool(name, title, mcp = false) {
	if (mcp) return;
	if (name && swarmNames.has(name)) return name;
	return title?.trim().match(swarmTitleRe)?.[1]?.toLowerCase();
}
var finished$1 = /* @__PURE__ */ new Set([
	"completed",
	"failed",
	"cancelled"
]);
var MULTIPLEX_RE = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}):\s*\S/i;
function multiplexedChildSessionId(sessionId, data) {
	const u = data.sessionUpdate;
	if (u !== "tool_call" && u !== "tool_call_update" && u !== "tool_call_content_chunk" || typeof data.toolCallId !== "string") return;
	const m = MULTIPLEX_RE.exec(data.toolCallId);
	if (m && lc(m[1]) !== lc(sessionId.trim())) return m[1];
}
function updateStepsPlans() {
	const pending = /* @__PURE__ */ new Map();
	return (sid, data) => {
		const id = data.toolCallId, u = data.sessionUpdate;
		if (u !== "tool_call" && u !== "tool_call_update" || typeof id !== "string" || data._meta?.is_mcp_tool_call === true || multiplexedChildSessionId(sid, data)) return data;
		const key = sid + "\0" + id;
		if (!pending.has(key)) {
			if (data.title !== "Run update_steps" || data.kind != null && data.kind !== "other") return data;
			if (pending.size >= 256) pending.delete(pending.keys().next().value);
		}
		const entries = Array.isArray(data.rawInput?.steps) ? data.rawInput.steps.flatMap((r) => typeof r?.title === "string" && r.status !== "skipped" ? [{
			content: r.title,
			priority: "medium",
			status: r.status === "done" ? "completed" : typeof r.status === "string" ? r.status : "pending"
		}] : []) : pending.get(key);
		if (finished$1.has(data.status)) {
			pending.delete(key);
			if (data.status === "completed" && entries?.length) return {
				sessionUpdate: "plan",
				entries
			};
		} else pending.set(key, entries);
	};
}
var shell = /^(?:\S*\/)?(?:(?:ba|z|da|a|k)?sh\s+(?:-(?!-)[A-Za-z]+\s+)*-[A-Za-z]*c|fish\s+(?:-(?!-)[A-Za-z]+\s+)*(?:-c|--command))\s+(['"])([\s\S]*)\1$/;
function unwrapShellCommand(command) {
	const text = command.trim(), m = shell.exec(text);
	if (!m) return text;
	const body = m[2] ?? "";
	return m[1] === "'" ? body.replace(/'"'"'|'\\''/g, "'") : body.replace(/\\([\\"$\x60])/g, "$1");
}
function extractCommandTitle(input, output) {
	const cmd = first(input, commandKeys) ?? first(output, ["commandLine", "command_line"]);
	const unwrapped = cmd && unwrapShellCommand(cmd);
	return unwrapped ? cap(unwrapped, 240) : void 0;
}
var lookups = ["Query", "query"];
var patterns = ["Pattern", "pattern"];
var searchTargets = [
	"SearchPath",
	"DirectoryPath",
	"SearchDirectory",
	"path",
	"Path",
	"directory",
	"dir"
];
var searchGlobs = [
	"glob",
	"Glob",
	"include",
	"Include",
	"includes",
	"Includes",
	"file_pattern",
	"filePattern"
];
function searchScope(input, keys, basename) {
	const obj = fields(input);
	if (!obj) return;
	for (const k of keys) {
		const raw = obj[k];
		if (typeof raw === "string") {
			const v = clean(raw);
			if (!v) continue;
			if (!basename) return v;
			const seg = v.split(/[\\/]/).filter((p) => p.length > 0 && p !== ".").at(-1);
			if (seg) return seg;
		} else if (!basename && Array.isArray(raw)) {
			const items = raw.map(clean).filter((v) => !!v);
			if (items.length) return items.join(", ");
		}
	}
}
function extractSearchTitle(name, input) {
	const tool = lc(name?.trim()), grep = tool === "grep" || tool === "grep_search";
	if (!grep && tool !== "find_by_name" && tool !== "glob") return;
	const q = first(input, grep ? [...lookups, ...patterns] : [
		...patterns,
		"Glob",
		"glob",
		...lookups
	]);
	const target = searchScope(input, searchTargets, true);
	const scope = grep ? target ?? searchScope(input, searchGlobs, false) : target;
	if (q && scope) return cap(`${q} in ${scope}`, 160);
	if (q) return cap(q, 160);
	if (scope) return cap(`${grep ? "Grep" : "files"} in ${scope}`, 160);
	return grep ? "Grep" : "files";
}
var DIFF_TOOL_NAMES = /* @__PURE__ */ new Set([
	"edit_file",
	"write_file",
	"write_to_file",
	"replace_file_content",
	"multi_replace_file_content"
]);
var DIFF_PATH_KEYS = [
	"Path",
	"TargetFile",
	"AbsolutePath",
	"path",
	"file_path",
	"filePath"
];
var DIFF_OLD_KEYS = [
	"Target",
	"TargetContent",
	"old_str",
	"oldText"
];
var DIFF_NEW_KEYS = [
	"Replacement",
	"ReplacementContent",
	"Content",
	"CodeContent",
	"new_str",
	"newText"
];
var DIFF_BATCH_KEYS = ["Edits", "ReplacementChunks"];
function exactString(obj, keys) {
	for (const k of keys) if (typeof obj[k] === "string") return obj[k];
}
var isDiffToolName = (name) => DIFF_TOOL_NAMES.has(lc(cleanToolTitle(name) ?? ""));
function extractToolDiffs(name, rawInput) {
	const tool = lc(cleanToolTitle(name) ?? "");
	if (!DIFF_TOOL_NAMES.has(tool)) return;
	const obj = fields(rawInput);
	if (!obj) return;
	let path = "";
	for (const k of DIFF_PATH_KEYS) {
		const v = obj[k];
		if (typeof v === "string" && v.trim()) {
			path = v.trim();
			break;
		}
	}
	if (!path) return;
	for (const bk of DIFF_BATCH_KEYS) {
		if (obj[bk] === void 0) continue;
		const batch = obj[bk];
		if (!Array.isArray(batch)) return;
		const diffs = [];
		for (const item of batch) {
			const entry = fields(item);
			if (!entry) return;
			const oldText = exactString(entry, DIFF_OLD_KEYS), newText = exactString(entry, DIFF_NEW_KEYS);
			if (oldText === void 0 || newText === void 0) return;
			if (oldText === newText) continue;
			diffs.push({
				path,
				oldText,
				newText
			});
		}
		return diffs.length ? diffs : void 0;
	}
	const oldText = exactString(obj, DIFF_OLD_KEYS);
	let newText = exactString(obj, DIFF_NEW_KEYS);
	if (newText === void 0 && (tool === "write_file" || tool === "write_to_file") && obj.EmptyFile === true) newText = "";
	if (newText === void 0 || oldText !== void 0 && oldText === newText) return;
	return [{
		path,
		...oldText !== void 0 && { oldText },
		newText
	}];
}
function swarmToolTitle(tool, raw) {
	if (tool === "swarm_wait") return {
		title: "Wait for swarm board",
		kind: "think"
	};
	const input = fields(raw) ?? {}, get = (k) => clean(input[k]) ?? "";
	const opt = (k, pre, fallback, post = "") => {
		const v = get(k);
		return v ? pre + v + post : fallback;
	};
	const name = get("name").replace(/^@/, ""), ch = get("channel").replace(/^#/, ""), worker = name ? " @" + name : "";
	let title = "Run swarm";
	if (tool === "read_board") title = input.status === true ? "Read swarm status" : ch && ch !== "main" && ch !== "*" ? "Read #" + ch : "Read swarm board";
	else if (tool === "post_message") title = ch && ch !== "main" ? "Post to #" + ch : "Post to swarm board";
	else switch (lc(get("action"))) {
		case "add": {
			const n = Math.max(Array.isArray(input.tasks) ? input.tasks.length : 0, Number.isFinite(input.n) ? Math.trunc(input.n) : 0);
			title = n > 1 ? `Add ${n} swarm workers${name ? ` (@${name}-1..${n})` : ""}` : "Add swarm worker" + worker;
			break;
		}
		case "kill":
			title = "Stop swarm worker" + worker;
			break;
		case "status":
			title = "Check swarm status";
			break;
		case "models":
			title = "List swarm models";
			break;
		case "model":
			title = opt("model", `Switch ${name ? "@" + name + " model" : "swarm model"} to `, "Switch swarm model" + (name ? " for" + worker : ""));
			break;
		case "title":
			title = opt("title", "Set swarm title \"", "Set swarm title", "\"");
			break;
		case "channel":
			title = opt("op", "Swarm channel ", "Manage swarm channels", ch ? " #" + ch : "");
			break;
		case "join": title = opt("swarm", "Join swarm ", "Join swarm");
	}
	return {
		title,
		kind: "other"
	};
}
var isWebSearchTool = (name) => typeof name === "string" && metadata.get(lc(name.trim()))?.[2] === "WebSearch";
var isWebSearchName = isWebSearchTool;
var formatWebSearchTitle = (query) => "Web search: " + query;
function webSearchQuery(title, kind, locations, raw, name) {
	const input = fields(raw);
	if (!input) return;
	if (isWebSearchTool(name)) return clean(input.query);
	if (name?.trim() || !/^search(?:ed|ing)\??$/i.test(title?.trim() ?? "") || lc(kind) !== "search" && lc(kind) !== "fetch" || Array.isArray(locations) && locations.length > 0) return;
	if (Object.keys(input).every((k) => k === "query" || k === "domain")) return clean(input.query);
}
function humanizeToolName(name) {
	const title = name.trim();
	if (!title) return copy.activity.tool;
	const lowTitle = lc(title), standard = formatMcpToolName(title) ?? metadata.get(lowTitle)?.[0] ?? generic.get(lowTitle);
	if (standard) return standard;
	if (!/\s/.test(title) && /[_-]/.test(title)) {
		const words = title.split(/[_-]+/).filter(Boolean).join(" ");
		if (words) return words[0].toUpperCase() + words.slice(1);
	}
	return title;
}
var exactToolKind = (name) => metadata.get(lc(name.trim()))?.[1];
function toolKindForName(name) {
	const trimmed = name.trim();
	if (!trimmed || isProxiedMcpTool(trimmed) || namedBuzzCall(trimmed, void 0) || /^mcp__/i.test(trimmed)) return;
	return exactToolKind(trimmed) ?? (/edit|replace/i.test(trimmed) ? "edit" : /read|view/i.test(trimmed) ? "read" : /search|grep|find/i.test(trimmed) ? "search" : void 0);
}
function extractToolPaths(value) {
	const input = fields(value);
	return [...new Set(fileKeys.map((k) => input?.[k]).filter((p) => typeof p === "string" && !!p.trim()))];
}
var LEAD_IN_COMMANDS = /* @__PURE__ */ new Set([
	"cd",
	"mkdir",
	"pwd",
	"echo",
	"printf",
	"date",
	"true",
	":"
]);
var SHELL_NAMES = /* @__PURE__ */ new Set([
	"sh",
	"bash",
	"zsh",
	"dash",
	"ash",
	"ksh"
]);
var STDBUF_VAL = /* @__PURE__ */ new Set([
	"-i",
	"-o",
	"-e",
	"--input",
	"--output",
	"--error"
]);
var SETSID_FLAGS = /* @__PURE__ */ new Set([
	"-c",
	"--ctty",
	"-f",
	"--fork",
	"-w",
	"--wait"
]);
var IONICE_VAL = /* @__PURE__ */ new Set([
	"-c",
	"--class",
	"-n",
	"--classdata",
	"-p",
	"--pid",
	"-P",
	"--pgid",
	"-u",
	"--uid"
]);
var TIME_FLAGS = /* @__PURE__ */ new Set([
	"-p",
	"-l",
	"-h",
	"-a",
	"-q",
	"-v",
	"--append",
	"--portability",
	"--quiet",
	"--verbose"
]);
var TIME_VAL = /* @__PURE__ */ new Set([
	"-f",
	"--format",
	"-o",
	"--output"
]);
var TIMEOUT_FLAGS = /* @__PURE__ */ new Set([
	"--preserve-status",
	"--foreground",
	"-v",
	"--verbose"
]);
var TIMEOUT_VAL = /* @__PURE__ */ new Set([
	"-k",
	"--kill-after",
	"-s",
	"--signal"
]);
var ENV_FLAGS = /* @__PURE__ */ new Set([
	"-i",
	"-",
	"-0",
	"--null",
	"-v",
	"--debug",
	"--ignore-environment",
	"--ignore-signal"
]);
var ENV_VAL = /* @__PURE__ */ new Set([
	"-u",
	"--unset",
	"-C",
	"--chdir",
	"--block-signal",
	"--default-signal"
]);
var SUDO_FLAGS = /* @__PURE__ */ new Set([
	"-A",
	"-b",
	"-E",
	"-H",
	"-K",
	"-k",
	"-n",
	"-P",
	"-S",
	"-v",
	"-l",
	"-i",
	"-s",
	"--non-interactive",
	"--preserve-env",
	"--set-home",
	"--reset-timestamp",
	"--stdin",
	"--background",
	"--login",
	"--shell"
]);
var SUDO_VAL = /* @__PURE__ */ new Set([
	"-u",
	"--user",
	"-g",
	"--group",
	"-C",
	"--close-from",
	"-D",
	"--chdir",
	"-h",
	"--host",
	"-p",
	"--prompt",
	"-r",
	"--role",
	"-t",
	"--type",
	"-T",
	"--command-timeout",
	"-U",
	"--other-user"
]);
var ARCH_FLAGS = /* @__PURE__ */ new Set([
	"-32",
	"-64",
	"-arm64",
	"-arm64e",
	"-x86_64",
	"-i386",
	"-ppc",
	"-ppc64",
	"-c",
	"-h"
]);
var ARCH_VAL = /* @__PURE__ */ new Set(["-d", "-e"]);
var SCRIPT_VAL = /* @__PURE__ */ new Set([
	"-t",
	"-I",
	"-O",
	"-B",
	"-E",
	"--timing",
	"--log-in",
	"--log-out",
	"--log-io",
	"--log-timing"
]);
var PERL_ALARM_RE = /\balarm\b[\s\S]*\bexec\b[\s\S]*@ARGV/;
var isShellAssign = (tok) => {
	const pre = /^[A-Za-z_]\w*/.exec(tok)?.[0];
	if (!pre) return false;
	let tail = tok.slice(pre.length);
	if (tail[0] === "[") {
		let open = 1, i = 1;
		while (open && i < tail.length) open += Number(tail[i] === "[") - Number(tail[i++] === "]");
		if (open || i < 3) return false;
		tail = tail.slice(i);
	}
	return /^\+?=/.test(tail);
};
function tokenizeShellSegments(body) {
	const segs = [];
	let words = [], word = "", quote = "", depth = 0, occupied = false, hasRedir = false, skipNext = false;
	const endWord = () => {
		if (occupied) {
			if (skipNext) skipNext = false;
			else words.push(word);
		}
		word = "";
		occupied = false;
	};
	const endCmd = () => {
		endWord();
		if (words.length) segs.push({
			words,
			hasRedir
		});
		words = [];
		hasRedir = false;
		skipNext = false;
	};
	for (let i = 0; i < body.length; i++) {
		const c = body.charAt(i);
		if (c === "\\" && quote !== "'") {
			occupied = true;
			word += body.charAt(++i);
		} else if (quote) {
			if (c === quote) quote = "";
			else word += c;
		} else if (c === "'" || c === "\"") {
			quote = c;
			occupied = true;
		} else if (!depth && c === "&" && body.charAt(i + 1) === ">") {
			endWord();
			hasRedir = true;
			i++;
			if (body.charAt(i + 1) === ">") i++;
			skipNext = true;
		} else if (!depth && (c === ">" || c === "<")) {
			if (occupied && /^\d+$/.test(word)) {
				word = "";
				occupied = false;
			} else endWord();
			hasRedir = true;
			const next = body.charAt(i + 1);
			if (next === "&") {
				i++;
				while (i + 1 < body.length && /[\d-]/.test(body.charAt(i + 1))) i++;
			} else {
				if (next === c || c === ">" && next === "|" || c === "<" && next === ">") {
					i++;
					if (c === "<" && next === "<" && body.charAt(i + 1) === "<") i++;
				}
				skipNext = true;
			}
		} else if (!depth && /[|;&\n()]/.test(c)) endCmd();
		else if (!depth && /\s/.test(c)) endWord();
		else {
			if (c === "[" && (depth || /^[A-Za-z_]\w*$/.test(word))) depth++;
			if (c === "]" && depth) depth--;
			occupied = true;
			word += c;
		}
	}
	endCmd();
	return segs;
}
function unwrapNice(list, start) {
	let i = start + 1;
	for (;;) {
		const opt = list[i];
		if (opt === "--") return list[i + 1] ? i + 1 : start;
		if (!opt?.startsWith("-")) return opt ? i : start;
		if (opt === "-n" || opt === "--adjustment") {
			if (!/^[+-]?\d+$/.test(list[i + 1] ?? "")) return start;
			i += 2;
		} else if (/^(?:(?:-n|--adjustment=)[+-]?|--?)\d+$/.test(opt)) i++;
		else return start;
	}
}
function unwrapStdbuf(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") return list[i + 1] ? i + 1 : start;
		if (!opt.startsWith("-")) return i;
		if (STDBUF_VAL.has(opt)) {
			if (++i >= list.length) return start;
			i++;
		} else if (/^(?:-[ioe].+|--(?:input|output|error)=.+)$/.test(opt)) i++;
		else return start;
	}
	return start;
}
function unwrapSetsid(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") return list[i + 1] ? i + 1 : start;
		if (!opt.startsWith("-")) return i;
		if (SETSID_FLAGS.has(opt) || /^-[cfw]+$/.test(opt)) i++;
		else return start;
	}
	return start;
}
function unwrapCaffeinate(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") return list[i + 1] ? i + 1 : start;
		if (!opt.startsWith("-")) return i;
		if (opt === "-t" || opt === "-w") {
			if (++i >= list.length) return start;
			i++;
		} else if (/^-[dimsu]+$/.test(opt)) i++;
		else return start;
	}
	return start;
}
function unwrapIonice(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") return list[i + 1] ? i + 1 : start;
		if (!opt.startsWith("-")) return i;
		if (opt === "-t" || opt === "--ignore") i++;
		else if (IONICE_VAL.has(opt)) {
			if (++i >= list.length) return start;
			i++;
		} else if (/^(?:-[cnpPu].+|--(?:class|classdata|pid|pgid|uid)=.+)$/.test(opt)) i++;
		else return start;
	}
	return start;
}
function unwrapTime(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") {
			i++;
			break;
		}
		if (!opt.startsWith("-")) break;
		if (TIME_FLAGS.has(opt) || /^-[plhaqv]+$/.test(opt)) i++;
		else if (TIME_VAL.has(opt)) {
			if (++i >= list.length) return start;
			i++;
		} else if (/^(?:-[fo].+|--(?:format|output)=.+)$/.test(opt)) i++;
		else return start;
	}
	while (i < list.length && isShellAssign(list[i])) i++;
	const next = list[i];
	return next && !next.startsWith("-") ? i : start;
}
function unwrapTimeout(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") {
			i++;
			break;
		}
		if (!opt.startsWith("-")) break;
		if (TIMEOUT_FLAGS.has(opt)) i++;
		else if (TIMEOUT_VAL.has(opt)) {
			if (++i >= list.length) return start;
			i++;
		} else if (/^(?:-[ks].+|--(?:kill-after|signal)=.+)$/.test(opt)) i++;
		else return start;
	}
	if (i + 1 >= list.length) return start;
	return i + 1;
}
function unwrapEnv(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") {
			i++;
			break;
		}
		if (opt === "-S" || opt === "--split-string") return i + 1 < list.length ? {
			next: i + 2,
			split: list[i + 1]
		} : { next: start };
		if (opt.startsWith("-S") && opt.length > 2) return {
			next: i + 1,
			split: opt.slice(2)
		};
		if (opt.startsWith("--split-string=")) return {
			next: i + 1,
			split: opt.slice(15)
		};
		if (isShellAssign(opt)) {
			i++;
			continue;
		}
		if (!opt.startsWith("-")) return { next: i };
		if (ENV_FLAGS.has(opt) || /^-[i0v]+$/.test(opt)) i++;
		else if (ENV_VAL.has(opt)) {
			if (++i >= list.length) return { next: start };
			i++;
		} else if (/^(?:-[uC].+|--(?:unset|chdir|ignore-signal|block-signal|default-signal)=.+)$/.test(opt)) i++;
		else return { next: start };
	}
	while (i < list.length && isShellAssign(list[i])) i++;
	return { next: i < list.length ? i : start };
}
function unwrapSudo(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") {
			i++;
			break;
		}
		if (isShellAssign(opt)) {
			i++;
			continue;
		}
		if (!opt.startsWith("-")) return i;
		if (SUDO_FLAGS.has(opt) || /^-[AbEHKknPSvlis]+$/.test(opt)) i++;
		else if (SUDO_VAL.has(opt)) {
			if (++i >= list.length) return start;
			i++;
		} else if (/^(?:-[ugCDhprtTU].+|--(?:user|group|close-from|chdir|host|prompt|role|type|command-timeout|other-user|preserve-env)=.+)$/.test(opt)) i++;
		else return start;
	}
	while (i < list.length && isShellAssign(list[i])) i++;
	return i < list.length ? i : start;
}
function unwrapArch(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") return list[i + 1] ? i + 1 : start;
		if (!opt.startsWith("-")) return i;
		if (ARCH_FLAGS.has(opt)) i++;
		else if (ARCH_VAL.has(opt)) {
			if (++i >= list.length) return start;
			i++;
		} else return start;
	}
	return start;
}
function unwrapExec(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") return list[i + 1] ? i + 1 : start;
		if (!opt.startsWith("-")) return i;
		if (opt === "-c" || opt === "-l" || /^-[cl]+$/.test(opt)) i++;
		else if (opt === "-a") {
			if (++i >= list.length) return start;
			i++;
		} else return start;
	}
	return start;
}
function unwrapCommand(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") return list[i + 1] ? i + 1 : start;
		if (!opt.startsWith("-")) return i;
		if (/^-[p]*[vV]/.test(opt)) return start;
		if (opt === "-p") i++;
		else return start;
	}
	return start;
}
function unwrapBundle(list, start) {
	let i = start + 1;
	while (i < list.length && list[i].startsWith("-")) i++;
	if (list[i] !== "exec") return start;
	i++;
	if (list[i] === "--") i++;
	return i < list.length ? i : start;
}
function unwrapScript(list, start) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") {
			i++;
			break;
		}
		if (!opt.startsWith("-")) break;
		if (opt === "-c" || opt === "--command") return i + 1 < list.length ? {
			next: start,
			inline: list[i + 1]
		} : { next: start };
		if (opt.startsWith("--command=")) return {
			next: start,
			inline: opt.slice(10)
		};
		if (SCRIPT_VAL.has(opt)) {
			if (++i >= list.length) return { next: start };
			i++;
		} else if (opt.startsWith("--") || /^-[a-zA-Z]+$/.test(opt)) i++;
		else return { next: start };
	}
	return i + 1 < list.length ? { next: i + 1 } : { next: start };
}
function unwrapPerlAlarm(list, start) {
	let i = start + 1, code = "";
	while (i < list.length) {
		const opt = list[i];
		if (opt === "--") {
			i++;
			break;
		}
		if (!opt.startsWith("-")) break;
		if (opt === "-e" || opt === "-E") {
			if (++i >= list.length) return start;
			code += list[i++] + "\n";
		} else if (/^-[eE].+/.test(opt)) {
			code += opt.slice(2) + "\n";
			i++;
		} else if (/^-[MmwIT]/.test(opt)) i++;
		else return start;
	}
	if (!PERL_ALARM_RE.test(code) || i >= list.length) return start;
	if (/\bshift\b/.test(code) && /^\d+(?:\.\d+)?$/.test(list[i] ?? "")) i++;
	return i < list.length ? i : start;
}
function unwrapShellInvocation(list, start, base) {
	let i = start + 1;
	while (i < list.length) {
		const opt = list[i];
		if (!opt.startsWith("-") || opt === "--") return;
		if (base === "fish" ? opt === "-c" || opt === "--command" : /^-[A-Za-z]*c$/.test(opt)) return list[i + 1];
		if (base === "fish" && opt.startsWith("--command=")) return opt.slice(10);
		i++;
	}
}
function collectPrograms(command, depth, substantive, leadIns) {
	if (depth > 8) return;
	const body = shell.exec(command.trim())?.[2] ?? command;
	for (const seg of tokenizeShellSegments(body)) {
		let words = seg.words;
		let idx = words.findIndex((v) => v && !isShellAssign(v));
		let delegated = false;
		while (idx >= 0 && idx < words.length) {
			const base = words[idx].split("/").at(-1) ?? "";
			if (base === "env") {
				const res = unwrapEnv(words, idx);
				if (res.split !== void 0) {
					const splitSegs = tokenizeShellSegments(res.split);
					if (splitSegs.length === 1) {
						words = [...splitSegs[0].words, ...words.slice(res.next)];
						idx = words.findIndex((v) => v && !isShellAssign(v));
						continue;
					}
					collectPrograms(res.split, depth + 1, substantive, leadIns);
					delegated = true;
					break;
				}
				if (res.next <= idx) break;
				idx = res.next;
				continue;
			}
			if (base === "script") {
				const res = unwrapScript(words, idx);
				if (res.inline !== void 0) {
					collectPrograms(res.inline, depth + 1, substantive, leadIns);
					delegated = true;
					break;
				}
				if (res.next <= idx) break;
				idx = res.next;
				continue;
			}
			if (SHELL_NAMES.has(base) || base === "fish") {
				const nested = unwrapShellInvocation(words, idx, base);
				if (nested !== void 0) {
					collectPrograms(nested, depth + 1, substantive, leadIns);
					delegated = true;
					break;
				}
				break;
			}
			let next = idx;
			if (base === "nice") next = unwrapNice(words, idx);
			else if (base === "stdbuf") next = unwrapStdbuf(words, idx);
			else if (base === "setsid") next = unwrapSetsid(words, idx);
			else if (base === "caffeinate") next = unwrapCaffeinate(words, idx);
			else if (base === "ionice") next = unwrapIonice(words, idx);
			else if (base === "time" || base === "gtime") next = unwrapTime(words, idx);
			else if (base === "timeout" || base === "gtimeout") next = unwrapTimeout(words, idx);
			else if (base === "sudo") next = unwrapSudo(words, idx);
			else if (base === "nohup" || base === "builtin") {
				let j = idx + 1;
				if (words[j] === "--") j++;
				next = j < words.length ? j : idx;
			} else if (base === "arch") next = unwrapArch(words, idx);
			else if (base === "exec") next = unwrapExec(words, idx);
			else if (base === "command") next = unwrapCommand(words, idx);
			else if (base === "bundle") next = unwrapBundle(words, idx);
			else if (base === "perl") next = unwrapPerlAlarm(words, idx);
			if (next <= idx) break;
			while (next < words.length && isShellAssign(words[next])) next++;
			if (next >= words.length) break;
			idx = next;
		}
		if (delegated) continue;
		const n = idx >= 0 ? words[idx]?.split("/").at(-1) : void 0;
		if (!n || !/^[\w.+:-]+$/.test(n)) continue;
		if (!seg.hasRedir && LEAD_IN_COMMANDS.has(n)) leadIns.add(n);
		else substantive.add(n);
	}
}
function programs(command) {
	const substantive = /* @__PURE__ */ new Set(), leadIns = /* @__PURE__ */ new Set();
	collectPrograms(command, 0, substantive, leadIns);
	const list = substantive.size ? [...substantive] : [...leadIns];
	return list.length > 3 ? `${list.slice(0, 3).join(", ")} and ${list.length - 3} more` : list.join(", ") || void 0;
}
var brief = (text) => text && cap(text, 80);
var shortPath = (path) => brief(path?.split("/").filter(Boolean).at(-1) ?? path);
var shortQuery = (q) => q && (/^https?:\/\//i.test(q) && URL.canParse?.(q) ? new URL(q).hostname || brief(q) : brief(q));
var live = (tool, target) => target ? {
	tool,
	target
} : { tool };
var kindFallback = {
	read: "Read",
	edit: "Edit",
	delete: "Edit",
	move: "Edit",
	execute: "Shell",
	fetch: "WebFetch",
	search: "Grep"
};
function liveTool(snap) {
	const { name, rawInput: input, mcp } = snap, title = clean(snap.title) ?? "";
	const explicit = extractToolSummary(input), summary = brief(explicit ?? first(input, [
		"description",
		"Role",
		"role"
	]));
	const path = shortPath(snap.path ?? first(input, fileKeys)), query = first(input, [
		"query",
		"Query",
		"pattern",
		"Pattern",
		"url",
		"Url"
	]);
	const cmd = first(input, [
		"CommandLine",
		"command",
		"cmd"
	]), server = clean(input?.ServerName), tool = clean(input?.ToolName);
	const proxied = server && tool && isProxiedMcpTool(name, title);
	const buzz = lc(((proxied ? proxiedBuzzCall(input) : void 0) ?? namedBuzzCall(clean(name)?.replace(/\?$/, ""), input) ?? namedBuzzCall(cleanToolTitle(title), input))?.tool);
	if (buzz) return {
		tool: isMessageTool(buzz) ? "send" : buzz === "read" ? "read" : summary ?? buzz,
		origin: "buzz"
	};
	if (proxied) return live(brief(server + ": " + tool));
	const swarm = swarmTool(name, title, mcp);
	if (swarm) return live(brief(swarmToolTitle(swarm, input).title));
	const kind = lc(snap.kind), lowTitle = lc(title);
	if (!mcp && (isWebSearchTool(clean(name)) || isWebSearchTool(cleanToolTitle(title)))) return live("WebSearch", shortQuery(query ?? title.match(/^"(.+)"\s+on\s+Web$/i)?.[1]?.trim() ?? title.match(/^web search:\s*(.+)$/i)?.[1]?.trim()));
	const web = !clean(name) && webSearchQuery(title, kind, snap.hasLocations ? [true] : [], input);
	if (web) return live("WebSearch", shortQuery(web));
	const shellStep = () => summary ? live("Bash", summary) : cmd || title ? live("Shell", cmd && programs(cmd)) : void 0;
	const verb = metadata.get(lowTitle)?.[2];
	if (isGenericCommandTitle(title) && (kind === "execute" || cmd || explicit || verb === "Shell")) return shellStep();
	const target = summary || path || shortQuery(query);
	if (/\s/.test(title)) {
		const candidate = target || cmd && programs(cmd);
		return live(title, candidate && !lowTitle.includes(lc(candidate)) ? candidate : void 0);
	}
	switch (verb ?? (/edit|replace/.test(lowTitle) && kind !== "read" ? "Edit" : kindFallback[kind])) {
		case "Shell": return shellStep();
		case "Write":
		case "Read":
		case "Edit":
		case "ListFiles": return live(verb ?? (kind === "read" ? "Read" : "Edit"), path);
		case "WebFetch": return live("WebFetch", shortQuery(query));
		case "Glob":
		case "Grep": return live(verb ?? "Grep", shortQuery(query) ?? path);
	}
	if (isSubagentTool(name, title)) return live("Agent", summary);
	if (title) return live(title, target);
}
var STEP_THINKING = Object.freeze({ tool: "Thinking" });
var STEP_WRITING = Object.freeze({ tool: "Writing reply" });
var STEP_TODO = Object.freeze({ tool: "TodoWrite" });
var STEP_COMPACTING = Object.freeze({ tool: "Compacting" });
function stepFromUpdate(data, tools) {
	const type = data.sessionUpdate;
	if (type === "agent_thought_chunk" || type === "agent_message_chunk") {
		if (data.content?.type === "text" && typeof data.content.text === "string" && /\S/.test(data.content.text)) return type === "agent_thought_chunk" ? STEP_THINKING : STEP_WRITING;
	} else if (type === "plan" || type === "plan_update") return STEP_TODO;
	else if (type === "compaction_summary_chunk" || type === "compaction_update" && !finished$1.has(data.status)) return STEP_COMPACTING;
	else if (type === "tool_call" || type === "tool_call_update") {
		const id = typeof data.toolCallId === "string" ? data.toolCallId : "";
		const prev = tools.get(id);
		const snap = type === "tool_call" && prev && finished$1.has(prev.status ?? "") ? {} : prev ?? {};
		for (const k of [
			"name",
			"title",
			"kind"
		]) if (typeof data[k] === "string" && data[k].trim()) snap[k] = data[k];
		if (Array.isArray(data.locations) && data.locations.length) {
			snap.hasLocations = true;
			const path = data.locations.map((l) => clean(l?.path)).find(Boolean);
			if (path) snap.path = path;
		}
		if (fields(data.rawInput)) snap.rawInput = {
			...snap.rawInput,
			...data.rawInput
		};
		if (typeof data.status === "string") snap.status = data.status;
		if (data._meta?.is_mcp_tool_call === true) snap.mcp = true;
		if (id) tools.set(id, snap);
		if (type !== "tool_call_update" || !finished$1.has(snap.status ?? "")) return liveTool(snap);
	}
}
var stepSignature = ({ origin, tool, target }) => [
	origin,
	tool,
	target
].join("\0");
// src/work.ts
var NON_TOOL_RESULT_STEP_TYPES = /* @__PURE__ */ new Set([
	"PLANNER_RESPONSE",
	"SYSTEM_MESSAGE",
	"USER_INPUT",
	"CHECKPOINT",
	"ERROR_MESSAGE"
]);
var high = "MESSAGE_PRIORITY_HIGH";
var low = "MESSAGE_PRIORITY_LOW";
var skew = 5e3;
var notice$1 = "[Notice] All your subagents and background tasks have been stopped";
var EMPTY_MESSAGES = /* @__PURE__ */ new Map();
var SUBAGENT_ERR_RE = /^The subagent [^\r\n]+? with id "([A-Za-z0-9-]{1,64})" encountered an error and has either stopped or failed to start execution:/;
var SUBAGENT_IDLE_RE = /^Subagent ([A-Za-z0-9-]{1,64}) has gone idle\./;
var STOP_MSG_RE = /^\[Message\](?:[^\S\r\n]+(?!content=)\S+)*[^\S\r\n]+sender=system(?:[^\S\r\n]+(?!content=)\S+)*[^\S\r\n]+content=(\[Notice\][^\r\n]*)/;
var SYS_MSG_BLOCK_RE = /<SYSTEM_MESSAGE>[^\S\r\n]*\r?\n([\s\S]*?)(?:<\/SYSTEM_MESSAGE>|$)/g;
var TASK_DESC_RE = /^Task Description:\s*(.+)$/m;
var MS_PREC_RE = /\.\d+/;
var text = (v) => typeof v === "string" ? v : "";
var optStr = (v) => v === void 0 || typeof v === "string";
var date = (raw, fb) => {
	const ms = Date.parse(text(raw));
	return Number.isFinite(ms) ? ms : fb;
};
var receipts = (raw) => {
	const v = decode(raw);
	return v && Object.values(v).every((i) => typeof i === "boolean") ? v : void 0;
};
var stopNotice = (r) => r.sender === "system" && fields(r.sourceMetadata)?.conversationId === void 0 && text(r.content).startsWith("[Notice]") && text(r.content).includes(notice$1);
function reportId(v) {
	if (v.sender !== "system") return typeof v.sender === "string" ? v.sender : void 0;
	const id = fields(v.sourceMetadata)?.conversationId;
	if (typeof id === "string" && id) return id;
	const body = text(v.content);
	const hit = SUBAGENT_ERR_RE.exec(body)?.[1] ?? SUBAGENT_IDLE_RE.exec(body)?.[1];
	if (hit && isNativeId(hit)) return hit;
}
function validReport(r) {
	if (typeof r.sender !== "string" || !optStr(r.content)) return false;
	if (r.sourceMetadata === void 0) return true;
	const src = fields(r.sourceMetadata);
	if (!src || !optStr(src.conversationId)) return false;
	if (src.tool === void 0) return true;
	const tool = fields(src.tool), call = fields(tool?.toolCall);
	return !!tool && optStr(tool.conversationId) && (tool.toolCall === void 0 || !!call && typeof call.id === "string" && typeof call.name === "string" && optStr(call.argumentsJson));
}
function mergeReport(prev, time, idle) {
	if (!prev || time > prev.time || time === prev.time && idle && !prev.idle) return {
		time,
		idle
	};
	return prev;
}
function classifyParentMessage(raw) {
	const row = decode(raw);
	if (!row) return {
		unreadable: true,
		validReport: false
	};
	const isValidReport = validReport(row);
	const stop = stopNotice(row) ? date(row.timestamp, -Infinity) : -Infinity;
	const rid = reportId(row);
	const reportTime = rid !== void 0 ? date(row.timestamp, NaN) : NaN;
	return {
		unreadable: false,
		validReport: isValidReport,
		stopTime: Number.isFinite(stop) ? stop : void 0,
		reportId: rid,
		reportTime: Number.isFinite(reportTime) ? reportTime : void 0,
		reportIdle: row.sender === "system",
		sender: typeof row.sender === "string" && row.sender ? row.sender : void 0
	};
}
var msgCache = /* @__PURE__ */ new WeakMap();
function parsedMessages(m) {
	const hit = msgCache.get(m);
	if (hit && hit.rawKeys.length === m.size) {
		let i = 0, same = true;
		for (const [k, v] of m) {
			if (k !== hit.rawKeys[i] || v !== hit.rawVals[i]) {
				same = false;
				break;
			}
			i++;
		}
		if (same) return hit;
	}
	const rawKeys = [], rawVals = [], parsed = [];
	const reportsBySender = /* @__PURE__ */ new Map();
	let undatedReportsBySender;
	let hasRead = false, readReceipts, unreadable = false, allReportsValid = true, stopTime = -Infinity;
	for (const [k, raw] of m) {
		rawKeys.push(k);
		rawVals.push(raw);
		if (k === "read") {
			hasRead = true;
			readReceipts = receipts(raw);
			continue;
		}
		const row = decode(raw);
		parsed.push([k, row]);
		if (!row) {
			unreadable = true;
			allReportsValid = false;
			continue;
		}
		if (stopNotice(row)) stopTime = Math.max(stopTime, date(row.timestamp, -Infinity));
		if (allReportsValid && !validReport(row)) allReportsValid = false;
		const rid = reportId(row);
		if (rid !== void 0) {
			const idle = row.sender === "system", ts = date(row.timestamp, NaN);
			if (Number.isFinite(ts)) reportsBySender.set(rid, mergeReport(reportsBySender.get(rid), ts, idle));
			else {
				undatedReportsBySender ??= /* @__PURE__ */ new Map();
				const list = undatedReportsBySender.get(rid);
				const item = {
					name: k,
					idle
				};
				if (list) list.push(item);
				else undatedReportsBySender.set(rid, [item]);
			}
		}
	}
	const built = {
		rawKeys,
		rawVals,
		entries: parsed,
		hasRead,
		receipts: readReceipts,
		unreadable,
		allReportsValid,
		stopTime,
		reportsBySender,
		undatedReportsBySender
	};
	msgCache.set(m, built);
	return built;
}
var omittedMessagesRead = (names, raw) => {
	const r = receipts(raw);
	return names.every((n) => r?.[n] === true);
};
var unreadMessageFiles = (files, raw) => {
	const r = receipts(raw);
	return files.filter((f) => f.name !== "read" && r?.[f.name] !== true);
};
function inboxUnreadWake(inbox) {
	const c = parsedMessages(inbox);
	if (!c.hasRead || !c.receipts) return;
	const read = c.receipts;
	let unreadable = false;
	for (const [name, row] of c.entries) {
		if (read[name] === true) continue;
		if (!row) {
			unreadable = true;
			continue;
		}
		if (typeof row.id === "string" && read[row.id] === true) continue;
		if (row.priority === high) return true;
	}
	return unreadable ? void 0 : false;
}
function latest(m, match) {
	let t = -Infinity;
	for (const [, v] of parsedMessages(m).entries) if (v && match(v)) t = Math.max(t, date(v.timestamp, -Infinity));
	return t;
}
function unread(m, missing = false, since, ignored) {
	const ids = /* @__PURE__ */ new Set();
	if (missing) return ids;
	const c = parsedMessages(m), read = c.hasRead ? c.receipts : {};
	if (!read) return ids;
	const skip = (id) => read[id] === true || ignored?.has(id);
	for (const [name, row] of c.entries) {
		if (!row || row.priority !== high || skip(name)) continue;
		const id = typeof row.id === "string" ? row.id : void 0;
		if (id !== void 0 && skip(id) || since !== void 0 && date(row.timestamp, Infinity) < since - skew) continue;
		ids.add(name);
		if (id !== void 0) ids.add(id);
	}
	return ids;
}
function isWakingSystemStep(step) {
	const body = text(step.content);
	return !transcriptStop(body) && (body.includes("priority=" + high) || !body.includes("priority=" + low));
}
function lastPending(transcript, user) {
	let end = transcript.length, compacted = false;
	while (end > 0) {
		const nl = transcript.lastIndexOf("\n", end - 1);
		const line = transcript.slice(nl + 1, end).trim();
		end = nl;
		if (!line) continue;
		const step = decode(line);
		if (!step) return;
		if (step.type === "CHECKPOINT") {
			compacted = true;
			continue;
		}
		if (compacted && typeof step.type === "string" && !NON_TOOL_RESULT_STEP_TYPES.has(step.type)) {
			const st = String(step.status ?? "").trim().toUpperCase();
			if (st === "DONE" || st === "ERROR" || ACTIVE_STEPS.has(st)) return {
				step,
				compacted: true
			};
			return;
		}
		const body = text(step.content);
		if (user && step.type === "USER_INPUT" || step.type === "SYSTEM_MESSAGE" && (body.includes("priority=" + high) || !body.includes("priority=" + low))) return {
			step,
			compacted: false
		};
		return;
	}
}
function capturePendingReplyBaseline(m, transcript, missing = false, includeUser = false) {
	const step = lastPending(transcript, includeUser)?.step.step_index;
	return {
		ignoredMessageIds: unread(m, missing),
		...Number.isSafeInteger(step) && { ignoredTranscriptStep: step }
	};
}
function mergePendingReplyBaseline(a, b) {
	const step = Math.max(a?.ignoredTranscriptStep ?? -Infinity, b?.ignoredTranscriptStep ?? -Infinity);
	return {
		ignoredMessageIds: /* @__PURE__ */ new Set([...a?.ignoredMessageIds ?? [], ...b?.ignoredMessageIds ?? []]),
		...step !== -Infinity && { ignoredTranscriptStep: step }
	};
}
function pendingReply(m, transcript, since, missing = false, base, includeUser = false) {
	if (unread(m, missing, since, base?.ignoredMessageIds).size) return true;
	const hit = lastPending(transcript, includeUser);
	if (!hit || base?.ignoredTranscriptStep !== void 0 && Number.isSafeInteger(hit.step.step_index) && hit.step.step_index <= base.ignoredTranscriptStep) return false;
	return true;
}
var validChild = (id, v) => !!v && (v.conversationId === void 0 || v.conversationId === id);
var terminal = (v) => v.state === "SUBAGENT_STATE_DONE" || v.state === "SUBAGENT_STATE_KILLED";
function aliveChildren(children) {
	const alive = [];
	for (const [id, raw] of children) {
		const v = decode(raw);
		if (isNativeId(id) && validChild(id, v) && !terminal(v)) alive.push(id);
	}
	return alive;
}
function lastReport(m, id, mtimes) {
	const c = parsedMessages(m);
	let best = c.reportsBySender.get(id);
	const undated = c.undatedReportsBySender?.get(id);
	if (undated) for (const { name, idle } of undated) {
		const fb = mtimes?.get(name);
		best = mergeReport(best, Number.isFinite(fb) ? fb : Infinity, idle);
	}
	return best;
}
function lastChildTurnStep(transcript) {
	let end = transcript.length;
	while (end > 0) {
		const nl = transcript.lastIndexOf("\n", end - 1);
		const line = transcript.slice(nl + 1, end).trim();
		end = nl;
		if (!line) continue;
		const step = decode(line);
		if (!step) return;
		if (step.type === "CHECKPOINT") continue;
		if (step.type === "SYSTEM_MESSAGE" && !isWakingSystemStep(step)) continue;
		return step;
	}
}
function endsChildTurn(step) {
	const st = String(step.status ?? "").trim().toUpperCase();
	if (st === "CANCELED" || st === "CANCELLED" || step.type === "ERROR_MESSAGE") return true;
	if (step.type !== "PLANNER_RESPONSE" || isActiveStep(step)) return false;
	if (st === "ERROR") return true;
	if (!Array.isArray(step.tool_calls) || !step.tool_calls.length) return true;
	return step.tool_calls.every((c) => text(fields(c)?.name).trim() === "swarm_wait");
}
function hasOpenPostReportTurn(report, childInbox, transcript, wake) {
	let wokenAt = -Infinity;
	if (Number.isFinite(report.time)) for (const [, r] of parsedMessages(childInbox).entries) {
		if (!r || stopNotice(r) || r.priority !== high) continue;
		const ts = date(r.timestamp, -Infinity);
		if (ts > report.time) wokenAt = Math.max(wokenAt, ts);
	}
	const woken = Number.isFinite(wokenAt);
	if (!woken && report.idle) return false;
	const lastStep = transcript !== void 0 ? lastChildTurnStep(transcript) : void 0;
	if (!lastStep) return woken && wake === true;
	if (!endsChildTurn(lastStep)) return true;
	if (!woken) return false;
	if (wake === true) return true;
	const endedAt = date(lastStep.created_at, NaN);
	if (!Number.isFinite(endedAt)) return false;
	return endedAt < (MS_PREC_RE.test(text(lastStep.created_at)) ? wokenAt : Math.floor(wokenAt / 1e3) * 1e3);
}
function childTranscriptFinalized(parent, child, record, reports, inbox, mtimes, childTranscript, wake) {
	const parsed = decode(record);
	if (!validChild(child, parsed)) return false;
	if (terminal(parsed)) return true;
	const rep = lastReport(reports, child, mtimes);
	if (rep === void 0 || parentSentAfter(inbox, parent, rep.time)) return false;
	return !hasOpenPostReportTurn(rep, inbox, childTranscript, wake);
}
var decodeArg = (v) => {
	if (typeof v !== "string") return v;
	try {
		return JSON.parse(v);
	} catch {
		return v;
	}
};
var resultText = (v) => text(v).replace(/^(?:(?:Created At|Completed At):[^\S\r\n]+[^\r\n]*(?:\r?\n|$))+/, "").trim();
var stopLine = (line) => {
	const v = line.trimStart();
	return v.startsWith(notice$1) || !!STOP_MSG_RE.exec(v)?.[1]?.startsWith(notice$1);
};
function transcriptStop(content) {
	const body = resultText(content), first = body.split(/\r?\n/, 1)[0] ?? "";
	if (first.startsWith("[Message]") || first.startsWith(notice$1)) return stopLine(first);
	for (const m of body.matchAll(SYS_MSG_BLOCK_RE)) if (stopLine(m[1]?.split(/\r?\n/, 1)[0] ?? "")) return true;
	return false;
}
var BG_TOOLS = /* @__PURE__ */ new Set([
	"run_command",
	"shell",
	"bash",
	"schedule",
	"run_workflow"
]);
var BOUNDARY_STEPS = /* @__PURE__ */ new Set([
	"PLANNER_RESPONSE",
	"SYSTEM_MESSAGE",
	"USER_INPUT",
	"ERROR_MESSAGE"
]);
var ACTIVE_STEPS = /* @__PURE__ */ new Set([
	"RUNNING",
	"PENDING",
	"IN_PROGRESS"
]);
var BG_TASK_STARTED_RE = /^Tool is running as a background task with task id: (\S+)\r?$/mu;
var BG_TASK_FINISHED_RE = /^Task id "([^"]+)" finished with result:/u;
var BG_TASK_CANCELLED_RE = /^(?:Created At: .*\r?\nCompleted At: .*\r?\n)*Task "([^"]+)" cancelled\.\s*$/u;
var isActiveStep = (s) => !!s && ACTIVE_STEPS.has(String(s.status ?? "").trim().toUpperCase());
var isDaemonCall = (call) => decodeArg(fields(fields(call)?.args)?.IsDaemon) === true;
var isBackgroundCall = (call) => BG_TOOLS.has(text(fields(call)?.name).trim().toLowerCase());
var stepKey = (row, fallback) => `step:${Number.isSafeInteger(row.step_index) ? row.step_index : fallback}`;
var SYSTEM_ENVELOPE_HEADER_RE = /^(?:(?:The following is a <SYSTEM_MESSAGE>[^\n]*\r?\n\r?\n)?<SYSTEM_MESSAGE>\r?\n)?(\[Message\] [^\r\n]*)/u;
function finishedBackgroundTask(content) {
	const header = SYSTEM_ENVELOPE_HEADER_RE.exec(content)?.[1]?.replace(/\r$/, "");
	if (!header) return;
	const contentAt = header.indexOf(" content=");
	if (contentAt < 0) return;
	const sender = header.slice(0, contentAt).split(/\s+/).find((f) => f.startsWith("sender="))?.slice(7);
	const taskId = BG_TASK_FINISHED_RE.exec(header.slice(contentAt + 9))?.[1];
	return taskId !== void 0 && taskId === sender ? taskId : void 0;
}
function pendingBackgroundTasks(transcript, messages, since, released) {
	const active = /* @__PURE__ */ new Set(), finished = /* @__PURE__ */ new Set();
	for (const [, row] of parsedMessages(messages).entries) if (typeof row?.sender === "string" && row.sender) finished.add(row.sender);
	const rawRows = [];
	for (const line of lines(transcript)) {
		const r = decode(line);
		if (r && typeof r.type === "string") rawRows.push(r);
	}
	const transcriptCallIds = /* @__PURE__ */ new Set();
	for (const r of rawRows) {
		if (r.type !== "PLANNER_RESPONSE" || !Array.isArray(r.tool_calls)) continue;
		for (const item of r.tool_calls) {
			const cid = text(fields(item)?.id).trim();
			if (cid) transcriptCallIds.add(cid);
		}
	}
	let tasks = [];
	let planner, plannerTime = NaN, plannerOrd = 0, idx = 0, checkpoints = 0;
	const isReleasedCall = (t) => !!t?.callId && !!released?.toolIds?.has(t.callId);
	const isReleasedTask = (id, matched) => {
		if (!released?.taskIds?.has(id)) return false;
		const cid = matched?.callId;
		if (!cid) return true;
		if (released.activeToolIds?.has(cid)) return false;
		const owner = released.taskOwners?.get(id);
		if (owner && owner !== cid && transcriptCallIds.has(owner)) return false;
		return true;
	};
	for (const row of rawRows) {
		if (row.type === "CHECKPOINT") {
			if (planner !== void 0) checkpoints++;
			continue;
		}
		if (!BOUNDARY_STEPS.has(row.type)) {
			const pos = idx++, body = text(row.content);
			const hasIndex = planner !== void 0 && Number.isSafeInteger(row.step_index);
			const indexed = planner !== void 0 && Number.isSafeInteger(row.step_index) ? tasks[row.step_index - planner - 1 - checkpoints] : void 0;
			if ((hasIndex ? indexed : tasks[pos])?.name === "manage_task") {
				const cancelled = BG_TASK_CANCELLED_RE.exec(body)?.[1];
				if (cancelled !== void 0) active.delete(cancelled);
				continue;
			}
			if (!isActiveStep(row)) {
				if (Number.isSafeInteger(row.step_index)) active.delete(`step:${row.step_index}`);
				continue;
			}
			const time = date(row.created_at, NaN), effectiveTime = Number.isFinite(time) ? time : plannerTime;
			if (Number.isFinite(effectiveTime) ? effectiveTime < since - skew : since > 0) continue;
			const id = BG_TASK_STARTED_RE.exec(body)?.[1];
			const desc = TASK_DESC_RE.exec(body)?.[1]?.trim();
			const named = desc ? tasks.find((t) => t.command && (t.command.startsWith(desc) || desc.startsWith(t.command))) : void 0;
			const fb = tasks.filter((t) => t.background);
			if (id !== void 0) {
				const match = hasIndex ? indexed : named ?? (tasks[pos]?.background ? tasks[pos] : void 0);
				const daemon = hasIndex ? !!indexed?.daemon : match ? match.daemon : fb.length > 0 && fb.every((t) => t.daemon);
				const skip = (hasIndex ? isReleasedCall(indexed) : match ? isReleasedCall(match) : fb.length > 0 && fb.every(isReleasedCall)) || isReleasedTask(id, match);
				if (!daemon && !skip) active.add(id);
				continue;
			}
			const match = hasIndex ? indexed : named ?? (tasks[pos]?.background ? tasks[pos] : void 0) ?? (fb.length === 1 && !tasks[pos] ? fb[0] : void 0);
			if (match ? match.background && !match.daemon && !isReleasedCall(match) : row.type === "RUN_COMMAND") active.add(stepKey(row, `${planner ?? `p${plannerOrd}`}:${pos}`));
			continue;
		}
		planner = void 0;
		plannerTime = NaN;
		tasks = [];
		idx = 0;
		checkpoints = 0;
		if (row.type === "PLANNER_RESPONSE") {
			plannerOrd++;
			if (Number.isSafeInteger(row.step_index)) planner = row.step_index;
			plannerTime = date(row.created_at, NaN);
			if (Array.isArray(row.tool_calls)) tasks = row.tool_calls.map((item) => {
				const call = fields(item), args = fields(call?.args);
				return {
					name: text(call?.name).trim().toLowerCase(),
					callId: text(call?.id).trim(),
					command: text(decodeArg(args?.CommandLine ?? args?.command ?? args?.cmd)).trim(),
					daemon: isDaemonCall(call),
					background: isBackgroundCall(call)
				};
			});
		} else if (row.type === "SYSTEM_MESSAGE") {
			const body = text(row.content);
			if (transcriptStop(body)) active.clear();
			const done = finishedBackgroundTask(body);
			if (done !== void 0) active.delete(done);
		}
	}
	return [...active].filter((id) => !finished.has(id));
}
var isCoordinator = (name, v) => name === "coordinator" || v.role === "coordinator";
var memberId = (v) => typeof v?.conversation_id === "string" && isNativeId(v.conversation_id) ? v.conversation_id : void 0;
var killed = (m) => m.killed === true || m.phase === "KILLED" || m.desired_state === "KILLED";
var dead = (m) => killed(m) || m.phase === "STOPPED" || m.desired_state === "STOPPED";
var parked = (m) => !dead(m) && (m.wake_mode === "mentions" || m.wake_mode === "anything");
var working = (name, v) => !isCoordinator(name, v) && !dead(v) && !parked(v);
var latestStopNotice = (m) => parsedMessages(m).stopTime;
var ancestorSentAfter = (inbox, ancestors, rep) => rep === void 0 || latest(inbox, (r) => typeof r.sender === "string" && ancestors.has(r.sender) && r.priority !== low) > rep;
var parentSentAfter = (inbox, parent, rep) => rep === void 0 || latest(inbox, (r) => r.sender === parent && r.priority !== low) > rep;
function hasChildOpenWork(parent, child, reports, inbox, mtimes, transcript, wake) {
	const rep = lastReport(reports, child, mtimes);
	return parentSentAfter(inbox, parent, rep?.time) || rep !== void 0 && hasOpenPostReportTurn(rep, inbox, transcript, wake);
}
var wakeOf = (id, box, map) => map ? id ? map.get(id) : void 0 : box ? inboxUnreadWake(box) : void 0;
function stopped$1(time, inbox, step, wake, priorProc = false, now = Date.now(), noTranscript = false) {
	if (time === void 0 || !Number.isFinite(time) || !inbox || wake !== false) return false;
	if (priorProc && (!Number.isFinite(now) || now - time < 12e4)) return false;
	const sec = Math.floor(time / 1e3) * 1e3;
	for (const [, r] of parsedMessages(inbox).entries) if (!r || !stopNotice(r) && r.priority !== low && date(r.timestamp, Infinity) >= (priorProc && MS_PREC_RE.test(text(r.timestamp)) ? time : sec)) return false;
	if (step !== void 0 && Number.isFinite(step)) return priorProc ? step <= sec : step < sec;
	return priorProc && noTranscript;
}
var isStoppedByNotice = (time, inbox, step, wake, priorProc = false, now, noTranscript = false) => stopped$1(time, inbox, step, wake, priorProc, now, noTranscript);
var lastRosterRaw;
var lastRoster;
function parsedRoster(raw) {
	if (raw === void 0) return;
	if (raw === lastRosterRaw) return lastRoster;
	const rows = fields(decode(raw)?.members);
	lastRosterRaw = raw;
	lastRoster = rows ? Object.entries(rows) : void 0;
	return lastRoster;
}
var rosterEntries = (raw) => parsedRoster(raw) ?? [];
function members(raw, match) {
	const ids = /* @__PURE__ */ new Set();
	for (const [name, v] of rosterEntries(raw)) {
		const r = fields(v), id = memberId(r);
		if (id && r && name !== "coordinator" && r.role !== "coordinator" && match(r)) ids.add(id);
	}
	return ids;
}
var deadMembers = (raw) => members(raw, dead);
var parkedMembers = (raw) => members(raw, parked);
var restingMembers = (raw) => members(raw, (r) => dead(r) || parked(r));
var workingSwarmMembers = (raw) => members(raw, (r) => !dead(r) && r.wake_mode === "working" && (r.phase === void 0 || r.phase === "RUNNING") && (r.desired_state === void 0 || r.desired_state === "RUNNING"));
function liveSwarmMembers(raw) {
	return [...members(raw, (r) => !dead(r))];
}
var childRosterIds = (raw) => members(raw, () => true);
function hasLiveSwarmRoster(raw) {
	if (raw === void 0) return false;
	const rows = parsedRoster(raw);
	return !rows || rows.some(([name, entry]) => {
		const m = fields(entry);
		return !m || !isCoordinator(name, m) && !dead(m);
	});
}
function prioritizeProbeChildren(ids, tracked, swarm, cap = 64, offset = 0, priority) {
	const rotate = (list) => {
		if (list.length <= 1 || !offset) return list;
		const shift = (offset % list.length + list.length) % list.length;
		return shift ? [...list.slice(shift), ...list.slice(0, shift)] : list;
	};
	const g = [
		[],
		[],
		[],
		[]
	];
	for (const id of new Set(ids)) g[priority?.has(id) ? 0 : tracked.has(id) ? 1 : swarm.has(id) ? 2 : 3].push(id);
	const all = g.flatMap(rotate);
	return {
		selected: all.slice(0, cap),
		truncated: all.length > cap
	};
}
function idleInboxIds(input) {
	const owned = /* @__PURE__ */ new Set(), active = [], waiting = [];
	for (const [name, v] of rosterEntries(input.members)) {
		const r = fields(v), id = memberId(r);
		if (!id || !r) continue;
		owned.add(id);
		if (working(name, r)) active.push(id);
		else if (!isCoordinator(name, r) && parked(r)) waiting.push(id);
	}
	const ids = aliveChildren(input.children).filter((id) => !owned.has(id));
	const swarm = Number.isFinite(latestStopNotice(input.messages)) ? [...active, ...waiting] : active.length ? [] : waiting;
	return [...ids, ...swarm.slice(0, 32)];
}
function evaluateDescendantChild(input) {
	const rec = decode(input.record);
	if (!validChild(input.childId, rec)) return "unknown";
	if (terminal(rec)) return "finished";
	if (!input.inbox) return "unknown";
	const pmc = parsedMessages(input.parentMessages), ic = parsedMessages(input.inbox);
	if (stopped$1(Math.max(input.inheritedStop ?? -Infinity, pmc.stopTime), input.inbox, input.step, input.wake, false, input.now) || stopped$1(input.processStartedAt, input.inbox, input.step, input.wake, true, input.now, input.noTranscript ?? false)) return "stopped";
	if (!input.parentMessagesComplete || pmc.unreadable || pmc.hasRead && !pmc.receipts || ic.unreadable) return "unknown";
	const ancestors = new Set(input.ancestorIds?.length ? input.ancestorIds : [input.parentId]);
	const rep = lastReport(input.parentMessages, input.childId, input.parentMtimes);
	if (ancestorSentAfter(input.inbox, ancestors, rep?.time) || rep !== void 0 && hasOpenPostReportTurn(rep, input.inbox, input.transcript, input.wake)) return "live";
	return "reported";
}
function liveWorkAtIdle(files, baseline = files.pendingReplyBaseline, since = files.pendingReplySince) {
	const { messages, transcript, inboxes, children } = files;
	if (pendingReply(messages, transcript, since, files.receiptsUnavailable || files.messagesOverLimit, baseline)) return "live";
	const mc = parsedMessages(messages), stop = mc.stopTime;
	if (pendingBackgroundTasks(transcript, messages, Number.isFinite(stop) ? stop : 0, files.releasedCommands).length) return "live";
	const last = lastLine(transcript);
	let unknown = files.messagesComplete === false || !!last && !decode(last) || mc.unreadable || mc.hasRead && !mc.receipts;
	const swarm = /* @__PURE__ */ new Set();
	if (files.members !== void 0) {
		const roster = parsedRoster(files.members);
		if (!roster) unknown = true;
		for (const [name, raw] of roster ?? []) {
			const m = fields(raw);
			if (!m) {
				unknown = true;
				continue;
			}
			const id = memberId(m);
			if (id) swarm.add(id);
			if (isCoordinator(name, m) || dead(m)) continue;
			if (parked(m)) {
				if (!id) {
					unknown = true;
					continue;
				}
				const box = inboxes.get(id), workerTr = files.childTranscripts?.get(id);
				if (!box || workerTr === void 0) {
					unknown = true;
					continue;
				}
				const bc = parsedMessages(box);
				if (files.childMessagesIncomplete?.has(id) || bc.unreadable || bc.hasRead && !bc.receipts) unknown = true;
				const wLast = lastLine(workerTr);
				if (!!wLast && !decode(wLast)) unknown = true;
				const wake = wakeOf(id, box, files.childUnreadWake);
				if (wake === true || !bc.hasRead && bc.entries.some(([, r]) => r?.priority === high)) return "live";
				const step = files.childSteps?.get(id), noTr = files.childNoTranscript?.has(id) ?? false;
				if (stopped$1(stop, box, step, wake, false, files.now) || stopped$1(files.processStartedAt, box, step, wake, true, files.now, noTr)) continue;
				const workerStop = Math.max(stop, bc.stopTime);
				if (pendingBackgroundTasks(workerTr, box, Number.isFinite(workerStop) ? workerStop : 0).length || files.childDescendantsLive?.has(id)) return "live";
				if (files.childDescendantsUnknown?.has(id)) unknown = true;
				continue;
			}
			if (Number.isFinite(stop)) {
				const box = id ? inboxes.get(id) : EMPTY_MESSAGES;
				if (!box) {
					unknown = true;
					continue;
				}
				if (parsedMessages(box).unreadable) unknown = true;
				if (stopped$1(stop, box, id ? files.childSteps?.get(id) : void 0, wakeOf(id, box, files.childUnreadWake), false, files.now)) continue;
			}
			return "live";
		}
	}
	const alive = [];
	for (const [id, raw] of children) {
		const v = decode(raw);
		if (!v) {
			unknown = true;
			continue;
		}
		if (isNativeId(id) && validChild(id, v) && !terminal(v)) alive.push(id);
	}
	for (const id of alive) {
		if (swarm.has(id)) continue;
		const box = inboxes.get(id);
		if (!box) {
			unknown = true;
			continue;
		}
		if (parsedMessages(box).unreadable) unknown = true;
		const step = files.childSteps?.get(id), wake = wakeOf(id, box, files.childUnreadWake), noTr = files.childNoTranscript?.has(id) ?? false;
		if (stopped$1(stop, box, step, wake, false, files.now) || stopped$1(files.processStartedAt, box, step, wake, true, files.now, noTr)) continue;
		const rep = lastReport(messages, id, files.messageMtimes);
		if (parentSentAfter(box, files.parentId, rep?.time) || rep !== void 0 && hasOpenPostReportTurn(rep, box, files.childTranscripts?.get(id), wake) || files.childDescendantsLive?.has(id)) return "live";
		if (files.childDescendantsUnknown?.has(id)) unknown = true;
	}
	return unknown ? "unknown" : "idle";
}
function childLaunches(parent, messages) {
	const out = [];
	for (const [, r] of parsedMessages(messages).entries) {
		if (r?.sender !== parent) continue;
		const tool = fields(fields(r.sourceMetadata)?.tool), call = fields(tool?.toolCall), name = typeof call?.name === "string" ? call.name : void 0;
		if ((tool?.conversationId === void 0 || tool.conversationId === parent) && typeof call?.id === "string" && (name === "swarm" || isSubagentTool(name))) out.push({
			id: call.id,
			prompt: text(r.content).trim(),
			swarm: name === "swarm"
		});
	}
	return out;
}
function swarmWorkerProgress(transcript, processStartedAt) {
	const rawLines = lines(transcript), steps = [];
	let decodedTail, maxAnyMs = -Infinity;
	for (let i = 0; i < rawLines.length; i++) {
		const row = decode(rawLines[i]);
		if (i === rawLines.length - 1) decodedTail = row;
		if (!row) continue;
		const ms = date(row.created_at, -Infinity);
		if (ms > maxAnyMs) maxAnyMs = ms;
		if (typeof row.type === "string") steps.push(row);
	}
	const lastStepCanceled = decodedTail?.type === "PLANNER_RESPONSE" && decodedTail.status === "CANCELED";
	const tailMs = date(decodedTail?.created_at, NaN), lastStepTime = Number.isFinite(tailMs) ? tailMs : void 0;
	const maxStepMs = lastStepTime !== void 0 ? maxAnyMs : -Infinity;
	const since = processStartedAt !== void 0 && Number.isFinite(processStartedAt) ? Math.floor(processStartedAt / 1e3) * 1e3 : void 0;
	const live = /* @__PURE__ */ new Set(), untimed = /* @__PURE__ */ new Set();
	let calls = [], outcomes = [], planner, plannerMs = NaN, plannerOrd = 0, resultIdx = 0;
	for (const s of steps) {
		if (s.type === "CHECKPOINT") continue;
		if (BOUNDARY_STEPS.has(s.type)) {
			planner = s.type === "PLANNER_RESPONSE" ? s : void 0;
			plannerMs = planner ? date(planner.created_at, NaN) : NaN;
			if (planner) plannerOrd++;
			calls = planner && Array.isArray(planner.tool_calls) ? planner.tool_calls : [];
			outcomes = [];
			resultIdx = 0;
			if (s.type === "SYSTEM_MESSAGE") {
				const body = text(s.content);
				if (transcriptStop(body)) {
					live.clear();
					untimed.clear();
				} else {
					const done = finishedBackgroundTask(body);
					if (done !== void 0) {
						live.delete(done);
						untimed.delete(done);
					}
				}
			}
			continue;
		}
		outcomes.push(s);
		const pos = resultIdx++, call = calls[pos], callName = text(fields(call)?.name).trim().toLowerCase(), body = text(s.content);
		if (callName === "manage_task") {
			const cancelled = BG_TASK_CANCELLED_RE.exec(body)?.[1];
			if (cancelled !== void 0) {
				live.delete(cancelled);
				untimed.delete(cancelled);
			}
			continue;
		}
		if (!isActiveStep(s)) {
			if (Number.isSafeInteger(s.step_index)) {
				const key = `step:${s.step_index}`;
				live.delete(key);
				untimed.delete(key);
			}
			continue;
		}
		if (isDaemonCall(call)) continue;
		const taskId = BG_TASK_STARTED_RE.exec(body)?.[1];
		if (taskId === void 0 && (call ? !isBackgroundCall(call) : s.type !== "RUN_COMMAND")) continue;
		const key = taskId ?? stepKey(s, `p${plannerOrd}:${pos}`);
		const ms = date(s.created_at, NaN), effectiveMs = Number.isFinite(ms) ? ms : plannerMs;
		if (!Number.isFinite(effectiveMs)) untimed.add(key);
		else if (since === void 0 || effectiveMs >= since) live.add(key);
	}
	const final = steps.at(-1)?.step_index;
	const hasOpenToolCall = !!planner && (since === void 0 ? true : Number.isFinite(plannerMs) && plannerMs >= since) && calls.some((call, i) => {
		const name = fields(call)?.name, res = outcomes[i];
		return typeof name === "string" && name !== "swarm_wait" && (!res || isActiveStep(res) && !isDaemonCall(call));
	});
	return {
		lastStepIndex: typeof final === "number" ? final : -1,
		hasOpenToolCall,
		hasRunningCommand: live.size > 0,
		hasUntimedRunningCommand: untimed.size > 0,
		lastStepCanceled,
		lastStepTime,
		maxStepMs
	};
}
var statusOrder = [
	"finished",
	"resting",
	"launched",
	"running"
];
function reconcileChildren(parent, tracked, reports, records, inboxes, roster, options) {
	const ids = childRosterIds(roster), resting = restingMembers(roster), deadSet = members(roster, killed), alive = new Set(aliveChildren(records));
	const reportsValid = !!reports && parsedMessages(reports).allReportsValid;
	const stop = reports ? latestStopNotice(reports) : -Infinity;
	const trackedIds = new Set([...tracked.values()].flatMap((c) => c.sessions)), next = /* @__PURE__ */ new Map();
	const save = (call, status, id) => {
		const prev = next.get(call);
		next.set(call, {
			status: statusOrder[Math.max(statusOrder.indexOf(status), prev ? statusOrder.indexOf(prev.status) : 0)],
			sessions: prev?.sessions.includes(id) ? prev.sessions : [...prev?.sessions ?? [], id]
		});
	};
	for (const id of /* @__PURE__ */ new Set([
		...ids,
		...records.keys(),
		...inboxes.keys()
	])) {
		const member = ids.has(id), rec = decode(records.get(id)), box = inboxes.get(id);
		const launches = box ? childLaunches(parent, box) : [], calls = new Set(launches.map((v) => v.id));
		const step = options?.childSteps?.get(id), wake = wakeOf(id, box, options?.childUnreadWake), noTr = options?.childNoTranscript?.has(id) ?? false;
		const rep = reportsValid ? lastReport(reports, id, options?.messageMtimes) : void 0;
		const openAfterReport = rep !== void 0 && !!box && hasOpenPostReportTurn(rep, box, options?.childTranscripts?.get(id), wake);
		let status;
		if (deadSet.has(id) || validChild(id, rec) && terminal(rec)) status = "finished";
		else if (resting.has(id) || stopped$1(stop, box, step, wake, false, options?.now) || !member && stopped$1(options?.processStartedAt, box, step, wake, true, options?.now, noTr)) status = "resting";
		else if (!member && alive.has(id) && (options?.reportsFailed || options?.failedChildren?.has(id) || options?.budgetExceeded && !box)) status = void 0;
		else if (member || box && reportsValid && alive.has(id) && (parentSentAfter(box, parent, rep?.time) || openAfterReport || options?.childDescendantsLive?.has(id))) status = "running";
		else if (!member && alive.has(id) && options?.childDescendantsUnknown?.has(id)) status = void 0;
		else status = "resting";
		let matched = false;
		for (const [call, child] of tracked) if (child.status !== "finished" && (calls.has(call) || call === "swarm:" + id || child.sessions.includes(id))) {
			save(call, status ?? child.status, id);
			matched = true;
		}
		if (!matched && status === "running" && !trackedIds.has(id)) {
			if (member) save("swarm:" + id, "running", id);
			else if (!options?.reportsFailed) {
				for (const l of launches) if (!l.swarm && tracked.get(l.id)?.status !== "finished") save(l.id, "running", id);
			}
		}
	}
	for (const [call, child] of tracked) {
		if (next.has(call) || child.status === "finished") continue;
		const isSwarm = call.startsWith("swarm:") || child.sessions.some((id) => ids.has(id));
		if (options?.reportsFailed && !isSwarm || options?.budgetExceeded || child.sessions.some((id) => options?.failedChildren?.has(id))) next.set(call, child);
	}
	return next;
}
// src/child-transcript.ts
var str$2 = (v) => typeof v === "string" ? v.trim() : "";
var limit$1 = (s, max = 4e3) => s.length <= max ? s : cut(s, max - 1) + "…";
var FAILED_STATUS_RE = /^(ERROR|FAILED|CANCELLED|CANCELED)$/;
var DELIVERED_RE = /<SYSTEM_MESSAGE>[^\S\n]*\n\s*\[Message\]/;
var SYSTEM_TASK_SENDER_RE = /^[^/\s]+\/task-\S+$/;
var failed$1 = (s) => FAILED_STATUS_RE.test(str$2(s).toUpperCase());
var BOUNDARY = /* @__PURE__ */ new Set([
	"PLANNER_RESPONSE",
	"SYSTEM_MESSAGE",
	"USER_INPUT",
	"ERROR_MESSAGE"
]);
var ACTIVE = /* @__PURE__ */ new Set([
	"RUNNING",
	"PENDING",
	"IN_PROGRESS"
]);
var SHELL = /* @__PURE__ */ new Set([
	"run_command",
	"shell",
	"bash"
]);
var TRUNCATION_MARKER = /<truncated \d+ bytes>/;
var CUT_EDIT_KEYS = [
	"Target",
	"TargetContent",
	"Replacement",
	"ReplacementContent",
	"Content",
	"CodeContent",
	"Edits",
	"ReplacementChunks",
	"old_str",
	"new_str",
	"oldText",
	"newText"
];
function delivered(text) {
	const start = text.startsWith("[Message]") ? 0 : text.search(DELIVERED_RE);
	if (start < 0) return;
	const end = text.indexOf("</SYSTEM_MESSAGE>", start), body = text.slice(start, end < 0 ? void 0 : end), i = body.indexOf(" content=");
	if (i < 0) return;
	const header = body.slice(0, i);
	return {
		sender: /(?:^|\s)sender=(\S+)/.exec(header)?.[1],
		text: body.slice(i + 9).trim()
	};
}
var isSystemNoticeSender = (sender) => sender === "system" || !!sender && SYSTEM_TASK_SENDER_RE.test(sender);
function latestPlannerModel(transcript) {
	if (!transcript) return;
	let end = transcript.length;
	while (end > 0) {
		const nl = transcript.lastIndexOf("\n", end - 1);
		const line = transcript.slice(nl + 1, end).trim();
		if (line) {
			const step = decode(line), model = step?.type === "PLANNER_RESPONSE" ? str$2(step.model) : "";
			if (model) return model;
		}
		if (nl < 0) break;
		end = nl;
	}
}
function decodeInputArgs(args) {
	const raw = fields(args);
	return raw ? Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, decodeArg(v)])) : args ?? {};
}
function hasTruncationMarker(value, depth = 0) {
	if (depth > 4) return false;
	if (typeof value === "string") return TRUNCATION_MARKER.test(value);
	if (Array.isArray(value)) return value.some((v) => hasTruncationMarker(v, depth + 1));
	const obj = fields(value);
	if (!obj) return false;
	return Object.values(obj).some((v) => hasTruncationMarker(v, depth + 1));
}
function isCutEditArgs(name, args, rowTruncatedFields) {
	if (!isDiffToolName(name)) return false;
	const raw = fields(args);
	const rowCut = Array.isArray(rowTruncatedFields) && rowTruncatedFields.some((f) => f === "tool_calls" || f === "args");
	if (!raw) return rowCut;
	for (const k of CUT_EDIT_KEYS) if (raw[k] !== void 0 && hasTruncationMarker(raw[k])) return true;
	const decoded = decodeInputArgs(raw);
	const obj = fields(decoded);
	if (obj && (typeof obj.Edits === "string" || typeof obj.ReplacementChunks === "string")) return true;
	return rowCut && extractToolDiffs(name, decoded) === void 0;
}
function cutEditStepIndices(transcript) {
	const indices = /* @__PURE__ */ new Set();
	if (!transcript) return indices;
	for (const line of lines(transcript)) {
		const row = decode(line);
		if (!row || row.type !== "PLANNER_RESPONSE" || !Number.isSafeInteger(row.step_index) || row.step_index < 0 || !Array.isArray(row.tool_calls)) continue;
		for (const raw of row.tool_calls) {
			const call = fields(raw);
			if (call && typeof call.name === "string" && isCutEditArgs(call.name, call.args, row.truncated_fields)) {
				indices.add(row.step_index);
				break;
			}
		}
	}
	return indices;
}
function parseFullTranscriptSteps(raw, wanted) {
	const found = /* @__PURE__ */ new Map();
	if (!raw || !wanted.size) return found;
	let pos = 0;
	while (pos < raw.length && found.size < wanted.size) {
		const nl = raw.indexOf("\n", pos);
		const line = (nl < 0 ? raw.slice(pos) : raw.slice(pos, nl)).trim();
		pos = nl < 0 ? raw.length : nl + 1;
		if (!line || !line.includes("PLANNER_RESPONSE")) continue;
		const row = decode(line);
		if (!row || row.type !== "PLANNER_RESPONSE") continue;
		const idx = row.step_index;
		if (Number.isSafeInteger(idx) && wanted.has(idx) && !found.has(idx)) found.set(idx, row);
	}
	return found;
}
function toolStep(name, args, res, id, finalize, cutEdit = false) {
	const input = decodeInputArgs(args);
	const prog = str$2(res?.status).toUpperCase();
	const status = !res || ACTIVE.has(prog) ? finalize ? "cancelled" : "in_progress" : failed$1(prog) ? "failed" : "completed";
	const err = str$2(res?.error), out = resultText(res?.content);
	const output = status === "failed" || status === "cancelled" ? err || out : out || err;
	const swarm = swarmTool(name), disp = swarm && swarmToolTitle(swarm, input), toolKind = disp?.kind ?? toolKindForName(name);
	const summary = extractToolSummary(input), web = isWebSearchTool(name) && clean(fields(input)?.query), paths = extractToolPaths(input);
	const diffs = cutEdit ? void 0 : extractToolDiffs(name, input);
	return {
		kind: "tool",
		id,
		name: disp ? limit$1(disp.title, 160) : formatMcpToolName(name, void 0, input) ?? (summary ? limit$1(summary, 160) : web ? limit$1(formatWebSearchTitle(web), 160) : (SHELL.has(name.trim().toLowerCase()) ? extractCommandTitle(input) : extractSearchTitle(name, input)) ?? humanizeToolName(name)),
		status,
		...toolKind && { toolKind },
		...isSubagentTool(name) || isSwarmTool(name) ? { subagent: true } : {},
		...paths.length && { paths },
		...diffs?.length && { diffs },
		input: limit$1(JSON.stringify(input), 1e3),
		...output && { result: limit$1(output) }
	};
}
var SWARM_WAKE_RE = /^\[swarm\] new board message #\d+\b/;
var SWARM_ASSIGN_RE = /^You have just started\. Your assignment\b/;
var CUT_PROBE_LENGTH = 64;
var CUT_EDGE_SLACK = 4;
function echoesPrompt(steps, requested) {
	const echoes = /* @__PURE__ */ new Set(), first = steps[0];
	if (first?.step_index !== 0) return echoes;
	const norm = (v) => v.replace(/\r\n/g, "\n").trim(), expected = norm(requested);
	if (!expected) {
		if (first.type === "SYSTEM_MESSAGE") echoes.add(0);
		return echoes;
	}
	const parts = expected.split(/\n\n+/).map((p) => p.trim()).filter(Boolean);
	const truncatedExact = (row, body) => {
		if (!Array.isArray(row.truncated_fields) || !row.truncated_fields.includes("content")) return false;
		const m = TRUNCATION_MARKER.exec(body);
		if (!m) return false;
		const pre = body.slice(0, m.index).trimEnd(), post = body.slice(m.index + m[0].length).trimStart();
		const head = pre.slice(0, -4), tail = post.slice(CUT_EDGE_SLACK);
		const headProbe = head.slice(-64), tailProbe = tail.slice(0, CUT_PROBE_LENGTH);
		if (headProbe.length === CUT_PROBE_LENGTH && tailProbe.length === CUT_PROBE_LENGTH) {
			const at = expected.indexOf(headProbe);
			return at >= 0 && expected.indexOf(tailProbe, at + headProbe.length) >= 0;
		}
		if (pre.length > 0 && post.length > 0 && pre.length + post.length <= expected.length && expected.startsWith(pre) && expected.endsWith(post)) return true;
		return head.length > 0 && tail.length > 0 && head.length + tail.length <= expected.length && expected.startsWith(head) && expected.endsWith(tail);
	};
	const stepBody = (row) => row.type === "SYSTEM_MESSAGE" ? norm(delivered(str$2(row.content))?.text ?? "") : norm(str$2(row.content));
	const matchesExact = (row, body) => body === expected || truncatedExact(row, body);
	const matchesSwarmAssignment = (row, body) => {
		if (!SWARM_ASSIGN_RE.test(body)) return false;
		if (matchesExact(row, body)) return true;
		const bodyAt = body.indexOf("\n\n");
		const assignBody = bodyAt >= 0 ? body.slice(bodyAt + 2).trim() : body;
		return parts.every((part) => assignBody.includes(part)) || truncatedExact(row, assignBody);
	};
	let end = -1, sawWake = false;
	for (let i = 0; i < steps.length; i++) {
		const row = steps[i];
		if (row.type === "CHECKPOINT") continue;
		if (row.type !== "SYSTEM_MESSAGE" && row.type !== "USER_INPUT") break;
		const body = stepBody(row);
		if (!body) {
			if (row.type === "SYSTEM_MESSAGE") continue;
			break;
		}
		if (sawWake) {
			if (matchesSwarmAssignment(row, body)) {
				end = i;
				break;
			}
			if (row.type === "SYSTEM_MESSAGE" && SWARM_WAKE_RE.test(body)) continue;
			break;
		}
		if (matchesExact(row, body) || matchesSwarmAssignment(row, body)) {
			end = i;
			break;
		}
		if (row.type === "SYSTEM_MESSAGE" && SWARM_WAKE_RE.test(body)) {
			sawWake = true;
			continue;
		}
		break;
	}
	if (end >= 0) {
		for (let i = 0; i <= end; i++) echoes.add(steps[i].step_index);
		const next = steps[end + 1];
		if (steps[end].type === "SYSTEM_MESSAGE" && next?.type === "USER_INPUT") {
			const nb = stepBody(next);
			if (nb && (matchesExact(next, nb) || matchesSwarmAssignment(next, nb))) echoes.add(next.step_index);
		}
	}
	return echoes;
}
function matchFullCallArgs(call, pos, fullCalls) {
	if (!fullCalls) return;
	const atPos = fields(fullCalls[pos]);
	if (atPos && atPos.name === call.name && (call.id === void 0 || atPos.id === void 0 || atPos.id === call.id)) return atPos.args;
	if (typeof call.id === "string" && call.id) {
		const byId = fullCalls.map(fields).find((c) => c !== void 0 && c.id === call.id && c.name === call.name);
		if (byId) return byId.args;
	}
}
function transcriptSteps(transcript, childId, launchPrompt, finalize = false, truncated = false, fullSteps) {
	const byIdx = /* @__PURE__ */ new Map();
	for (const line of lines(transcript)) {
		const row = decode(line), idx = row?.step_index;
		if (row && Number.isSafeInteger(idx) && idx >= 0 && typeof row.type === "string" && !byIdx.has(idx)) byIdx.set(idx, row);
	}
	const rows = [...byIdx.values()].sort((a, b) => a.step_index - b.step_index), echoes = echoesPrompt(rows, launchPrompt), steps = [];
	let headCutOff = truncated;
	for (let i = 0; i < rows.length; i++) {
		const row = rows[i];
		const { type, content, thinking, error, tool_calls, step_index, status } = row;
		if (echoes.has(step_index)) continue;
		if (type === "CHECKPOINT") {
			if (!headCutOff) steps.push({
				kind: "notice",
				severity: "info",
				title: copy.activity.compaction
			});
			continue;
		}
		if (headCutOff && !BOUNDARY.has(type)) continue;
		headCutOff = false;
		if (type === "USER_INPUT") {
			const p = str$2(content);
			if (p) steps.push({
				kind: "asked",
				text: limit$1(p)
			});
		} else if (type === "SYSTEM_MESSAGE") {
			const msg = delivered(str$2(content));
			if (msg?.text) {
				if (isSystemNoticeSender(msg.sender)) steps.push({
					kind: "notice",
					severity: "info",
					title: copy.activity.systemMessage,
					description: limit$1(msg.text)
				});
				else steps.push({
					kind: "asked",
					text: limit$1(msg.text)
				});
			}
		} else if (type === "PLANNER_RESPONSE") {
			const thought = str$2(thinking), out = str$2(content), fail = str$2(error);
			if (thought) steps.push({
				kind: "thought",
				text: limit$1(thought)
			});
			if (out && out !== fail) steps.push({
				kind: "text",
				text: limit$1(out)
			});
			if (fail) steps.push({
				kind: "notice",
				severity: "error",
				title: limit$1(fail)
			});
			const fullRow = fullSteps?.get(step_index);
			const fullCalls = Array.isArray(fullRow?.tool_calls) ? fullRow.tool_calls : void 0;
			const deferredCheckpoints = [];
			if (Array.isArray(tool_calls)) for (const [pos, raw] of tool_calls.entries()) {
				const call = fields(raw);
				if (!call || typeof call.name !== "string" || !call.name.trim()) continue;
				while (rows[i + 1]?.type === "CHECKPOINT") {
					i++;
					deferredCheckpoints.push(rows[i].step_index);
				}
				const next = rows[i + 1], outcome = next && !BOUNDARY.has(next.type) ? rows[++i] : void 0;
				let args = call.args;
				let cutEdit = isCutEditArgs(call.name, args, row.truncated_fields);
				if (cutEdit) {
					const recovered = matchFullCallArgs(call, pos, fullCalls);
					if (recovered !== void 0) {
						args = recovered;
						cutEdit = isCutEditArgs(call.name, args);
					}
				}
				steps.push(toolStep(call.name, args, outcome, `child:${childId}:${step_index}:${pos}`, finalize, cutEdit));
			}
			for (const cpIdx of deferredCheckpoints) if (!echoes.has(cpIdx)) steps.push({
				kind: "notice",
				severity: "info",
				title: copy.activity.compaction
			});
		} else if (type === "ERROR_MESSAGE" || failed$1(status)) {
			const fail = str$2(error) || resultText(content);
			if (fail) steps.push({
				kind: "notice",
				severity: "error",
				title: limit$1(fail)
			});
		}
	}
	return steps;
}
// src/state.ts
var MAX_MESSAGES = 8192;
var MAX_INBOX_DIR = 16384;
var PROBE_BYTE_BUDGET = 8388608;
var MAX_FILE = 1048576;
var MAX_BYTES = 134217728;
var encoder$3 = new TextEncoder();
var SLOT_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
var EPHEMERAL_PATH = /^sessions\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
var MAX_PENDING_EPHEMERAL = 64;
function parsePendingEphemeral(raw) {
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw);
		if (!Array.isArray(parsed)) return [];
		const seen = /* @__PURE__ */ new Set();
		for (const item of parsed) if (typeof item === "string" && EPHEMERAL_PATH.test(item)) {
			seen.add(item);
			if (seen.size >= MAX_PENDING_EPHEMERAL) break;
		}
		return [...seen];
	} catch {
		return [];
	}
}
var FM_RE = /^FM \d{1,18} \d{1,18}(?:\.\d{1,9})? [A-Za-z0-9._-]+\.json$/;
var NATIVE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;
var UUID_V4_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
var SLOT_LINE_RE = /^slot (.+)$/;
var ROOT_OK_RE = /\/buzz-antigravity\/(?:antigravity-acp|sessions\/[a-f0-9-]{36})$/;
var ROOT_BAD_RE = /(?:^|\/)\.\.?(?:\/|$)|[\r\0]/;
var T_MARKER_RE = /^T(?: \d{1,18})?$/;
var CURSOR_RE = /^P ((?!\.)[A-Za-z0-9._-]{1,255}\.json)$/;
var SHORT_ROW_RE = /^(FS|FM) (\d{1,18}) (\d{1,18}(?:\.\d{1,9})?) ([A-Za-z0-9._-]+)\.json$/;
var FULL_ROW_RE = /^F (\d{1,18}) (?:(\d{1,18}(?:\.\d{1,9})?) )?(.+)$/;
var SUB_ROW_RE = /^(messages|subagents)\/([A-Za-z0-9._-]+)\.json$/;
var CRASH_LOG_TIMEOUT_MS = 2e3;
var isNativeId = (id) => NATIVE_ID_RE.test(id);
var lines = (input) => input.trimEnd().split("\n");
function lastLine(text) {
	let end = text.length;
	while (end > 0) {
		const ch = text.charCodeAt(end - 1);
		if (ch === 10 || ch === 13 || ch === 32 || ch === 9 || ch === 11 || ch === 12 || ch >= 133 && /\s/.test(text[end - 1])) end--;
		else break;
	}
	if (end === 0) return "";
	return text.slice(text.lastIndexOf("\n", end - 1) + 1, end);
}
var decode = (input) => {
	try {
		return fields(JSON.parse(input?.replace(/^\uFEFF/, "") ?? ""));
	} catch {
		return;
	}
};
var utf8 = new TextDecoder("utf-8", {
	fatal: true,
	ignoreBOM: true
});
function hexNibble(ch) {
	if (ch >= 48 && ch <= 57) return ch - 48;
	const lower = ch | 32;
	return lower >= 97 && lower <= 102 ? lower - 87 : -1;
}
function fromHex(hex) {
	if (typeof hex !== "string" || hex.length < 2 || hex.length > 32768 || (hex.length & 1) !== 0) return;
	const out = new Uint8Array(hex.length >> 1);
	for (let i = 0, j = 0; i < hex.length; i += 2, j++) {
		const hi = hexNibble(hex.charCodeAt(i)), lo = hexNibble(hex.charCodeAt(i + 1));
		if (hi < 0 || lo < 0) return;
		out[j] = hi << 4 | lo;
	}
	return out;
}
function proto(bytes, partial = false) {
	let off = 0;
	const found = [];
	function readInt() {
		let v = 0;
		for (let shift = 0; shift < 64; shift += 7) {
			const b = bytes[off++];
			if (b === void 0) throw new Error("Truncated varint");
			v += (b & 127) * 2 ** shift;
			if (!(b & 128)) return v;
		}
		throw new Error("Overlong varint");
	}
	try {
		while (off < bytes.length) {
			const key = readInt(), wire = key & 7;
			if (wire === 0) readInt();
			else if (wire === 1) off += 8;
			else if (wire === 5) off += 4;
			else if (wire === 2) {
				const len = readInt(), end = off + len;
				if (end <= bytes.length || partial && off < bytes.length) found.push([Math.floor(key / 8), bytes.subarray(off, end)]);
				off = end;
			} else throw new Error("Unsupported wire type");
		}
		if (off > bytes.length) throw new Error("Truncated field");
	} catch (err) {
		if (!partial) throw err;
	}
	return found;
}
var protoValues = (bytes, field, partial = false) => proto(bytes, partial).filter(([k]) => k === field).map(([, v]) => v);
var shouldReleaseFolder = (held) => !!held && (held.folder.kind === "disposable" || held.folder.kind === "session" && (!!held.ephemeral || !held.bound.size));
var CLEAR_FILES = [
	"jetbox_summaries_proto.pb",
	"conversation_summaries.db",
	"conversation_summaries.db-wal",
	"conversation_summaries.db-shm",
	"conversation_summaries.db-journal",
	"cache/conversation_metadata.json"
];
var dataFolderPath = (f) => f.kind === "shared" ? "antigravity-acp" : `${f.kind === "session" ? "sessions" : "disposable"}/${f.id}`;
async function upgradeDiskFull(setupFolder, folder, err, signal, helper = false) {
	if (!setupFolder || signal?.aborted || !isCrashLogCandidate(err)) return err;
	const timeout = new AbortController();
	const timer = setTimeout(() => timeout.abort(/* @__PURE__ */ new Error("crash-log timeout")), CRASH_LOG_TIMEOUT_MS);
	const combined = signal ? AbortSignal.any([signal, timeout.signal]) : timeout.signal;
	const path = `${helper ? "helper/" : ""}${dataFolderPath(folder ?? { kind: "shared" })}`;
	try {
		return isCrashLogDiskFull(await withSignal(setupFolder(`crash-log\n${path}\n`).catch(() => null), combined)) ? new DiskFullError() : err;
	} catch {
		return err;
	} finally {
		clearTimeout(timer);
	}
}
var withDataFolder = (args, folder) => {
	const at = folder ? args.indexOf("--app-data-dir") : -1;
	return at < 0 ? args : args.map((a, i) => i === at + 1 ? dataFolderPath(folder) : a);
};
var mcpWaitMode = (enabled, id) => enabled ? `mcp ${id}` : "mcp";
var req = (...parts) => parts.join("\n") + "\n";
function profileRequest(plan) {
	if (!plan) return "";
	const p = dataFolderPath(plan.folder);
	return (plan.folder.kind === "shared" ? "" : req(`open ${p}`)) + (plan.clear ? CLEAR_FILES.map((f) => req(`clear ${p} ${f}`)).join("") : "");
}
var mayClear = (closes) => closes.every((c) => c.exited && !c.rejected);
var dbPaths = (id) => [
	".db",
	".db-wal",
	".db-shm",
	".db-journal",
	".meta"
].map((e) => `conversations/${id}${e}`);
function launchedIds(hex) {
	const bytes = fromHex(hex);
	if (!bytes) return [];
	try {
		const payload = protoValues(bytes, 143)[0];
		if (!payload) return [];
		const ids = protoValues(payload, 10).map((r) => {
			const b = protoValues(r, 1)[0];
			return b ? utf8.decode(b) : "";
		});
		return ids.every(isNativeId) ? ids : [];
	} catch {
		return [];
	}
}
function persistedChildren(rows, parent) {
	const ids = [], swarm = [], steps = [];
	for (const row of rows) {
		if (row === "TRUNC") return;
		if (row.startsWith("S ")) ids.push(row.slice(2));
		else if (row.startsWith("W ")) {
			const roster = decode(row.slice(2));
			if (!roster) return;
			if (roster.members === void 0) continue;
			const members = fields(roster.members);
			if (!members) return;
			for (const m of Object.values(members)) {
				const v = fields(m);
				if (!v) return;
				if (typeof v.conversation_id === "string") swarm.push(v.conversation_id);
			}
		} else steps.push(row);
	}
	const payload = steps.join("\n").trim();
	let saved;
	try {
		saved = payload ? JSON.parse(payload) : [];
	} catch {
		return;
	}
	if (!Array.isArray(saved) || saved.some((r) => fields(r)?.h === "TRUNC")) return;
	return [...new Set([
		...saved.flatMap((r) => launchedIds(fields(r)?.h)),
		...ids,
		...swarm
	].filter((id) => id !== parent && isNativeId(id)))];
}
function createDataFolders(command, store) {
	const run = (input) => command(input).catch(() => null);
	const fresh = () => ({
		kind: "session",
		id: crypto.randomUUID()
	});
	const readFailed = () => new Set(parsePendingEphemeral(store?.get(STORAGE_KEYS.ephemeralFolders)));
	const writeFailed = (set) => {
		if (!store) return;
		while (set.size > MAX_PENDING_EPHEMERAL) {
			const oldest = set.values().next().value;
			if (!oldest) break;
			set.delete(oldest);
		}
		try {
			if (set.size) store.set(STORAGE_KEYS.ephemeralFolders, JSON.stringify([...set]));
			else store.remove(STORAGE_KEYS.ephemeralFolders);
		} catch (err) {
			console.warn("Antigravity could not save pending ephemeral folders:", err);
		}
	};
	return {
		async conversation(saved, ephemeral = false) {
			if (ephemeral) {
				const folder = fresh();
				if (await run(req("ephemeral", folder.id)) === null) throw new AgyError(copy.error.profileFailed);
				return {
					folder,
					clear: false,
					bound: [],
					ephemeral: true
				};
			}
			if (saved === void 0) return {
				folder: fresh(),
				clear: false,
				bound: []
			};
			const out = await run(req("children", saved));
			if (out === null) throw new AgyError(copy.error.reopenFailed);
			const [head, ...rest] = out.replace(/\n$/, "").split("\n"), slot = head?.match(SLOT_LINE_RE)?.[1];
			if (slot && SLOT_ID.test(slot) && !rest.length) return {
				folder: {
					kind: "session",
					id: slot
				},
				clear: true,
				bound: [saved]
			};
			if (head === "absent" && !rest.length) return {
				folder: fresh(),
				clear: false,
				bound: []
			};
			const children = head === "shared" ? persistedChildren(rest, saved) : void 0;
			if (!children) throw new AgyError(copy.error.reopenStartFresh);
			const folder = {
				kind: "session",
				id: crypto.randomUUID()
			};
			const paths = [saved, ...children].flatMap((id) => [
				...dbPaths(id),
				`annotations/${id}.pbtxt`,
				`brain/${id}`
			]);
			const input = req("move", saved, folder.id, ...paths);
			if (encoder$3.encode(input).length > 65536) throw new AgyError(copy.error.reopenStartFresh);
			if (await run(input) !== "bound\n") throw new AgyError(copy.error.reopenFailed);
			return {
				folder,
				clear: false,
				move: {
					session: saved,
					paths
				},
				bound: [saved]
			};
		},
		account(flow, method) {
			const shared = flow === "sign-out" || flow === "sign-in" && usesBrowser(method);
			return {
				folder: shared ? { kind: "shared" } : {
					kind: "disposable",
					id: crypto.randomUUID()
				},
				clear: shared,
				bound: []
			};
		},
		async bind({ folder, bound }, sessionId) {
			if (folder.kind !== "session" || bound.has(sessionId)) return;
			bound.add(sessionId);
			if (await run(req("bind", sessionId, folder.id)) !== null) return;
			bound.delete(sessionId);
			throw new AgyError(copy.error.profileFailed);
		},
		async release(held) {
			if (!shouldReleaseFolder(held)) return;
			const path = dataFolderPath(held.folder);
			const ok = await run(req("drop", path)) !== null;
			if (held.ephemeral) {
				const failed = readFailed();
				if (ok) {
					if (failed.delete(path)) writeFailed(failed);
				} else if (!failed.has(path)) {
					failed.add(path);
					writeFailed(failed);
				}
			}
		},
		async sweep() {
			for (const path of readFailed()) if (await run(req("drop", path)) !== null) {
				const failed = readFailed();
				if (failed.delete(path)) writeFailed(failed);
			}
			await run(req("sweep"));
		}
	};
}
var DataFolders = function DataFolders(command, store) {
	return Object.setPrototypeOf(createDataFolders(command, store), Object.getPrototypeOf(this));
};
function ownedProbeFiles(output, sessionId, folder) {
	if (!UUID_V4_RE.test(sessionId)) return [];
	const sep = output?.indexOf("\n") ?? -1, kind = sep < 0 ? output : output?.slice(0, sep), payload = sep < 0 ? "" : output.slice(sep + 1);
	let owned = kind === "meta" && decode(payload)?.cwd === folder;
	if (kind === "db") try {
		const v = JSON.parse(payload), bytes = Array.isArray(v) && v.length === 1 ? fromHex(fields(v[0])?.h) : void 0;
		if (bytes) {
			let owner;
			const locs = [];
			for (const [k, val] of proto(bytes)) {
				if (k === 6 && !owner) owner = utf8.decode(val).trim() || void 0;
				if (k === 7 || k === 1) for (const uri of k === 7 ? [val] : protoValues(val, 1)) {
					const p = utf8.decode(uri).trim();
					if (p) locs.push(p);
				}
			}
			owned = (!owner || owner === sessionId) && locs.length > 0 && locs.every((raw) => {
				const u = new URL(raw);
				return u.protocol === "file:" && !u.hostname && !/%2f/i.test(u.pathname) && decodeURIComponent(u.pathname) === folder;
			});
		}
	} catch {
		owned = false;
	}
	return owned ? [
		...dbPaths(sessionId),
		`brain/${sessionId}`,
		`annotations/${sessionId}.pbtxt`
	] : [];
}
function parsedMcpServers(config) {
	const entries = Object.entries(fields(decode(config)?.mcpServers) ?? {});
	const out = [];
	for (const [name, v] of entries) {
		const s = fields(v);
		if (!s || s.disabled !== void 0 && typeof s.disabled !== "boolean") return [];
		out.push([name, s.disabled !== true]);
	}
	return out;
}
var mcpServerNames = (config) => parsedMcpServers(config).filter(([, on]) => on).map(([name]) => name);
var hasUserBuzzMcp = (config) => parsedMcpServers(config).some(([name]) => name === "buzz");
function splitListing(text) {
	let pos = 0, head;
	const len = text.length, body = [];
	while (pos < len) {
		const nl = text.indexOf("\n", pos), end = nl < 0 ? len : nl;
		const line = text.slice(pos, end).trim();
		const next = nl < 0 ? len : nl + 1;
		if (!line) {
			pos = next;
			continue;
		}
		if (head === void 0) {
			head = line;
			const root = head.startsWith("R /") ? head.slice(2) : "";
			if (!ROOT_OK_RE.test(root) || ROOT_BAD_RE.test(root)) return;
			pos = next;
			continue;
		}
		if (T_MARKER_RE.test(line)) {
			const rest = next < len ? text.slice(next).trim() : "";
			return {
				head,
				root: head.slice(2),
				body,
				trailer: rest ? `${line}\n${rest}` : line,
				transcript: rest,
				transcriptBytes: line.startsWith("T ") ? Number(line.slice(2)) : void 0
			};
		}
		body.push(line);
		pos = next;
	}
	if (head === void 0) return;
	return {
		head,
		root: head.slice(2),
		body,
		trailer: "",
		transcript: "",
		transcriptBytes: void 0
	};
}
var cursor = (row) => CURSOR_RE.exec(row)?.[1];
function sessionFilesCursor(text) {
	const m = splitListing(text)?.body.filter((r) => r.startsWith("P "));
	if (m?.length === 1) return cursor(m[0]);
}
function mergeSessionFilesPages(pages, truncated = false) {
	const first = pages[0], l = first === void 0 ? void 0 : splitListing(first);
	if (!l) return;
	const { head, root, body, trailer } = l, markers = body.filter((r) => r.startsWith("P "));
	if (pages.length === 1 && !markers.length) return first;
	if (markers.length !== 1 || pages.length === 1 && !truncated) return;
	let prev = cursor(markers[0]);
	if (!prev) return;
	const added = [];
	let overflow = pages.length === 1;
	for (let i = 1; i < pages.length; i++) {
		const [hdr, ...rows] = lines(pages[i]);
		if (hdr !== `R ${root}`) return;
		let next;
		for (const row of rows) {
			if (overflow || next !== void 0) return;
			if (FM_RE.test(row)) added.push(row);
			else if (row === "M") overflow = true;
			else {
				next = cursor(row);
				if (!next || next <= prev) return;
			}
		}
		if (i < pages.length - 1 && !next) return;
		if (next) {
			if (i === pages.length - 1) {
				if (!truncated) return;
				overflow = true;
			}
			prev = next;
		}
	}
	return req(head, ...body.flatMap((r) => r === markers[0] ? [...added, ...overflow ? ["M"] : []] : [r]), ...trailer ? [trailer] : []);
}
function parseSessionTranscript(text) {
	const l = splitListing(text);
	return l && {
		root: l.root,
		transcript: l.transcript,
		transcriptBytes: l.transcriptBytes
	};
}
function mtime(v) {
	if (!v) return;
	const dot = v.indexOf(".");
	const ms = Number(dot < 0 ? v : v.slice(0, dot)) * 1e3;
	if (Number.isSafeInteger(ms)) return ms + (dot < 0 ? 0 : Number(v.slice(dot + 1).padEnd(9, "0")) / 1e6);
}
function parseSessionFiles(text, parent, child) {
	if (!isNativeId(parent) || child !== void 0 && !isNativeId(child)) return;
	const l = splitListing(text);
	if (!l) return;
	const { root, transcript, transcriptBytes } = l, base = `brain/${child ?? parent}/.system_generated/`, basePath = `${root}/${base}`;
	const inbox = [], children = [], seen = /* @__PURE__ */ new Set(), swarm = {};
	let used = 0, overflow = false;
	for (const row of l.body) {
		if (!child && row === "M" && !overflow) {
			overflow = true;
			continue;
		}
		const short = SHORT_ROW_RE.exec(row);
		if (short) {
			const isSub = short[1] === "FS", name = short[4];
			if (name === "." || name === "..") return;
			const sub = `${isSub ? "subagents" : "messages"}/${name}.json`;
			if (seen.has(sub)) return;
			seen.add(sub);
			const size = Number(short[2]), mtimeMs = mtime(short[3]), path = `${basePath}${sub}`;
			if (!isSub) inbox.push({
				name,
				path,
				size,
				...mtimeMs !== void 0 && { mtimeMs }
			});
			else {
				if (!isNativeId(name) || size > MAX_FILE) return;
				children.push({
					name,
					path,
					size,
					...mtimeMs !== void 0 && { mtimeMs }
				});
				used += size;
			}
			continue;
		}
		const full = FULL_ROW_RE.exec(row);
		if (!full) return;
		const rel = full[3];
		if (!rel.startsWith(base)) return;
		const sub = rel.slice(base.length);
		if (seen.has(sub)) return;
		seen.add(sub);
		const size = Number(full[1]), mtimeMs = mtime(full[2]), path = `${root}/${rel}`;
		if (!child && (sub === "swarm/members.json" || sub === "swarm/board.jsonl")) {
			swarm[sub.endsWith(".json") ? "members" : "board"] = {
				path,
				size
			};
			continue;
		}
		const m = SUB_ROW_RE.exec(sub), name = m?.[2];
		if (!name || name === "." || name === "..") return;
		if (m[1] === "messages") inbox.push({
			name,
			path,
			size,
			...mtimeMs !== void 0 && { mtimeMs }
		});
		else {
			if (!isNativeId(name) || size > MAX_FILE) return;
			children.push({
				name,
				path,
				size,
				...mtimeMs !== void 0 && { mtimeMs }
			});
			used += size;
		}
	}
	if (children.length > 1024 || used > MAX_BYTES) return;
	const receipts = inbox.find((f) => f.name === "read"), count = inbox.length - Number(!!receipts), limit = child ? MAX_MESSAGES : MAX_INBOX_DIR;
	overflow ||= count > limit;
	if (child && overflow) return;
	const receiptsFit = !!receipts && receipts.size <= MAX_FILE && used + receipts.size <= MAX_BYTES;
	if (receiptsFit) used += receipts.size;
	const messages = [], omittedMessages = [];
	let included = 0;
	for (const file of inbox) {
		const { size } = file;
		if (file.name === "read") {
			if (receiptsFit) messages.push(file);
			else if (child) return;
		} else if (size <= MAX_FILE && included < limit && used + size <= MAX_BYTES) {
			messages.push(file);
			included++;
			used += size;
		} else if (child) return;
		else omittedMessages.push(file.name);
	}
	return {
		root,
		transcript,
		transcriptBytes,
		messages,
		omittedMessages,
		messagesComplete: !overflow && count <= 8192 && !omittedMessages.length,
		messagesOverLimit: overflow,
		receiptsUnavailable: !!receipts && !receiptsFit,
		children,
		swarm
	};
}
var AUTH_RESUME_DELAY_MS = 6e4;
var AUTH_GRANT_RE = /\b(?:invalid_rapt|invalid_grant)\b/i;
var sameLog = (a, b) => !a.inode || a.inode === b.inode;
var logStepAfter = (before, after) => after && sameLog(before, after) && after.max > before.max ? after : void 0;
var logTurnStart = (before, first) => first && sameLog(before, first) ? Math.min(before.max, first.max) : before.max;
var isFinishedReply = (step, requiredUserInputs = 0) => step?.type === 15 && step.status === 3 && step.plannerFinal === true && (requiredUserInputs <= 0 || (step.userInputs ?? 0) >= requiredUserInputs);
function transcriptPlannerFinalState(transcript, stepIndex) {
	if (!Number.isSafeInteger(stepIndex) || stepIndex < 0) return "not_final";
	if (!transcript || !transcript.trim()) return "lagging";
	const last = lastLine(transcript);
	if (!last) return "lagging";
	const row = decode(last);
	if (!row) return "lagging";
	if (typeof row.step_index === "number" && row.step_index < stepIndex) return "lagging";
	if (row.step_index !== stepIndex || row.type !== "PLANNER_RESPONSE" || row.status !== "DONE") return "not_final";
	if (row.tool_calls != null && (!Array.isArray(row.tool_calls) || row.tool_calls.length > 0)) return "not_final";
	if (row.truncated_fields != null && (!Array.isArray(row.truncated_fields) || row.truncated_fields.includes("tool_calls"))) return "not_final";
	return "final";
}
var isTranscriptPlannerFinal = (transcript, stepIndex) => transcriptPlannerFinalState(transcript, stepIndex) === "final";
function hasTranscriptCompletedPlannerResponse(transcript, sinceStepIndex) {
	if (!transcript || !Number.isSafeInteger(sinceStepIndex)) return false;
	for (const line of lines(transcript)) {
		const row = decode(line);
		if (row && typeof row.step_index === "number" && row.step_index > sinceStepIndex && row.type === "PLANNER_RESPONSE" && row.status === "DONE") return true;
	}
	return false;
}
function parseSessionLog(text) {
	const [inode, row, ...extra] = lines(text);
	if (inode === "absent" && row === void 0) return {
		max: -1,
		reached: false
	};
	if (!inode || !/^\d+(?::\d+)?$/.test(inode) || !row || extra.length) return;
	if (row === "nosteps") return {
		inode,
		max: -1,
		reached: false
	};
	try {
		const arr = JSON.parse(row), d = Array.isArray(arr) && arr.length === 1 ? fields(arr[0]) : void 0;
		if (!d) return;
		const { max, type, status, payload, reached, input, completed } = d;
		if (max !== null && (!Number.isSafeInteger(max) || max < 0) || type !== null && !Number.isInteger(type) || status != null && !Number.isInteger(status) || payload !== null && typeof payload !== "string" || reached !== 0 && reached !== 1 || input !== void 0 && (!Number.isSafeInteger(input) || input < 0) || completed != null && completed !== 0 && completed !== 1) return;
		return {
			inode,
			max: max ?? -1,
			type: type ?? void 0,
			status: status ?? void 0,
			payload: payload ?? void 0,
			reached: reached === 1,
			...input !== void 0 && { userInputs: input },
			...completed != null && { completedPlannerResponse: completed === 1 }
		};
	} catch {
		return;
	}
}
var loose = new TextDecoder();
function errorStepText(bytes) {
	const msgs = [];
	for (const outer of protoValues(bytes, 24, true)) for (const val of protoValues(outer, 3, true)) {
		let pieces = [], parsed;
		try {
			parsed = proto(val).map(([, p]) => p);
			parsed.forEach((p) => utf8.decode(p));
			pieces = parsed;
		} catch {
			if (!parsed && val.length && val[0] < 32) pieces = proto(val, true).map(([, p]) => p);
		}
		for (const p of pieces.length ? pieces : [val]) {
			const m = loose.decode(p).trim();
			if (m) msgs.push(m);
		}
	}
	return msgs.length ? msgs.join("\n") : loose.decode(bytes);
}
function parseErrorText(text) {
	const parts = text.split(/Error (\d{3}), Message: /);
	for (let i = 1; i < parts.length; i += 2) {
		const m = /^([\s\S]+?), Status: ([A-Z_]+|\d{3}[^,\n]*)/.exec(parts[i + 1] ?? "");
		if (m) return {
			text,
			code: parts[i],
			name: m[2],
			detail: m[1]
		};
	}
	const s = /((?<![A-Z_])[A-Z_]+|\d{3}) \(code (\d{3})\): (\P{Cc}+)/u.exec(text);
	return {
		text,
		code: s?.[2],
		name: s?.[1],
		detail: s?.[3]
	};
}
function readError(step) {
	const bytes = step?.type === 17 ? fromHex(step.payload) : void 0;
	return parseErrorText(bytes ? errorStepText(bytes) : "");
}
function jsonEnd(text, start) {
	let depth = 0, quoted = false;
	for (let i = start; i < text.length; i++) {
		const ch = text[i];
		if (quoted && ch === "\\") i++;
		else if (ch === "\"") quoted = !quoted;
		else if (!quoted && ch === "{") depth++;
		else if (!quoted && ch === "}" && --depth === 0) return i + 1;
	}
}
function* errorJsonBodies(text) {
	for (const m of text.matchAll(/\{\s*(?:"type"\s*:\s*"error"\s*,\s*)?"error"\s*:/g)) {
		const end = jsonEnd(text, m.index);
		if (end) yield text.slice(m.index, end);
	}
}
function verificationUrl(text) {
	for (const json of errorJsonBodies(text)) {
		const err = fields(decode(json)?.error);
		if (err?.code !== 403 || err.status !== "PERMISSION_DENIED" || !Array.isArray(err.details)) continue;
		for (const entry of err.details) {
			const d = fields(entry);
			if (d?.["@type"] !== "type.googleapis.com/google.rpc.ErrorInfo" || d.domain !== "cloudcode-pa.googleapis.com" || d.reason !== "VALIDATION_REQUIRED") continue;
			const meta = fields(d.metadata);
			if (d.metadata != null && !meta) continue;
			const url = typeof meta?.validation_url === "string" ? meta.validation_url.trim() : "";
			return url.length <= 4096 && /^https:\/\/accounts\.google\.com\/(?:v3\/)?signin\/continue\?[^\s\p{Cc}\\#]+$/u.test(url) ? { url } : {};
		}
	}
}
var SECRET_KEYS = "(?:access[_-]?token|refresh[_-]?token|id[_-]?token|api[_-]?key|authorization|credential|client[_-]?secret|password|secret|token|rapt|(?:set-)?cookie)";
var AUTH_SCHEMES = "(?:Bearer|Basic|Digest|AWS4-HMAC-SHA256)";
var NO_LABEL = `(?!(?:[\\w-]*${SECRET_KEYS}|(?:proxy-)?authorization|(?:set-)?cookie)\\b\\s*(?:[:=]|%(?:25)*3[AaDd])|${AUTH_SCHEMES}\\b\\s)`;
var PARAM_AUTH_PAIR = `[A-Za-z_][\\w-]*=(?:\\\\"(?:\\\\\\\\.|[^"\\\\])*\\\\"|"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|(?:[^\\s,;}"'\\])]+|;(?![\\s,;}"'\\])]|$))+)`;
var PARAM_AUTH_SCHEME_RE = new RegExp(`\\b(Digest|AWS4-HMAC-SHA256)\\s+${PARAM_AUTH_PAIR}(?:\\s*,\\s*${PARAM_AUTH_PAIR})*`, "giu");
var QUOTED_HEADER_SECRET_RE = /(\\*["'](?:(?:proxy-)?authorization|(?:set-)?cookie)\\*["']\s*:\s*)[^\r\n]*/giu;
var HEADER_SECRET_RE = /(?:(?<![\w-])|(?<=\\[nrt]))((?:proxy-)?authorization|(?:set-)?cookie)\s*:\s*[^\r\n]*/giu;
var QUOTED_SECRET = new RegExp(`(["'][\\w-]*${SECRET_KEYS}["']\\s*:\\s*)(?:("(?:\\\\.|[^"\\\\])*")|('(?:\\\\.|[^'\\\\])*'))`, "giu");
var PLAIN_SECRET = new RegExp(`((?<![\\w-])[\\w-]*${SECRET_KEYS}\\b\\s*(?:[:=]|%(?:25)*3[AaDd])\\s*)(?:${AUTH_SCHEMES}\\s+)?(?:"(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`[^\`]*\`|${NO_LABEL}[^\\s,;]+)`, "giu");
var AUTH_SCHEME_RE = new RegExp(`\\b(Bearer|Basic)\\s+("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`[^\`]*\`|${NO_LABEL}[^\\s,;]+)`, "giu");
var PAIR_TOKEN_RE = /(\/pair)([?#])[^\s<>"')\]}]+/giu;
var GOOGLE_ACCOUNTS_TOKEN_RE = /(?<![A-Za-z0-9.-])accounts\.google\.com[/?#](?!\[REDACTED\])[^\s<>"')\]}]*/giu;
var AUTH_SCHEME_PROSE = /* @__PURE__ */ new Set([
	"or",
	"and",
	"authentication",
	"auth",
	"token",
	"credentials",
	"header",
	"scheme",
	"authorization"
]);
function splitQuotedTail(value, opener) {
	if (opener !== "\"" && opener !== "'" && opener !== "`" || value.startsWith(opener)) return [value, ""];
	for (let i = 0; i < value.length; i++) {
		if (value[i] === "\\" && opener !== "`") {
			i++;
			continue;
		}
		if (value[i] === opener) return [value.slice(0, i), value.slice(i)];
	}
	return [value, ""];
}
var ANSI_RE = /\x1b(?:\][^\x07\x1b]*(?:\x07|\x1b\\|(?=\x1b)|$)|[PX^_][\s\S]*?(?:\x1b\\|$)|\[[0-?]*[ -/]*(?:[@-~]|(?=\x1b|$))|[ -/]+[0-~]|[c78=>])/g;
var BIDI_FORMAT_RE = /[\u061C\u00AD\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g;
var AQ_KEY_RE = /AQ\.(?:(?!AQ\.)[A-Za-z0-9_-]){40,}/gu;
var AQ_TRUNCATED_RE = /(?<![A-Za-z0-9])AQ\.(?:(?!AQ\.)[A-Za-z0-9_-]){8,}(?=\.\.\.|…)/gu;
var TOKEN_RE = /\b(?:AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z._-]{10,}|eyJ[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]*)/gu;
var stripAnsi = (text) => text.includes("\x1B") ? text.replace(ANSI_RE, "") : text;
var stripControl = (text) => stripAnsi(text).replace(BIDI_FORMAT_RE, "").replace(/[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f]/g, " ");
function redactClean(input) {
	let out = input;
	if (out.includes("://")) out = out.replace(/\bhttps?:\/\/[^\s<>"']+/giu, (raw) => {
		const tail = raw.match(/[),.;!?]+$/u)?.[0] ?? "";
		try {
			const u = new URL(raw.slice(0, raw.length - tail.length));
			u.username = u.password = u.search = u.hash = "";
			if (u.hostname.toLowerCase() === "accounts.google.com") return `${u.origin}/[REDACTED]${tail}`;
			return u.href + tail;
		} catch {
			return "[REDACTED_URL]";
		}
	});
	if (out.includes("/pair")) out = out.replace(PAIR_TOKEN_RE, "$1$2[REDACTED]");
	out = out.replace(GOOGLE_ACCOUNTS_TOKEN_RE, "accounts.google.com/[REDACTED]");
	out = out.replace(QUOTED_SECRET, (_, prefix, dq) => dq ? `${prefix}"[REDACTED]"` : `${prefix}'[REDACTED]'`).replace(PARAM_AUTH_SCHEME_RE, "$1 [REDACTED]").replace(AUTH_SCHEME_RE, (match, scheme, value, offset, source) => {
		const [token, tail] = splitQuotedTail(value, offset > 0 ? source[offset - 1] : "");
		const prev = source.slice(0, offset).replace(/[\s"'`]+$/u, "").at(-1);
		if (prev !== ":" && prev !== "=" && !/^["'`]/.test(token) && AUTH_SCHEME_PROSE.has(token.replace(/[.!?)]+$/gu, "").toLowerCase())) return match;
		return `${scheme} [REDACTED]${tail}`;
	}).replace(QUOTED_HEADER_SECRET_RE, "$1\"[REDACTED]\"").replace(HEADER_SECRET_RE, "$1: [REDACTED]").replace(PLAIN_SECRET, "$1[REDACTED]");
	if (out.includes("sk-")) out = out.replace(/\bsk-[A-Za-z0-9_-]{16,}\b/gu, "[REDACTED]");
	if (out.includes("AQ.")) out = out.replace(AQ_KEY_RE, "[REDACTED]").replace(AQ_TRUNCATED_RE, "[REDACTED]");
	if (out.includes("AIza") || out.includes("ya29.") || out.includes("eyJ")) out = out.replace(TOKEN_RE, "[REDACTED]");
	const clean = out.trim();
	return clean.length > 4096 ? cut(clean, 4095) + "…" : clean;
}
function providerFailureMessage(message) {
	return redactClean(stripControl(message));
}
var AUTH_SCHEME_NAMES = [
	"bearer",
	"basic",
	"digest",
	"aws4-hmac-sha256"
];
var isAuthSchemePrefix = (s) => {
	const low = s.toLowerCase();
	return low.length > 0 && AUTH_SCHEME_NAMES.some((n) => n.startsWith(low));
};
var TRAILING_SECRET_KEY_RE = new RegExp(`(?:^|[\\s"'\`,;{([\\\\])(?:(?:proxy-)?authorization|(?:set-)?cookie|[\\w-]*${SECRET_KEYS})["']?\\s*(?:[:=]|%(?:25)*3[AaDd])(?:\\s*(["'\`]?)(${AUTH_SCHEMES}))?\\s*$`, "iu");
var TRAILING_HEADER_PARTIAL_SCHEME_RE = new RegExp(`(?:^|[\\s"'\`,;{([\\\\])(?:(?:proxy-)?authorization|(?:set-)?cookie|[\\w-]*${SECRET_KEYS})["']?\\s*(?:[:=]|%(?:25)*3[AaDd])\\s*["'\`]?([A-Za-z0-9-]+)$`, "iu");
var TRAILING_AUTH_SCHEME_RE = new RegExp(`(["'\`]?)\\b${AUTH_SCHEMES}\\s*$`, "iu");
var LEADING_VALUE_RE = new RegExp(`^(\\s*)("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`[^\`]*\`|${NO_LABEL}[^\\s,;]+)`, "u");
var LEADING_PARAM_LIST_RE = new RegExp(`^(\\s*)(${PARAM_AUTH_PAIR}(?:\\s*,\\s*${PARAM_AUTH_PAIR})*)`, "u");
var LEADING_SCHEME_ONLY_RE = new RegExp(`^\\s*(["'\`]?)${AUTH_SCHEMES}\\s*$`, "iu");
var LEADING_SCHEME_VALUE_RE = new RegExp(`^(\\s*)(${AUTH_SCHEMES})(\\s+)("(?:\\\\.|[^"\\\\])*"|'(?:\\\\.|[^'\\\\])*'|\`[^\`]*\`|${NO_LABEL}[^\\s,;]+)`, "iu");
function trailingRedactState(raw) {
	const key = TRAILING_SECRET_KEY_RE.exec(raw);
	if (key) return {
		mode: key[2] ? "scheme_strict" : "secret",
		opener: key[1] ?? ""
	};
	const scheme = TRAILING_AUTH_SCHEME_RE.exec(raw);
	if (scheme) return {
		mode: "scheme_loose",
		opener: scheme[1] ?? ""
	};
	return {
		mode: "none",
		opener: ""
	};
}
function sanitizeOverflowTail(raw) {
	const clean = stripControl(raw);
	if (!clean.trim()) return "";
	const key = TRAILING_SECRET_KEY_RE.exec(clean);
	if (key) return clean.slice(key.index).slice(-96);
	const partial = TRAILING_HEADER_PARTIAL_SCHEME_RE.exec(clean);
	if (partial && isAuthSchemePrefix(partial[1])) return clean.slice(partial.index).slice(-96);
	const scheme = TRAILING_AUTH_SCHEME_RE.exec(clean);
	if (scheme) return clean.slice(scheme.index).slice(-96);
	return redactClean(clean).slice(-96);
}
function createLineRedactor() {
	let mode = "none", opener = "";
	const reset = () => {
		mode = "none";
		opener = "";
	};
	return {
		reset,
		sanitizeOverflowTail,
		observeOmitted(tail) {
			const clean = stripControl(tail);
			if (!clean.trim()) return;
			const next = trailingRedactState(clean);
			mode = next.mode;
			opener = next.opener;
		},
		redactLine(line) {
			const clean = stripControl(line);
			if (!clean.trim()) return "";
			let working = clean, remainder = clean;
			if (mode === "secret") {
				const onlyScheme = LEADING_SCHEME_ONLY_RE.exec(clean);
				if (onlyScheme) {
					mode = "scheme_strict";
					opener = onlyScheme[1] || opener;
					return redactClean(clean);
				}
				const schemeVal = LEADING_SCHEME_VALUE_RE.exec(clean);
				if (schemeVal) {
					const [, tail] = splitQuotedTail(schemeVal[4], opener);
					const rest = clean.slice(schemeVal[0].length);
					working = `${schemeVal[1]}${schemeVal[2]}${schemeVal[3]}[REDACTED]${tail}${rest}`;
					remainder = tail + rest;
				} else {
					const val = LEADING_VALUE_RE.exec(clean);
					if (val) {
						const [, tail] = splitQuotedTail(val[2], opener);
						const rest = clean.slice(val[0].length);
						working = `${val[1]}[REDACTED]${tail}${rest}`;
						remainder = tail + rest;
					}
				}
			} else if (mode === "scheme_strict" || mode === "scheme_loose") {
				const paramList = LEADING_PARAM_LIST_RE.exec(clean);
				if (paramList) {
					const rest = clean.slice(paramList[0].length);
					working = `${paramList[1]}[REDACTED]${rest}`;
					remainder = rest;
				} else {
					const val = LEADING_VALUE_RE.exec(clean);
					if (val) {
						const [token, tail] = splitQuotedTail(val[2], opener);
						const rest = clean.slice(val[0].length);
						if (!(mode === "scheme_loose" && !opener && !/^["'`]/.test(token) && AUTH_SCHEME_PROSE.has(token.replace(/[.!?)]+$/gu, "").toLowerCase()))) {
							working = `${val[1]}[REDACTED]${tail}${rest}`;
							remainder = tail + rest;
						}
					}
				}
			}
			const next = trailingRedactState(remainder);
			mode = next.mode;
			opener = next.opener;
			return redactClean(working);
		}
	};
}
var LICENSE_DENIED_RE = /\(#3501\)|You do not have a valid license of this product/i;
var isLicenseDeniedText = (text) => LICENSE_DENIED_RE.test(text);
var SAFE_AUTH_REASONS = [
	[/\binvalid_rapt\b/i, copy.error.authReason.invalidRapt],
	[/\binvalid_grant\b/i, copy.error.authReason.invalidGrant],
	[/\bAPI_KEY_INVALID\b|\bAPI key not valid\b/i, copy.error.authReason.apiKeyInvalid],
	[/\b(?:GEMINI_API_KEY|GOOGLE_API_KEY)\b[^\n]{0,80}\b(?:not set|missing|empty|required)\b/i, copy.error.authReason.apiKeyMissing],
	[/\bUSER_PROJECT_DENIED\b|\bserviceUsageConsumer\b/i, copy.error.authReason.userProjectDenied],
	[/\bSERVICE_DISABLED\b|\bhas not been used in project\b/i, copy.error.authReason.serviceDisabled],
	[/\bBILLING_DISABLED\b/i, copy.error.authReason.billingDisabled],
	[/\bcould not find default credentials\b|\bApplication Default Credentials\b/i, copy.error.authReason.adcMissing],
	[/\bSUBSCRIPTION_REQUIRED\b/, copy.error.authReason.subscriptionRequired],
	[LICENSE_DENIED_RE, copy.error.authReason.licenseDenied]
];
var SAFE_AUTH_MESSAGES = new Set(Object.values(copy.error.authReason));
var ELIGIBILITY_FAILED_RE = /Eligibility check failed:\s*([^\r\n]+)/i;
var ELIGIBILITY_PREFIX = copy.error.eligibilityFailed("");
function formatEligibilityReason(raw) {
	const clean = providerFailureMessage(raw);
	if (!clean) return "";
	return copy.error.eligibilityFailed(clean.length > 240 ? cut(clean, 239) + "…" : clean);
}
function safeAuthReason(raw) {
	if (!raw) return "";
	if (SAFE_AUTH_MESSAGES.has(raw)) return raw;
	if (raw.startsWith(ELIGIBILITY_PREFIX) && raw.length > ELIGIBILITY_PREFIX.length) return formatEligibilityReason(raw.slice(ELIGIBILITY_PREFIX.length));
	for (const [re, message] of SAFE_AUTH_REASONS) if (re.test(raw)) return message;
	const elig = ELIGIBILITY_FAILED_RE.exec(raw);
	if (elig?.[1]) return formatEligibilityReason(elig[1]);
	return "";
}
var MODEL_PREPOSITION_SUFFIX_RE = /\b(?:for|on|with|in|using|by|of|from)\s+$/i;
var modelResourcePattern = (esc) => `(?:(?:projects\\/[A-Za-z0-9._-]+\\/locations\\/[A-Za-z0-9._-]+\\/publishers\\/[A-Za-z0-9._-]+\\/)?models\\/)?${esc}`;
function isModelNotFoundError(text, activeModel, code, name) {
	const model = activeModel?.trim();
	if (!model || model.length > 200) return false;
	if (code && code !== "404" && code !== "400") return false;
	if (name && name !== "NOT_FOUND" && name !== "INVALID_ARGUMENT" && name !== "FAILED_PRECONDITION") return false;
	if (!text.toLowerCase().includes(model.toLowerCase())) return false;
	const esc = model.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	const res = modelResourcePattern(esc);
	const subjectRe = new RegExp(`(?:\\b(?:the\\s+)?(?:publisher\\s+)?model\\s+['"\`]?${res}['"\`]?|['"\`]?(?:projects\\/[A-Za-z0-9._-]+\\/locations\\/[A-Za-z0-9._-]+\\/publishers\\/[A-Za-z0-9._-]+\\/)?models\\/${esc}['"\`]?)\\s+(?:(?:was|is)\\s+not found|not found|does not exist|is no longer available|is not available|has been (?:retired|deprecated)|is (?:retired|deprecated)|is not supported for (?:generateContent|this API))\\b`, "ig");
	for (const m of text.matchAll(subjectRe)) {
		const idx = m.index ?? 0;
		const prev = idx > 0 ? text[idx - 1] : "";
		if (prev && /[A-Za-z0-9._\-/]/.test(prev)) continue;
		if (!MODEL_PREPOSITION_SUFFIX_RE.test(text.slice(0, idx))) return true;
	}
	if (new RegExp(`\\b(?:unknown|invalid|unsupported|retired|deprecated)\\s+model(?:\\s+(?:id|name))?(?:\\s*[:=]\\s*|\\s+)['"\`]?${res}['"\`]?(?=$|[^A-Za-z0-9._-])`, "i").test(text)) return true;
	return new RegExp(`\\bnot_found_error\\b[^\\n]{0,160}["']model:\\s*${res}["']`, "i").test(text);
}
var units = {
	ns: 1e-6,
	us: .001,
	µs: .001,
	μs: .001,
	ms: 1,
	s: 1e3,
	m: 6e4,
	h: 36e5
};
var DUR = "(?:\\d+(?:\\.\\d+)?(?:ns|us|µs|μs|ms|h|m|s))+";
var DELAY_RES = [...["quotaResetDelay", "retryDelay"].map((k) => new RegExp(`(?:\\b${k}:\\s*|\\\\?"${k}\\\\?"\\s*:\\s*\\\\?")(${DUR})(?=[\\s\\]",}\\\\]|$)`)), new RegExp(`\\bResets in (${DUR})(?!\\w|\\.\\d)`)];
function resetTime(text, now) {
	for (const m of text.matchAll(/(?:\bquotaResetTimeStamp:\s*([^\s\]",}]+)|\\?"quotaResetTimeStamp\\?"\s*:\s*\\?"([^"\s\\]+)\\?")/g)) {
		const d = new Date(m[1] ?? m[2] ?? "");
		if (Number.isFinite(+d)) return d.toISOString();
	}
	if (now === void 0) return;
	const delay = DELAY_RES.map((re) => re.exec(text)?.[1]).find(Boolean);
	if (!delay) return;
	let elapsed = 0;
	for (const m of delay.matchAll(/(\d+(?:\.\d+)?)(ns|us|µs|μs|ms|h|m|s)/g)) elapsed += Number(m[1]) * units[m[2]];
	const d = new Date(now + Math.ceil(elapsed));
	if (elapsed > 0 && Number.isFinite(+d)) return d.toISOString();
}
var ISO_OFFSET_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i;
function parseIsoDateTime(value) {
	if (typeof value !== "string") return;
	const trimmed = value.trim();
	const m = ISO_OFFSET_RE.exec(trimmed);
	if (!m) return;
	const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]), h = Number(m[4]), mi = Number(m[5]), s = Number(m[6]);
	if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return;
	const dayCheck = new Date(Date.UTC(y, mo - 1, d));
	if (dayCheck.getUTCFullYear() !== y || dayCheck.getUTCMonth() !== mo - 1 || dayCheck.getUTCDate() !== d) return;
	const ms = Date.parse(trimmed);
	if (Number.isFinite(ms)) return new Date(ms).toISOString();
}
var UNSUPPORTED_MIME_RE = /^Unable to submit request because it has a mimeType parameter with value .+, which is not supported\./i;
var INVALID_MEDIA_GO_DETAILS_RE = /Status: INVALID_ARGUMENT, Details: \[map\[[^\n]*\breason:INVALID_MEDIA\b/;
var INVALID_MEDIA_PHRASE_RE = /\bUnable to process input(?: image\.|: the file or media data is empty, corrupted, or malformed\.|\b[^\n]{0,120}\b(?:empty, corrupted, or malformed|invalid media)\b)/i;
var malformed = ({ text, code, name, detail }) => {
	if (code === "400" && name === "INVALID_ARGUMENT") {
		const trimmed = detail?.trim() ?? "";
		if (INVALID_MEDIA_PHRASE_RE.test(trimmed) || UNSUPPORTED_MIME_RE.test(trimmed)) return true;
	}
	if ((!code || code === "400") && (!name || name === "INVALID_ARGUMENT") && INVALID_MEDIA_GO_DETAILS_RE.test(text)) return true;
	for (const json of errorJsonBodies(text)) {
		const err = fields(decode(json)?.error);
		if (err?.code !== 400 || err.status !== "INVALID_ARGUMENT" || !Array.isArray(err.details)) continue;
		for (const entry of err.details) {
			const d = fields(entry);
			if (d?.["@type"] === "type.googleapis.com/google.rpc.ErrorInfo" && d.reason === "INVALID_MEDIA") return true;
		}
	}
	return false;
};
var INLINE_MEDIA_BUDGET_RE = /mediaresolve: request inline media budget exceeded|\brequest media exceeds limit\b/i;
var THIRD_PARTY_QUOTA_RE = /\bthird-party quota reached\b/i;
var EXPLICIT_QUOTA_LIMIT_RE = /(?<![A-Z_])(?:QUOTA_EXHAUSTED|RESOURCE_EXHAUSTED|NON_RETRYABLE_QUOTA_EXCEEDED)\b|\b(?:usage[_ -]?limit|rate[_ -]?limit|quota)\b/i;
var SERVER_OVERLOAD_CODES = /* @__PURE__ */ new Set([
	"overloaded_error",
	"server_is_overloaded",
	"server_error",
	"overloaded",
	"529",
	529
]);
var SERVER_OVERLOAD_MARKER_RE = /\b(?:overloaded_error|server_is_overloaded|server_error)\b|\b(?:HTTP|Error)\s+529\b|\(code 529\)|\\?"code\\?"\s*:\s*529\b|\b529\b[^\n]{0,40}\boverloaded\b|\bstatus:\s*(?:529|OVERLOADED)\b|(?:\\?"message\\?"\s*:\s*\\?"|Message:\s*|:\s*)Overloaded(?=[."'\s,}\\)]|$)/i;
var INCOMPLETE_TOOL_CALL_RE = /\bexpected tool step at index \d+, got CORTEX_STEP_TYPE_UNSPECIFIED\b/;
var WRONG_ARCH_RE = /\bENOEXEC\b|\bexec format error\b|\bBad CPU type in executable\b/i;
var PERMISSION_DENIED_RE = /\b(?:EPERM|EACCES)\b|\bOperation not permitted\b/i;
var KEYRING_AUTH_START = "ACP Request received: authenticate";
var KEYRING_LOADED_TOKEN_RE = /^I.* keyring\.go:\d+\] +keyringAuth: loaded token\b/m;
var KEYRING_NETWORK_FAIL_RE = /^W.* keyring\.go:\d+\] +keyringAuth: (?:token validation failed due to network error|timed out after )/m;
var SQLITE_DISK_FULL_RE = /\bSQLITE_FULL\b|database or disk is full/i;
var OS_DISK_FULL_RE = /\bENOSPC\b|no space left on device/i;
var INOTIFY_LIMIT_RE = /\binotify(?:_[a-z0-9_]+)?\b|\bfile watch(?:er)?s?\b|\buser limit on the total number of inotify watches\b/i;
var CERT_TRUST_RE = /\b(?:SELF_SIGNED_CERT_IN_CHAIN|DEPTH_ZERO_SELF_SIGNED_CERT|UNABLE_TO_VERIFY_LEAF_SIGNATURE|UNABLE_TO_GET_ISSUER_CERT_LOCALLY|UNABLE_TO_GET_ISSUER_CERT|CERT_UNTRUSTED|ERR_TLS_CERT_ALTNAME_INVALID)\b|x509:\s*certificate|\bcertificate verify failed\b/i;
var EMPTY_ENUM_RE = /GenerateContentRequest\.tools\[\d+\]\.function_declarations\[\d+\]\.parameters(?:\.[^\s\r\n:.]+)*\.properties\[([^\]\r\n\p{Cc}]+)\]\.enum\[\d+\]: cannot be empty\b/u;
var BOILERPLATE_ERROR_RE = /^(?:internal error|unknown error)$/i;
var INVALID_STREAM_CHUNK_RE = /\biterateResponseStream: invalid stream chunk:/;
var STREAM_IDLE_TIMEOUT_RE = /\brequest failed: stream idle timeout\b/;
var NETWORK_ISSUE_BANNER_RE = /There was a network issue connecting to the server, please try again\./;
var TRANSPORT_ERROR_LINE_RE = /\b(?:stream reading error|request failed: (?:Post|Get) "https?:\/\/[^"\n]{1,512}"): [^\n]{0,256}(?:unexpected EOF|(?<![A-Za-z0-9_])EOF|connection reset by peer|broken pipe|network is unreachable|no such host|TLS handshake timeout|i\/o timeout|context deadline exceeded|connection refused|use of closed network connection)(?![A-Za-z0-9_])/;
var CONNECTION_LOST_MESSAGES = /* @__PURE__ */ new Set([
	copy.error.networkError,
	copy.error.streamIdleTimeout,
	copy.error.connectionLost,
	copy.error.toolsDisconnected,
	copy.error.authOffline
]);
var HTTP_STATUS_RE = /\b(?:HTTP\s{0,8}[45]\d\d|Error\s{1,8}[45]\d\d|status(?:\s{1,8}code)?(?:\s{0,8}[=:]\s{0,8}|\s{1,8})[45]\d\d)\b|\(\s{0,8}code\s{1,8}[45]\d\d\s{0,8}\)/i;
var isHttp4xx5xx = (v) => typeof v === "number" ? Number.isInteger(v) && v >= 400 && v <= 599 : typeof v === "string" && /^[45]\d\d$/.test(v.trim());
function dataHasHttpStatus(data) {
	const rec = fields(data);
	if (!rec) return false;
	if (isHttp4xx5xx(rec.code) || isHttp4xx5xx(rec.status) || isHttp4xx5xx(rec.statusCode) || isHttp4xx5xx(rec.httpStatus)) return true;
	const err = fields(rec.error);
	return !!err && (isHttp4xx5xx(err.code) || isHttp4xx5xx(err.status) || isHttp4xx5xx(err.statusCode) || isHttp4xx5xx(err.httpStatus));
}
var hasHttpStatus = (text, code, data) => isHttp4xx5xx(code) || dataHasHttpStatus(data) || isHttp4xx5xx(parseErrorText(text).code) || HTTP_STATUS_RE.test(text);
var TAIL_HEADER_RE = /^==> [^\r\n]+ <==\r?\n?/gm;
var RAW_CONNECTION_LOST_RE = /\b(?:ECONNRESET|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|EPIPE|ERR_NETWORK|UND_ERR_SOCKET|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|socket hang up|connection reset by peer|connection refused|broken pipe|network is unreachable|no such host|TLS handshake timeout|i\/o timeout|unexpected EOF|use of closed network connection|stream idle timeout|fetch failed)\b/i;
function matchesPosixError(err, codes, pattern) {
	let cur = err;
	for (let depth = 0; cur != null && depth < 5; depth++) {
		if (typeof cur === "string") return pattern.test(cur);
		if (typeof cur !== "object") return false;
		const rec = cur;
		if (typeof rec.code === "string" && codes.includes(rec.code)) return true;
		if (typeof rec.message === "string" && pattern.test(rec.message)) return true;
		if (typeof rec.stderr === "string" && pattern.test(rec.stderr)) return true;
		cur = rec.cause;
	}
	return false;
}
function isWrongArchError(err) {
	return matchesPosixError(err, ["ENOEXEC"], WRONG_ARCH_RE);
}
function isPermissionDeniedError(err) {
	return matchesPosixError(err, ["EPERM", "EACCES"], PERMISSION_DENIED_RE);
}
function isServerOverloadFault(text, name) {
	if (!text && !name) return false;
	if (EXPLICIT_QUOTA_LIMIT_RE.test(text) || THIRD_PARTY_QUOTA_RE.test(text)) return false;
	if (name && EXPLICIT_QUOTA_LIMIT_RE.test(name)) return false;
	for (const json of errorJsonBodies(text)) {
		const err = fields(decode(json)?.error);
		if (!err) continue;
		const reasons = [
			err.type,
			err.code,
			err.status
		];
		if (reasons.some((r) => typeof r === "string" && /limit|quota/i.test(r))) return false;
		if (reasons.some((r) => SERVER_OVERLOAD_CODES.has(typeof r === "string" ? r.toLowerCase() : r))) return true;
	}
	if (name === "529" || /^OVERLOADED$/i.test(name ?? "")) return true;
	return SERVER_OVERLOAD_MARKER_RE.test(text);
}
function isCrashLogKeyringNetworkError(log) {
	if (!log) return false;
	let body = log;
	if (body.startsWith("DF ")) {
		const nl = body.indexOf("\n");
		body = nl < 0 ? "" : body.slice(nl + 1);
	}
	if (body.startsWith("LOG\n")) body = body.slice(4);
	else if (body === "LOG") body = "";
	if (!body) return false;
	const latest = body.split(TAIL_HEADER_RE).at(-1) ?? "";
	const idx = latest.lastIndexOf(KEYRING_AUTH_START);
	const slice = idx >= 0 ? latest.slice(idx) : latest;
	return KEYRING_LOADED_TOKEN_RE.test(slice) && KEYRING_NETWORK_FAIL_RE.test(slice);
}
function isConnectionLostMessage(message) {
	if (!message) return false;
	const trimmed = message.trim();
	if (!trimmed) return false;
	if (CONNECTION_LOST_MESSAGES.has(trimmed)) return true;
	if (hasHttpStatus(trimmed)) return false;
	return NETWORK_ISSUE_BANNER_RE.test(trimmed) || STREAM_IDLE_TIMEOUT_RE.test(trimmed) || TRANSPORT_ERROR_LINE_RE.test(trimmed) || RAW_CONNECTION_LOST_RE.test(trimmed);
}
function isDiskFullText(text) {
	if (SQLITE_DISK_FULL_RE.test(text)) return true;
	if (!OS_DISK_FULL_RE.test(text)) return false;
	if (!INOTIFY_LIMIT_RE.test(text)) return true;
	return lines(text).some((line) => OS_DISK_FULL_RE.test(line) && !INOTIFY_LIMIT_RE.test(line));
}
function isCrashLogDiskFull(raw, minAvailKb = 1024) {
	if (!raw) return false;
	let body = raw;
	if (body.startsWith("DF ")) {
		const nl = body.indexOf("\n");
		const head = (nl < 0 ? body : body.slice(0, nl)).slice(3).trim();
		if (/^\d+(?:\.\d+)?$/.test(head)) {
			const kb = Number(head);
			if (Number.isFinite(kb) && kb >= 0 && kb <= minAvailKb) return true;
		}
		body = nl < 0 ? "" : body.slice(nl + 1);
	}
	if (body.startsWith("LOG\n")) body = body.slice(4);
	else if (body === "LOG") body = "";
	return !!body && isDiskFullText(body);
}
function classifyProcessExit(code, stderr) {
	if (!stderr) return;
	if (code === 2) {
		const abort = stderr.lastIndexOf("\nSIGABRT: abort");
		const end = abort >= 0 ? abort : stderr.length;
		if (isDiskFullText(stderr.slice(Math.max(0, end - 8192), end))) return {
			message: copy.error.diskFull,
			broken: false,
			retry: false
		};
	}
	if (code !== null && code !== 0) {
		if (isWrongArchError(stderr)) return {
			message: copy.error.wrongArchitecture,
			broken: false,
			retry: false
		};
		if (isPermissionDeniedError(stderr)) return {
			message: copy.error.permissionDenied,
			broken: false,
			retry: false
		};
	}
}
function classifyStructured(failure, reason, now, reached = false, data) {
	const { text, code, name, detail } = failure;
	if (AUTH_GRANT_RE.test(text)) {
		const info = safeAuthReason(detail) || safeAuthReason(text);
		return {
			message: copy.error.signInRequired,
			broken: false,
			retry: false,
			signInRequired: true,
			...info && { detail: info }
		};
	}
	if (LICENSE_DENIED_RE.test(text)) return {
		message: copy.error.licenseDenied,
		broken: false,
		retry: false
	};
	if (isDiskFullText(text)) return {
		message: copy.error.diskFull,
		broken: false,
		retry: false
	};
	if (isWrongArchError(text)) return {
		message: copy.error.wrongArchitecture,
		broken: false,
		retry: false
	};
	if (isPermissionDeniedError(text)) return {
		message: copy.error.permissionDenied,
		broken: false,
		retry: false
	};
	if (INLINE_MEDIA_BUDGET_RE.test(text)) return {
		message: copy.error.inlineMediaBudgetExceeded,
		broken: true,
		retry: false
	};
	if (INCOMPLETE_TOOL_CALL_RE.test(text)) return {
		message: copy.error.providerTurnFailed,
		broken: false,
		retry: now !== void 0,
		resumeDelayMs: 0,
		keepProcess: true
	};
	const checkpoint = /\bcontext summarization: checkpoint step \d+ failed\b/.test(text);
	const broken = {
		message: copy.error.brokenSession,
		broken: true,
		retry: false
	};
	const quota = () => {
		const time = resetTime(text, now);
		if (checkpoint && time !== void 0 && now !== void 0 && Date.parse(time) <= now) return broken;
		return {
			message: THIRD_PARTY_QUOTA_RE.test(text) ? copy.error.thirdPartyUsageLimit(time, now) : copy.error.usageLimit(time, now),
			broken: checkpoint,
			retry: false,
			quota: true
		};
	};
	if (reason === "refusal" || /\breason:QUOTA_EXHAUSTED\b|\\?"reason\\?"\s*:\s*\\?"QUOTA_EXHAUSTED\\?"/.test(text)) return quota();
	if (/\bmessages\.\d+\.content\.\d+(?:\.thinking\.signature: Field required|: Invalid \x60signature\x60 in \x60thinking\x60 block)/.test(text) || malformed(failure)) return broken;
	const ver = verificationUrl(text);
	if (ver) return {
		message: copy.error.accountVerification,
		broken: checkpoint,
		retry: false,
		verificationRequired: true,
		...ver.url && { verificationUrl: ver.url }
	};
	if (isServerOverloadFault(text, name)) return {
		message: copy.error.serverOverloaded,
		broken: false,
		retry: false
	};
	if (code === "429" || name === "RESOURCE_EXHAUSTED" || /(?<![A-Z_])(?:RESOURCE_EXHAUSTED|NON_RETRYABLE_QUOTA_EXCEEDED)\b/.test(text) || THIRD_PARTY_QUOTA_RE.test(text)) return quota();
	if (checkpoint) return broken;
	if (text.includes("failed to fetch BAIC admin controls: fetching BAIC config: context deadline exceeded")) return {
		message: copy.error.baicTimeout,
		broken: false,
		retry: now !== void 0
	};
	const prop = (EMPTY_ENUM_RE.exec(detail ?? "") ?? EMPTY_ENUM_RE.exec(text))?.[1]?.trim();
	if (prop) return {
		message: copy.error.emptyMcpEnum(prop.length > 120 ? cut(prop, 119) + "…" : prop),
		broken: false,
		retry: false
	};
	if (INVALID_STREAM_CHUNK_RE.test(text)) return {
		message: copy.error.invalidStreamChunk,
		broken: false,
		retry: now !== void 0
	};
	const httpStatus = hasHttpStatus(text, code, data);
	if (!httpStatus && STREAM_IDLE_TIMEOUT_RE.test(text)) return {
		message: copy.error.streamIdleTimeout,
		broken: false,
		retry: now !== void 0 && reached,
		connectionLost: true
	};
	if (CERT_TRUST_RE.test(text)) return {
		message: copy.error.tlsUntrusted,
		broken: false,
		retry: false
	};
	if (!httpStatus && (NETWORK_ISSUE_BANNER_RE.test(text) || TRANSPORT_ERROR_LINE_RE.test(text))) return {
		message: copy.error.networkError,
		broken: false,
		retry: now !== void 0 && reached,
		connectionLost: true
	};
}
function classifyAcpRpcError(code, data, text = "", now, activeModel) {
	if (code === -32003) {
		const reset = parseIsoDateTime(fields(data)?.resetsAt) ?? (text ? resetTime(text, now) : void 0);
		return {
			message: text && THIRD_PARTY_QUOTA_RE.test(text) ? copy.error.thirdPartyUsageLimit(reset, now) : copy.error.usageLimit(reset, now),
			broken: false,
			retry: false,
			quota: true,
			keepProcess: true
		};
	}
	return text ? classifyErrorText(text, now, activeModel, data) : void 0;
}
function classifyErrorText(text, now, activeModel, data) {
	const failure = parseErrorText(text);
	const structured = classifyStructured(failure, "", now, false, data);
	if (structured) return structured;
	const message = providerFailureMessage(failure.detail ?? text);
	if (isModelNotFoundError(text, activeModel, failure.code, failure.name)) return {
		message: message && !BOILERPLATE_ERROR_RE.test(message) ? message : copy.error.settingNotOffered,
		broken: false,
		retry: false,
		modelUnavailable: activeModel.trim()
	};
	if (!message || BOILERPLATE_ERROR_RE.test(message)) return;
	return {
		message,
		broken: false,
		retry: false,
		...hasHttpStatus(text, failure.code, data) ? { connectionLost: false } : isConnectionLostMessage(text) ? { connectionLost: true } : {}
	};
}
function turnFailure(reason, step, now, answered = false, activeModel, completedPlannerResponse) {
	const failure = readError(step);
	const structured = classifyStructured(failure, reason, now, !!step?.reached);
	if (structured) return structured;
	if (step?.type !== 17) return;
	const modelMissing = isModelNotFoundError(failure.text, activeModel, failure.code, failure.name);
	const retry404 = failure.code === "404" && (step.reached || answered);
	const plannerDone = Boolean(completedPlannerResponse ?? step.completedPlannerResponse);
	const retry401 = failure.code === "401" && plannerDone;
	const retry = !modelMissing && now !== void 0 && (retry404 || retry401);
	const httpStatus = hasHttpStatus(failure.text, failure.code);
	return {
		message: providerFailureMessage(failure.detail ?? "") || copy.error.providerTurnFailed,
		broken: false,
		retry,
		...httpStatus ? { connectionLost: false } : isConnectionLostMessage(failure.text) ? { connectionLost: true } : {},
		...retry && retry401 && { resumeDelayMs: AUTH_RESUME_DELAY_MS },
		...modelMissing && activeModel && { modelUnavailable: activeModel.trim() }
	};
}
var isSilentEmptyTurn = ({ sawOutput, hasUsage, before, after, slashCommand }) => !slashCommand && !sawOutput && !hasUsage && !!before && !!after && sameLog(before, after) && after.type === 14 && !after.reached && after.max === before.max + 1;
var isCorroboratedLostConnection = ({ text, sawTool, after }) => !sawTool && !!after && !after.reached && text.trim().startsWith("Agent connection was lost and could not be re-established:");
var CLOSE_EXIT_TIMEOUT_MS = 5e3;
var AgyError = class extends Error {};
var SetupTimeoutError = class extends AgyError {
	constructor() {
		super(copy.error.setupTimeout);
	}
};
var DiskFullError = class extends AgyError {
	constructor() {
		super(copy.error.diskFull);
	}
};
var ProcessExited = class extends AgyError {
	code;
	stderr;
	constructor(code, stderr) {
		super(code !== null && code !== 0 ? copy.error.processDisconnectedWithCode(code) : copy.error.processDisconnected);
		this.code = code;
		this.stderr = stderr;
	}
};
var SignInRequired = class extends AgyError {
	detail;
	constructor(detail) {
		const clean = safeAuthReason(detail);
		super(clean ? `${copy.error.signInRequired} ${clean}` : copy.error.signInRequired);
		this.detail = clean;
	}
};
var AccountVerificationRequired = class extends AgyError {
	url;
	constructor(url) {
		super(copy.error.accountVerification);
		this.url = url;
	}
};
var ModelUnavailableError = class extends AgyError {
	model;
	constructor(model, message = copy.error.settingNotOffered) {
		super(message);
		this.model = model;
	}
};
var AcpError = class extends AgyError {
	code;
	method;
	detail;
	data;
	constructor(code, method, detail = "", data) {
		super(code === -32e3 ? copy.error.signInRequired : method === "authenticate" ? copy.error.authFailed : copy.error.acpRejected(method, code));
		this.code = code;
		this.method = method;
		this.detail = detail;
		this.data = data;
	}
};
var disconnectedError = () => new AgyError(copy.error.processDisconnected);
var DATA_KEYS = [
	"details",
	"detail",
	"error",
	"error_subtype",
	"error_description",
	"message"
];
var GENERIC_ACP_RE = /^(?:invalid params|internal error|unknown error|authentication failed)$/i;
var MAX_STRAY_LINES = 100;
var MAX_STDERR_CHARS = 2048;
var MAX_STDERR_LINES = 10;
var MAX_STDERR_LINE_CHARS = 512;
var MAX_STDOUT_LINE_CHARS = 134217728;
var OVERFLOW_HEAD_CHARS = 256;
var OMITTED_STDERR_LINE = "[omitted long stderr line]";
var WRITE_CHUNK_CHARS = 262144;
function readJsonStringToken(text, start) {
	let i = start + 1;
	while (i < text.length) {
		const ch = text[i];
		if (ch === "\\") {
			i += 2;
			continue;
		}
		if (ch === "\"") try {
			const value = JSON.parse(text.slice(start, i + 1));
			return typeof value === "string" ? {
				value,
				next: i + 1
			} : void 0;
		} catch {
			return;
		}
		i++;
	}
}
function skipJsonValue(text, start) {
	const ch = text[start];
	if (ch === "\"") return readJsonStringToken(text, start)?.next;
	if (ch === "{" || ch === "[") {
		let depth = 0, quoted = false;
		for (let i = start; i < text.length; i++) {
			const c = text[i];
			if (quoted) {
				if (c === "\\") i++;
				else if (c === "\"") quoted = false;
			} else if (c === "\"") quoted = true;
			else if (c === "{" || c === "[") depth++;
			else if ((c === "}" || c === "]") && --depth === 0) return i + 1;
		}
		return;
	}
	let i = start;
	while (i < text.length && text[i] !== "," && text[i] !== "}" && !/\s/.test(text[i])) i++;
	return i > start && i < text.length ? i : void 0;
}
function sniffOverflowFrame(head) {
	let i = 0;
	while (i < head.length && /\s/.test(head[i])) i++;
	if (head[i] !== "{") return { kind: "unknown" };
	i++;
	let foundId;
	while (i < head.length) {
		while (i < head.length && (/\s/.test(head[i]) || head[i] === ",")) i++;
		if (i >= head.length || head[i] === "}") break;
		if (head[i] !== "\"") break;
		const key = readJsonStringToken(head, i);
		if (!key) break;
		i = key.next;
		while (i < head.length && /\s/.test(head[i])) i++;
		if (head[i] !== ":") break;
		i++;
		while (i < head.length && /\s/.test(head[i])) i++;
		if (i >= head.length) break;
		if (key.value === "method" || key.value === "params") return { kind: "notification" };
		if (key.value === "id") {
			if (head[i] === "\"") {
				const str = readJsonStringToken(head, i);
				if (!str) break;
				foundId = str.value;
				i = str.next;
				continue;
			}
			const num = /^-?(?:0|[1-9]\d*)(?=[,\s}])/.exec(head.slice(i));
			if (!num) break;
			const parsed = Number(num[0]);
			if (Number.isSafeInteger(parsed)) foundId = parsed;
			i += num[0].length;
			continue;
		}
		const next = skipJsonValue(head, i);
		if (next === void 0) break;
		i = next;
	}
	return foundId !== void 0 ? {
		kind: "id",
		id: foundId
	} : { kind: "unknown" };
}
function awaitHold(hold, signal) {
	if (signal.aborted) return Promise.resolve(false);
	return new Promise((resolve, reject) => {
		const onAbort = () => resolve(false);
		signal.addEventListener("abort", onAbort, { once: true });
		hold(signal).then((value) => {
			signal.removeEventListener("abort", onAbort);
			resolve(value);
		}, (err) => {
			signal.removeEventListener("abort", onAbort);
			if (signal.aborted) resolve(false);
			else reject(err);
		});
	});
}
async function* frameChunks(line, signal, submitted) {
	for (let off = 0; off < line.length;) {
		signal.throwIfAborted();
		let end = Math.min(off + WRITE_CHUNK_CHARS, line.length);
		if (end < line.length && (line.charCodeAt(end - 1) & 64512) === 55296) end--;
		if (end === line.length) submitted?.();
		yield line.slice(off, end);
		off = end;
	}
}
function acpErrorText(error) {
	const parts = [], seen = /* @__PURE__ */ new Set();
	const add = (v) => {
		const s = typeof v === "string" ? v.trim() : "";
		if (s && !seen.has(s)) {
			seen.add(s);
			parts.push(s);
		}
	};
	const data = error.data;
	if (typeof data === "string") add(data);
	else if (data && typeof data === "object" && !Array.isArray(data)) {
		const rec = data;
		for (const k of DATA_KEYS) {
			const v = rec[k];
			if (typeof v === "string") add(v);
			else if (k === "error" && v && typeof v === "object" && !Array.isArray(v)) {
				const err = v;
				if (typeof err.status === "string" && typeof err.code === "number") add(`${err.status} (code ${err.code}): ${typeof err.message === "string" && err.message.trim() ? err.message.trim() : err.status}`);
				else add(err.message);
				if (Array.isArray(err.details)) try {
					add(JSON.stringify({ error: err }));
				} catch {}
			}
		}
	}
	const detail = error.detail.trim();
	if (detail && (!parts.length || !GENERIC_ACP_RE.test(detail)) && !seen.has(detail)) parts.unshift(detail);
	return parts.join("\n");
}
var isNoBrowserError = (e) => e instanceof AcpError && e.code === -32603 && e.detail.startsWith("No browser is available here");
function verificationChallenge(error) {
	if (error instanceof AccountVerificationRequired) return error;
	if (!(error instanceof AcpError)) return;
	const text = acpErrorText(error);
	if (!text || isDiskFullText(text) || isMcpInitFailure(error) || isLicenseDeniedText(text)) return;
	const ver = verificationUrl(text);
	if (ver) return new AccountVerificationRequired(ver.url);
}
var isSignInRequired = (e) => e instanceof SignInRequired || isNoBrowserError(e) || e instanceof AcpError && e.method !== "logout" && !verificationChallenge(e) && (e.code === -32e3 || AUTH_GRANT_RE.test(acpErrorText(e)));
var isDiskFullError = (e) => e instanceof DiskFullError || (e instanceof ProcessExited ? classifyProcessExit(e.code, e.stderr)?.message === copy.error.diskFull : e instanceof AcpError ? isDiskFullText(acpErrorText(e)) : isDiskFullText(e instanceof Error ? e.message : ""));
var UNEXPECTED_EXIT_RE = /exited unexpectedly/i;
function isCrashLogCandidate(e) {
	return !isDiskFullError(e) && (e instanceof ProcessExited && e.code !== 0 || e instanceof AcpError && e.code === -32603 && UNEXPECTED_EXIT_RE.test(acpErrorText(e)));
}
var isMcpInitFailure = (e) => e instanceof AcpError && e.code === -32603 && /\bMCP\s+\S[^\r\n]*\s+initialize failed\b/i.test(acpErrorText(e));
var isMissingSessionError = (e) => !isDiskFullError(e) && !isMcpInitFailure(e) && e instanceof AcpError && (e.code === -32002 || e.code === -32603 && /^Failed to read session\b/.test(e.detail));
var isResumeConnectionLoss = (error, reason) => error !== void 0 && error === reason && !(error instanceof SetupTimeoutError);
var BLOCKED_RE = /waiting for a permission or question answer|send session\/cancel/i;
function isPromptBlockedError(error) {
	if (!(error instanceof AcpError)) return BLOCKED_RE.test(error instanceof Error ? error.message : String(error));
	if (BLOCKED_RE.test(error.detail)) return true;
	try {
		return BLOCKED_RE.test(typeof error.data === "string" ? error.data : JSON.stringify(error.data) ?? "");
	} catch {
		return false;
	}
}
function signInDetail(error) {
	if (error instanceof SignInRequired) return error.detail;
	if (error instanceof AcpError) return safeAuthReason(acpErrorText(error));
	return "";
}
function authFailure(error) {
	const verification = verificationChallenge(error);
	if (verification) return verification;
	if (isSignInRequired(error)) return error instanceof SignInRequired ? error : new SignInRequired(error instanceof AcpError ? acpErrorText(error) : void 0);
	if (!(error instanceof AcpError)) return error;
	if (error.code === -32602) return new AgyError(copy.error.credentialsRejected);
	const detail = safeAuthReason(acpErrorText(error));
	return new AgyError(detail ? `${copy.error.authFailed} ${detail}` : copy.error.authFailed);
}
function createAcp(update, disconnected, requestChanged) {
	const life = new AbortController(), requests = /* @__PURE__ */ new Map(), inbound = /* @__PURE__ */ new Map();
	const permitted = /* @__PURE__ */ new Map(), holds = /* @__PURE__ */ new Map(), open = /* @__PURE__ */ new Map();
	let id = 0, launch, child, phase = "idle";
	const isClosing = () => phase === "closing" || phase === "closed";
	const isStopping = () => phase === "exiting_grace" || isClosing();
	let ended = false, watchFailed = false, exitedPromise;
	let exiting, exitFallback, releaseGrace;
	let closing, writeQueue = Promise.resolve(), stray = 0;
	let stdoutLine = {
		kind: "normal",
		chunks: [],
		chars: 0
	};
	let stderrLines = [], stderrChars = 0, stderrPending = "", stderrOverflow = false, stderrOverflowTail = "", preAbortStderr = "";
	const stderrRedactor = createLineRedactor();
	function pushStderrLine(line) {
		if (!line) return;
		if (!preAbortStderr && /^SIGABRT: abort\b/.test(line) && stderrLines.length) preAbortStderr = stderrLines.join("\n");
		const stored = line.length > MAX_STDERR_CHARS ? OMITTED_STDERR_LINE : line;
		stderrLines.push(stored);
		stderrChars += stored.length;
		while (stderrLines.length > MAX_STDERR_LINES || stderrChars + Math.max(0, stderrLines.length - 1) > MAX_STDERR_CHARS) {
			const dropped = stderrLines.shift();
			if (dropped === void 0) break;
			stderrChars -= dropped.length;
		}
	}
	function commitPendingStderr() {
		if (stderrOverflow) {
			const tail = stderrRedactor.sanitizeOverflowTail(stderrOverflowTail);
			stderrPending = "";
			stderrOverflow = false;
			stderrOverflowTail = "";
			stderrRedactor.observeOmitted(tail);
			pushStderrLine(OMITTED_STDERR_LINE);
			return;
		}
		if (!stderrPending) return;
		const line = stderrRedactor.redactLine(stderrPending);
		stderrPending = "";
		pushStderrLine(line);
	}
	function resetStderr() {
		stderrLines = [];
		stderrChars = 0;
		stderrPending = "";
		stderrOverflow = false;
		stderrOverflowTail = "";
		preAbortStderr = "";
		stderrRedactor.reset();
	}
	function drainStderrTail() {
		commitPendingStderr();
		const tail = stderrLines.join("\n");
		const diag = preAbortStderr ? `${preAbortStderr}\nSIGABRT: abort` : tail;
		resetStderr();
		return {
			tail,
			diag
		};
	}
	function appendStderrPiece(piece) {
		if (!piece) return;
		if (stderrOverflow) {
			const next = piece.length >= 96 ? piece.slice(-96) : stderrOverflowTail.slice(-(96 - piece.length)) + piece;
			stderrOverflowTail = stderrRedactor.sanitizeOverflowTail(next);
			return;
		}
		if (stderrPending.length + piece.length > MAX_STDERR_LINE_CHARS) {
			const next = piece.length >= 96 ? piece.slice(-96) : stderrPending.slice(-(96 - piece.length)) + piece;
			stderrOverflowTail = stderrRedactor.sanitizeOverflowTail(next);
			stderrPending = "";
			stderrOverflow = true;
		} else stderrPending += piece;
	}
	function stderr(chunk) {
		if (!chunk || phase === "closed") return;
		let start = 0;
		for (let i = 0; i < chunk.length; i++) {
			const ch = chunk.charCodeAt(i);
			if (ch === 10 || ch === 13) {
				if (i > start) appendStderrPiece(chunk.slice(start, i));
				commitPendingStderr();
				start = i + 1;
			}
		}
		if (start < chunk.length) appendStderrPiece(chunk.slice(start));
	}
	function trackExit(proc) {
		if (exitedPromise) return exitedPromise;
		exitedPromise = proc.exited.then(() => {
			ended = true;
		}, () => {
			watchFailed = true;
		});
		return exitedPromise;
	}
	function rejectOverflowedRequest(head, fromSettle = false) {
		const frame = sniffOverflowFrame(head);
		if (frame.kind === "notification") return;
		if (frame.kind === "id") {
			const reqId = typeof frame.id === "number" ? frame.id : typeof frame.id === "string" && /^\d+$/.test(frame.id) ? Number(frame.id) : void 0;
			if (reqId === void 0) return;
			const req = requests.get(reqId);
			if (!req) return;
			requests.delete(reqId);
			req.reject(new AgyError(copy.error.responseTooLarge));
			return;
		}
		if (!fromSettle && requests.size > 0) closeQuietly("after an uncorrelatable oversized ACP response", new AgyError(copy.error.responseTooLarge));
	}
	function collectOverflowHead(segment) {
		let head = "";
		if (stdoutLine.kind === "normal") for (const c of stdoutLine.chunks) {
			head += c.slice(0, OVERFLOW_HEAD_CHARS - head.length);
			if (head.length >= OVERFLOW_HEAD_CHARS) break;
		}
		if (head.length < OVERFLOW_HEAD_CHARS) head += segment.slice(0, OVERFLOW_HEAD_CHARS - head.length);
		return head;
	}
	function releaseInboundOpen(entry) {
		if (!entry.counted) return;
		entry.counted = false;
		const count = open.get(entry.sid);
		if (!count) return;
		if (count === 1) open.delete(entry.sid);
		else open.set(entry.sid, count - 1);
		requestChanged?.(entry.sid, true);
	}
	function settle(reason) {
		if (!life.signal.aborted) life.abort(reason);
		if (stdoutLine.kind === "overflowing") rejectOverflowedRequest(stdoutLine.head, true);
		stdoutLine = {
			kind: "normal",
			chunks: [],
			chars: 0
		};
		for (const entry of inbound.values()) if (entry.phase === "pending") {
			entry.phase = "cancelled";
			entry.abort.abort(reason);
		}
		inbound.clear();
		for (const r of requests.values()) r.reject(reason);
		requests.clear();
		permitted.clear();
		holds.clear();
		open.clear();
		stray = 0;
	}
	function finish(reason) {
		if (phase === "closed") return;
		phase = "closed";
		child = void 0;
		resetStderr();
		disconnected(reason);
	}
	function close(reason) {
		if (phase === "closed") return Promise.resolve();
		if (closing) return closing;
		phase = "closing";
		const failure = life.signal.reason ?? reason ?? exitFallback ?? disconnectedError();
		settle(failure);
		releaseGrace?.();
		closing = Promise.resolve().then(async () => {
			const proc = child ?? await launch?.catch(() => void 0);
			if (proc && !ended) {
				const waitExit = trackExit(proc);
				try {
					await proc.kill();
				} catch (err) {
					if (!ended) throw err;
				}
				if (!ended && !watchFailed) {
					let timer;
					const timedOut = await Promise.race([waitExit.then(() => false), new Promise((resolve) => {
						timer = setTimeout(() => resolve(true), CLOSE_EXIT_TIMEOUT_MS);
					})]);
					clearTimeout(timer);
					if (timedOut) watchFailed = true;
				}
			}
			finish(failure);
		}).finally(() => {
			closing = void 0;
		});
		return closing;
	}
	const closeQuietly = (ctx, reason) => {
		close(reason).catch(() => console.warn(`Antigravity could not close ${ctx}.`));
	};
	function awaitExit(error) {
		if (!exiting) {
			if (phase !== "closing" && phase !== "closed") phase = "exiting_grace";
			exitFallback = error;
			exiting = new Promise((resolve) => {
				const done = () => {
					clearTimeout(timer);
					releaseGrace = void 0;
					resolve(life.signal.reason ?? error);
				};
				const fail = () => {
					closeQuietly("after a connection failure", error);
					done();
				};
				const timer = setTimeout(fail, 250);
				releaseGrace = done;
				if (!child || ended || watchFailed) fail();
			});
		}
		return exiting;
	}
	function write(frame, signal, submitted) {
		const task = writeQueue.then(async () => {
			if (exiting) throw await exiting;
			life.signal.throwIfAborted();
			signal?.throwIfAborted();
			if (!child) throw disconnectedError();
			const proc = child, combined = signal ? AbortSignal.any([signal, life.signal]) : life.signal;
			try {
				const msg = frame();
				if (msg === void 0) return;
				const line = JSON.stringify({
					jsonrpc: "2.0",
					...msg
				}) + "\n";
				if (proc.writeStream) await withSignal(proc.writeStream(frameChunks(line, combined, submitted)), combined);
				else if (line.length <= WRITE_CHUNK_CHARS) {
					combined.throwIfAborted();
					submitted?.();
					await withSignal(proc.write(line), combined);
				} else for await (const chunk of frameChunks(line, combined, submitted)) await withSignal(proc.write(chunk), combined);
			} catch (err) {
				if (life.signal.aborted) throw life.signal.reason;
				if (signal?.aborted) {
					closeQuietly("after an aborted write");
					throw err;
				}
				throw await awaitExit(err instanceof Error ? err : disconnectedError());
			}
		});
		writeQueue = task.catch(() => void 0);
		return task;
	}
	function dispatch(frame) {
		const { method, id: frameId, params = {} } = frame;
		if (typeof method === "string") {
			if (frameId == null) {
				if (method === "session/update") {
					update(params ?? {});
					return;
				}
				if (method === "$/cancel_request" && params?.requestId !== void 0 && params?.requestId !== null) {
					const entry = inbound.get(String(params.requestId));
					if (entry && entry.phase === "pending") {
						entry.phase = "cancelled";
						inbound.delete(entry.key);
						entry.abort.abort(new AgyError("Request cancelled"));
						releaseInboundOpen(entry);
						write(() => ({
							id: entry.id,
							error: {
								code: -32800,
								message: "Request cancelled"
							}
						})).catch(() => closeQuietly("after cancel_request reply failed"));
					}
				}
				return;
			}
			const key = String(frameId);
			if (method !== "session/request_permission") {
				const entry = {
					key,
					id: frameId,
					sid: "",
					abort: new AbortController(),
					phase: "pending",
					counted: false
				};
				inbound.set(key, entry);
				write(() => {
					if (entry.phase !== "pending") return;
					entry.phase = "replied";
					inbound.delete(key);
					return {
						id: frameId,
						error: {
							code: -32601,
							message: "Unsupported client method"
						}
					};
				}).finally(() => {
					if (inbound.get(key) === entry) inbound.delete(key);
				}).catch(() => closeQuietly("after unsupported method reply"));
				return;
			}
			const sid = params?.sessionId, current = permitted.get(sid), hold = !current ? holds.get(sid) : void 0;
			const entry = {
				key,
				id: frameId,
				sid,
				abort: new AbortController(),
				phase: "pending",
				counted: true
			};
			inbound.set(key, entry);
			open.set(sid, (open.get(sid) ?? 0) + 1);
			requestChanged?.(sid, false);
			const answer = async () => {
				const turn = hold ? await awaitHold(hold, entry.abort.signal) ? permitted.get(sid) : void 0 : current;
				if (entry.phase !== "pending") return;
				return write(() => {
					if (entry.phase !== "pending") return;
					entry.phase = "replied";
					inbound.delete(key);
					return {
						id: frameId,
						result: { outcome: turn && permitted.get(sid) === turn ? allow(params, turn) : { outcome: "cancelled" } }
					};
				});
			};
			answer().finally(() => {
				if (inbound.get(key) === entry) inbound.delete(key);
				releaseInboundOpen(entry);
			}).catch(() => closeQuietly("after a permission reply failed"));
			return;
		}
		const req = requests.get(frameId);
		if (!req) return;
		requests.delete(frameId);
		if (!frame.error && (!frame.result || typeof frame.result !== "object")) return req.reject(/* @__PURE__ */ new Error("Antigravity returned an invalid response."));
		try {
			req.acknowledge();
		} catch (err) {
			return req.reject(err);
		}
		if (frame.error) req.reject(frame.error);
		else req.resolve(frame.result);
	}
	function stdout(chunk) {
		if (life.signal.aborted || isStopping()) return;
		let start = 0;
		for (let nl = chunk.indexOf("\n"); nl >= 0; nl = chunk.indexOf("\n", start)) {
			if (stdoutLine.kind === "overflowing") {
				const { head } = stdoutLine;
				stdoutLine = {
					kind: "normal",
					chunks: [],
					chars: 0
				};
				stray = 0;
				start = nl + 1;
				console.warn("Antigravity dropped an oversized ACP stdout line.");
				rejectOverflowedRequest(head);
				if (life.signal.aborted || isStopping()) return;
				continue;
			}
			const segLen = nl - start;
			if (stdoutLine.chars + segLen > MAX_STDOUT_LINE_CHARS) {
				const head = collectOverflowHead(chunk.slice(start, Math.min(nl, start + OVERFLOW_HEAD_CHARS)));
				stdoutLine = {
					kind: "normal",
					chunks: [],
					chars: 0
				};
				stray = 0;
				start = nl + 1;
				console.warn("Antigravity dropped an oversized ACP stdout line.");
				rejectOverflowedRequest(head);
				if (life.signal.aborted || isStopping()) return;
				continue;
			}
			let line;
			if (stdoutLine.chunks.length === 0) line = chunk.slice(start, nl);
			else {
				stdoutLine.chunks.push(chunk.slice(start, nl));
				line = stdoutLine.chunks.join("");
				stdoutLine.chunks.length = 0;
				stdoutLine.chars = 0;
			}
			start = nl + 1;
			if (!line || line.charCodeAt(0) !== 123 && !line.trim()) continue;
			let parsed;
			try {
				parsed = JSON.parse(line);
			} catch {
				parsed = void 0;
			}
			const msg = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : void 0;
			if (!msg || typeof msg.method !== "string" && !("id" in msg)) {
				console.warn("Antigravity skipped a non-ACP stdout line.");
				if (++stray > MAX_STRAY_LINES) {
					awaitExit(/* @__PURE__ */ new Error("Antigravity sent an invalid ACP message."));
					return;
				}
				continue;
			}
			stray = 0;
			dispatch(msg);
			if (life.signal.aborted || isStopping()) return;
		}
		if (start < chunk.length && stdoutLine.kind === "normal") {
			const remLen = chunk.length - start;
			if (stdoutLine.chars + remLen > MAX_STDOUT_LINE_CHARS) stdoutLine = {
				kind: "overflowing",
				head: collectOverflowHead(chunk.slice(start, Math.min(chunk.length, start + OVERFLOW_HEAD_CHARS)))
			};
			else {
				stdoutLine.chunks.push(chunk.slice(start));
				stdoutLine.chars += remLen;
			}
		}
	}
	async function call(method, params, signal, onWritten, beforeWrite) {
		life.signal.throwIfAborted();
		signal?.throwIfAborted();
		if (exiting) throw await withSignal(exiting, signal);
		const frameId = ++id, checkpoint = Boolean(onWritten);
		let began = false, submitted = false, req;
		const acknowledge = () => {
			if (!submitted) return;
			const cb = onWritten;
			onWritten = void 0;
			cb?.();
		};
		const response = new Promise((resolve, reject) => {
			req = {
				resolve,
				reject,
				acknowledge
			};
		});
		const cancel = () => {
			requests.delete(frameId);
			req.reject(signal?.reason);
		};
		requests.set(frameId, req);
		signal?.addEventListener("abort", cancel, { once: true });
		const written = write(() => {
			const declined = beforeWrite?.();
			if (declined) {
				requests.delete(frameId);
				req.reject(declined);
				return;
			}
			began = true;
			return {
				id: frameId,
				method,
				params
			};
		}, signal, () => {
			submitted = true;
		}).then(acknowledge);
		written.catch((err) => {
			requests.get(frameId)?.reject(err);
			if (!signal?.aborted || began) closeQuietly("after write failure");
		});
		try {
			const res = await response;
			if (checkpoint && began) await written;
			return res;
		} catch (err) {
			if (checkpoint && began) await written.catch(() => void 0);
			const remote = err;
			if (!(err instanceof Error) && typeof remote?.code === "number") throw new AcpError(remote.code, method, typeof remote.message === "string" ? remote.message : "", remote.data);
			throw err;
		} finally {
			requests.delete(frameId);
			signal?.removeEventListener("abort", cancel);
		}
	}
	async function start(spawn, cwd, { args, env }, agent, makeRoom) {
		life.signal.throwIfAborted();
		if (phase !== "idle") throw disconnectedError();
		phase = "spawning";
		launch = spawn("agy", {
			args,
			env,
			cwd,
			...agent && {
				agentCredential: true,
				secrets: ["agent-env"],
				envAgent: agent.pubkey
			},
			...makeRoom && { makeRoom },
			onStdout: stdout,
			onStderr: stderr
		});
		try {
			child = await launch;
		} catch (err) {
			const reason = err instanceof Error ? err : disconnectedError();
			settle(reason);
			if (!isClosing()) finish(reason);
			throw err;
		}
		trackExit(child);
		child.exited.then((code) => {
			ended = true;
			const unexpected = !isClosing();
			const { tail, diag } = unexpected ? drainStderrTail() : {
				tail: "",
				diag: ""
			};
			const reason = life.signal.reason ?? new ProcessExited(code, diag || void 0);
			settle(reason);
			releaseGrace?.();
			if (unexpected) console.warn("[antigravity] agy exited unexpectedly", {
				code,
				...tail && { stderr: tail }
			});
			resetStderr();
			if (!isClosing()) finish(reason);
		}, () => {
			watchFailed = true;
			closeQuietly("after exit watch failure");
		});
		life.signal.throwIfAborted();
		if (agent) {
			phase = "binding_credential";
			if (typeof child.actAs !== "function") {
				const reason = new AgyError(copy.error.credentialBindFailed);
				await close(reason).catch(() => console.warn("Antigravity could not close after missing actAs."));
				throw reason;
			}
			try {
				await withSignal(child.actAs(agent), life.signal);
			} catch (err) {
				await close(err instanceof Error ? err : disconnectedError()).catch(() => console.warn("Antigravity could not close after actAs failure."));
				throw err;
			}
			life.signal.throwIfAborted();
		}
		phase = "initializing";
		const hello = await call("initialize", {
			protocolVersion: 2,
			clientInfo: {
				name: "buzz",
				version: "1"
			},
			clientCapabilities: {
				fs: {
					readTextFile: false,
					writeTextFile: false
				},
				terminal: false,
				session: {
					notices: {},
					compaction: {}
				}
			}
		});
		if (phase === "initializing" && !life.signal.aborted) phase = "connected";
		return hello;
	}
	return {
		start,
		close,
		call,
		get connected() {
			return !isStopping() && !life.signal.aborted;
		},
		get gone() {
			return life.signal;
		},
		get childExited() {
			return ended;
		},
		get pendingExit() {
			return ended ? void 0 : exitedPromise;
		},
		hasOpenAgentRequests: (sid) => open.has(sid),
		allowWhile(sid, signal) {
			const prev = permitted.get(sid);
			permitted.set(sid, signal);
			return () => {
				if (permitted.get(sid) === signal) {
					if (prev && !prev.aborted) permitted.set(sid, prev);
					else permitted.delete(sid);
				}
			};
		},
		disallow(sid) {
			permitted.delete(sid);
			holds.delete(sid);
		},
		holdPermissions(sid, hold) {
			if (hold) holds.set(sid, hold);
			else holds.delete(sid);
		},
		notify: (method, params) => write(() => ({
			method,
			params
		}))
	};
}
// src/account.ts
var AuthOfflineError = class extends AgyError {
	constructor() {
		super(copy.error.authOffline);
	}
};
async function upgradeAuthOffline(setupFolder, folder, err, signal, helper = false) {
	if (!setupFolder || !isSignInRequired(err) || signal?.aborted) return err;
	const target = (helper ? "helper/" : "") + dataFolderPath(folder ?? { kind: "shared" });
	const timeout = AbortSignal.timeout(2e3);
	return isCrashLogKeyringNetworkError(await withSignal(setupFolder(`crash-log\n${target}\n`).catch(() => null), signal ? AbortSignal.any([signal, timeout]) : timeout).catch(() => null)) ? new AuthOfflineError() : err;
}
var SESSION_CLOSE_TIMEOUT_MS = 1e4;
var MODELS_STALE_MS = 18e5;
var SETUP_INACTIVITY_MS = 9e4;
var SETUP_MAX_MS = 6e5;
var BG_REFRESH_BACKOFF_MS = 6e4;
var CONFIRM_PROBE_TIMEOUT_MS = 3e4;
var SHELL_KEY_TTL_MS = 3e5;
var empty$1 = Object.freeze({ models: [] });
var trim$1 = (v) => typeof v === "string" ? v.trim() : "";
var same = (a, b) => a.method === b.method && a.project === b.project && a.location === b.location;
var sameChoices = (a, b) => {
	if (a === b) return true;
	if (!a || !b || a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) if (a[i].id !== b[i].id || a[i].label !== b[i].label) return false;
	return true;
};
var sameOffered = (a, b) => {
	if (a === b) return true;
	if (a.defaultModel !== b.defaultModel || a.models.length !== b.models.length) return false;
	for (let i = 0; i < a.models.length; i++) {
		const x = a.models[i], y = b.models[i];
		if (x.id !== y.id || x.label !== y.label || !sameChoices(x.efforts, y.efforts)) return false;
	}
	return true;
};
var localError = (e) => e instanceof AgyError && !(e instanceof AcpError || e instanceof ProcessExited);
var turnAdmission = ({ signedIn, operation }) => operation === "idle" ? signedIn ? "admit" : "signed-out" : "changing";
function browserLogoutPlan(kind, method, hello) {
	if (kind !== "sign-in" || !usesBrowser(method)) return { action: "none" };
	return hello?.agentCapabilities?.auth?.logout ? { action: "logout" } : {
		action: "unsupported",
		error: copy.signIn.logoutUnsupported
	};
}
function classifyLogoutError(wroteLogout, err) {
	return wroteLogout && !(err instanceof AcpError) ? "uncertain" : "rejected";
}
var parseAuth = (value) => {
	const method = trim$1(value?.method);
	if (SIGN_IN_METHODS.some((m) => m === method)) return normalizeAuth({
		method,
		project: trim$1(value?.project),
		location: trim$1(value?.location)
	});
};
var valid = (list) => Array.isArray(list) && list.every((item) => typeof item?.id === "string" && typeof item.label === "string");
var choice = ({ id, label }) => ({
	id,
	label
});
function choices(rows = []) {
	return rows.flatMap((g) => (g.options ?? [g]).flatMap((r) => typeof r.value === "string" ? [{
		id: r.value,
		label: r.name ?? r.value
	}] : []));
}
async function setupCall(rpc, method, params, signal, beforeWrite, registerActivity) {
	const timeout = new AbortController();
	let inactivity;
	let maxTimer;
	const armInactivity = () => {
		clearTimeout(inactivity);
		inactivity = setTimeout(() => timeout.abort(new SetupTimeoutError()), SETUP_INACTIVITY_MS);
	};
	armInactivity();
	const unregister = registerActivity ? (maxTimer = setTimeout(() => timeout.abort(new SetupTimeoutError()), SETUP_MAX_MS), registerActivity(armInactivity)) : void 0;
	try {
		return await rpc.call(method, params, signal ? AbortSignal.any([timeout.signal, signal]) : timeout.signal, void 0, beforeWrite);
	} finally {
		clearTimeout(inactivity);
		clearTimeout(maxTimer);
		unregister?.();
	}
}
var configs = (msg) => Array.isArray(msg.configOptions) ? msg.configOptions : [];
var modelConfig = (opts) => opts.find((o) => o.category === "model");
var effortConfig = (opts) => choices(opts.find((o) => o.category === "thought_level")?.options);
var withEfforts = (m, efforts) => efforts?.length ? {
	...m,
	efforts
} : m;
var catalog = (models, preferred) => {
	const sorted = sortModels(models);
	return {
		models: sorted,
		defaultModel: sorted.find((m) => m.id === preferred)?.id
	};
};
var ELIGIBILITY_RE = /Eligibility check failed:\s*([^\r\n]+)/i;
var acpErrors = [
	[/SUBSCRIPTION_REQUIRED/, "subscription"],
	[/access_denied|denied access|cancelled/i, "notApproved"],
	[/Gemini Enterprise licensing endpoints require a multi-region location/i, "enterpriseLocation"],
	[/no Gemini Enterprise license found/i, "enterpriseLicense"]
];
var SIGN_OUT_PASSTHROUGH = /* @__PURE__ */ new Set([
	copy.signIn.logoutUnsupported,
	copy.signIn.timeout.signOut,
	copy.error.googleAuthOutdated,
	copy.error.googleAuthUnsupported,
	copy.error.enterpriseAuthUnsupported
]);
function failureFor(error, { kind, auth }) {
	const { failure, signOutFailed, refreshSignIn, refreshFailed } = copy.signIn;
	const fail = (message, url, verification) => ({
		message,
		url,
		verification
	});
	if (kind === "sign-out") return fail(localError(error) && SIGN_OUT_PASSTHROUGH.has(error.message) ? error.message : signOutFailed);
	const exitFailure = error instanceof ProcessExited ? classifyProcessExit(error.code, error.stderr) : void 0;
	const wrongArch = !exitFailure && isWrongArchError(error);
	const permDenied = !exitFailure && !wrongArch && isPermissionDeniedError(error);
	const mcpInit = isMcpInitFailure(error);
	const acpText = error instanceof AcpError ? acpErrorText(error) : "";
	const eligibility = acpText ? ELIGIBILITY_RE.exec(acpText)?.[1]?.trim() : void 0;
	const licenseDenied = !exitFailure && !mcpInit && !eligibility && !!acpText && isLicenseDeniedText(acpText);
	const diskFull = !exitFailure && !mcpInit && !licenseDenied && (isDiskFullError(error) || !!acpText && isDiskFullText(acpText));
	const verification = !exitFailure && !diskFull ? verificationChallenge(error) : void 0;
	if (kind === "refresh") {
		if (verification) return fail(failure.verification, verification.url, true);
		return fail(isSignInRequired(error) ? refreshSignIn : mcpInit ? copy.error.mcpServerInitFailed : exitFailure ? exitFailure.message : wrongArch ? copy.error.wrongArchitecture : permDenied ? copy.error.permissionDenied : eligibility ? copy.error.eligibilityFailed(providerFailureMessage(eligibility)) : licenseDenied ? failure.licenseDenied : diskFull ? copy.error.diskFull : localError(error) ? error.message : refreshFailed);
	}
	const browser = usesBrowser(auth.method);
	if (verification) return fail(failure.verification, verification.url, true);
	if (localError(error)) return fail(error.message);
	if (exitFailure) return fail(exitFailure.message);
	if (wrongArch) return fail(copy.error.wrongArchitecture);
	if (permDenied) return fail(copy.error.permissionDenied);
	if (error instanceof ProcessExited) return fail(failure.exited(error.code));
	if (error instanceof AcpError) {
		if (mcpInit) return fail(copy.error.mcpServerInitFailed);
		if (eligibility) return fail(copy.error.eligibilityFailed(providerFailureMessage(eligibility)));
		if (licenseDenied) return fail(failure.licenseDenied);
		if (diskFull) return fail(copy.error.diskFull);
		const text = acpText;
		const matched = acpErrors.find(([re]) => re.test(text))?.[1];
		if (matched) return fail(failure[matched]);
		if (error.method === "session/new" && error.code === -32603) return fail(failure.noSession);
		if (browser && error.method === "authenticate" && isNoBrowserError(error)) return fail(failure.noBrowser);
		if (!browser && error.code === -32602) return fail(failure.credentialsRejected);
		const detail = error.code !== -32e3 ? providerFailureMessage(text) : "";
		if (detail && !/^(?:internal error|unknown error|authentication failed)$/i.test(detail)) return fail(`${browser ? failure.browser : failure.credentials} ${detail}`);
	}
	return fail(browser ? failure.browser : failure.credentials);
}
function createAccount(host, store, dataFolders = false) {
	const folders = dataFolders && host.setupFolder ? new DataFolders((input) => host.setupFolder(input), store) : void 0;
	const listeners = /* @__PURE__ */ new Set(), recoveryListeners = /* @__PURE__ */ new Set(), efforts = /* @__PURE__ */ new Map(), inFlight = /* @__PURE__ */ new Set();
	const unconfirmedExits = /* @__PURE__ */ new Map(), activeClients = /* @__PURE__ */ new Map();
	const folderKey = (plan, helper = false) => plan ? dataFolderPath(plan.folder) : helper ? "helper" : "antigravity-acp";
	const hasUnconfirmedExit = (path) => (unconfirmedExits.get(path)?.size ?? 0) > 0;
	const dropReservation = (path, token) => {
		const set = unconfirmedExits.get(path);
		if (!set) return;
		set.delete(token);
		if (!set.size) unconfirmedExits.delete(path);
	};
	const reserveExit = (path, client, onConfirmed, surviveDispose = false) => {
		if (client.childExited || !client.pendingExit) {
			onConfirmed?.();
			return false;
		}
		const token = Symbol();
		const set = unconfirmedExits.get(path) ?? /* @__PURE__ */ new Set();
		set.add(token);
		unconfirmedExits.set(path, set);
		client.pendingExit.then(() => {
			if (!client.childExited) return;
			dropReservation(path, token);
			if (!disposed || surviveDispose) onConfirmed?.();
		});
		return true;
	};
	let flow, fsOp = Promise.resolve(), keyRead, disposed = false, changes = 0, change = "credentials";
	let bgRefresh = {
		kind: "idle",
		nextRetryAt: 0
	};
	let confirmProbe = { kind: "idle" };
	let verificationSeq = 0, pendingVerification;
	let cachedShellKey, shellKeyEpoch = 0;
	let renewals = 0, handoffSeq = 0, ackedHandoffSeq = 0;
	const clearShellKeyCache = () => {
		cachedShellKey = void 0;
		shellKeyEpoch++;
	};
	const notifyRecovery = () => {
		for (const fn of [...recoveryListeners]) fn();
	};
	const drainOrphanHandoff = (seqAtSignIn) => {
		let p = Promise.resolve();
		for (let i = 0; i < 5; i++) p = p.then(() => void 0);
		p.then(() => {
			if (!disposed && verified && !recoveryListeners.size && ackedHandoffSeq < seqAtSignIn) ackedHandoffSeq = Math.min(seqAtSignIn, handoffSeq);
		});
	};
	const read = (key) => {
		try {
			return JSON.parse(store.get(key) ?? "null") ?? void 0;
		} catch {
			return;
		}
	};
	const save = (key, value) => {
		try {
			if (value === void 0) store.remove(key);
			else store.set(key, JSON.stringify(value));
		} catch {
			console.warn(value === void 0 ? "Antigravity could not clear its sign-in state." : "Antigravity could not save its sign-in state.");
		}
	};
	const recordEfforts = (models) => {
		for (const m of models) if (m.efforts?.length) efforts.set(m.id, m.efforts);
		else efforts.delete(m.id);
	};
	const persistEfforts = (auth) => save(STORAGE_KEYS.efforts, efforts.size ? {
		auth,
		efforts: Object.fromEntries(efforts)
	} : void 0);
	const current = parseAuth(read(STORAGE_KEYS.auth)) ?? DEFAULT_AUTH, saved = parseAuth(read(STORAGE_KEYS.signedIn));
	let verified = !!saved && same(saved, current);
	const scoped = (key) => {
		const v = read(key), owner = parseAuth(v?.auth);
		return owner && same(owner, current) ? v : void 0;
	};
	const storedEfforts = scoped(STORAGE_KEYS.efforts)?.efforts;
	if (storedEfforts && typeof storedEfforts === "object" && !Array.isArray(storedEfforts)) {
		for (const [m, rows] of Object.entries(storedEfforts)) if (valid(rows) && rows.length) efforts.set(m, rows.map(choice));
	}
	const cached = scoped(STORAGE_KEYS.models);
	let modelsRefreshedAt = typeof cached?.refreshedAt === "number" && Number.isFinite(cached.refreshedAt) ? cached.refreshedAt : 0;
	let modelsVersion = typeof cached?.version === "string" && cached.version.trim() ? cached.version.trim() : void 0;
	const saveModels = (auth, offered) => save(STORAGE_KEYS.models, {
		auth,
		...offered,
		...modelsRefreshedAt > 0 && { refreshedAt: modelsRefreshedAt },
		...modelsVersion && { version: modelsVersion }
	});
	const initialOffered = valid(cached?.models) && cached.models.length ? catalog(cached.models.map((m) => withEfforts(choice(m), valid(m.efforts) ? m.efforts : void 0)), cached.defaultModel) : empty$1;
	recordEfforts(initialOffered.models);
	let state = {
		auth: current,
		phase: verified ? "signed-in" : "signed-out",
		verified,
		offered: initialOffered
	};
	const commit = (update) => {
		if (disposed) return;
		const next = {
			...state,
			...update,
			verified,
			hint: flow?.hint
		};
		if (next.phase !== "failed") {
			next.error = void 0;
			next.errorUrl = void 0;
		} else if ("error" in update && !("errorUrl" in update)) next.errorUrl = void 0;
		next.verification = verified && (next.phase === "signed-in" || next.phase === "failed") && pendingVerification ? pendingVerification.url ? { url: pendingVerification.url } : {} : void 0;
		state = next;
		for (const fn of listeners) fn();
	};
	const bump = (kind) => {
		changes++;
		change = kind;
	};
	const retireAfterLogout = (active, forceCommit = false) => {
		if (active.retiredLogout || !same(active.auth, state.auth)) return;
		active.retiredLogout = true;
		clearShellKeyCache();
		pendingVerification = void 0;
		verified = false;
		save(STORAGE_KEYS.signedIn);
		if (active.kind !== "sign-out" && changes === active.startGeneration) bump("credentials");
		if (forceCommit) commit(state.phase === "signed-in" ? { phase: "signed-out" } : {});
	};
	const reset = () => {
		pendingVerification = void 0;
		verified = false;
		modelsRefreshedAt = 0;
		modelsVersion = void 0;
		efforts.clear();
		for (const k of [
			STORAGE_KEYS.signedIn,
			STORAGE_KEYS.models,
			STORAGE_KEYS.efforts
		]) save(k);
	};
	const stopBgRefresh = () => {
		if (bgRefresh.kind === "running") bgRefresh.controller.abort();
		bgRefresh = {
			kind: "idle",
			nextRetryAt: 0
		};
	};
	const stopConfirmProbe = () => {
		if (confirmProbe.kind === "probing") confirmProbe.controller.abort();
		confirmProbe = { kind: "idle" };
	};
	const stop = (retireLogout = true) => {
		stopBgRefresh();
		stopConfirmProbe();
		const prev = flow;
		flow = void 0;
		if (retireLogout && prev?.phase === "logging-out") retireAfterLogout(prev, false);
		prev?.stop.abort();
	};
	const serialize = (fn, signal) => {
		const prev = fsOp;
		let done;
		const gate = new Promise((r) => {
			done = r;
		});
		fsOp = prev.then(() => gate);
		const run = prev.then(async () => {
			try {
				signal?.throwIfAborted();
				return await fn();
			} finally {
				done();
			}
		});
		return signal ? withSignal(run, signal) : run;
	};
	const runProfile = async (auth, plan, helper = false) => {
		if (hasUnconfirmedExit(folderKey(plan, helper))) throw new AgyError(copy.error.profileFailed);
		const path = parseProfile(await host.profile?.(profileSettings(auth) + (helper ? "helper\n" : "") + profileRequest(plan)).catch(() => null));
		if (!path) throw new AgyError(copy.error.profileFailed);
		return path;
	};
	const profile = (auth, plan, helper = false, signal) => serialize(() => runProfile(auth, plan, helper), signal);
	const callShellKey = async () => {
		try {
			const raw = await host.shellKey();
			return typeof raw === "string" ? raw.trim() : raw;
		} catch {
			return null;
		}
	};
	const readShellKey = async (signal) => {
		signal.throwIfAborted();
		if (!host.shellKey) return "";
		if (cachedShellKey && Date.now() < cachedShellKey.expiresAt) return cachedShellKey.value;
		const waiter = Symbol();
		let current = keyRead;
		if (!current) {
			const waiters = /* @__PURE__ */ new Set([waiter]), epoch = shellKeyEpoch;
			let entry;
			entry = {
				waiters,
				promise: (async () => {
					try {
						const first = await callShellKey();
						const result = first !== null || disposed || !waiters.size ? first : await callShellKey();
						if (typeof result === "string" && result && !disposed && epoch === shellKeyEpoch) cachedShellKey = {
							value: result,
							expiresAt: Date.now() + SHELL_KEY_TTL_MS
						};
						return result;
					} finally {
						if (keyRead === entry) keyRead = void 0;
					}
				})()
			};
			keyRead = current = entry;
		} else current.waiters.add(waiter);
		const drop = () => {
			current.waiters.delete(waiter);
		};
		signal.addEventListener("abort", drop, { once: true });
		try {
			return await withSignal(current.promise, signal);
		} finally {
			signal.removeEventListener("abort", drop);
			drop();
		}
	};
	const launch = async (auth, signal, options = {}) => {
		const issue = authIssue(auth);
		if (issue) throw new AgyError(issue);
		if (hasUnconfirmedExit(folderKey(options.plan, options.helper))) throw new AgyError(copy.error.profileFailed);
		const profTask = options.serialized ? withSignal(runProfile(auth, options.plan, options.helper), signal) : profile(auth, options.plan, options.helper, signal);
		let key, cfg;
		if (auth.method === "gemini-api-key" && options.key !== false) {
			const [keyRes, profRes] = await Promise.allSettled([(async () => {
				const value = await readShellKey(signal);
				if (!value) throw new AgyError(value === null ? copy.error.apiKeyShellFailed : copy.error.apiKeyMissing);
				return value;
			})(), profTask]);
			if (keyRes.status === "rejected") throw keyRes.reason;
			if (profRes.status === "rejected") throw profRes.reason;
			key = keyRes.value;
			cfg = profRes.value;
		} else cfg = await profTask;
		const prof = options.helper ? {
			...cfg,
			path: helperProfileDir(cfg.path)
		} : cfg;
		return {
			profile: prof.path,
			args: withDataFolder(agyArgs(prof.path, ...options.extra ?? []), options.plan?.folder),
			env: agyEnv(auth, prof, key)
		};
	};
	const bind = (held, sessionId, signal) => folders ? serialize(() => folders.bind(held, sessionId), signal) : Promise.resolve();
	const release = (held) => folders && shouldReleaseFolder(held) ? serialize(() => folders.release(held)) : Promise.resolve();
	const hint = (active) => {
		clearTimeout(active.timer);
		if (active.hint !== void 0) {
			active.hint = void 0;
			if (flow === active) commit({});
		}
		if (active.kind !== "sign-in" || active.phase === "authenticated") return;
		active.timer = setTimeout(() => {
			active.hint = active.phase === "starting" ? copy.signIn.hint.notStarted : usesBrowser(active.auth.method) ? void 0 : copy.signIn.hint.noResponse;
			if (flow === active) commit({});
		}, active.phase === "starting" ? 9e4 : 3e4);
	};
	async function rpc(active, use, cwd = "~", key = true, serialized = false, onCleanup, onDeferCleanup) {
		const client = createAcp(() => {}, () => {}), { signal, kind, auth } = active;
		const plan = folders?.account(kind, auth.method), helper = kind === "refresh" || kind === "sign-in" && !usesBrowser(auth.method);
		const path = folderKey(plan, helper);
		const held = plan && !serialized ? {
			folder: plan.folder,
			bound: new Set(plan.bound)
		} : void 0;
		const abort = () => {
			client.close().catch(() => console.warn("Antigravity could not close setup connection."));
		};
		signal.addEventListener("abort", abort, { once: true });
		let tracked = false;
		const addActive = () => {
			const set = activeClients.get(path) ?? /* @__PURE__ */ new Set();
			set.add(client);
			activeClients.set(path, set);
			tracked = true;
		};
		const dropActive = () => {
			if (!tracked) return;
			tracked = false;
			const set = activeClients.get(path);
			if (!set) return;
			set.delete(client);
			if (!set.size) activeClients.delete(path);
		};
		try {
			const existing = [...activeClients.get(path) ?? []];
			if (existing.length) await withSignal(Promise.all(existing.map((c) => c.close().catch(() => void 0))), signal);
			if (hasUnconfirmedExit(path) || (activeClients.get(path)?.size ?? 0) > 0) throw new AgyError(copy.error.profileFailed);
			const cfg = await launch(auth, signal, {
				plan,
				helper,
				key,
				serialized
			});
			if (hasUnconfirmedExit(path) || (activeClients.get(path)?.size ?? 0) > 0) throw new AgyError(copy.error.profileFailed);
			addActive();
			const hello = await withSignal(client.start(host.spawn, cwd, cfg), signal);
			active.phase = "initialized";
			hint(active);
			host.initialized?.(hello.agentInfo?.version);
			return await use(client, hello);
		} catch (e) {
			const offline = kind !== "sign-out" ? await upgradeAuthOffline(host.setupFolder?.bind(host), held?.folder ?? plan?.folder, e, signal, helper) : e;
			if (offline !== e) throw offline;
			throw await upgradeDiskFull(host.setupFolder?.bind(host), held?.folder ?? plan?.folder, e, signal, helper);
		} finally {
			signal.removeEventListener("abort", abort);
			await client.close().catch(() => void 0);
			dropActive();
			if (!client.childExited && client.pendingExit) {
				onDeferCleanup?.();
				reserveExit(path, client, () => {
					if (held) release(held);
					onCleanup?.();
				}, shouldReleaseFolder(held));
			} else {
				if (held) await release(held);
				if (onCleanup) await onCleanup();
			}
		}
	}
	async function performLogout(active, client) {
		const { signal } = active;
		try {
			await setupCall(client, "logout", {}, signal, () => {
				if (signal.aborted || flow !== active) return signal.reason ?? new DOMException("Stopped", "AbortError");
				active.phase = "logging-out";
			});
			active.phase = "logged-out";
			retireAfterLogout(active, active.kind !== "sign-out");
			signal.throwIfAborted();
		} catch (err) {
			const wrote = active.phase === "logging-out";
			if (wrote) active.phase = "logout-failed";
			if (classifyLogoutError(wrote, err) === "uncertain") retireAfterLogout(active, true);
			throw err;
		}
	}
	async function fetchModels(active, silent = false) {
		const cmd = host.setupFolder?.bind(host), folder = (await cmd?.("new\n").catch(() => null))?.replace(/\n$/, "");
		if (!cmd || !folder?.startsWith("/") || folder.includes("\n")) throw new AgyError(copy.error.setupFolderFailed);
		let sid, cleaned = false, delegated = false;
		const cleanup = async () => {
			if (cleaned) return;
			cleaned = true;
			const files = sid ? ownedProbeFiles(await cmd(`list\n${sid}\n`).catch(() => null), sid, folder) : [];
			await cmd([
				"remove",
				folder,
				...files.length && sid ? [sid, ...files] : [],
				""
			].join("\n")).catch(() => null);
		};
		const { signal, auth } = active;
		try {
			return await rpc(active, async (client, hello) => {
				const resolved = resolveAcpAuthMethod(auth.method, hello);
				if (!resolved.ok) throw new AgyError(resolved.error);
				const logoutPlan = browserLogoutPlan(active.kind, auth.method, hello);
				if (logoutPlan.action === "unsupported") throw new AgyError(logoutPlan.error);
				if (logoutPlan.action === "logout") await performLogout(active, client);
				await client.call("authenticate", { methodId: resolved.methodId }, signal);
				active.phase = "authenticated";
				hint(active);
				signal.throwIfAborted();
				if (!silent) commit({ phase: "verifying" });
				const opened = await setupCall(client, "session/new", {
					cwd: folder,
					mcpServers: []
				}, signal);
				sid = typeof opened.sessionId === "string" ? opened.sessionId : void 0;
				try {
					const opts = configs(opened), model = modelConfig(opts), preferred = model?.currentValue, list = choices(model?.options);
					if (!list.length) throw new AgyError(auth.method === "agent-platform" ? copy.signIn.noModelsAgentPlatform : copy.signIn.noModels);
					const map = /* @__PURE__ */ new Map([[preferred, effortConfig(opts)]]);
					for (const o of list) {
						if (!sid || !model || map.has(o.id)) continue;
						const next = configs(await setupCall(client, "session/set_config_option", {
							sessionId: sid,
							configId: model.id,
							value: o.id
						}, signal));
						if (modelConfig(next)?.currentValue === o.id) map.set(o.id, effortConfig(next));
					}
					const rawVer = hello.agentInfo?.version;
					const version = acpVersion(rawVer) ?? (typeof rawVer === "string" && rawVer.trim() ? rawVer.trim() : void 0);
					return {
						offered: catalog(list.map((o) => withEfforts(o, map.get(o.id))), preferred),
						version
					};
				} finally {
					if (sid && hello.agentCapabilities?.sessionCapabilities?.close) await client.call("session/close", { sessionId: sid }, AbortSignal.timeout(SESSION_CLOSE_TIMEOUT_MS)).catch(() => void 0);
				}
			}, folder, true, false, cleanup, () => {
				delegated = true;
			});
		} finally {
			if (!delegated) await cleanup();
		}
	}
	async function execute(active, prior) {
		const { auth, signal, kind } = active;
		signal.throwIfAborted();
		if (kind === "sign-out") {
			commit({
				phase: "signing-out",
				error: void 0
			});
			if (prior.length) await withSignal(Promise.all(prior), signal);
			return serialize(() => rpc(active, async (client, hello) => {
				if (auth.method === "oauth-personal") {
					const ver = acpVersion(hello.agentInfo?.version);
					if (!ver || compareSemver(ver, GOOGLE_ACCOUNT_MIN_VERSION) < 0) throw new AgyError(copy.error.googleAuthOutdated);
				}
				if (!hello.agentCapabilities?.auth?.logout) throw new AgyError(copy.signIn.logoutUnsupported);
				await performLogout(active, client);
				reset();
				if (flow === active) {
					active.hint = void 0;
					flow = void 0;
				}
				commit({
					phase: "signed-out",
					offered: empty$1
				});
			}, "~", false, true), signal);
		}
		commit({
			phase: usesBrowser(auth.method) ? "browser" : "verifying",
			error: void 0
		});
		try {
			const { offered, version } = await fetchModels(active);
			signal.throwIfAborted();
			const wasVerified = verified;
			if (kind === "sign-in") {
				bump("credentials");
				pendingVerification = void 0;
			} else if (pendingVerification && pendingVerification.seq <= active.verificationAtStart) pendingVerification = void 0;
			verified = true;
			modelsRefreshedAt = Date.now();
			if (version) modelsVersion = version;
			if (kind === "sign-in" || !wasVerified) renewals++;
			save(STORAGE_KEYS.signedIn, auth);
			recordEfforts(offered.models);
			persistEfforts(auth);
			saveModels(auth, offered);
			if (flow === active) {
				active.hint = void 0;
				flow = void 0;
			}
			commit({
				phase: "signed-in",
				offered
			});
			if (kind === "sign-in" || !wasVerified) {
				notifyRecovery();
				if (handoffSeq > ackedHandoffSeq && !recoveryListeners.size) drainOrphanHandoff(handoffSeq);
			}
		} catch (e) {
			if (!signal.aborted && same(auth, state.auth) && isSignInRequired(e)) {
				clearShellKeyCache();
				pendingVerification = void 0;
				if (verified) {
					verified = false;
					save(STORAGE_KEYS.signedIn);
					bump("lost");
				} else save(STORAGE_KEYS.signedIn);
			}
			throw e;
		}
	}
	function refreshIfStale(agyVersion) {
		if (disposed || !verified || state.phase !== "signed-in" || flow || bgRefresh.kind === "running") return;
		const ver = typeof agyVersion === "string" ? (acpVersion(agyVersion) ?? agyVersion.trim()) || void 0 : void 0;
		const now = Date.now();
		const versionChanged = !!ver && ver !== modelsVersion;
		if (!(!modelsRefreshedAt || now - modelsRefreshedAt >= MODELS_STALE_MS || versionChanged) || !versionChanged && now < bgRefresh.nextRetryAt) return;
		const controller = new AbortController(), deadline = new AbortController();
		const auth = state.auth, startGen = changes;
		const bgFlow = {
			kind: "refresh",
			auth,
			stop: controller,
			signal: AbortSignal.any([controller.signal, deadline.signal]),
			phase: "starting",
			startGeneration: startGen,
			verificationAtStart: verificationSeq,
			retiredLogout: false
		};
		const timer = setTimeout(() => deadline.abort(new AgyError(copy.signIn.timeout.refresh)), 9e4);
		let failedBg = false;
		const finishBgRefresh = () => {
			clearTimeout(timer);
			if (bgRefresh.kind === "running" && bgRefresh.controller === controller) bgRefresh = {
				kind: "idle",
				nextRetryAt: failedBg ? Date.now() + BG_REFRESH_BACKOFF_MS : 0
			};
		};
		const done = (async () => {
			try {
				const { offered, version } = await fetchModels(bgFlow, true);
				if (disposed || bgFlow.signal.aborted || !verified || state.phase !== "signed-in" || !same(auth, state.auth) || changes !== startGen) return;
				modelsRefreshedAt = Date.now();
				if (version ?? ver) modelsVersion = version ?? ver;
				recordEfforts(offered.models);
				persistEfforts(auth);
				saveModels(auth, offered);
				if (!sameOffered(offered, state.offered)) commit({ offered });
			} catch {
				failedBg = true;
			} finally {
				finishBgRefresh();
			}
		})();
		bgRefresh = {
			kind: "running",
			controller,
			done
		};
		inFlight.add(done);
		done.finally(() => inFlight.delete(done));
	}
	async function confirmSignedOut(gen, signal) {
		if (disposed || !verified || gen !== changes || flow?.kind === "sign-in" || flow?.kind === "sign-out" || signal?.aborted) return "inconclusive";
		let entry;
		if (confirmProbe.kind === "probing" && confirmProbe.generation === gen) {
			entry = confirmProbe;
			entry.waiters++;
		} else {
			stopConfirmProbe();
			const controller = new AbortController(), deadline = new AbortController();
			const probeSignal = AbortSignal.any([controller.signal, deadline.signal]);
			const auth = state.auth;
			const timer = setTimeout(() => deadline.abort(new SetupTimeoutError()), CONFIRM_PROBE_TIMEOUT_MS);
			const promise = (async () => {
				const client = createAcp(() => {}, () => {});
				const plan = folders?.account("refresh", auth.method);
				const path = folderKey(plan, true);
				const held = plan ? {
					folder: plan.folder,
					bound: new Set(plan.bound)
				} : void 0;
				const onAbort = () => {
					client.close().catch(() => console.warn("Antigravity could not close sign-out confirmation connection."));
				};
				probeSignal.addEventListener("abort", onAbort, { once: true });
				try {
					const cfg = await launch(auth, probeSignal, {
						plan,
						helper: true
					});
					const hello = await withSignal(client.start(host.spawn, "~", cfg), probeSignal);
					host.initialized?.(hello.agentInfo?.version);
					const resolved = resolveAcpAuthMethod(auth.method, hello);
					if (!resolved.ok) return "inconclusive";
					await setupCall(client, "authenticate", { methodId: resolved.methodId }, probeSignal);
					return "signed-in";
				} catch (e) {
					if (probeSignal.aborted || disposed || gen !== changes) return "inconclusive";
					if (await upgradeAuthOffline(host.setupFolder?.bind(host), held?.folder ?? plan?.folder, e, probeSignal, true) instanceof AuthOfflineError) return "offline";
					return isSignInRequired(e) ? "signed-out" : "inconclusive";
				} finally {
					clearTimeout(timer);
					probeSignal.removeEventListener("abort", onAbort);
					await client.close().catch(() => void 0);
					if (!client.childExited && client.pendingExit) reserveExit(path, client, () => {
						if (held) release(held);
					}, shouldReleaseFolder(held));
					else if (held) await release(held);
					if (confirmProbe.kind === "probing" && confirmProbe.controller === controller) confirmProbe = { kind: "idle" };
				}
			})();
			entry = {
				kind: "probing",
				generation: gen,
				controller,
				waiters: 1,
				promise
			};
			confirmProbe = entry;
			const settled = promise.then(() => void 0, () => void 0);
			inFlight.add(settled);
			settled.finally(() => inFlight.delete(settled));
		}
		let dropped = false;
		const drop = () => {
			if (dropped) return;
			dropped = true;
			entry.waiters = Math.max(0, entry.waiters - 1);
			if (entry.waiters === 0) entry.controller.abort();
		};
		signal?.addEventListener("abort", drop, { once: true });
		try {
			return signal ? await withSignal(entry.promise, signal).catch(() => "inconclusive") : await entry.promise;
		} finally {
			signal?.removeEventListener("abort", drop);
			drop();
		}
	}
	async function begin(kind) {
		const prior = [...inFlight];
		stop();
		const abort = new AbortController(), deadline = new AbortController();
		const active = {
			kind,
			auth: state.auth,
			stop: abort,
			signal: AbortSignal.any([abort.signal, deadline.signal]),
			phase: "starting",
			startGeneration: changes,
			verificationAtStart: verificationSeq,
			retiredLogout: false
		};
		if (disposed) return failureFor(void 0, active).message;
		flow = active;
		const t = copy.signIn.timeout;
		const timer = setTimeout(() => deadline.abort(new AgyError(kind === "sign-out" ? t.signOut : kind === "refresh" ? t.refresh : active.phase === "starting" ? t.notResponding : active.phase === "authenticated" ? t.authenticated : usesBrowser(active.auth.method) ? t.expired : t.unreachable)), kind === "sign-in" ? 3e5 : 9e4);
		hint(active);
		const task = execute(active, prior), settled = task.then(() => void 0, () => void 0);
		inFlight.add(settled);
		settled.finally(() => inFlight.delete(settled));
		try {
			await withSignal(task, deadline.signal);
		} catch (e) {
			const err = deadline.signal.reason ?? e;
			if (active.phase === "logging-out" && classifyLogoutError(true, err) === "uncertain") {
				active.phase = "logout-failed";
				retireAfterLogout(active, false);
			}
			const failure = failureFor(err, active);
			if (flow === active) {
				flow = void 0;
				if (verified && failure.verification) {
					pendingVerification = {
						seq: ++verificationSeq,
						...failure.url && { url: failure.url }
					};
					commit({ phase: "signed-in" });
				} else commit({
					phase: "failed",
					error: failure.message,
					errorUrl: failure.url
				});
				if (verified) notifyRecovery();
			}
			return failure.message;
		} finally {
			clearTimeout(timer);
			clearTimeout(active.timer);
			if (flow === active) {
				if (active.hint) {
					active.hint = void 0;
					commit({});
				}
				flow = void 0;
			}
		}
	}
	return {
		get generation() {
			return changes;
		},
		get lastChange() {
			return change;
		},
		get renewals() {
			return renewals;
		},
		get verificationSeq() {
			return verificationSeq;
		},
		noteSignedOutHandoff: (renewalAtStart) => {
			clearShellKeyCache();
			if (disposed || verified && renewals <= renewalAtStart) return;
			const seq = ++handoffSeq;
			if (verified && flow?.kind !== "sign-in" && flow?.kind !== "sign-out") queueMicrotask(() => {
				if (!disposed && verified && flow?.kind !== "sign-in" && flow?.kind !== "sign-out" && ackedHandoffSeq < seq) notifyRecovery();
			});
		},
		credentialsRenewed: (listener) => {
			let stopped = false, seenRenewals = renewals, queuedTarget = 0, queuedRenewal = 0;
			const canFire = () => !stopped && !disposed && verified && flow?.kind !== "sign-in" && flow?.kind !== "sign-out";
			const fire = (ackSeq) => {
				if (!canFire()) return;
				seenRenewals = renewals;
				if (ackSeq > ackedHandoffSeq) ackedHandoffSeq = Math.min(ackSeq, handoffSeq);
				listener();
			};
			const schedule = (targetSeq, renTarget = 0) => {
				if (stopped || disposed) return;
				if (!(targetSeq > Math.max(ackedHandoffSeq, queuedTarget)) && !(renTarget > Math.max(seenRenewals, queuedRenewal))) return;
				if (targetSeq > queuedTarget) queuedTarget = targetSeq;
				if (renTarget > queuedRenewal) queuedRenewal = renTarget;
				const mySeq = targetSeq, myRen = renTarget;
				queueMicrotask(() => {
					if (queuedTarget === mySeq) queuedTarget = 0;
					if (queuedRenewal === myRen) queuedRenewal = 0;
					if (myRen > seenRenewals || mySeq > ackedHandoffSeq) fire(mySeq);
				});
			};
			if (canFire() && handoffSeq > ackedHandoffSeq) schedule(handoffSeq);
			const onRecovery = () => {
				if (stopped || disposed) return;
				if (renewals > seenRenewals) schedule(handoffSeq, renewals);
				else if (handoffSeq > ackedHandoffSeq) schedule(handoffSeq);
			};
			recoveryListeners.add(onRecovery);
			return () => {
				stopped = true;
				recoveryListeners.delete(onRecovery);
			};
		},
		folders,
		setupFolder: host.setupFolder?.bind(host),
		snapshot: () => state,
		offered: () => state.offered,
		signedIn: () => verified,
		operation: () => flow?.kind === "sign-in" ? "signing-in" : flow?.kind === "sign-out" ? "signing-out" : "idle",
		subscribe: (fn) => {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
		setAuth: (patch) => {
			const next = normalizeAuth({
				...state.auth,
				...patch
			});
			if (same(next, state.auth)) return;
			clearShellKeyCache();
			stop(false);
			reset();
			save(STORAGE_KEYS.auth, next);
			bump("credentials");
			commit({
				auth: next,
				phase: "signed-out",
				offered: empty$1,
				error: void 0
			});
		},
		invalidate: (gen) => {
			if (gen !== changes || !verified) return false;
			stopBgRefresh();
			stopConfirmProbe();
			clearShellKeyCache();
			pendingVerification = void 0;
			verified = false;
			save(STORAGE_KEYS.signedIn);
			bump("lost");
			commit(state.phase === "signed-in" ? {
				phase: "signed-out",
				error: void 0
			} : {});
			return true;
		},
		confirmSignedOut,
		refreshIfStale,
		noteVerification: (gen, url) => {
			if (disposed || gen !== changes || !verified) return;
			const next = url ? { url } : {};
			const visibleChanged = !state.verification || state.verification.url !== next.url;
			pendingVerification = {
				seq: ++verificationSeq,
				...next
			};
			if (visibleChanged) commit({});
		},
		clearVerification: (gen, seenSeq) => {
			if (!pendingVerification || gen !== changes || pendingVerification.seq > seenSeq) return;
			pendingVerification = void 0;
			commit({});
		},
		learn: (auth, options, fallback) => {
			if (!same(state.auth, auth)) return;
			const model = modelConfig(options), list = choices(model?.options);
			if (!list.length) return;
			const found = effortConfig(options), cur = model?.currentValue, prev = state.offered;
			let updated = false;
			if (typeof cur === "string" && found.length && !sameChoices(found, efforts.get(cur))) {
				efforts.set(cur, found);
				updated = true;
			}
			const prevById = /* @__PURE__ */ new Map();
			for (const p of prev.models) prevById.set(p.id, p);
			const offered = catalog(list.map((o) => {
				const preserved = prevById.get(o.id)?.efforts ?? efforts.get(o.id);
				return withEfforts(o, o.id === cur && found.length ? found : preserved);
			}), fallback ?? prev.defaultModel);
			const changed = !sameOffered(offered, prev);
			if (updated || changed) persistEfforts(auth);
			if (changed) {
				saveModels(auth, offered);
				commit({ offered });
			}
		},
		launch,
		bind,
		release,
		reserveExit,
		hasUnconfirmedExit,
		probeLaunch: async (signal) => {
			const auth = state.auth, prof = await profile(auth, void 0, true, signal), cwd = helperProfileDir(prof.path);
			return {
				cwd,
				args: agyArgs(cwd),
				env: agyEnv(auth, {
					...prof,
					path: cwd
				})
			};
		},
		signIn: () => {
			clearShellKeyCache();
			const issue = authIssue(state.auth);
			if (issue) {
				stop();
				commit({
					phase: "failed",
					error: issue
				});
			} else begin("sign-in");
		},
		signOut: () => {
			clearShellKeyCache();
			bump("credentials");
			return begin("sign-out");
		},
		refresh: () => {
			clearShellKeyCache();
			begin("refresh");
		},
		cancel: () => {
			if (!flow || state.phase === "signing-out") return;
			stop();
			commit({ phase: verified ? "signed-in" : "signed-out" });
			if (verified) notifyRecovery();
		},
		dispose: () => {
			disposed = true;
			clearShellKeyCache();
			pendingVerification = void 0;
			keyRead = void 0;
			ackedHandoffSeq = handoffSeq;
			stop(false);
			listeners.clear();
			recoveryListeners.clear();
			activeClients.clear();
			unconfirmedExits.clear();
		}
	};
}
var Account = function Account(host, store, dataFolders = false) {
	return Object.setPrototypeOf(createAccount(host, store, dataFolders), Object.getPrototypeOf(this));
};
var settled$1 = /* @__PURE__ */ new Set([
	"completed",
	"failed",
	"cancelled"
]);
var empty = [];
var maxStored = 1e6;
var trim = (v) => typeof v === "string" ? v.trim() || void 0 : void 0;
var bound = (v, limit) => cut(trim(v) ?? "", limit);
var detail = (v) => typeof v === "string" ? v : JSON.stringify(v, null, 2);
var isText = (b) => b?.type === "text" && typeof b.text === "string";
var author$1 = ({ eventId, authorPubkey, author }) => ({
	...eventId && { eventId },
	...authorPubkey && { authorPubkey },
	...author && { author }
});
function notice(severity, title, description, at) {
	const label = bound(title, 1024), body = bound(description, 4096);
	if (label) return {
		kind: "notice",
		severity: severity === "warning" || severity === "error" ? severity : "info",
		title: label,
		...body && { description: body },
		at
	};
}
function parsePromptSections(text) {
	const sections = [], loose = [], lines = text.split("\n");
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i], tag = /^<([a-z][a-z0-9-]*)(?:\s[^<>]*)?>$/.exec(line)?.[1];
		if (!tag || tag === "owner-section" || tag === "plugin-section") loose.push(line);
		else {
			const end = lines.indexOf(`</${tag}>`, i + 1);
			if (end < 0) {
				loose.push(`<${tag}>`, ...lines.slice(i + 1));
				break;
			}
			sections.push({
				tag,
				body: lines.slice(i + 1, end).join("\n")
			});
			i = end;
		}
	}
	const rest = loose.join("\n").trim();
	if (rest) sections.push({
		tag: "text",
		body: rest
	});
	return sections;
}
var nonEmpty = (v) => typeof v === "string" && v.length > 0 ? v : void 0;
var isEmptyCommandField = (v) => v === "" || v == null;
function rawCommandText(raw) {
	const obj = fields(raw);
	if (!obj) return;
	const combined = nonEmpty(obj.combinedOutput) ?? nonEmpty(obj.combined_output);
	if (combined !== void 0) return sanitizeImageText(combined);
	const stdout = nonEmpty(obj.stdout), stderr = nonEmpty(obj.stderr);
	const cleanOut = stdout !== void 0 ? sanitizeImageText(stdout) : void 0;
	const cleanErr = stderr !== void 0 ? sanitizeImageText(stderr) : void 0;
	if (cleanOut !== void 0 && cleanErr !== void 0) return cleanOut.endsWith("\n") ? cleanOut + cleanErr : cleanOut + "\n" + cleanErr;
	return cleanOut ?? cleanErr;
}
function isExitMetaOnly(raw) {
	const obj = fields(raw);
	if (!obj) return false;
	const keys = Object.keys(obj);
	return keys.length > 0 && keys.every((k) => k === "exitCode" || k === "exit_code" || (k === "combinedOutput" || k === "combined_output" || k === "stdout" || k === "stderr") && isEmptyCommandField(obj[k]));
}
function renderContent(blocks) {
	const lines = [], diffs = [];
	let cutAny = false;
	for (const b of blocks) {
		if (b?.type === "session") continue;
		if (b?.type === "diff" && typeof b.newText === "string") {
			diffs.push({
				path: typeof b.path === "string" ? b.path : "",
				...typeof b.oldText === "string" && { oldText: b.oldText },
				newText: b.newText
			});
			continue;
		}
		const v = b?.type === "content" ? b.content : void 0;
		if (v?.type === "image") lines.push(copy.activity.image);
		else if (isText(v)) {
			const unwrapped = v.text.includes("```") ? v.text.trimStart().match(/^\x60{3}[^\n]*\n([\s\S]*?)\n?\x60{3}\s*$/)?.[1] ?? v.text : v.text;
			lines.push(sanitizeImageText(unwrapped));
		} else {
			const bounded = boundedValue(b);
			lines.push(detail(bounded.value));
			cutAny ||= bounded.cut;
		}
	}
	const output = tailKept(lines.join("\n"));
	output.cut ||= cutAny;
	return {
		diffs,
		output
	};
}
function displayOutput(data, kind, content) {
	let raw = data.rawOutput;
	if (fields(raw) && !Object.keys(raw).length) raw = void 0;
	let plainDone = false, plainVal;
	const plain = () => {
		if (!plainDone) {
			plainDone = true;
			plainVal = typeof data.output === "string" ? tailKept(sanitizeImageText(data.output)) : void 0;
		}
		return plainVal;
	};
	const fromContent = content?.text ? content : void 0;
	const fallback = () => {
		if (fromContent) return fromContent;
		const p = plain();
		return p?.text ? p : void 0;
	};
	if (kind === "execute") {
		const cmdText = rawCommandText(raw);
		if (cmdText !== void 0) return tailKept(cmdText);
		const fb = fallback();
		if (fb) return fb;
		if (raw === void 0 || isExitMetaOnly(raw)) return;
	} else if (raw === void 0) {
		const p = plain();
		return p?.text ? p : fromContent ?? p;
	} else if (isExitMetaOnly(raw)) {
		const fb = fallback();
		if (fb) return fb;
	}
	const bounded = boundedValue(raw);
	return {
		text: detail(bounded.value),
		cut: bounded.cut
	};
}
function pathsFrom({ locations, content, rawInput, rawOutput }) {
	if (locations === null || Array.isArray(locations) && !locations.length) return [];
	const seen = /* @__PURE__ */ new Set();
	const add = (p) => {
		if (seen.size < 20 && typeof p === "string" && p.trim()) seen.add(p);
	};
	if (Array.isArray(locations)) for (const r of locations) {
		add(r?.path);
		if (seen.size >= 20) break;
	}
	if (seen.size < 20 && Array.isArray(content)) for (const r of content) {
		if (r?.type === "diff") add(r.path);
		if (seen.size >= 20) break;
	}
	if (seen.size < 20) {
		const ri = fields(rawInput);
		if (ri) {
			add(ri.path);
			add(ri.Path);
			add(ri.filePath);
			add(ri.file_path);
			add(ri.AbsolutePath);
			add(ri.TargetFile);
		}
	}
	if (seen.size < 20) {
		const ro = fields(rawOutput);
		if (ro) {
			add(ro.path);
			add(ro.Path);
			add(ro.filePath);
			add(ro.file_path);
			add(ro.AbsolutePath);
			add(ro.TargetFile);
		}
	}
	if (seen.size) return [...seen];
}
var genericWeb = (label) => !label || /^(?:(?:run|running|ran)\s+)?(?:web[\s_-]?search|search_web|search the web|searched|searching)\??:?$/i.test(label.trim());
function presentation(step, name, title, kind, previous, command, data, externalMcp = false) {
	const genericTool = copy.activity.tool, prior = step.name, specific = prior !== genericTool && !isPlaceholderToolName(prior), rawInput = data.rawInput;
	if (step.swarmTool) {
		const update = swarmToolTitle(step.swarmTool, rawInput);
		return specific && update.title === swarmToolTitle(step.swarmTool, void 0).title ? { kind: update.kind } : update;
	}
	if (isQuestionTool(name, title, externalMcp)) return { title: copy.activity.question };
	if (!externalMcp && (isWebSearchName(name) || !name && (isWebSearchName(cleanToolTitle(title)) || previous === "fetch" && (prior !== genericTool && genericWeb(prior) || prior.startsWith("Web search: ") || kind === "search")))) {
		if (title && !genericWeb(title)) return {
			title,
			kind: "fetch"
		};
		if (prior !== genericTool && !genericWeb(prior)) return { kind: "fetch" };
		const q = clean(rawInput?.query) ?? clean(rawInput?.Query);
		return {
			title: q ? formatWebSearchTitle(q) : "Web search",
			kind: "fetch"
		};
	}
	const q = !name && webSearchQuery(title, kind ?? step.toolKind, data.locations ?? step.paths, rawInput);
	if (q) return {
		title: formatWebSearchTitle(q),
		kind: "fetch"
	};
	if (prior.startsWith("Web search: ") && title && /^search(?:ed|ing)\??$/i.test(title)) return { kind: "fetch" };
	const mcp = formatMcpToolName(name, title, rawInput);
	if (mcp) {
		if (title && !isGenericMcpTitle(title) && !isGenericCommandTitle(title)) return { title };
		return { title: !specific || isGenericMcpTitle(prior) ? mcp : void 0 };
	}
	if (name && exactToolKind(name) === "execute" && name.toLowerCase() !== "manage_task" || title && isGenericCommandTitle(title) || step.toolKind === "execute") {
		const summary = extractToolSummary(rawInput) ?? clean(rawInput?.ToolSummary) ?? clean(rawInput?.description) ?? clean(rawInput?.Description);
		return { title: command ?? (title && !isGenericCommandTitle(title) ? title : summary ? cut(summary, 240) : !specific ? "Run command" : void 0) };
	}
	if (title && !isGenericToolTitle(title)) return { title };
	const search = [name, title].find((v) => v && exactToolKind(v) === "search") ?? (prior === "Grep" ? "grep" : prior === "files" ? "glob" : void 0);
	if (search) return { title: !specific || prior === "Grep" || prior === "files" ? extractSearchTitle(search, rawInput) : void 0 };
	const id = name ?? title;
	return { title: id && !specific ? humanizeToolName(id) : void 0 };
}
var LEAK_MARKER = "The following is a <SYSTEM_MESSAGE>";
var LEAK_CLOSE = "</SYSTEM_MESSAGE>";
var LEAK_INNER_TAG = "<SYSTEM_MESSAGE>";
var LEAK_MAX_BUF = 65536;
var LEAK_OPENERS_WITH_NL = [
	"\r\nuser\r\n" + LEAK_MARKER,
	"\r\nuser\n" + LEAK_MARKER,
	"\nuser\r\n" + LEAK_MARKER,
	"\nuser\n" + LEAK_MARKER
];
var LEAK_OPENERS_START = ["user\r\n" + LEAK_MARKER, "user\n" + LEAK_MARKER];
var LEAK_MAX_OPENER = LEAK_OPENERS_WITH_NL[0].length;
function extractLeakedDescription(body) {
	const inner = body.indexOf(LEAK_INNER_TAG);
	const raw = (inner >= 0 ? body.slice(inner + 16) : body).trim();
	if (!raw) return "";
	if (raw.startsWith("[Message]")) {
		const contentAt = raw.indexOf(" content=");
		if (contentAt >= 0) return raw.slice(contentAt + 9).trim();
	}
	return raw;
}
function findLeakOpener(text, from, allowStart) {
	let cursor = from;
	for (;;) {
		const markerAt = text.indexOf(LEAK_MARKER, cursor);
		if (markerAt < 0) return;
		let uEnd = markerAt;
		if (uEnd > from && text.charCodeAt(uEnd - 1) === 10) {
			uEnd--;
			if (uEnd > from && text.charCodeAt(uEnd - 1) === 13) uEnd--;
			const uStart = uEnd - 4;
			if (uStart >= from && text.slice(uStart, uEnd) === "user") {
				if (uStart === from && allowStart) return {
					start: uStart,
					end: markerAt + 35
				};
				if (uStart > from && text.charCodeAt(uStart - 1) === 10) return {
					start: uStart - 1 > from && text.charCodeAt(uStart - 2) === 13 ? uStart - 2 : uStart - 1,
					end: markerAt + 35
				};
			}
		}
		cursor = markerAt + 1;
	}
}
function partialLeakPrefixAt(text, allowStart) {
	const min = Math.max(0, text.length - (LEAK_MAX_OPENER - 1));
	for (let i = min; i < text.length; i++) {
		const ch = text.charCodeAt(i);
		const openers = i === 0 && allowStart ? ch === 10 || ch === 13 ? LEAK_OPENERS_WITH_NL : LEAK_OPENERS_START : ch === 10 || ch === 13 ? LEAK_OPENERS_WITH_NL : void 0;
		if (!openers) continue;
		const suffix = text.slice(i);
		if (openers.some((op) => suffix.length < op.length && op.startsWith(suffix))) return i;
	}
	return -1;
}
var createLeakScanner = () => ({
	mode: "text",
	held: "",
	heldBlank: false,
	atStart: true,
	afterLeak: false
});
function stepLeakScanner(initial, chunk, at, openText, onText, onNotice, maxBuf = LEAK_MAX_BUF) {
	let state = initial, rest = chunk, emitted = false;
	while (rest.length > 0) {
		if (state.mode === "block") {
			const probe = state.tail + rest;
			const closeAt = probe.indexOf(LEAK_CLOSE);
			if (closeAt < 0) {
				if (state.buf.length < maxBuf) state.buf += rest.slice(0, maxBuf - state.buf.length);
				state.total += rest.length;
				state.tail = probe.slice(-16);
				rest = "";
				break;
			}
			const addLen = closeAt - state.tail.length;
			if (addLen < 0) {
				const keep = state.total + addLen;
				if (keep < state.buf.length) state.buf = state.buf.slice(0, Math.max(0, keep));
			} else if (addLen > 0 && state.buf.length < maxBuf) state.buf += rest.slice(0, Math.min(addLen, maxBuf - state.buf.length));
			if (onNotice?.(state.buf, state.at)) emitted = true;
			rest = probe.slice(closeAt + 17);
			state = {
				mode: "text",
				held: "",
				heldBlank: false,
				atStart: true,
				afterLeak: true
			};
			continue;
		}
		const { held, heldBlank, atStart, afterLeak } = state;
		const combined = held + rest;
		rest = "";
		const open = findLeakOpener(combined, 0, atStart);
		if (open) {
			if (open.start > 0) {
				if (onText(heldBlank && !openText() ? combined.slice(Math.min(held.length, open.start), open.start) : combined.slice(0, open.start), afterLeak)) emitted = true;
			}
			state = {
				mode: "block",
				buf: "",
				total: 0,
				tail: "",
				at
			};
			rest = combined.slice(open.end);
			continue;
		}
		const partialAt = partialLeakPrefixAt(combined, atStart);
		if (partialAt < 0) {
			const out = heldBlank && !openText() ? combined.slice(held.length) : combined;
			if (onText(out, afterLeak)) emitted = true;
			state = {
				mode: "text",
				held: "",
				heldBlank: false,
				atStart: !openText() && atStart && !out.trim(),
				afterLeak: afterLeak && !out.trim()
			};
			break;
		}
		if (partialAt > 0) {
			const before = heldBlank && !openText() ? combined.slice(Math.min(held.length, partialAt), partialAt) : combined.slice(0, partialAt);
			if (onText(before, afterLeak)) emitted = true;
			const tail = combined.slice(partialAt);
			const blank = !openText() && !tail.trim();
			state = {
				mode: "text",
				held: tail,
				heldBlank: blank,
				atStart: blank && atStart,
				afterLeak: afterLeak && !before.trim()
			};
		} else state = {
			mode: "text",
			held: combined,
			heldBlank: !openText() && !combined.trim(),
			atStart,
			afterLeak
		};
	}
	return {
		state,
		emitted
	};
}
var leakScanners = /* @__PURE__ */ new WeakMap();
var hasOpenText = (steps) => {
	const prev = steps.at(-1);
	return prev?.kind === "text" && !prev.posted;
};
function pushMessageText(steps, chunk, at, stripLeadingNl) {
	if (!chunk) return false;
	const prev = steps.at(-1);
	if (prev?.kind === "text" && !prev.posted) {
		prev.text += chunk;
		return true;
	}
	const normalized = stripLeadingNl ? chunk.replace(/^(?:\r?\n)+/, "") : chunk;
	if (!normalized.trim()) return false;
	steps.push({
		kind: "text",
		text: normalized,
		at
	});
	return true;
}
function pushLeakedNotice(steps, body, at) {
	const desc = extractLeakedDescription(body);
	const item = notice("info", copy.activity.systemMessage, desc || void 0, at);
	if (!item) return false;
	steps.push(item);
	return true;
}
function feedLeakScanner(turn, chunk, at) {
	const { state, emitted } = stepLeakScanner(leakScanners.get(turn) ?? createLeakScanner(), chunk, at, () => hasOpenText(turn.steps), (text, stripLeadingNl) => pushMessageText(turn.steps, text, at, stripLeadingNl), (body, noticeAt) => pushLeakedNotice(turn.steps, body, noticeAt));
	leakScanners.set(turn, state);
	return emitted;
}
function flushLeakScanner(turn, at, drop = false) {
	const state = leakScanners.get(turn);
	if (!state) return false;
	let emitted = false;
	if (state.mode === "block") emitted = pushLeakedNotice(turn.steps, state.buf, state.at);
	else if (state.held && !(state.heldBlank && !hasOpenText(turn.steps))) emitted = pushMessageText(turn.steps, state.held, at, state.afterLeak);
	if (drop) leakScanners.delete(turn);
	else leakScanners.set(turn, createLeakScanner());
	return emitted;
}
var stepMeta = /* @__PURE__ */ new WeakMap();
var metaFor = (step) => {
	let meta = stepMeta.get(step);
	if (!meta) {
		meta = {};
		stepMeta.set(step, meta);
	}
	return meta;
};
var TEXT_EXIT_FAILURE_RE = /^[ \t]*(?:error:[ \t]*)?(?:(?:command|process)[ \t]+)?exit(?:ed)?(?:[ \t]+with)?[ \t]+code[ \t]+[1-9]\d*\.?[ \t]*\r?$/im;
var terminalStatus = {
	done: "completed",
	stopped: "cancelled",
	failed: "failed",
	unknown: "cancelled"
};
var isActiveTool = (s) => s.kind === "tool" && (s.status === "pending" || s.status === "in_progress" || s.status === "running");
function terminalizeSteps(turn, outcome, at, terminalizeSubagents = false, keepCommands = false) {
	const status = terminalStatus[outcome];
	for (const s of turn.steps) {
		if (!isActiveTool(s)) continue;
		const meta = stepMeta.get(s), isMcp = !!(s.mcp || meta?.proxied);
		if (outcome === "done" && !isMcp && (s.subagent || s.swarm || s.toolKind === "execute" || meta?.longRunning || meta?.question)) continue;
		if ((outcome === "stopped" || outcome === "failed") && !terminalizeSubagents && !isMcp && (s.subagent || s.swarm)) continue;
		if (outcome === "failed" && keepCommands && !isMcp && s.toolKind === "execute") continue;
		s.status = status;
		if (at !== void 0) s.completedAt ??= at;
	}
}
var planSteps = /* @__PURE__ */ new WeakMap();
var settledJson = /* @__PURE__ */ new WeakMap();
function append(turn, tools, data, at) {
	const { sessionUpdate: kind, content, rawInput } = data, { steps } = turn;
	const get = (id, name, fresh = false) => {
		let step = tools.get(id);
		if (!step || fresh && settled$1.has(step.status)) {
			const occ = step ? (step.occ ?? 0) + 1 : void 0;
			step = {
				kind: "tool",
				id,
				...occ !== void 0 && { occ },
				name,
				status: "pending",
				at
			};
			tools.set(id, step);
			steps.push(step);
		}
		return step;
	};
	if (kind === "agent_message_chunk") {
		if (!isText(content) || !content.text) return false;
		return feedLeakScanner(turn, content.text, at);
	}
	if (kind === "agent_thought_chunk") {
		if (!isText(content) || !content.text) return false;
		flushLeakScanner(turn, at);
		const prev = steps.at(-1);
		if (prev?.kind === "thought") prev.text += content.text;
		else if (content.text.trim()) steps.push({
			kind: "thought",
			text: content.text,
			at
		});
		else return false;
		return true;
	}
	if (kind === "usage_update") {
		if (!Number.isFinite(data.used) || !Number.isFinite(data.size)) return false;
		turn.context = {
			used: data.used,
			size: data.size
		};
		return true;
	}
	if (kind === "notice") {
		flushLeakScanner(turn, at);
		const item = notice(data.severity, data.title, data.description, at);
		if (!item) return false;
		steps.push(item);
		return true;
	}
	if (kind === "plan" || kind === "plan_update") {
		if (!Array.isArray(data.entries)) return false;
		flushLeakScanner(turn, at);
		const entries = data.entries.flatMap((r) => {
			const c = r && typeof r === "object" ? bound(r.content, 1024) : "";
			return c ? [{
				content: c,
				status: bound(r.status, 64) || "pending"
			}] : [];
		});
		if (!entries.length) return false;
		const lastStep = steps.at(-1);
		const plan = lastStep?.kind === "plan" ? lastStep : planSteps.get(turn) ?? steps.find((s) => s.kind === "plan");
		if (plan) {
			plan.entries = entries;
			planSteps.set(turn, plan);
		} else {
			const created = {
				kind: "plan",
				entries,
				at
			};
			steps.push(created);
			planSteps.set(turn, created);
		}
		return true;
	}
	if (kind === "compaction_update" || kind === "compaction_summary_chunk") {
		if (typeof data.compactionId !== "string" || !data.compactionId) return false;
		flushLeakScanner(turn, at);
		const step = get("compaction:" + data.compactionId, copy.activity.compaction);
		if (kind === "compaction_summary_chunk") {
			step.status = "in_progress";
			if (isText(content)) step.result = (step.result ?? "") + content.text;
		} else {
			step.status = settled$1.has(data.status) ? data.status === "completed" ? "completed" : "failed" : "in_progress";
			if (settled$1.has(step.status)) step.completedAt ??= at;
			const parts = Array.isArray(data.summary) ? data.summary.filter(isText).map((b) => b.text) : [];
			if (typeof data.error === "string" && data.error) parts.push(data.error);
			if (parts.length) step.result = parts.join("\n");
		}
		return true;
	}
	if (kind !== "tool_call" && kind !== "tool_call_update" || typeof data.toolCallId !== "string" || !data.toolCallId) return false;
	flushLeakScanner(turn, at);
	const step = get(data.toolCallId, copy.activity.tool, kind === "tool_call");
	const name = trim(data.name), title = trim(data.title), rawKind = trim(data.kind);
	const command = extractCommandTitle(rawInput, data.rawOutput), previous = step.toolKind;
	const inferred = rawKind ?? previous ?? (command ? "execute" : exactToolKind(name ?? title ?? ""));
	if (inferred) step.toolKind = inferred;
	const meta = metaFor(step);
	if (name) meta.toolName = name;
	else if (!meta.toolName && title) meta.toolName = title;
	if (data._meta?.is_mcp_tool_call === true) step.mcp = true;
	if (isProxiedMcpTool(name, title) || typeof rawInput?.ServerName === "string" && rawInput.ServerName.trim() && typeof rawInput?.ToolName === "string" && rawInput.ToolName.trim()) meta.proxied = true;
	const externalMcp = !!(step.mcp || meta.proxied);
	if (externalMcp) {
		delete step.subagent;
		delete step.swarm;
		delete step.swarmTool;
		delete meta.longRunning;
		delete meta.question;
	}
	const swarm = swarmTool(name, title, externalMcp);
	if (swarm) step.swarmTool = swarm;
	if (isSwarmTool(name, title, externalMcp)) {
		step.swarmTool ??= "swarm";
		step.swarm = step.subagent = true;
	} else if (!externalMcp && isSubagentTool(name, title)) step.subagent = true;
	else if (isNativeTool("schedule", name, title, step.toolKind, externalMcp) || isNativeTool("run_workflow", name, title, step.toolKind, externalMcp)) meta.longRunning = true;
	else if (isQuestionTool(name, title, externalMcp)) meta.question = true;
	const buzz = isProxiedMcpTool(name, title) ? proxiedBuzzCall(rawInput) : void 0;
	if (buzz ? isMessageTool(buzz.tool) : !!name && isMessageTool(namedBuzzCall(name, rawInput)?.tool) || !!title && isMessageTool(namedBuzzCall(cleanToolTitle(title), rawInput)?.tool)) step.messageTool = true;
	const display = presentation(step, name, title, rawKind, previous, command, data, externalMcp);
	if (display.title) step.name = display.title;
	if (display.kind) step.toolKind = display.kind;
	const raw = fields(data.rawOutput), code = raw?.exitCode ?? raw?.exit_code;
	if (Number.isInteger(code)) meta.code = code;
	if (typeof data.status === "string") step.status = data.status;
	if (step.toolKind === "execute" && step.status === "completed" && meta.code) step.status = "failed";
	if (rawInput !== void 0) step.input = detail(rawInput);
	const paths = pathsFrom(data);
	if (paths?.length) step.paths = paths;
	else if (paths) delete step.paths;
	const parsed = Array.isArray(content) && content.length ? renderContent(content) : void 0;
	if (parsed?.diffs.length) {
		step.diffs = parsed.diffs;
		meta.nativeDiffs = true;
	} else if (!meta.nativeDiffs && rawInput !== void 0) {
		const toolName = name ?? meta.toolName ?? title ?? "";
		const fallback = extractToolDiffs(toolName, rawInput) ?? (!externalMcp && step.toolKind === "edit" ? extractToolDiffs(/^write\b/i.test(toolName) || fields(rawInput)?.EmptyFile === true ? "write_file" : "edit_file", rawInput) : void 0);
		if (fallback?.length) step.diffs = fallback;
	}
	const result = displayOutput(data, step.toolKind, parsed?.output);
	if (result) {
		step.result = result.text;
		if (result.cut) step.outputCut = true;
		else delete step.outputCut;
	}
	if (step.toolKind === "execute" && step.status === "completed" && meta.code === void 0 && step.result && TEXT_EXIT_FAILURE_RE.test(step.result)) step.status = "failed";
	if (settled$1.has(step.status)) step.completedAt ??= at;
	return true;
}
var shortenKeys = new Set("asked text body input title description path oldText newText error content".split(" "));
function maxShrinkableLen(turn) {
	let maxLen = turn.asked.length;
	if (turn.error && turn.error.length > maxLen) maxLen = turn.error.length;
	if (turn.sections) {
		for (const sec of turn.sections) if (sec.body.length > maxLen) maxLen = sec.body.length;
	}
	for (const s of turn.steps) switch (s.kind) {
		case "asked":
			if (s.text.length > maxLen) maxLen = s.text.length;
			if (s.sections) {
				for (const sec of s.sections) if (sec.body.length > maxLen) maxLen = sec.body.length;
			}
			break;
		case "thought":
		case "text":
			if (s.text.length > maxLen) maxLen = s.text.length;
			break;
		case "plan":
			for (const e of s.entries) if (e.content.length > maxLen) maxLen = e.content.length;
			break;
		case "notice":
			if (s.title.length > maxLen) maxLen = s.title.length;
			if (s.description && s.description.length > maxLen) maxLen = s.description.length;
			break;
		case "tool":
			if (s.input && s.input.length > maxLen) maxLen = s.input.length;
			if (s.result && s.result.length > maxLen) maxLen = s.result.length;
			if (s.paths) {
				for (const p of s.paths) if (p.length > maxLen) maxLen = p.length;
			}
			if (s.diffs) for (const d of s.diffs) {
				if (d.path.length > maxLen) maxLen = d.path.length;
				if (d.newText.length > maxLen) maxLen = d.newText.length;
				if (d.oldText && d.oldText.length > maxLen) maxLen = d.oldText.length;
			}
	}
	return maxLen;
}
function fitTurn(turn, limit) {
	let raw = turn.outcome !== "working" ? settledJson.get(turn) : void 0;
	if (raw === void 0) {
		raw = JSON.stringify(turn);
		if (turn.outcome !== "working") settledJson.set(turn, raw);
	}
	if (raw.length <= limit) return raw;
	const stringify = (max) => {
		const shrink = (v) => {
			if (v.length <= max) return v;
			const short = cut(v, max) + "\n" + copy.activity.shortened;
			return short.length >= v.length && JSON.stringify(short).length >= JSON.stringify(v).length ? v : short;
		};
		return JSON.stringify(turn, (key, val) => {
			if (val?.kind === "tool" && typeof val.result === "string") {
				const out = shorterOutput({
					text: val.result,
					cut: val.outputCut === true
				}, max);
				return out.text === val.result ? val : {
					...val,
					result: out.text,
					outputCut: true
				};
			}
			if (key === "paths" && Array.isArray(val)) return val.map((p) => typeof p === "string" ? shrink(p) : p);
			return typeof val === "string" && shortenKeys.has(key) ? shrink(val) : val;
		});
	};
	let best = stringify(0), low = 1, high = Math.min(limit, maxShrinkableLen(turn));
	if (best.length > limit) return;
	while (low <= high) {
		const cap = low + high >>> 1, next = stringify(cap);
		if (next.length > limit) high = cap - 1;
		else {
			best = next;
			low = cap + 1;
		}
	}
	return best;
}
var agentPrefix = (agent) => STORAGE_KEYS.activityPrefix + encodeURIComponent(agent) + "/";
var convoStorageKey = (agent, convoId) => agentPrefix(agent) + encodeURIComponent(convoId);
var decodeConvoKey = (key) => {
	if (!key.startsWith(STORAGE_KEYS.activityPrefix)) return;
	const rest = key.slice(STORAGE_KEYS.activityPrefix.length), slash = rest.indexOf("/");
	if (slash <= 0) return;
	try {
		return {
			agent: decodeURIComponent(rest.slice(0, slash)),
			convoId: decodeURIComponent(rest.slice(slash + 1))
		};
	} catch {
		return;
	}
};
var decodeAgentKey = (key) => {
	if (!key.startsWith(STORAGE_KEYS.activityPrefix)) return;
	const rest = key.slice(STORAGE_KEYS.activityPrefix.length), slash = rest.indexOf("/");
	try {
		return decodeURIComponent(slash >= 0 ? rest.slice(0, slash) : rest);
	} catch {
		return;
	}
};
function parseEntries(raw) {
	const out = /* @__PURE__ */ new Map();
	if (!raw) return out;
	const saved = JSON.parse(raw);
	for (const [agent, meta, turns] of saved) {
		for (const t of turns) if (t.outcome === "working" || t.outcome === "unknown") {
			t.outcome = "unknown";
			terminalizeSteps(t, "unknown");
		}
		const list = out.get(agent) ?? [];
		list.push({
			...meta,
			turns
		});
		out.set(agent, list);
	}
	return out;
}
function encodeEntries(items) {
	const recent = [...items].sort((a, b) => b.row.at - a.row.at);
	let remaining = 999998;
	const encoded = [];
	for (const { agent, row: { turns, ...meta } } of recent) {
		const prefix = `[${JSON.stringify(agent)},`;
		const full = `${prefix}${JSON.stringify(meta)},[`, partial = `${prefix}${JSON.stringify({
			...meta,
			trimmed: true
		})},[`;
		let budget = remaining - partial.length - 2;
		const kept = [];
		for (let i = turns.length - 1; i >= 0 && budget > 0; i--) {
			const comma = kept.length ? 1 : 0, res = fitTurn(turns[i], budget - comma);
			if (res) {
				budget -= res.length + comma;
				kept.push(res);
			}
		}
		if (kept.length) {
			const res = (kept.length < turns.length ? partial : full) + kept.reverse().join(",") + "]]";
			remaining -= res.length + 1;
			encoded.push(res);
		}
	}
	return `[${encoded.join(",")}]`;
}
function mergeTurns(local, remote) {
	const byId = /* @__PURE__ */ new Map();
	for (const t of remote) byId.set(t.id, t);
	for (const t of local) {
		const r = byId.get(t.id);
		if (!r || t.outcome === "working" || (t.endedAt ?? t.at) > (r.endedAt ?? r.at) || (t.endedAt ?? t.at) === (r.endedAt ?? r.at) && (t.outcome !== "unknown" && r.outcome === "unknown" || t.steps.length >= r.steps.length)) byId.set(t.id, t);
	}
	const turns = [...byId.values()].sort((a, b) => a.at - b.at);
	let trimmed = false;
	while (turns.length > 50) {
		const oldest = turns.findIndex((t) => t.outcome !== "working");
		if (oldest < 0) break;
		turns.splice(oldest, 1);
		trimmed = true;
	}
	return {
		turns,
		trimmed
	};
}
function mergeConversation(local, remote) {
	const { turns, trimmed } = mergeTurns(local.turns, remote.turns);
	return {
		...local.at >= remote.at ? local : remote,
		at: Math.max(local.at, remote.at),
		...local.trimmed || remote.trimmed || trimmed ? { trimmed: true } : {},
		turns
	};
}
var capConversations = (rows) => [...rows].sort((a, b) => b.at - a.at).filter((r, i) => i < 30 || r.turns.some((t) => t.outcome === "working"));
function createActivity(store) {
	const records = /* @__PURE__ */ new Map(), tools = /* @__PURE__ */ new WeakMap(), listeners = /* @__PURE__ */ new Set();
	const lastMeta = /* @__PURE__ */ new Map(), syncedRev = /* @__PURE__ */ new Map();
	const revs = /* @__PURE__ */ new Map(), dirty = /* @__PURE__ */ new Map();
	const forgotten = /* @__PURE__ */ new Map(), chains = /* @__PURE__ */ new Map(), pendingSaves = /* @__PURE__ */ new Map();
	const prunedGen = /* @__PURE__ */ new Map();
	let retentionRunning = false;
	let retentionPending;
	let prunePending, pruning = false, disposed = false;
	const isWorking = (agent, convoId) => !!records.get(agent)?.some((r) => r.key === convoId && r.turns.some((t) => t.outcome === "working"));
	const markDirty = (agent, convoId) => {
		const sk = convoStorageKey(agent, convoId), rev = (revs.get(sk) ?? 0) + 1;
		revs.set(sk, rev);
		dirty.set(sk, {
			agent,
			key: convoId,
			rev
		});
	};
	const chainKey = (key, task) => {
		const next = (chains.get(key) ?? Promise.resolve(true)).then(task, task);
		chains.set(key, next);
		const clear = () => {
			if (chains.get(key) === next) chains.delete(key);
		};
		next.then(clear, clear);
		return next;
	};
	const setAgentRow = (agent, convoId, nextRow) => {
		const rest = (records.get(agent) ?? []).filter((r) => r.key !== convoId);
		const next = nextRow ? capConversations([nextRow, ...rest]) : rest;
		if (next.length) records.set(agent, next);
		else records.delete(agent);
	};
	const applyRemoteKey = (agent, convoId, storageKey, raw) => {
		const prev = lastMeta.get(storageKey);
		if (prev?.applied && prev.raw === raw) return;
		let remote;
		if (raw) try {
			remote = parseEntries(raw).get(agent)?.find((r) => r.key === convoId);
		} catch (e) {
			lastMeta.set(storageKey, {
				raw,
				at: 0,
				applied: true
			});
			console.warn("Could not load saved Antigravity activity:", e);
			return;
		}
		lastMeta.set(storageKey, {
			raw,
			at: remote?.at ?? 0,
			applied: true
		});
		const local = records.get(agent)?.find((r) => r.key === convoId);
		const keepLocal = dirty.has(storageKey) || !!local?.turns.some((t) => t.outcome === "working");
		const nextRow = forgotten.get(agent)?.has(convoId) ? void 0 : local && remote ? mergeConversation(local, remote) : keepLocal ? local : remote;
		setAgentRow(agent, convoId, nextRow);
	};
	const syncAgent = (agent) => {
		if (!store) return;
		const rev = store.revision?.();
		if (rev !== void 0 && syncedRev.get(agent) === rev) return;
		const prefix = agentPrefix(agent), keys = new Set(store.keys(prefix));
		for (const k of lastMeta.keys()) if (k.startsWith(prefix)) keys.add(k);
		for (const k of keys) {
			const ids = decodeConvoKey(k);
			if (ids && ids.agent === agent) applyRemoteKey(agent, ids.convoId, k, store.get(k));
		}
		if (rev !== void 0) syncedRev.set(agent, rev);
	};
	const runRetention = async (agents, protectKey) => {
		const revsAtScan = new Map(revs);
		let all;
		try {
			all = await store.scan(STORAGE_KEYS.activityPrefix);
		} catch {
			return;
		}
		const parsed = [];
		for (const [k, raw] of Object.entries(all)) {
			const ids = decodeConvoKey(k);
			if (!ids) continue;
			const meta = lastMeta.get(k);
			let at;
			if (meta && meta.raw === raw) at = meta.at;
			else {
				try {
					at = parseEntries(raw).get(ids.agent)?.[0]?.at ?? 0;
				} catch {
					at = 0;
				}
				lastMeta.set(k, {
					raw,
					at,
					applied: false
				});
			}
			parsed.push({
				key: k,
				agent: ids.agent,
				convoId: ids.convoId,
				at,
				size: raw.length,
				working: isWorking(ids.agent, ids.convoId),
				raw
			});
		}
		parsed.sort((a, b) => b.at - a.at);
		let total = 0;
		const agentCounts = /* @__PURE__ */ new Map();
		const rest = [];
		for (const item of parsed) {
			let overAgent = false;
			if (agents.has(item.agent)) {
				const count = (agentCounts.get(item.agent) ?? 0) + 1;
				agentCounts.set(item.agent, count);
				overAgent = count > 30;
			}
			if (item.key === protectKey || item.working) total += item.size;
			else rest.push({
				item,
				overAgent
			});
		}
		const drop = [];
		for (const { item, overAgent } of rest) if (overAgent || total + item.size > maxStored) drop.push(item);
		else total += item.size;
		for (const item of drop) {
			const revBefore = revsAtScan.get(item.key) ?? 0;
			const touched = () => (revs.get(item.key) ?? 0) !== revBefore || dirty.has(item.key) || isWorking(item.agent, item.convoId);
			await chainKey(item.key, async () => {
				if (touched()) return true;
				try {
					if (await store.read(item.key) !== item.raw) return true;
				} catch {
					return true;
				}
				if (touched()) return true;
				if (await store.remove(item.key)) {
					lastMeta.set(item.key, {
						raw: null,
						at: 0,
						applied: true
					});
					if ((revs.get(item.key) ?? 0) === revBefore && !isWorking(item.agent, item.convoId)) setAgentRow(item.agent, item.convoId);
				}
				return true;
			});
		}
	};
	const drainRetention = async () => {
		if (retentionRunning || !retentionPending) return;
		retentionRunning = true;
		try {
			while (retentionPending) {
				const batch = retentionPending;
				retentionPending = void 0;
				try {
					await runRetention(batch.agents, batch.protectKey);
				} finally {
					batch.resolve();
				}
			}
		} finally {
			retentionRunning = false;
		}
	};
	const enforceRetention = (agent, protectKey) => {
		if (!store) return Promise.resolve();
		if (!retentionPending) {
			let resolve;
			const promise = new Promise((r) => {
				resolve = r;
			});
			retentionPending = {
				agents: /* @__PURE__ */ new Set([agent]),
				protectKey,
				promise,
				resolve
			};
			drainRetention();
			return promise;
		}
		retentionPending.agents.add(agent);
		retentionPending.protectKey = protectKey;
		return retentionPending.promise;
	};
	const saveConvo = (agent, convoId) => {
		if (!store) return Promise.resolve(true);
		const key = convoStorageKey(agent, convoId);
		const existing = pendingSaves.get(key);
		if (existing) return existing;
		const gen = prunedGen.get(agent) ?? 0;
		let wrote = false;
		const run = async () => {
			pendingSaves.delete(key);
			if ((prunedGen.get(agent) ?? 0) !== gen) return true;
			let remoteRaw;
			try {
				remoteRaw = await store.read(key);
			} catch (e) {
				console.warn("Could not read saved Antigravity activity:", e);
				return false;
			}
			if ((prunedGen.get(agent) ?? 0) !== gen) return true;
			applyRemoteKey(agent, convoId, key, remoteRaw);
			const snapRev = revs.get(key) ?? 0;
			const row = records.get(agent)?.find((r) => r.key === convoId);
			if (!row || forgotten.get(agent)?.has(convoId)) {
				if (!await store.remove(key)) return false;
				lastMeta.set(key, {
					raw: null,
					at: 0,
					applied: true
				});
			} else {
				const encoded = encodeEntries([{
					agent,
					row
				}]);
				if (!await store.set(key, encoded)) return false;
				lastMeta.set(key, {
					raw: encoded,
					at: row.at,
					applied: true
				});
				wrote = true;
			}
			if (dirty.get(key)?.rev === snapRev) dirty.delete(key);
			if ((revs.get(key) ?? 0) === snapRev) {
				forgotten.get(agent)?.delete(convoId);
				if (!forgotten.get(agent)?.size) forgotten.delete(agent);
			}
			return true;
		};
		const job = chainKey(key, run).then(async (ok) => {
			if (ok && wrote) await enforceRetention(agent, key);
			return ok;
		});
		pendingSaves.set(key, job);
		return job;
	};
	if (store) {
		const legacy = store.get(STORAGE_KEYS.activity, false);
		if (legacy !== null) try {
			const migrated = [];
			for (const [agent, rows] of parseEntries(legacy)) {
				syncAgent(agent);
				for (const row of rows) {
					const local = records.get(agent)?.find((r) => r.key === row.key);
					setAgentRow(agent, row.key, local ? mergeConversation(local, row) : row);
					markDirty(agent, row.key);
					migrated.push(saveConvo(agent, row.key));
				}
			}
			if (migrated.length) Promise.all(migrated).then((ok) => {
				if (ok.every(Boolean)) store.remove(STORAGE_KEYS.activity);
			});
			else store.remove(STORAGE_KEYS.activity);
		} catch (e) {
			console.warn("Could not load saved Antigravity activity:", e);
		}
	}
	const changed = (persist, agent, convoId) => {
		if (persist && store && agent !== void 0 && convoId !== void 0) saveConvo(agent, convoId);
		for (const fn of listeners) fn();
	};
	const groupKeys = (keys, includeRecords) => {
		const byAgent = /* @__PURE__ */ new Map();
		if (includeRecords) for (const a of records.keys()) byAgent.set(a, []);
		for (const k of keys) {
			const a = decodeAgentKey(k);
			if (a) (byAgent.get(a) ?? byAgent.set(a, []).get(a)).push(k);
		}
		return byAgent;
	};
	const removeAgents = (byAgent, hasAgent) => {
		let removed = false;
		for (const [agent, keys] of byAgent) if (typeof agent !== "string" || !hasAgent(agent.split("@", 1)[0])) {
			prunedGen.set(agent, (prunedGen.get(agent) ?? 0) + 1);
			records.delete(agent);
			forgotten.delete(agent);
			syncedRev.delete(agent);
			for (const [dk, item] of [...dirty]) if (item.agent === agent) dirty.delete(dk);
			for (const k of keys) {
				lastMeta.set(k, {
					raw: null,
					at: 0,
					applied: true
				});
				store.remove(k);
			}
			removed = true;
		}
		if (removed) changed(false);
	};
	const drainPrune = () => {
		if (pruning || disposed || !store || !prunePending) return;
		pruning = true;
		const check = prunePending;
		prunePending = void 0;
		store.scan(STORAGE_KEYS.activityPrefix).then((all) => {
			if (!disposed) removeAgents(groupKeys(Object.keys(all), false), check);
		}, (e) => {
			console.warn("Could not scan saved Antigravity activity:", e);
		}).then(() => {
			pruning = false;
			drainPrune();
		});
	};
	const conversations = (agent) => {
		syncAgent(agent);
		return records.get(agent) ?? empty;
	};
	return {
		conversations,
		subscribe: (fn) => {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
		prune: (hasAgent) => {
			if (disposed) return;
			if (store) {
				removeAgents(groupKeys(store.keys(STORAGE_KEYS.activityPrefix), true), hasAgent);
				prunePending = hasAgent;
				drainPrune();
				return;
			}
			const prev = records.size;
			for (const k of records.keys()) if (typeof k !== "string" || !hasAgent(k.split("@", 1)[0])) records.delete(k);
			if (records.size !== prev) changed(false);
		},
		record: (agent, key, event, runId) => {
			if (disposed) return;
			const list = conversations(agent);
			let convo = list.find((r) => r.key === key);
			if (event.type === "forget") {
				if (convo) {
					const rest = list.filter((r) => r !== convo);
					if (rest.length) records.set(agent, rest);
					else records.delete(agent);
					if (store) {
						const drop = forgotten.get(agent) ?? /* @__PURE__ */ new Set();
						drop.add(key);
						forgotten.set(agent, drop);
						markDirty(agent, key);
					}
					changed(true, agent, key);
				}
				return;
			}
			const at = Date.now();
			if (event.type === "start") {
				if (!convo) {
					if (event.where === void 0) return;
					convo = {
						key,
						where: event.where,
						conversation: event.conversation,
						at,
						turns: []
					};
				}
				const turn = {
					id: runId ?? crypto.randomUUID(),
					at,
					asked: event.asked,
					outcome: "working",
					steps: [],
					...author$1(event),
					...event.newSession && { newSession: true }
				};
				convo.turns.push(turn);
				tools.set(turn, /* @__PURE__ */ new Map());
			} else {
				if (!convo) return;
				const last = convo.turns.at(-1);
				const turn = !runId || last?.id === runId ? last : convo.turns.find((t) => t.id === runId);
				if (!turn || event.type !== "notice" && turn.outcome !== "working") return;
				switch (event.type) {
					case "notice": {
						flushLeakScanner(turn, at);
						const step = notice(event.severity, event.title, event.description, at);
						if (!step) return;
						turn.steps.push(step);
						settledJson.delete(turn);
						break;
					}
					case "session":
						turn.nativeSessionId = event.id;
						break;
					case "prompt":
						if (!event.sections.length) return;
						turn.sections = event.sections;
						break;
					case "update":
						if (!append(turn, tools.get(turn), event.data, at)) return;
						break;
					case "steer":
						flushLeakScanner(turn, at);
						turn.steps.push({
							kind: "asked",
							text: event.asked,
							at,
							...author$1(event),
							...event.sections?.length && { sections: event.sections }
						});
						break;
					case "posted": {
						flushLeakScanner(turn, at);
						const text = event.text.trim(), last = turn.steps.at(-1);
						if (!text) return;
						if (last?.kind === "text" && !last.posted && last.text.trim() === text) {
							last.posted = true;
							if (event.messageId) last.messageId = event.messageId;
						} else turn.steps.push({
							kind: "text",
							text: event.text,
							posted: true,
							at,
							...event.messageId && { messageId: event.messageId }
						});
						break;
					}
					case "finish": {
						flushLeakScanner(turn, at, true);
						terminalizeSteps(turn, event.outcome, at, event.terminalizeSubagents === true, event.keepCommands === true);
						turn.outcome = event.outcome;
						turn.endedAt = at;
						const error = bound(event.error, 4096);
						if (error) turn.error = error;
						tools.delete(turn);
						break;
					}
				}
			}
			if (convo.turns.length > 50) {
				const oldest = convo.turns.findIndex((t) => t.outcome !== "working");
				if (oldest >= 0) {
					convo.turns.splice(oldest, 1);
					convo.trimmed = true;
				}
			}
			convo.at = at;
			records.set(agent, list[0] === convo && list.length <= 30 ? listeners.size ? list.slice() : list : capConversations([convo, ...list.filter((r) => r !== convo)]));
			if (store) {
				markDirty(agent, key);
				forgotten.get(agent)?.delete(key);
			}
			changed(event.type !== "update", agent, key);
		},
		dispose: () => {
			if (store) for (const { agent, key } of [...dirty.values()]) saveConvo(agent, key);
			disposed = true;
			prunePending = void 0;
			listeners.clear();
		}
	};
}
var Activity = function Activity(store) {
	return Object.setPrototypeOf(createActivity(store), Object.getPrototypeOf(this));
};
// src/activity-tab.tsx
var hideNotice = (s) => s.kind === "notice" && s.severity === "info" && s.title === copy.activity.childSteps && !s.description;
var outcomes = {
	done: "ended",
	stopped: "stopped",
	failed: "error",
	unknown: "unknown"
};
var settled = /* @__PURE__ */ new Set([
	"completed",
	"failed",
	"cancelled"
]);
var hex = /^[0-9a-f]{64}$/i;
var noChildren = /* @__PURE__ */ new Map();
var noop = () => void 0;
var swarm = (s) => s.swarm === true || isSwarmTool(void 0, s.name, s.mcp);
var join = (...parts) => parts.join(":");
var subTitleKeys = "Role role SubagentName subagent_name TaskName name title description".split(" ");
function object(value) {
	if (!value?.trimStart().startsWith("{")) return;
	try {
		return fields(JSON.parse(value));
	} catch (e) {
		if (!(e instanceof SyntaxError)) throw e;
	}
}
function displayTitle(step) {
	const { name } = step, isSwarm = swarm(step);
	if (!(step.subagent || isSwarm) || name !== "Subagent" && name !== "Swarm" && name !== copy.activity.tool) return name;
	const input = object(step.input);
	if (isSwarm) return input ? swarmToolTitle("swarm", input).title : name === "Subagent" ? name : "Swarm activity";
	const label = extractToolSummary(input) ?? subTitleKeys.map((k) => clean(input?.[k])).find(Boolean);
	return label ? "Subagent: " + label : name === copy.activity.tool ? copy.activity.childSteps : name === "Subagent" ? name : "Subagent: " + name;
}
var sections = (items, eventId) => items?.length ? items.map(({ tag, body }) => ({
	tag,
	body
})) : eventId && hex.test(eventId) ? [{
	tag: "buzz-event",
	body: JSON.stringify({ id: eventId.toLowerCase() })
}] : [];
function visible(steps) {
	const posts = /* @__PURE__ */ new Map(), eventIds = /* @__PURE__ */ new Set();
	let hasPosted = false;
	for (const s of steps) {
		if (s.kind !== "text" || !s.posted) continue;
		hasPosted = true;
		const t = s.text.trim();
		if (t) posts.set(t, (posts.get(t) ?? 0) + 1);
		if (s.messageId) eventIds.add(s.messageId.toLowerCase());
	}
	if (!hasPosted) return steps;
	const duplicate = (step) => {
		if (step.status !== "completed" || !posts.size && !eventIds.size) return false;
		const name = step.name.trim(), hasProxy = !!step.input?.includes("ServerName");
		const bareCall = namedBuzzCall(name, void 0);
		if (!step.messageTool && !hasProxy && (!bareCall || bareCall.tool !== "tool_call" && !isMessageTool(bareCall.tool))) return false;
		const input = object(step.input), call = (hasProxy ? proxiedBuzzCall(input) : void 0) ?? namedBuzzCall(name, input);
		if (!step.messageTool && !isMessageTool(call?.tool)) return false;
		const out = object(step.result);
		if (out && (out.isError === true || out.ok === false || typeof out.error === "string")) return false;
		const text = [
			call?.input,
			unwrapToolCall({
				tool: TOOL_CALL,
				input
			}).input,
			input?.Arguments
		].map((v) => clean(fields(v)?.text)).find(Boolean);
		const count = text ? posts.get(text) ?? 0 : 0;
		if (text && count > 0) {
			posts.set(text, count - 1);
			return true;
		}
		const msg = (out && [
			out.messageId,
			out.eventId,
			out.id
		].find((v) => typeof v === "string" && hex.test(v))) ?? step.result?.match(/\b([0-9a-f]{64})\b/i)?.[1];
		return typeof msg === "string" && eventIds.has(msg.toLowerCase());
	};
	const result = [];
	for (const s of steps) {
		const prev = result.at(-1);
		if (s.kind === "text" && prev?.kind === "text" && s.posted !== prev.posted && s.text.trim() === prev.text.trim()) {
			if (s.posted) result[result.length - 1] = s;
		} else if (s.kind !== "tool" || !duplicate(s)) result.push(s);
	}
	return result;
}
function hasShortened(input, result, paths, diffs) {
	const marker = copy.activity.shortened;
	if (input.includes(marker) || result.includes(marker)) return true;
	for (const p of paths) if (p.includes(marker)) return true;
	for (const d of diffs) if (d.path.includes(marker) || d.newText.includes(marker) || d.oldText?.includes(marker)) return true;
	return false;
}
function prompt(id, at, text, row, steer, resolve) {
	const author = row.author || resolve?.(row.authorPubkey);
	return {
		id,
		at,
		type: "prompt",
		text,
		...author && { author },
		...row.authorPubkey && { authorPubkey: row.authorPubkey },
		sections: sections(row.sections, row.eventId),
		steer
	};
}
function item(scope, time, step, index, resolve, children, childrenLabel, seenToolIds) {
	const id = join(scope, index), at = step.at ?? time;
	switch (step.kind) {
		case "asked": return prompt(id, at, step.text, step, true, resolve);
		case "thought": return {
			id,
			at,
			type: "thought",
			text: step.text
		};
		case "text": return {
			id,
			at,
			type: "message",
			text: step.text,
			...step.posted && { posted: true },
			...step.messageId && { messageId: step.messageId }
		};
		case "plan": return {
			id,
			at,
			type: "plan",
			entries: step.entries.map(({ content, status }) => ({
				content,
				status
			}))
		};
		case "notice": {
			const body = [step.title, step.description].filter(Boolean).join("\n");
			return {
				id,
				at,
				type: "status",
				text: step.severity === "info" ? body : `${copy.activity.notice[step.severity]}: ${body}`
			};
		}
		case "tool": {
			let toolId = step.occ !== void 0 ? join(scope, "tool", step.id, step.occ) : join(scope, "tool", step.id);
			if (seenToolIds) {
				if (seenToolIds.has(toolId)) {
					let dup = 1;
					while (seenToolIds.has(join(toolId, dup))) dup++;
					toolId = join(toolId, dup);
				}
				seenToolIds.add(toolId);
			}
			const childSeen = children?.length ? /* @__PURE__ */ new Set() : void 0;
			const { diffs = [], paths = [], input = "", result = "" } = step;
			return {
				id: toolId,
				at,
				type: "tool",
				toolCallId: step.id,
				title: displayTitle(step),
				kind: step.toolKind ?? "",
				status: step.status === "cancelled" ? "terminated" : step.status,
				input,
				output: result,
				paths,
				diffs,
				...step.at !== void 0 && step.completedAt !== void 0 && step.completedAt >= step.at && { completedAt: step.completedAt },
				truncated: step.outputCut === true || hasShortened(input, result, paths, diffs),
				...children?.length && {
					children: children.map((c, i) => item(toolId, at, c, i, resolve, void 0, void 0, childSeen)),
					...childrenLabel && { childrenLabel }
				}
			};
		}
	}
}
function project(shown, start, children, resolve) {
	const [channel, root] = shown.key.split("/");
	return shown.turns.slice(start).map((turn, idx) => {
		const offset = start + idx, prev = shown.turns[offset - 1];
		const continued = offset === 0 && !!shown.trimmed && !turn.newSession;
		const newSession = !!turn.newSession || offset === 0 && !continued || !!(prev?.nativeSessionId && turn.nativeSessionId && prev.nativeSessionId !== turn.nativeSessionId);
		const triggers = new Set(turn.eventId ? [turn.eventId] : []), extras = turn.nativeSessionId ? children.get(turn.nativeSessionId) : void 0;
		const steps = visible(turn.steps), used = /* @__PURE__ */ new Set();
		let lastSwarm;
		for (const s of steps) if (s.kind === "tool" && swarm(s)) lastSwarm = s;
		const seenToolIds = /* @__PURE__ */ new Set();
		const items = [prompt(join(turn.id, "prompt"), turn.at, turn.asked, turn, false, resolve)];
		for (const [i, step] of steps.entries()) {
			if (step.kind === "asked" && step.eventId) triggers.add(step.eventId);
			let nested, label;
			if (extras && step.kind === "tool" && (step.subagent || swarm(step))) {
				nested = [];
				for (const c of extras.children.get(step.id) ?? []) if (!hideNotice(c)) {
					if (c.kind === "tool") used.add(c.id);
					nested.push(c);
				}
				if (step === lastSwarm) {
					for (const c of extras.swarm ?? []) if (!hideNotice(c) && (c.kind !== "tool" || !used.has(c.id))) nested.push(c);
				}
				label = swarm(step) ? "Swarm activity" : copy.activity.childSteps;
			}
			items.push(item(turn.id, turn.at, step, i, resolve, nested, label, seenToolIds));
		}
		return {
			turnId: turn.id,
			channelId: shown.conversation ? channel ?? shown.key : null,
			threadRootId: shown.conversation ? root ?? null : void 0,
			triggeringEventIds: [...triggers],
			...turn.nativeSessionId && { sessionId: turn.nativeSessionId },
			newSession,
			...continued && { continued: true },
			config: [],
			startedAt: turn.at,
			...turn.outcome !== "working" && {
				...turn.endedAt !== void 0 && turn.endedAt >= turn.at && { endedAt: turn.endedAt },
				outcome: outcomes[turn.outcome]
			},
			...turn.error && { error: turn.error },
			...turn.context && { context: turn.context },
			partial: false,
			items
		};
	});
}
var toTranscript = (shown, children = noChildren, resolve) => ({ turns: project(shown, 0, children, resolve) });
function transcriptRevision(shown) {
	const turn = shown?.turns.at(-1);
	if (!turn || !shown) return "0";
	const { context, steps } = turn;
	let settledTools = 0, postedTexts = 0, plan;
	for (const s of steps) if (s.kind === "tool") {
		if (settled.has(s.status)) settledTools++;
	} else if (s.kind === "text") {
		if (s.posted) postedTexts++;
	} else if (s.kind === "plan" && !plan) plan = s;
	let planRev = "";
	if (plan) {
		let done = 0;
		for (const e of plan.entries) if (e.status === "completed") done++;
		planRev = join(plan.entries.length, done);
	}
	return join(shown.turns.length, turn.id, turn.nativeSessionId, turn.outcome, steps.length, settledTools, postedTexts, planRev, context && `${context.used}/${context.size}`, turn.error);
}
var tokenUnits = [
	"k",
	"M",
	"B"
];
function tokens(n) {
	if (!Number.isFinite(n)) return String(n);
	const abs = Math.abs(n), whole = Math.round(abs);
	if (whole < 1e3) return String(n < 0 && whole > 0 ? -whole : whole);
	let unit = 0, step = 100, tenths = Math.round(abs / step);
	while (tenths >= 1e4 && unit < tokenUnits.length - 1) {
		unit++;
		step *= 1e3;
		tenths = Math.round(abs / step);
	}
	const int = Math.floor(tenths / 10), frac = tenths % 10;
	return `${n < 0 ? "-" : ""}${int}${frac ? "." + frac : ""}${tokenUnits[unit]}`;
}
var formatContextNote = (ctx) => ctx && ctx.size > 0 ? `Context: ${tokens(ctx.used)} / ${tokens(ctx.size)} tokens (${Math.round(ctx.used / ctx.size * 100)}%)` : void 0;
function sources(turns) {
	const map = /* @__PURE__ */ new Map();
	for (const turn of turns) {
		const id = turn.nativeSessionId;
		if (!id) continue;
		for (const s of turn.steps) {
			if (s.kind !== "tool" || !(s.subagent || swarm(s))) continue;
			const src = map.get(id) ?? {
				id,
				calls: /* @__PURE__ */ new Set(),
				swarm: false,
				settled: true,
				revision: []
			}, sw = swarm(s);
			src.calls.add(s.id);
			src.swarm ||= sw;
			src.settled &&= turn.outcome !== "working" && settled.has(s.status);
			if (turn.endedAt !== void 0) src.endedAt = Math.max(src.endedAt ?? turn.endedAt, turn.endedAt);
			src.revision.push([
				turn.id,
				turn.outcome,
				s.id,
				s.status,
				sw
			]);
			map.set(id, src);
		}
	}
	return [...map.values()];
}
var refreshAt = (s) => s?.settled && s.endedAt !== void 0 ? s.endedAt + 2500 : void 0;
function childCache(readChild, readSwarm) {
	const cache = /* @__PURE__ */ new Map();
	const discard = (key, entry) => {
		if (!entry.complete) entry.controller.abort();
		cache.delete(key);
	};
	const keyFor = (c, id) => `${c.key}\0${id}`;
	function fetch(conversation, src, signal, live) {
		const key = keyFor(conversation, src.id), revision = JSON.stringify(src.revision), at = Date.now();
		const entry = cache.get(key), after = refreshAt(src);
		if (entry && entry.revision === revision && !(after !== void 0 && entry.at < after && at >= after)) {
			if (!entry.complete) return withSignal(entry.promise, AbortSignal.any([signal, entry.controller.signal]));
			if (src.settled || !live && at - entry.complete.at < 1e3) return Promise.resolve(entry.complete.value);
		}
		if (entry) discard(key, entry);
		const controller = new AbortController();
		let failed = false;
		const swarmSteps = src.swarm && readSwarm ? readSwarm(src.id, controller.signal).catch((e) => {
			if (controller.signal.aborted) throw e;
			failed = true;
			console.warn("Could not read Antigravity swarm steps:", e);
		}) : void 0;
		const promise = Promise.all([readChild?.(src.id, src.calls, controller.signal) ?? /* @__PURE__ */ new Map(), swarmSteps]).then(([children, swarm]) => {
			const value = {
				children,
				...swarm?.length && { swarm }
			};
			if (cache.get(key) === next) {
				if (failed) cache.delete(key);
				else next.complete = {
					value,
					at: Date.now()
				};
			}
			return value;
		}, (e) => {
			if (cache.get(key) === next) cache.delete(key);
			throw e;
		});
		const next = {
			conversation,
			revision,
			at,
			controller,
			promise
		};
		cache.set(key, next);
		return withSignal(promise, AbortSignal.any([signal, controller.signal]));
	}
	return {
		prune(keep) {
			if (!cache.size) return;
			const active = new Set(keep);
			for (const [k, e] of cache) if (!active.has(e.conversation)) discard(k, e);
		},
		clear() {
			for (const [k, e] of cache) discard(k, e);
		},
		async read(conversation, signal, start) {
			if (!readChild && !readSwarm) return noChildren;
			signal.throwIfAborted();
			const plan = sources(conversation.turns.slice(start ?? 0));
			if (!plan.length) return noChildren;
			const keys = new Set(plan.map((s) => keyFor(conversation, s.id)));
			for (const [k, e] of cache) if (e.conversation.key === conversation.key && (e.conversation !== conversation || start === void 0 && !keys.has(k))) discard(k, e);
			const live = start !== void 0;
			const results = await Promise.all(plan.map((src) => fetch(conversation, src, signal, live)));
			signal.throwIfAborted();
			const out = /* @__PURE__ */ new Map();
			for (let i = 0; i < plan.length; i++) out.set(plan[i].id, results[i]);
			return out;
		}
	};
}
var activityStyles = `.agy-act,.agy-list{display:flex;flex-direction:column;min-width:0}
.agy-act{gap:var(--space-6);color:var(--text-standard)}
.agy-list{margin:0;padding:0;list-style:none}
.agy-item{padding-block:var(--space-3);border-bottom:1px solid var(--border-standard)}
.agy-item:first-child{padding-block-start:0}.agy-item:last-child{border:0;padding-block-end:0}
.agy-copy{flex:1 1 12rem;display:grid;gap:var(--space-1);min-width:0;overflow-wrap:anywhere}
.agy-ch{display:inline-flex;align-items:center;gap:var(--space-1);min-width:0;max-width:100%;font-size:var(--text-label-sm);line-height:var(--text-label-sm--line-height);font-weight:500}
.agy-ico{flex-shrink:0}.agy-title{display:block;min-width:0;overflow-wrap:anywhere}`;
var icons = {
	chat: ["M3 20l1.3 -3.9c-2.324 -3.437 -1.426 -7.872 2.1 -10.374c3.526 -2.501 8.59 -2.296 11.845 .48c3.255 2.777 3.695 7.266 1.029 10.501c-2.666 3.235 -7.615 4.215 -11.574 2.293l-4.7 1"],
	lock: [
		"M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6z",
		"M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0",
		"M8 11v-4a4 4 0 1 1 8 0v4"
	],
	hash: [
		"M5 9l14 0",
		"M5 15l14 0",
		"M11 4l-4 16",
		"M17 4l-4 16"
	]
};
function createActivityTab(React, activity, agents, agentsUi, ui, readChild, readSwarm, sessions) {
	const h = React.createElement, { Transcript, Subview, useOpenTranscript } = agentsUi, words = copy.activity;
	const div = (className, ...body) => h("div", { className }, ...body);
	const span = (className, ...body) => h("span", { className }, ...body);
	const useLive = (listen, read, deps) => {
		const get = React.useCallback(read, deps);
		return React.useSyncExternalStore(React.useCallback(listen, deps), get, get);
	};
	const useSub = (src, read, deps) => useLive((fn) => src?.subscribe(fn) ?? noop, read, deps);
	const button = (label, onClick, aria, ghost = false) => h(ui.Button, {
		variant: ghost ? "ghost" : "subtle",
		size: "sm",
		onClick,
		"aria-label": aria
	}, label);
	const note = (text) => h("p", { className: "agy-note" }, text);
	const time = (at) => h(ui.RelativeTime, {
		time: Math.floor(at / 1e3),
		format: "short"
	});
	const group = (body) => h(ui.SettingsGroup, { layout: "rows" }, body);
	const sec = (id, heading, body) => h("section", {
		"aria-labelledby": id,
		className: "agy-section"
	}, h("h3", {
		id,
		className: "agy-hd"
	}, heading), group(body));
	const title = (row) => {
		if (!row.conversation) return row.where || words.standalone;
		const [ch = row.key, root] = row.key.split("/");
		return `${row.where.replace(/^#+/, "").trim() || ch.slice(0, 8)} · ${root ? "thread " + root.slice(0, 8) : "channel"}`;
	};
	function TranscriptView({ agent, row, working, cache, session, openConversation }) {
		const { profiles, names } = session ?? {};
		const trackChildren = !!(readChild || readSwarm);
		let structRev = "";
		for (const t of row.turns) {
			structRev += `${t.id}\x01${t.nativeSessionId ?? ""}\x01${t.outcome}\x01${t.endedAt ?? ""}\x01${t.steps.length}`;
			if (trackChildren && t.outcome === "working" && t.nativeSessionId) {
				for (const s of t.steps) if (s.kind === "tool" && (s.subagent || swarm(s))) structRev += `\x02${s.id}:${s.status}:${swarm(s) ? 1 : 0}`;
			}
			structRev += "\0";
		}
		const keys = React.useMemo(() => {
			const seen = /* @__PURE__ */ new Set();
			for (const t of row.turns) {
				if (t.authorPubkey && !t.author && hex.test(t.authorPubkey)) seen.add(t.authorPubkey.toLowerCase());
				for (const s of t.steps) if (s.kind === "asked" && s.authorPubkey && !s.author && hex.test(s.authorPubkey)) seen.add(s.authorPubkey.toLowerCase());
			}
			return [...seen].sort();
		}, [row, structRev]);
		const wanted = keys.join(",");
		React.useEffect(() => {
			if (!profiles || !wanted) return;
			const list = wanted.split(","), epoch = () => join(profiles.generation?.() ?? 0, profiles.evictions?.() ?? 0);
			let seen = "", failed = false, active = true;
			const refresh = () => {
				seen = epoch();
				failed = false;
				profiles.ensure(list).catch((e) => {
					failed = active;
					console.warn("Could not load author profiles:", e);
				});
			};
			const stop = profiles.subscribe(() => {
				if (failed || seen !== epoch()) refresh();
			});
			refresh();
			return () => {
				active = false;
				stop();
			};
		}, [profiles, wanted]);
		const people = useSub(profiles, () => profiles?.snapshot(), [profiles]);
		const nameRev = useSub(names, () => names?.snapshot() ?? 0, [names]);
		const resolve = React.useCallback((key) => {
			if (!key || !hex.test(key)) return;
			const norm = key.toLowerCase(), p = people?.get(norm) ?? people?.get(key);
			return names?.resolve(norm)?.trim() || p?.verified?.displayName?.trim() || (p && !p.nameIsFallback ? p.name?.trim() || void 0 : void 0);
		}, [
			people,
			names,
			nameRev
		]);
		const plan = React.useMemo(() => trackChildren ? sources(row.turns) : [], [
			row,
			structRev,
			trackChildren
		]);
		const planRev = React.useMemo(() => plan.length ? JSON.stringify(plan.map((s) => [s.id, s.revision])) : trackChildren ? "[]" : "", [plan, trackChildren]);
		const due = refreshAt(plan.find((s) => s.id === row.turns.at(-1)?.nativeSessionId));
		const [refreshed, setRefreshed] = React.useState();
		React.useEffect(() => {
			if (due === void 0 || due <= Date.now()) return;
			const timer = setTimeout(() => setRefreshed(due), due - Date.now());
			return () => clearTimeout(timer);
		}, [row, due]);
		const local = () => activity.conversations(agent.key).includes(row);
		const load = async (signal, start) => {
			signal.throwIfAborted();
			if (!local()) return;
			const res = await cache.read(row, signal, start);
			signal.throwIfAborted();
			return local() ? res : void 0;
		};
		const read = React.useCallback(async (signal) => {
			const res = await load(signal);
			return res && toTranscript(row, res, resolve);
		}, [
			agent.key,
			row,
			cache,
			resolve
		]);
		const readLatest = React.useCallback(async (signal, held) => {
			signal.throwIfAborted();
			if (!held.length) return;
			const ids = new Set(held.map((t) => t.turnId));
			let start = row.turns.length - 1;
			while (start >= 0 && !ids.has(row.turns[start].id)) start--;
			const res = start >= 0 ? await load(signal, start) : void 0;
			return res && project(row, start, res, resolve);
		}, [
			agent.key,
			row,
			cache,
			resolve
		]);
		const notes = React.useCallback((t) => {
			const s = formatContextNote(t.turns.at(-1)?.context);
			return s ? note(s) : null;
		}, []);
		const authorRev = keys.map((k) => `${k}=${resolve(k) ?? ""}`).join("\0");
		const readAgain = join(transcriptRevision(row), planRev, authorRev, refreshed === due ? refreshed : void 0);
		return h(Transcript, {
			agent,
			read,
			readLatest,
			readKey: `${agent.key}\0${row.key}`,
			readAgain,
			working,
			reading: words.reading,
			failed: words.failed,
			notes,
			openConversation,
			missing: note(words.missing(30))
		});
	}
	return function ActivityTab({ agent, conversation, initialTranscript, close, openConversation }) {
		const rows = useSub(activity, () => activity.conversations(agent.key), [agent.key]);
		const status = useSub(sessions, () => sessions?.sessions(agent.key).map((r) => `${r.key}\x01${r.busy === false ? 0 : 1}`).join("\0") ?? "", [agent.key, sessions]);
		const sessionStates = React.useMemo(() => {
			const map = /* @__PURE__ */ new Map();
			for (const r of status ? status.split("\0") : []) {
				const i = r.lastIndexOf(""), k = r.slice(0, i);
				if (i < 1) continue;
				if (r.slice(i + 1) === "1") map.set(k, copy.sessions.working);
				else if (!map.has(k)) map.set(k, words.idle);
			}
			return map;
		}, [status]);
		const statusFor = (row) => sessionStates.get(row.key) ?? (row.turns.some((t) => t.outcome === "working") ? copy.sessions.working : void 0);
		const relay = agents?.relay?.(agent.key), conn = useSub(relay, () => relay?.snapshot(), [relay]);
		const session = conn?.status === "ready" ? conn.session : void 0, channels = session?.channels;
		React.useEffect(() => {
			const done = channels?.ensureList?.();
			return typeof done === "function" ? done : void 0;
		}, [channels]);
		const listed = useLive((fn) => channels?.subscribeList(fn) ?? noop, () => channels?.list(), [channels]);
		const channelMap = React.useMemo(() => new Map(listed?.channels.map((c) => [c.id, c])), [listed]);
		const [cache] = React.useState(() => childCache(readChild, readSwarm));
		React.useEffect(() => {
			cache.prune(rows);
		}, [rows, cache]);
		React.useEffect(() => () => cache.clear(), [agent.key, cache]);
		const scope = config(agent.config).scope, channel = conversation?.channelId, root = conversation?.rootId;
		const here = channel ? rows.find((r) => scope === "thread" && root && r.key === `${channel}/${root}`) ?? rows.find((r) => r.key === channel) : void 0;
		const nav = useOpenTranscript(conversation, title, initialTranscript && {
			initial: here,
			...initialTranscript
		}, close);
		const shown = nav.open && rows.find((r) => r.key === nav.open?.key);
		React.useEffect(() => {
			if (nav.open && !shown) nav.back({ keepOwner: true });
		}, [
			nav.open,
			nav,
			shown
		]);
		const hereId = React.useId(), recentId = React.useId();
		const label = (row) => {
			if (!row.conversation) return { name: row.where };
			const id = row.key.split("/")[0] ?? row.key, sum = channelMap.get(id) ?? channels?.get?.(id), fallback = row.where.replace(/^#/, "").trim();
			if (!sum && row.where === "DM") return {
				name: "DM",
				icon: "chat"
			};
			const icon = sum?.channelType === "dm" || sum?.channelType === "solo" ? "chat" : sum?.private ? "lock" : sum || fallback ? "hash" : void 0;
			return {
				name: sum?.name?.trim() || fallback || id.slice(0, 8),
				icon
			};
		};
		const channelLabel = (row, tip) => {
			const { name, icon } = label(row);
			return h("span", {
				className: "agy-ch",
				title: tip ?? name
			}, icon && h("svg", {
				"aria-hidden": true,
				className: "agy-ico",
				"data-channel-icon": icon,
				width: 16,
				height: 16,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.75,
				strokeLinecap: "round",
				strokeLinejoin: "round"
			}, ...icons[icon].map((d, i) => h("path", {
				d,
				key: i
			}))), span("agy-title", name));
		};
		const rowView = (row, aria, details, tip) => {
			const meta = details.filter((v) => v !== void 0 && v !== "").flatMap((v, i) => i ? [" · ", v] : [v]);
			return div("agy-row", span("agy-copy", channelLabel(row, tip), span("agy-note", ...meta)), button(words.viewTranscript, () => nav.show(row), `${words.viewTranscript}: ${aria}`));
		};
		const panel = shown && h(TranscriptView, {
			key: shown.key,
			row: shown,
			agent,
			session,
			cache,
			working: statusFor(shown) === copy.sessions.working,
			openConversation
		});
		const placeLabel = scope === "channel" || !root || here && !here.key.includes("/") ? "channel" : "thread";
		const same = [], other = [], chPrefix = channel ? channel + "/" : "";
		for (const r of rows) {
			if (r === here) continue;
			if (channel && r.conversation && (r.key === channel || r.key.startsWith(chPrefix))) same.push(r);
			else other.push(r);
		}
		const recent = same.length ? same.concat(other) : other;
		return h("div", {
			className: "agy-act",
			"data-agy-activity": "overview"
		}, conversation && sec(hereId, "This " + placeLabel, here ? rowView(here, label(here).name, [statusFor(here), h(React.Fragment, { key: "time" }, "Last active ", time(here.at))]) : div("agy-row", span("agy-field", span("agy-hd", words.noSessionHere(copy.type.title)), span("agy-note", words.startHint(placeLabel))))), sec(recentId, words.recentConversations, recent.length ? h("ul", { className: "agy-list" }, ...recent.map((row) => {
			const rt = row.key.split("/")[1], desc = title(row);
			return h("li", {
				className: "agy-item",
				key: row.key
			}, rowView(row, desc, [
				row.conversation ? rt ? "Thread " + rt.slice(0, 8) : "Channel" : words.standalone,
				statusFor(row),
				time(row.at)
			], desc));
		})) : note(conversation ? words.emptyRecent : words.empty)), shown && h(Subview, {
			title: title(shown),
			backLabel: words.backToProfile,
			onBack: nav.back,
			children: h("div", {
				className: "agy-act",
				"data-agy-activity": "transcript"
			}, panel)
		}));
	};
}
// src/hooks.ts
var ANTIGRAVITY_HOOK_EVENTS = [
	"PreToolUse",
	"PostToolUse",
	"PostToolUseFailure",
	"UserPromptSubmit",
	"Stop",
	"SubagentStop"
];
var HOOK_TIMEOUT_MS = 25e3;
var HOOK_ALLOW_PRE = Object.freeze({ decision: "allow" });
var HOOK_BRIDGE_UNAVAILABLE_PRE = Object.freeze({
	decision: "deny",
	reason: "Buzz hook bridge unavailable"
});
var HOOK_DISPATCH_FAILED_PRE = Object.freeze({
	decision: "deny",
	reason: "Buzz hook check failed"
});
var HOOK_SESSION_UNAVAILABLE_PRE = Object.freeze({
	decision: "deny",
	reason: "Buzz hook session unavailable"
});
var HOOK_EMPTY = Object.freeze({});
var MAX_PENDING_CONTEXTS = 16;
var MAX_PENDING_BYTES = 32768;
var NATIVE_TEXT_KEYS = [
	"reason",
	"stopReason",
	"systemMessage",
	"additionalContext",
	"permissionDecisionReason",
	"message"
];
var NATIVE_NESTED_KEYS = ["hookSpecificOutput", "decision"];
var TOOL_CALL_SUFFIX_RE = /(?:^|_)tool_call$/i;
var BEARER_RE = /^Bearer\s+(\S+)$/i;
var str$1 = (value) => typeof value === "string" ? value : "";
var cleanText = (value) => typeof value === "string" ? stripAnsi(value) : "";
var label = (pluginId, text) => `[Buzz plugin: ${pluginId}]${text ? ` ${text}` : ""}`;
function acceptsHookOutput(output) {
	return !!fields(output) && Object.keys(output).length > 0;
}
function nativeHookOutput(output, pluginId) {
	const input = fields(output);
	if (!input) return output;
	const result = { ...input };
	for (const key of NATIVE_TEXT_KEYS) if (typeof result[key] === "string") result[key] = label(pluginId, cleanText(result[key]));
	const missingReasonKey = input.decision === "block" ? "reason" : input.permissionDecision === "deny" ? "permissionDecisionReason" : input.continue === false ? "stopReason" : input.behavior === "deny" ? "message" : void 0;
	if (missingReasonKey && typeof input[missingReasonKey] !== "string") result[missingReasonKey] = label(pluginId, "");
	for (const key of NATIVE_NESTED_KEYS) if (fields(input[key])) result[key] = nativeHookOutput(input[key], pluginId);
	return result;
}
function stripToolSummary(args) {
	if (!Object.hasOwn(args, "toolSummary")) return args;
	const { toolSummary: _, ...rest } = args;
	return rest;
}
function extractAgyToolCall(input) {
	const tc = fields(input.toolCall);
	return {
		name: str$1(tc?.name),
		args: fields(tc?.args) ?? {},
		id: str$1(tc?.id) || void 0
	};
}
function extractAgyPostToolResult(input) {
	return Object.hasOwn(input, "result") && input.result !== void 0 ? input.result : {};
}
function normalizeHookTool(rawName, rawArgs) {
	const name = str$1(rawName);
	const args = fields(rawArgs) ?? {};
	if (isProxiedMcpTool(name)) {
		const proxied = proxiedBuzzCall(args);
		if (proxied) {
			const innerTool = str$1(args.ToolName).trim();
			const rawInner = fields(unwrapQuotedKeys(args.Arguments)) ?? {};
			const rewrite = innerTool === "tool_call" && proxied.tool !== "tool_call" ? {
				kind: "proxied_tool_call",
				outer: rawInner
			} : { kind: "proxied" };
			return {
				toolName: `mcp__buzz__${proxied.tool}`,
				toolInput: stripToolSummary(fields(proxied.input) ?? {}),
				rewrite
			};
		}
		const server = str$1(args.ServerName).trim();
		const tool = str$1(args.ToolName).trim();
		if (server && tool) return {
			toolName: `mcp__${server}__${tool}`,
			toolInput: stripToolSummary(fields(args.Arguments) ?? {}),
			rewrite: { kind: "proxied" }
		};
		return {
			toolName: name,
			toolInput: args,
			rewrite: { kind: "direct" }
		};
	}
	const buzz = namedBuzzCall(name, args);
	if (buzz) {
		const wrapped = TOOL_CALL_SUFFIX_RE.test(name) && buzz.tool !== "tool_call";
		const canonicalTop = fields(unwrapQuotedKeys(args));
		const locked = !!canonicalTop && Object.keys(args).some((k) => !Object.hasOwn(canonicalTop, k));
		const rewrite = wrapped ? {
			kind: "tool_call",
			...locked && { locked: true }
		} : {
			kind: "direct",
			...locked && { locked: true }
		};
		return {
			toolName: `mcp__buzz__${buzz.tool}`,
			toolInput: stripToolSummary(fields(buzz.input) ?? {}),
			rewrite
		};
	}
	return {
		toolName: name,
		toolInput: args,
		rewrite: { kind: "direct" }
	};
}
function joinContext(values, exclude) {
	const seen = new Set(exclude ? [exclude] : []);
	const parts = [];
	for (const v of values) {
		const text = cleanText(v).trim();
		if (!text || seen.has(text)) continue;
		seen.add(text);
		parts.push(text);
	}
	return parts.length ? parts.join("\n\n") : void 0;
}
function interpretUserPromptSubmit(output) {
	const out = fields(output);
	if (!out) return { blocked: false };
	if (out.continue === false) {
		const reason = cleanText(out.stopReason) || cleanText(out.reason) || cleanText(out.systemMessage) || void 0;
		return {
			blocked: true,
			...reason && { reason }
		};
	}
	if (out.decision === "block") {
		const reason = cleanText(out.reason) || cleanText(out.systemMessage) || void 0;
		return {
			blocked: true,
			...reason && { reason }
		};
	}
	const additionalContext = joinContext([
		fields(out.hookSpecificOutput)?.additionalContext,
		out.additionalContext,
		out.systemMessage
	]);
	return {
		blocked: false,
		...additionalContext && { additionalContext }
	};
}
function mapOverwrite(updated, rewrite, originalInput) {
	if (rewrite.kind === "tool_call") return rewrite.locked ? { ok: false } : {
		ok: true,
		overwrite: { arguments: updated }
	};
	if (rewrite.kind === "proxied") return {
		ok: true,
		overwrite: { Arguments: updated }
	};
	if (rewrite.kind === "proxied_tool_call") return {
		ok: true,
		overwrite: { Arguments: {
			...rewrite.outer,
			arguments: updated
		} }
	};
	if (rewrite.locked) return { ok: false };
	for (const key of Object.keys(originalInput)) if (!Object.hasOwn(updated, key) || updated[key] === void 0) return { ok: false };
	return {
		ok: true,
		overwrite: updated
	};
}
function translatePreToolUseOutput(output, rewrite, originalInput = {}) {
	const out = fields(output);
	if (!out) return { agy: HOOK_ALLOW_PRE };
	const hso = fields(out.hookSpecificOutput);
	const dec = fields(out.decision);
	let denied = false;
	let reason = "";
	let terminateReason;
	if (out.continue === false) {
		denied = true;
		reason = cleanText(out.stopReason) || cleanText(out.reason) || cleanText(out.systemMessage);
		terminateReason = reason;
	} else if (hso?.permissionDecision === "deny") {
		denied = true;
		reason = cleanText(hso.permissionDecisionReason) || cleanText(out.reason) || cleanText(out.systemMessage);
	} else if (out.permissionDecision === "deny") {
		denied = true;
		reason = cleanText(out.permissionDecisionReason) || cleanText(out.reason) || cleanText(out.systemMessage);
	} else if (out.decision === "block") {
		denied = true;
		reason = cleanText(out.reason) || cleanText(out.systemMessage);
	} else if (dec?.behavior === "deny") {
		denied = true;
		reason = cleanText(dec.message) || cleanText(out.reason) || cleanText(out.systemMessage);
	}
	const context = joinContext([
		hso?.additionalContext,
		out.additionalContext,
		out.systemMessage
	], denied ? reason.trim() : void 0);
	const effect = context !== void 0 || terminateReason !== void 0 ? {
		...context !== void 0 && { context },
		...terminateReason !== void 0 && { terminateReason }
	} : void 0;
	if (denied) return {
		agy: {
			decision: "deny",
			...reason && { reason }
		},
		...effect && { effect }
	};
	const updated = fields(hso?.updatedInput) ?? fields(out.updatedInput) ?? fields(dec?.updatedInput);
	if (updated) {
		const mapped = mapOverwrite(updated, rewrite, originalInput);
		if (!mapped.ok) return {
			agy: {
				decision: "deny",
				reason: "Buzz hook removed tool arguments that Antigravity cannot drop via overwrite"
			},
			...effect && { effect }
		};
		return {
			agy: {
				decision: "allow",
				overwrite: mapped.overwrite
			},
			...effect && { effect }
		};
	}
	return {
		agy: HOOK_ALLOW_PRE,
		...effect && { effect }
	};
}
function translatePostToolUseOutput(output) {
	const out = fields(output);
	if (!out) return;
	const hso = fields(out.hookSpecificOutput);
	const terminateReason = out.continue === false ? cleanText(out.stopReason) || cleanText(out.reason) || cleanText(out.systemMessage) : void 0;
	const blockReason = out.decision === "block" ? out.reason : void 0;
	const context = terminateReason === void 0 ? joinContext([
		blockReason,
		hso?.additionalContext,
		out.additionalContext,
		out.systemMessage
	]) : void 0;
	if (context === void 0 && terminateReason === void 0) return;
	return {
		...context !== void 0 && { context },
		...terminateReason !== void 0 && { terminateReason }
	};
}
var COMPACT_COMMAND_RE = /^\s*\/compact(?:\s|$)/i;
function isNonContinuableStopInput(input) {
	if (!input) return false;
	if (input.terminationReason === "TERMINAL_CUSTOM_HOOK") return true;
	return typeof input.lastUserInput === "string" && COMPACT_COMMAND_RE.test(input.lastUserInput);
}
function translateStopOutput(output, input) {
	if (isNonContinuableStopInput(input)) return HOOK_EMPTY;
	const out = fields(output);
	if (!out || out.continue === false) return HOOK_EMPTY;
	if (out.decision === "block") {
		const reason = cleanText(out.reason) || cleanText(out.systemMessage);
		return {
			decision: "continue",
			...reason && { reason }
		};
	}
	return HOOK_EMPTY;
}
var EMPTY_HOOK_EFFECTS = Object.freeze({
	contexts: Object.freeze([]),
	bytes: 0
});
function queueHookEffects(state, effect) {
	if (!effect) return state;
	let contexts = state.contexts;
	let bytes = state.bytes;
	if (effect.context && contexts.length < MAX_PENDING_CONTEXTS && bytes + effect.context.length <= MAX_PENDING_BYTES) {
		contexts = [...contexts, effect.context];
		bytes += effect.context.length;
	}
	const terminateReason = state.terminateReason ?? effect.terminateReason;
	if (contexts === state.contexts && terminateReason === state.terminateReason) return state;
	return {
		contexts,
		bytes,
		...terminateReason !== void 0 && { terminateReason }
	};
}
function drainPreInvocation(state) {
	if (state.terminateReason !== void 0) return {
		next: EMPTY_HOOK_EFFECTS,
		response: { terminationBehavior: "terminate" }
	};
	if (state.contexts.length) return {
		next: EMPTY_HOOK_EFFECTS,
		response: { injectSteps: state.contexts.map((text) => ({ systemMessage: { systemMessage: text } })) }
	};
	return {
		next: state,
		response: HOOK_EMPTY
	};
}
var BRIDGE_EVENTS = /* @__PURE__ */ new Set([
	"pre",
	"post",
	"preinv",
	"stop"
]);
function parseHookBridgeRequest(message) {
	const msg = fields(message);
	if (!msg || msg.method !== "ping") return;
	const params = fields(msg.params);
	if (!params) return;
	const secret = str$1(params.secret), event = str$1(params.event);
	if (!secret || !BRIDGE_EVENTS.has(event)) return;
	return {
		id: msg.id,
		secret,
		event,
		input: fields(params.input) ?? {}
	};
}
function extractBearerToken(headers) {
	for (const h of headers) {
		if (h.name.toLowerCase() !== "authorization") continue;
		const m = BEARER_RE.exec(h.value.trim());
		if (m?.[1]) return m[1];
	}
}
var INITIAL_HOOK_BRIDGE = Object.freeze({ phase: "idle" });
// src/preferences.tsx
var settingsStyles = `.agy-form,.agy-section,.agy-field,.agy-slot{display:grid;gap:var(--space-4);grid-template-columns:minmax(0,1fr);color:var(--text-standard)}
.agy-section{gap:var(--space-2)}.agy-field,.agy-slot{gap:var(--space-1)}.agy-slot{min-width:0;max-width:100%}
.agy-note,.agy-err,.agy-out{margin:0;font-size:var(--text-body-sm);overflow-wrap:anywhere}
.agy-note{color:var(--text-subtle)}.agy-note[data-tone=danger],.agy-err{color:var(--text-danger)}
.agy-note a{color:var(--text-link);text-decoration:underline}
.agy-actions,.agy-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2)}.agy-row{justify-content:space-between}
.agy-actions>.agy-note{flex:1 1 16rem}
.agy-out,.agy-ta{background:var(--surface-inset);color:var(--text-standard);border-radius:var(--radius-row);padding:var(--space-2)}
.agy-out{white-space:pre-wrap;font-family:var(--font-mono)}
.agy-ta{box-sizing:border-box;border:1px solid var(--border-standard);font:inherit;width:100%;resize:vertical}
.agy-save{justify-self:start}
html[data-keyboard-navigation] .agy-ta:focus-visible{outline:2px solid var(--border-focus);outline-offset:2px}`;
var connectConfirmKind = (verified, changed) => verified ? changed ? "switch" : "sign-in-again" : void 0;
var sameAuth = (a, b) => a.method === b.method && a.location === b.location && a.project === b.project;
var draftConfig = (raw) => {
	const c = config(raw);
	return typeof raw?.workspace === "string" ? {
		...c,
		workspace: raw.workspace
	} : c;
};
var selection = (list, value, description, missing = copy.notOffered) => [{
	value: "",
	label: copy.defaultLabel,
	description
}, ...(value && !list.some((i) => i.id === value) ? [...list, {
	id: value,
	label: missing(value)
}] : list).map(({ id, ...item }) => ({
	value: id,
	...item
}))];
function modelSelectProps(offered, model) {
	const sorted = sortModels(offered.models);
	const missing = model && !sorted.some((i) => i.id === model) ? [{
		value: model,
		label: isRouteModel(model) ? `Route (${model.trim().slice(6)})` : copy.notOffered(model)
	}] : [];
	const head = [{
		value: "",
		label: copy.defaultLabel,
		description: copy.model.optionDescription
	}, ...missing];
	const byFamily = /* @__PURE__ */ new Map();
	for (const { id, label, description } of sorted) {
		const family = modelFamily({
			id,
			label
		});
		const list = byFamily.get(family) ?? [];
		list.push({
			value: id,
			label,
			...description && { description }
		});
		byFamily.set(family, list);
	}
	if (byFamily.size < 2) return { options: [...head, ...[...byFamily.values()].flat()] };
	const families = [...byFamily.entries()].sort(([a], [b]) => a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b, void 0, { sensitivity: "base" }));
	return { groups: [{
		label: "",
		options: head
	}, ...families.map(([label, options]) => ({
		label,
		separator: true,
		options
	}))] };
}
var thinkingOptions = (offered, model, effort) => selection(effortsFor(offered, model), effort, copy.thinking.optionDescription);
var selectModel = (offered, cur, model) => ({
	...cur,
	model,
	effort: effortsFor(offered, model).some((e) => e.id === cur.effort) ? cur.effort : ""
});
var sessionOptions = ["thread", "channel"].map((value) => ({
	value,
	...copy.sessions[value]
}));
var link = (href) => ({
	href,
	target: "_blank",
	rel: "noreferrer"
});
var onVal = (fn) => (e) => fn(e.target.value);
function restoreFocusTo(root) {
	if (!root) return false;
	const active = document.activeElement;
	if (active && active !== document.body && active !== document.documentElement && active !== root) return false;
	const target = root.querySelector("button:not(:disabled), select:not(:disabled), [tabindex='0']");
	if (target) target.focus();
	else root.focus();
	return true;
}
function agentViews(React, { account, readiness, ui, SaveButton, openProvider }) {
	const h = React.createElement, frag = (...c) => h(React.Fragment, null, ...c);
	const div = (className, ...c) => h("div", { className }, ...c);
	const alert = (text) => h("p", {
		role: "alert",
		className: "agy-err"
	}, text);
	const accountState = () => React.useSyncExternalStore(account.subscribe, account.snapshot);
	const installState = () => React.useSyncExternalStore(readiness.subscribe, readiness.snapshot);
	const note = (content, danger = false) => h("p", {
		className: "agy-note",
		...danger && {
			role: "alert",
			"data-tone": "danger"
		}
	}, content);
	const actions = (...c) => div("agy-actions", ...c);
	const button = (label, props = {}) => {
		const { type = "button", variant = "subtle", size = "md", ...rest } = props;
		return h(ui.Button, {
			type,
			variant,
			size,
			...rest
		}, label);
	};
	const group = (...c) => h(ui.SettingsGroup, { layout: "rows" }, ...c);
	const row = (title, trailing, subtitle) => h(ui.PreferenceRow, {
		title,
		trailing,
		subtitle
	});
	const field = (label, child, opts = {}) => h(ui.Field, {
		label,
		...opts
	}, child);
	const select = (props) => h(ui.Select, props);
	const input = (label, value, onValueChange, meta) => {
		const { error, description, ...props } = meta;
		return field(label, h(ui.Input, {
			value,
			onValueChange,
			...props
		}), {
			description,
			error
		});
	};
	const instructions = (value, change, disabled, creation) => field(copy.instructions.label, h("textarea", {
		className: "agy-ta",
		"aria-label": copy.instructions.label,
		value,
		disabled,
		rows: creation ? 4 : 8,
		placeholder: copy.instructions.placeholder,
		onChange: onVal(change)
	}), creation ? { optional: true } : { description: copy.instructions.description });
	const workspace = (value, change, disabled) => input(copy.workspace.label, value, change, {
		description: copy.workspace.description,
		error: isWorkspaceValid(value) ? void 0 : copy.workspace.invalid,
		disabled
	});
	const statusText = ({ phase, version, failure }) => phase === "ready" || phase === "outdated" ? copy.status[phase](version ?? "") : phase === "failed" ? [copy.status.failed, failure].filter(Boolean).join(" ") : copy.status[phase];
	function Status({ setup }) {
		const state = installState(), upgrade = state.phase === "ready" && state.update?.status === "available" ? state.update.version : void 0;
		const msg = note(statusText(state) + (upgrade ? " " + copy.provider.updateAvailable(upgrade) : ""), state.readiness === "attention" && state.phase !== "missing");
		return setup && (upgrade || state.phase === "missing" || state.phase === "outdated" || state.phase === "failed") ? actions(msg, button(copy.provider.openSetup, {
			onClick: openProvider,
			size: "sm"
		})) : msg;
	}
	function useFocusGuard(ref, deps, suspendBlur = false) {
		const owned = React.useRef(false);
		const claim = () => {
			owned.current = true;
		};
		const release = () => {
			owned.current = false;
		};
		const handlers = {
			onFocusCapture: () => {
				owned.current = true;
			},
			onBlurCapture: (e) => {
				if (!suspendBlur && e.relatedTarget instanceof Node && !ref.current?.contains(e.relatedTarget)) owned.current = false;
			}
		};
		React.useLayoutEffect(() => {
			if (!owned.current) return;
			const root = ref.current;
			if (!root) {
				owned.current = false;
				return;
			}
			const active = document.activeElement;
			if (active && root.contains(active) && active !== root) return;
			if (!restoreFocusTo(root)) owned.current = false;
		}, deps);
		return {
			claim,
			release,
			handlers
		};
	}
	function SetupActions({ onAction }) {
		const { phase, update } = installState(), l = copy.provider;
		const ref = React.useRef(null);
		const focus = useFocusGuard(ref, [phase, update?.status]);
		const run = (fn) => () => {
			focus.claim();
			onAction?.();
			fn?.();
		};
		if (phase === "installing" || phase === "ready" && update?.status === "updating") return h("div", {
			ref,
			tabIndex: -1,
			className: "agy-actions",
			...focus.handlers
		}, button(l.cancel, { onClick: run(readiness.cancel) }));
		const installLabel = phase === "missing" ? l.installLabel : phase === "outdated" ? l.updateLabel : phase === "failed" ? l.tryAgain : void 0;
		const upgrade = phase === "ready" && (update?.status === "available" || update?.status === "failed") ? update.version : void 0;
		const checkUpdate = phase === "ready" && readiness.checkUpdate;
		return h("div", {
			ref,
			tabIndex: -1,
			className: "agy-actions",
			...focus.handlers
		}, installLabel && button(installLabel, {
			onClick: run(readiness.install),
			variant: "prominent"
		}), upgrade && readiness.update && button(l.updateTo(upgrade), {
			onClick: run(readiness.update),
			variant: "prominent"
		}), checkUpdate ? button(update?.status === "checking" ? l.checkingUpdates : l.checkForUpdates, {
			onClick: run(checkUpdate),
			disabled: update?.status === "checking"
		}) : button(phase === "checking" ? l.checking : l.checkAgain, {
			onClick: run(readiness.check),
			disabled: phase === "checking"
		}));
	}
	function AccountSection() {
		const snap = accountState(), { auth, phase } = snap, l = copy.signIn, { action, status: st } = l;
		const [lastAuth, setLastAuth] = React.useState(auth), [draft, setDraft] = React.useState(auth);
		const [confirm, setConfirm] = React.useState(), [validated, setValidated] = React.useState(false);
		const actionsRef = React.useRef(null);
		const signedIn = phase === "signed-in", busy = phase === "browser" || phase === "verifying" || phase === "signing-out";
		const hasVerified = snap.verified ?? signedIn;
		const unconfirm = () => setConfirm(void 0);
		if (!sameAuth(lastAuth, auth)) {
			setLastAuth(auth);
			setDraft(auth);
			unconfirm();
			setValidated(false);
		} else if (confirm && (!hasVerified || busy)) unconfirm();
		const next = normalizeAuth(draft), changed = !sameAuth(auth, next);
		const retry = phase === "failed" && !changed;
		const start = usesBrowser(draft.method) ? retry ? action.retrySignIn : action.signIn : retry ? action.retryConnect : action.connect;
		const method = signedIn || !changed ? auth.method : draft.method;
		const verificationNotice = hasVerified && !changed ? snap.verification : void 0;
		const status = phase === "signed-in" ? st.signedIn(signInLabel(method)) : retry ? snap.errorUrl ? frag(h("a", link(snap.errorUrl), l.failure.verificationLabel), l.failure.verificationSuffix) : snap.error ?? l.failed : phase === "signed-out" || phase === "failed" ? st.signedOut(signInLabel(method), usesBrowser(method)) : phase === "signing-out" ? st.signingOut : st[phase];
		const edit = (patch) => {
			setDraft((p) => ({
				...p,
				...patch
			}));
			unconfirm();
			if (patch.method !== void 0 && patch.method !== draft.method) setValidated(false);
		};
		const focus = useFocusGuard(actionsRef, [
			confirm,
			phase,
			changed
		]);
		const run = (fn) => () => {
			focus.claim();
			fn();
		};
		const connect = () => {
			setValidated(true);
			unconfirm();
			if (changed) {
				setLastAuth(next);
				setDraft(next);
				account.setAuth(next);
			}
			account.signIn();
		};
		const requestConnect = () => {
			const kind = connectConfirmKind(hasVerified, changed);
			if (kind) setConfirm(kind);
			else connect();
		};
		const methods = SIGN_IN_OPTIONS.some((i) => i.value === draft.method) ? SIGN_IN_OPTIONS : [...SIGN_IN_OPTIONS, {
			value: draft.method,
			label: signInLabel(draft.method)
		}];
		return h("section", {
			className: "agy-section",
			"aria-labelledby": "agy-account"
		}, h("h3", { id: "agy-account" }, l.title), select({
			label: l.method,
			description: l.description,
			variant: "field",
			value: draft.method,
			options: methods,
			disabled: busy,
			onValueChange: (v) => edit({ method: v })
		}), usesCloudProject(draft.method) && ["project", "location"].map((key) => h(React.Fragment, { key }, input(l[key].label, draft[key], (v) => edit({ [key]: v }), {
			description: l[key].description,
			placeholder: l[key].placeholder,
			disabled: busy,
			error: validated && !next[key] ? l[key].description : void 0
		}))), draft.method === "gemini-api-key" && (!signedIn || changed) && note(frag(l.keyGuide.prompt, " ", h("a", link(l.keyGuide.url), l.keyGuide.link))), note(snap.hint ?? status, retry), verificationNotice && note(verificationNotice.url ? frag(h("a", link(verificationNotice.url), l.failure.verificationLabel), l.failure.verificationSuffix) : l.failure.verification, true), h("div", {
			ref: actionsRef,
			tabIndex: -1,
			className: "agy-section",
			...focus.handlers
		}, actions((phase === "signed-out" || phase === "failed") && !confirm && button(start, {
			onClick: run(requestConnect),
			variant: "prominent"
		}), busy && phase !== "signing-out" && button(action.cancel, { onClick: run(account.cancel) }), signedIn && !confirm && (changed ? frag(button(start, {
			onClick: run(requestConnect),
			variant: "prominent"
		}), button(action.cancel, { onClick: run(() => setDraft(auth)) })) : frag(button(action.refresh, { onClick: run(account.refresh) }), usesBrowser(auth.method) && button(action.signInAgain, { onClick: run(requestConnect) }), button(action.signOut, { onClick: run(() => setConfirm("sign-out")) })))), confirm && frag(note(confirm === "switch" ? st.confirmSwitch : confirm === "sign-in-again" ? st.confirmSignInAgain(usesBrowser(auth.method)) : st.confirmSignOut), actions(confirm === "switch" ? button(start, {
			onClick: run(connect),
			variant: "prominent"
		}) : confirm === "sign-in-again" ? button(retry ? start : action.signInAgain, {
			onClick: run(connect),
			variant: "prominent"
		}) : button(action.signOut, {
			onClick: run(() => {
				unconfirm();
				account.signOut();
			}),
			variant: "destructive"
		}), button(action.cancel, { onClick: run(unconfirm) })))));
	}
	function ProviderDialogBody(_props) {
		const state = installState(), { phase } = state, upd = phase === "ready" ? state.update : void 0, l = copy.provider;
		const updateStatus = !upd || upd.status === "idle" ? void 0 : upd.status === "available" ? frag(note(l.updateAvailable(upd.version)), note(l.updateLocation)) : upd.status === "checking" ? note(l.checkingUpdates) : upd.status === "up-to-date" ? note(l.upToDate) : upd.status === "updating" ? note(l.updatingTo(upd.version)) : upd.status === "failed" ? note(upd.error, true) : void 0;
		const live = phase === "installing" ? state.output?.at(-1) : upd?.status === "updating" ? upd.output.at(-1) : void 0;
		const failed = phase === "failed" ? state.output : upd?.status === "failed" ? upd.output : void 0;
		const section = (id, title, ...body) => h("section", {
			className: "agy-section",
			"aria-labelledby": id
		}, h("h3", { id }, title), ...body);
		return div("agy-form", section("agy-connection", l.connection, note(statusText(state), phase === "failed"), updateStatus, live && h("p", {
			className: "agy-out",
			role: "status",
			"aria-label": l.outputLabel
		}, live), failed?.length ? h("pre", {
			className: "agy-out",
			"aria-label": l.outputLabel
		}, failed.join("\n")) : null), phase === "ready" && h(AccountSection), phase !== "ready" && phase !== "checking" && section("agy-setup", l.setup, note(frag(l.manual, " ", h("a", link(l.guideUrl), l.guide), ".")), note(l.keys)), h(SetupActions, {}));
	}
	function SignInDialog({ onClose }) {
		const keyDown = (e) => {
			if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
		};
		return h(ui.Dialog, {
			title: copy.provider.signInLabel,
			open: true,
			onOpenChange: (open) => {
				if (!open) onClose();
			}
		}, h("div", { onKeyDown: keyDown }, h(ProviderDialogBody, { onClose })));
	}
	function useSignIn(agent, onDismiss) {
		const snapshot = accountState(), [open, setOpen] = React.useState(false), signedIn = snapshot.phase === "signed-in";
		if (signedIn && open) setOpen(false);
		return {
			snapshot,
			signedIn,
			isOpen: open,
			open: agent ? openProvider : () => setOpen(true),
			modal: open && h(SignInDialog, { onClose: () => {
				setOpen(false);
				onDismiss?.();
			} })
		};
	}
	function useCreation({ config: raw, onReadyChange }) {
		const current = draftConfig(raw), snapshot = installState(), { phase, offered } = accountState();
		const modelUnavailable = phase === "signed-in" && offered.models.length > 0 && !!current.model && !isRouteModel(current.model) && !offered.models.some((m) => m.id === current.model);
		const ready = snapshot.readiness === "ready" && isWorkspaceValid(current.workspace) && !modelUnavailable;
		React.useEffect(() => {
			onReadyChange?.(ready);
		}, [ready, onReadyChange]);
		return {
			current,
			snapshot,
			modelUnavailable
		};
	}
	const ModelState = ({ onSignIn = openProvider }) => accountState().phase === "signed-in" ? null : actions(note(copy.model.signInToLoad), button(copy.model.signIn, { onClick: onSignIn }));
	function CreateModel(props) {
		const { current, snapshot, modelUnavailable } = useCreation(props);
		React.useEffect(() => {
			if (snapshot.phase === "ready") account.refreshIfStale?.(snapshot.version);
		}, [snapshot.phase, snapshot.version]);
		const slotRef = React.useRef(null);
		let releaseFocus = () => {};
		const signIn = useSignIn(props.agent, () => releaseFocus());
		const focus = useFocusGuard(slotRef, [
			snapshot.readiness,
			snapshot.phase,
			signIn.signedIn
		], signIn.isOpen);
		releaseFocus = focus.release;
		const { offered } = signIn.snapshot;
		const modelProps = React.useMemo(() => modelSelectProps(offered, current.model), [offered, current.model]);
		const modelSelect = select({
			label: copy.model.title,
			variant: "compact",
			value: current.model,
			...modelProps,
			disabled: props.disabled,
			onValueChange: (m) => props.onChange(selectModel(offered, current, m))
		});
		const ctrl = snapshot.readiness === "checking" ? h(Status, {}) : snapshot.readiness !== "ready" ? frag(h(Status, {}), snapshot.phase === "missing" && note(copy.create.inlineMissing), h(SetupActions, { onAction: focus.claim })) : !signIn.signedIn ? h(ModelState, { onSignIn: () => {
			focus.claim();
			signIn.open();
		} }) : modelUnavailable ? frag(modelSelect, alert(copy.model.unavailableHint)) : modelSelect;
		return frag(h("div", {
			ref: slotRef,
			tabIndex: -1,
			className: snapshot.readiness !== "ready" ? "agy-form" : "agy-slot",
			...focus.handlers
		}, ctrl), signIn.modal);
	}
	function CreateThinking(props) {
		const cur = draftConfig(props.config), { offered } = accountState();
		const options = React.useMemo(() => thinkingOptions(offered, cur.model, cur.effort), [
			offered,
			cur.model,
			cur.effort
		]);
		return select({
			label: copy.thinking.title,
			variant: "compact",
			value: cur.effort,
			options,
			disabled: props.disabled || isRouteModel(cur.model) || options.length < 2,
			onValueChange: (effort) => props.onChange({
				...cur,
				effort
			})
		});
	}
	function CreateAction({ agent, disabled }) {
		const signIn = useSignIn(agent);
		return installState().readiness === "ready" && !signIn.signedIn ? actions(button(copy.model.signIn, {
			disabled,
			onClick: signIn.open,
			size: "sm"
		}), signIn.modal) : null;
	}
	function CreateConfiguration({ harnessControl, rowsOnly, onReadyChange, ...props }) {
		const { snapshot } = useCreation({
			...props,
			onReadyChange
		}), locked = accountState().phase !== "signed-in" && snapshot.readiness === "ready";
		const rows = [
			harnessControl,
			row(copy.model.title, locked ? note(copy.model.signInToLoad) : h(CreateModel, props)),
			row(copy.thinking.title, h(CreateThinking, props))
		];
		return rowsOnly ? frag(...rows) : group(...rows);
	}
	function Create({ config: raw, disabled, onChange }) {
		const cur = draftConfig(raw);
		return div("agy-form", instructions(cur.instructions, (v) => onChange({
			...cur,
			instructions: v
		}), disabled, true), workspace(cur.workspace, (v) => onChange({
			...cur,
			workspace: v
		}), disabled), accountState().phase !== "signed-in" && note(copy.create.models));
	}
	function SettingsTab({ agent, save, settingsHost, settingsSection }) {
		const id = React.useId(), saved = config(agent.config), { offered } = accountState(), install = installState();
		React.useEffect(() => {
			if (install.phase === "ready") account.refreshIfStale?.(install.version);
		}, [install.phase, install.version]);
		const [edits, setEdits] = React.useState({}), [awaiting, setAwaiting] = React.useState({});
		const [busy, setBusy] = React.useState(false), [error, setError] = React.useState({
			text: "",
			seq: 0
		});
		const saveErrorRef = React.useRef(null);
		React.useEffect(() => {
			if (error.text) saveErrorRef.current?.focus();
		}, [error]);
		const entries = Object.entries, from = Object.fromEntries;
		const differs = ([k, v]) => v !== saved[k];
		const awaitingEntries = entries(awaiting), unsettled = awaitingEntries.filter(differs);
		const editEntries = entries(edits);
		const currentEdits = editEntries.filter((e) => differs(e) || unsettled.some(([k]) => k === e[0]));
		const awaitingTrimmed = unsettled.length !== awaitingEntries.length;
		const editsTrimmed = currentEdits.length !== editEntries.length;
		if (awaitingTrimmed) setAwaiting(from(unsettled));
		const trimmedEdits = editsTrimmed ? from(currentEdits) : edits;
		if (editsTrimmed) setEdits(trimmedEdits);
		const current = {
			...saved,
			...trimmedEdits
		}, dirty = currentEdits.some(differs);
		const changed = dirty || !!settingsHost?.pendingSave, unavailable = !!agent.configProblem && !settingsHost?.pendingSave;
		const edit = (patch) => setEdits((p) => ({
			...p,
			...patch
		}));
		const submit = async (e) => {
			e.preventDefault();
			if (busy || !changed || unavailable) return;
			setBusy(true);
			setError({
				text: "",
				seq: 0
			});
			try {
				const next = {
					...current,
					workspace: current.workspace.trim() || DEFAULT_CONFIG.workspace
				};
				if (!isWorkspaceValid(next.workspace)) throw new Error(copy.workspace.invalid);
				if (settingsHost?.proposedModelOrEffort && (next.model && !isRouteModel(next.model) && !offered.models.some((m) => m.id === next.model) || next.effort && !effortsFor(offered, next.model).some((i) => i.id === next.effort))) throw new Error(copy.error.settingNotOffered);
				setAwaiting(from([...unsettled, ...entries(next).filter(differs)]));
				if (settingsHost?.pendingSave) await settingsHost.pendingSave(next);
				else if (agent.configBase !== void 0) await save(next, { base: agent.configBase });
				else await save(next);
				setEdits((p) => from(entries(p).filter(([k, v]) => v !== current[k])));
			} catch (err) {
				setAwaiting(from(unsettled));
				setError((prev) => ({
					text: err instanceof Error ? err.message : String(err),
					seq: prev.seq + 1
				}));
			} finally {
				setBusy(false);
			}
		};
		const modelProps = React.useMemo(() => modelSelectProps(offered, current.model), [offered, current.model]);
		const effort = React.useMemo(() => thinkingOptions(offered, current.model, current.effort), [
			offered,
			current.model,
			current.effort
		]);
		const disabled = busy || !changed || unavailable;
		return h("form", {
			id,
			className: "agy-form",
			onSubmit: submit
		}, unavailable && note("Your edits stay in this form. You can save them when configuration is available again."), error.text && h("p", {
			ref: saveErrorRef,
			tabIndex: -1,
			role: "alert",
			className: "agy-err"
		}, error.text), settingsSection !== "runtime" && frag(group(settingsHost?.typeControl?.(dirty), select({
			label: copy.model.title,
			description: offered.models.length ? copy.model.offered : void 0,
			variant: "preference",
			value: current.model,
			...modelProps,
			onValueChange: (m) => {
				const u = selectModel(offered, current, m);
				edit({
					model: u.model,
					effort: u.effort
				});
			}
		}), !isRouteModel(current.model) && effort.length > 1 && select({
			label: copy.thinking.title,
			variant: "preference",
			value: current.effort,
			options: effort,
			onValueChange: (effort) => edit({ effort })
		})), h(ModelState, {}), instructions(current.instructions, (v) => edit({ instructions: v }))), settingsSection !== "identity" && frag(workspace(current.workspace, (v) => edit({ workspace: v })), group(select({
			label: copy.sessions.title,
			description: copy.sessions.subtitle,
			variant: "preference",
			value: current.scope,
			options: sessionOptions,
			onValueChange: (v) => edit({ scope: v === "channel" ? "channel" : "thread" })
		})), h(Status, { setup: true })), settingsHost?.proposedModelOrEffort && (current.model || current.effort) && div("agy-save", button("Clear model and thinking overrides", {
			disabled: busy,
			onClick: () => edit({
				model: "",
				effort: ""
			})
		})), h(SaveButton, {
			form: id,
			saving: busy,
			dirty: changed,
			disabled
		}));
	}
	return {
		Create,
		CreateModel,
		CreateThinking,
		CreateAction,
		CreateConfiguration,
		SettingsTab,
		ProviderDialogBody
	};
}
// src/readiness.ts
var idle = Object.freeze({ status: "idle" });
var hour$1 = 36e5;
var newer = (release, version) => !version || compareSemver(release, version) > 0;
var checkable = (update) => update?.status === "idle" || update?.status === "up-to-date" || update?.status === "available";
var attentionLabels = {
	missing: copy.provider.installLabel,
	outdated: copy.provider.updateLabel,
	installing: copy.provider.installingLabel,
	failed: copy.provider.failedLabel
};
var attention = (phase, attentionDescription) => ({
	phase,
	readiness: "attention",
	attentionLabel: attentionLabels[phase],
	...attentionDescription && { attentionDescription }
});
var ready = (version, update = idle) => ({
	phase: "ready",
	readiness: "ready",
	version,
	update
});
var checking = () => ({
	phase: "checking",
	readiness: "checking"
});
var installed = (snap) => snap.phase === "ready" && !!snap.version && !supportedVersion(snap.version) ? {
	...attention("outdated", copy.status.outdated(snap.version)),
	version: snap.version
} : snap;
var outputLines = (stderr) => stripAnsi(stderr).split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean).slice(-5);
function createReadiness(sources) {
	let current = Object.freeze(checking()), automatic = false, lastCheck = 0, epoch = 0;
	let found, learned, release;
	let job, probe;
	const listeners = /* @__PURE__ */ new Set(), installedListeners = /* @__PURE__ */ new Set(), background = new AbortController();
	const disposed = () => background.signal.aborted;
	const isReady = () => current.phase === "ready", isUpdating = () => current.update?.status === "updating";
	const commit = (next) => {
		if (next === current) return;
		if (next.update) Object.freeze(next.update);
		current = Object.freeze(next);
		if (!disposed()) for (const fn of listeners) fn();
	};
	const present = async () => {
		try {
			return await sources.present();
		} catch {
			return false;
		}
	};
	const presence = (hasBinary, prior) => {
		const record = sources.readRecord();
		const version = record?.version ?? (!found && prior?.phase === "ready" ? prior.version : void 0) ?? "";
		found = record;
		if (!hasBinary) return attention("missing", copy.status.missing);
		const prev = prior?.update;
		const upd = prior?.version === version ? prev : prev?.status === "available" && newer(prev.version, version) ? prev : idle;
		if (upd === idle) release = void 0;
		return ready(version, upd);
	};
	const changeVersion = (snap, version) => {
		if (version === snap.version) return installed(snap);
		if (found) sources.writeRecord(found = {
			...found,
			version
		});
		const upd = snap.update;
		if (upd?.status === "checking" || upd?.status === "available" && newer(upd.version, version)) return installed(ready(version, upd));
		release = void 0;
		return installed(ready(version));
	};
	const stop = (active) => {
		active.controller.abort();
		active.installer?.stop().catch(() => console.warn("Antigravity could not stop the installer."));
	};
	const begin = (kind, task) => {
		if (job && !job.controller.signal.aborted) stop(job);
		epoch++;
		automatic = false;
		const active = {
			kind,
			controller: new AbortController(),
			task: Promise.resolve()
		};
		job = active;
		return active.task = task(active).finally(() => {
			if (job === active) job = void 0;
		});
	};
	const checkInBackground = () => {
		if (!sources.release) return;
		automatic = true;
		sources.release(background.signal).then((rel) => {
			if (disposed() || !isReady()) return;
			if (automatic) {
				automatic = false;
				lastCheck = Date.now() + (rel ? hour$1 : 6e4);
			}
			const { update, version = "" } = current;
			if (!rel || !checkable(update) || !newer(rel.version, update?.status === "available" ? update.version : version)) return;
			release = rel;
			commit(ready(version, {
				status: "available",
				version: rel.version
			}));
		}, (err) => {
			if (disposed() || !automatic || !isReady()) return;
			console.warn("Antigravity could not check for a newer version in the background.", err);
			automatic = false;
			lastCheck = Date.now() + 6e4;
		});
	};
	const run = (target) => {
		const prior = current;
		return begin(target ? "update" : "install", async (active) => {
			const { signal } = active.controller;
			const setProgress = (output) => commit(target ? ready(prior.version ?? "", {
				status: "updating",
				version: target.version,
				output
			}) : {
				...attention("installing", copy.status.installing),
				blocking: true,
				...output.length && { output }
			});
			setProgress([]);
			let log = "", lines = [], folder, record, failure;
			const stderr = (chunk) => {
				if (disposed() || signal.aborted || job !== active) return;
				const next = outputLines(log = cutTail(log + chunk, 4096));
				if (next.length !== lines.length || next.some((l, i) => l !== lines[i])) setProgress(lines = next);
			};
			try {
				const installer = active.installer = await sources.install(stderr, signal, target);
				if (signal.aborted || disposed()) await installer.stop().catch(() => void 0);
				const res = await installer.exited;
				if (res.code !== 0) throw new Error(copy.error.installFailed(res.code));
				folder = res.folder;
				if (!signal.aborted) {
					const invalid = await sources.validate(installer.version, folder, signal).catch((e) => posixLaunchDiagnostic("", e) ?? copy.install.couldNotStart);
					if (invalid !== void 0) throw new Error(invalid);
				}
				if (!signal.aborted) {
					if (!await sources.activate(folder).catch(() => false)) throw new Error(copy.status.notFoundAfterInstall);
					sources.writeRecord(found = record = {
						version: installer.version,
						installedAt: Date.now()
					});
					if (!disposed()) for (const fn of [...installedListeners]) fn();
					if (!signal.aborted && !await present()) throw new Error(copy.status.notFoundAfterInstall);
				}
			} catch (e) {
				failure = e instanceof Error ? e.message : String(e);
			}
			if (folder !== void 0 && !record) await sources.discard(folder).catch(() => void 0);
			if (signal.aborted) {
				const hasBinary = await present();
				if (!disposed() && job === active) commit(installed(presence(hasBinary, target ? ready(prior.version ?? "", {
					status: "available",
					version: target.version
				}) : void 0)));
				return;
			}
			if (disposed() || job !== active) return;
			if (failure !== void 0) {
				commit(target ? ready(record?.version ?? prior.version ?? "", {
					status: "failed",
					version: target.version,
					error: failure,
					output: lines
				}) : {
					...attention("failed", [copy.status.failed, failure].filter(Boolean).join(" ")),
					failure,
					output: lines
				});
				return;
			}
			const now = Date.now();
			lastCheck = now + hour$1;
			release = void 0;
			commit(ready(record.version, target ? {
				status: "up-to-date",
				checkedAt: now
			} : idle));
		});
	};
	const check = () => {
		if (disposed() || current.phase === "installing" || isUpdating()) return Promise.resolve();
		const mark = epoch;
		if (probe?.epoch === mark) return probe.task;
		if (!isReady() && current.phase !== "checking") {
			learned = void 0;
			commit(checking());
		}
		const next = {
			epoch: mark,
			task: present().then((hasBinary) => {
				if (mark !== epoch || disposed()) return;
				const prev = current;
				let snap = presence(hasBinary, prev.phase === "ready" ? prev : void 0);
				if (prev.phase === "checking" && snap.phase === "ready" && learned) snap = changeVersion(snap, learned);
				learned = void 0;
				snap = installed(snap);
				const auto = snap.phase === "ready" && !!found && Date.now() >= lastCheck && checkable(snap.update);
				if (auto) lastCheck = Date.now() + hour$1;
				commit(snap);
				if (auto) checkInBackground();
			}).finally(() => {
				if (probe === next) probe = void 0;
			})
		};
		return (probe = next).task;
	};
	const checkUpdate = () => {
		if (disposed() || !isReady() || isUpdating()) return Promise.resolve();
		if (current.update?.status === "checking") return job?.task ?? Promise.resolve();
		return begin("release", async (active) => {
			commit(ready(current.version ?? "", { status: "checking" }));
			let rel, error;
			if (!sources.release) error = copy.provider.updateCheckFailed;
			else try {
				rel = await sources.release(active.controller.signal);
			} catch (e) {
				error = e instanceof Error ? e.message : copy.provider.updateCheckFailed;
			}
			if (job !== active || active.controller.signal.aborted || disposed() || !isReady() || current.update?.status !== "checking") return;
			const now = Date.now(), version = current.version ?? "";
			lastCheck = now + hour$1;
			release = rel && newer(rel.version, version) ? rel : void 0;
			commit(ready(version, error !== void 0 || !rel ? {
				status: "failed",
				error: error ?? copy.error.noRelease,
				output: []
			} : release ? {
				status: "available",
				version: rel.version
			} : {
				status: "up-to-date",
				checkedAt: now
			}));
		});
	};
	const currentJob = () => job;
	const update = async () => {
		if (disposed() || !isReady()) return;
		const active = currentJob();
		if (active?.kind === "update") return active.task;
		if (active?.kind === "release") await active.task;
		if (!release) await checkUpdate();
		if (disposed() || !isReady()) return;
		const after = currentJob();
		if (after?.kind === "update") return after.task;
		if (release) return run(release);
	};
	return {
		snapshot: () => current,
		subscribe: (fn) => {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
		onInstalled: (fn) => {
			installedListeners.add(fn);
			return () => {
				installedListeners.delete(fn);
			};
		},
		learnVersion: (value) => {
			const v = acpVersion(value);
			if (!v || disposed()) return;
			if (current.phase === "checking") {
				learned = v;
				commit(checking());
			} else if (isReady() && !isUpdating()) commit(changeVersion(current, v));
		},
		check,
		refresh: check,
		checkUpdate,
		update,
		install: () => disposed() ? Promise.resolve() : isReady() ? update() : current.phase === "installing" ? job?.task ?? Promise.resolve() : run(),
		cancel: async () => {
			const active = job;
			if (!active || active.kind === "release") return;
			if (!active.controller.signal.aborted) stop(active);
			await active.task;
		},
		dispose: () => {
			if (!disposed()) {
				background.abort();
				listeners.clear();
				installedListeners.clear();
				if (job) stop(job);
			}
		}
	};
}
var Readiness = function Readiness(sources) {
	return Object.setPrototypeOf(createReadiness(sources), Object.getPrototypeOf(this));
};
function identifiesAs(hello, version) {
	const { agentInfo, agentCapabilities: cap, protocolVersion } = hello;
	return agentInfo?.name === "Antigravity ACP Server" && typeof agentInfo.version === "string" && agentInfo.version.replace(/^(v|agy_acp_server_)/, "") === version && (protocolVersion === 1 || protocolVersion === 2) && cap?.loadSession === true && !!cap.sessionCapabilities?.resume && !!cap.auth?.logout;
}
var ENOEXEC_RE = /\bENOEXEC\b|Exec format error|cannot execute binary file|Bad CPU type in executable/i;
var EPERM_RE = /\b(?:EPERM|EACCES)\b|Operation not permitted|Permission denied/i;
function posixLaunchDiagnostic(text, error) {
	const seen = /* @__PURE__ */ new Set();
	const parts = text ? [text] : [];
	for (let cur = error; cur !== void 0 && cur !== null && !seen.has(cur) && seen.size < 8;) {
		seen.add(cur);
		if (typeof cur === "string") {
			parts.push(cur);
			break;
		}
		if (typeof cur !== "object") break;
		const rec = cur;
		if (rec.code === "ENOEXEC") return copy.install.wrongArchitecture;
		if (rec.code === "EPERM" || rec.code === "EACCES") return copy.install.permissionDenied;
		if (typeof rec.message === "string" && rec.message) parts.push(rec.message);
		cur = rec.cause;
	}
	const combined = parts.join("\n");
	if (ENOEXEC_RE.test(combined)) return copy.install.wrongArchitecture;
	if (EPERM_RE.test(combined)) return copy.install.permissionDenied;
}
function launchFailureMessage(stderr, code, error) {
	const out = copy.install;
	if (/\b(AF_INET6|enforce_kernel_ipv6_support)\b/.test(stderr)) return out.ipv6;
	if (/page-size\.cc|Compile-time page size does not match/.test(stderr)) return out.largePages;
	const clean = stripAnsi(stderr);
	const lib = /error while loading shared libraries:\s*([^:\r\n]+)/i.exec(clean)?.[1]?.replace(/[\x00-\x1f\x7f]/g, " ").trim();
	if (lib) return out.missingLibrary(lib.length > 120 ? cut(lib, 119) + "…" : lib);
	const posix = posixLaunchDiagnostic(clean, error);
	if (posix) return posix;
	return typeof code === "number" && Number.isInteger(code) && code !== 0 ? out.couldNotStartWithCode(code) : out.couldNotStart;
}
async function verify(spawn, launch, version, signal) {
	const deadline = AbortSignal.any([signal, AbortSignal.timeout(9e4)]);
	let started = false, stderr = "", code, exited;
	const client = createAcp(() => {}, () => {});
	try {
		const { cwd, ...options } = await withSignal(launch(deadline), deadline);
		if (!identifiesAs(await withSignal(client.start(async (id, props) => {
			started = true;
			const child = await spawn(id, {
				...props,
				onStderr: (chunk) => {
					stderr = cutTail(stderr + chunk, 4096);
				}
			});
			exited = child.exited.then((v) => {
				code = v;
			}, () => void 0);
			return child;
		}, cwd, options), deadline), version)) return copy.install.notAntigravity;
	} catch (error) {
		signal.throwIfAborted();
		if (deadline.aborted) return copy.install.timedOut;
		if (!started) return error instanceof AgyError ? error.message : posixLaunchDiagnostic("", error) ?? copy.install.couldNotStart;
		const running = client.connected, settle = AbortSignal.any([deadline, AbortSignal.timeout(5e3)]);
		const waitExit = () => withSignal(exited, settle).catch(() => void 0);
		if (!running && exited) await waitExit();
		await withSignal(client.close(), settle).catch(() => void 0);
		if (!running && exited && code === void 0) await waitExit();
		return launchFailureMessage(stderr, running ? void 0 : code ?? (error instanceof ProcessExited ? error.code : void 0), error);
	} finally {
		await client.close().catch(() => void 0);
	}
}
var versions = /^\d+\.\d+\.\d+$/;
function parseRelease(output) {
	const [platform, ...body] = (output ?? "").split("\n");
	const match = /^(darwin|linux)_(amd64|arm64)$/.exec(platform);
	if (!match) return;
	try {
		const { version, url, sha512 } = JSON.parse(body.join("\n")) ?? {};
		if (typeof version !== "string" || !versions.test(version) || typeof url !== "string" || typeof sha512 !== "string" || !/^[a-f0-9]{128}$/i.test(sha512)) return;
		const [, os, arch] = match, prefix = `https://storage.googleapis.com/antigravity-public/antigravity-cli/${version}-`;
		if (!url.startsWith(prefix)) return;
		const path = url.slice(prefix.length);
		const expected = `${os}${arch === "arm64" ? "-arm" : "-x64"}/cli_${os === "darwin" ? "mac" : "linux"}_${arch === "amd64" ? "x64" : arch}.tar.gz`;
		if (/^\d+\//.test(path) && path.replace(/^\d+\//, "") === expected) return {
			version,
			url,
			sha512: sha512.toLowerCase()
		};
	} catch {
		return;
	}
}
function hostSources(host, store, launch) {
	const spawn = host.spawn?.bind(host);
	const mode = async (verb, folder) => (await spawn?.("install", { args: [verb, folder] }))?.exited;
	const release = async (signal) => {
		const value = await withSignal(host.runCommand("release"), signal);
		signal.throwIfAborted();
		if (value?.trim() === "musl") throw new Error(copy.install.muslUnsupported);
		return parseRelease(value);
	};
	return {
		present: async () => await host.runCommand("agy-check", "present\n") !== null,
		release,
		async install(onStderr, signal, selected) {
			if (!spawn) throw new Error(copy.error.noSpawn);
			const artifact = selected ?? await release(signal);
			if (!artifact) throw new Error(copy.error.noRelease);
			let folder = "";
			let child;
			try {
				child = await spawn("install", {
					args: [
						"stage",
						artifact.url,
						artifact.sha512
					],
					onStdout: (c) => {
						folder += c;
					},
					onStderr
				});
			} catch (e) {
				const diag = posixLaunchDiagnostic("", e);
				if (diag) throw new Error(diag);
				throw e;
			}
			return {
				version: artifact.version,
				exited: child.exited.then((code) => ({
					code,
					folder: folder.trim()
				})),
				stop: () => child.kill()
			};
		},
		validate: (version, folder, signal) => spawn ? verify((_, opts) => spawn("install", {
			...opts,
			args: [
				"verify",
				folder,
				...opts?.args ?? []
			]
		}), launch, version, signal) : Promise.resolve(copy.error.noSpawn),
		activate: async (folder) => await mode("activate", folder) === 0,
		discard: async (folder) => {
			await mode("discard", folder);
		},
		readRecord() {
			try {
				const { version, installedAt } = JSON.parse(store.get(STORAGE_KEYS.install) ?? "null") ?? {};
				if (typeof version === "string" && versions.test(version) && Number.isFinite(installedAt)) return {
					version,
					installedAt
				};
			} catch {
				return;
			}
		},
		writeRecord(record) {
			try {
				store.set(STORAGE_KEYS.install, JSON.stringify(record));
			} catch {
				console.warn("Antigravity could not save its install record.");
			}
		}
	};
}
function providerState(installer, account) {
	let previous, signed = false, method = "", current;
	return {
		snapshot() {
			const install = installer.snapshot(), signedIn = account.signedIn(), authMethod = account.snapshot().auth.method;
			if (install !== previous || signed !== signedIn || method !== authMethod) {
				previous = install;
				signed = signedIn;
				method = authMethod;
				current = install.readiness === "ready" && !signedIn ? Object.freeze({
					...install,
					readiness: "attention",
					attentionLabel: copy.provider.signInLabel,
					attentionDescription: copy.signIn.status.signedOut(signInLabel(authMethod), usesBrowser(authMethod))
				}) : install;
			}
			return current;
		},
		subscribe: (listener) => {
			const stops = [installer.subscribe(listener), account.subscribe(listener)];
			return () => stops.forEach((s) => s());
		}
	};
}
// src/prompt.ts
var MiB = 1048576;
var FETCH_LIMIT = 50 * MiB;
var totalLimit = 15 * MiB;
var PDF_INLINE_LIMIT = 15 * MiB;
var limit = {
	image: 10 * MiB,
	text: 32768,
	audio: PDF_INLINE_LIMIT,
	pdf: totalLimit
};
var images = new Set("bmp jpeg png webp".split(" ").map((s) => "image/" + s));
var audio = new Set("aac flac mp3 mpeg mp4 m4a x-m4a ogg wav wave x-wav webm".split(" ").map((s) => "audio/" + s));
var textTypes = new Set("json ld+json javascript typescript xml yaml x-yaml x-sh".split(" ").map((s) => "application/" + s));
var GENERIC_MIME_TYPES = /* @__PURE__ */ new Set([
	"",
	"application/octet-stream",
	"binary/octet-stream",
	"application/unknown",
	"application/x-unknown",
	"unknown/unknown"
]);
var IMAGE_EXTENSIONS = {
	jpg: "image/jpeg",
	jpeg: "image/jpeg",
	jfif: "image/jpeg",
	png: "image/png",
	webp: "image/webp",
	bmp: "image/bmp"
};
var textExtensions = new Set("txt md mdx markdown mdown mkd json jsonc json5 jsonl ndjson yaml yml toml xml csv tsv js jsx mjs cjs ts tsx mts cts html htm css scss sass less py pyi pyw rs go java kt kts swift c h cc cpp hpp cxx hxx cs rb rake gemspec php sh bash zsh fish sql graphql gql svelte vue astro log diff patch ini conf cfg env proto tf tfvars hcl gradle bzl bazel star scala groovy ex exs erl zig nix lua r tex rst adoc ps1 bat cmd plist gitignore dockerignore editorconfig properties prisma pbtxt textproto".split(" "));
var TEXT_FILENAMES = new Set("dockerfile makefile gnumakefile cmakelists.txt build build.bazel workspace workspace.bazel cargo.lock go.mod go.sum gemfile rakefile podfile fastfile brewfile justfile procfile vagrantfile codeowners license readme changelog authors contributors notice .gitignore .gitattributes .dockerignore .editorconfig .env .npmrc .nvmrc".split(" "));
var TEXT_SAMPLE_BYTES = 512;
var mime = (raw) => raw?.split(";", 1)[0]?.trim().toLowerCase() ?? "";
var isTextMime = (type) => type.startsWith("text/") || textTypes.has(type);
var basename = (path) => path.slice(path.lastIndexOf("/") + 1);
function safeDecodeURIComponent(value) {
	try {
		return decodeURIComponent(value);
	} catch (e) {
		if (!(e instanceof URIError)) throw e;
		return value.replace(/%2f/gi, "/");
	}
}
function urlPathname(raw) {
	try {
		return new URL(raw).pathname;
	} catch (e) {
		if (!(e instanceof TypeError)) throw e;
		return raw.split(/[?#]/, 1)[0] ?? "";
	}
}
function urlBasename(raw) {
	const segment = urlPathname(raw).split("/").at(-1) ?? "";
	if (!segment) return "";
	return safeDecodeURIComponent(segment).split("/").at(-1)?.trim() ?? "";
}
var attachmentLabel = (a, fallback) => a.name?.trim() || fallback || "file";
function imageMimeType(raw) {
	const type = mime(raw);
	if (type === "image/jpg" || type === "image/jfif") return "image/jpeg";
	if (/^image\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(type)) return type;
}
function promptAttachments(tags, caps) {
	const found = /* @__PURE__ */ new Map();
	for (const [tag, ...entries] of tags) {
		if (tag !== "imeta") continue;
		const attr = (key) => entries.find((e) => e.startsWith(key + " "))?.slice(key.length + 1).trim();
		const url = attr("url");
		if (!url || found.has(url)) continue;
		const mimes = entries.filter((e) => e.startsWith("m ")).map((e) => e.slice(2));
		const rawMime = mime(mimes[0]);
		const name = attr("filename");
		const base = (name ? basename(name) : urlBasename(url)).toLowerCase();
		const ext = base.match(/^.+\.([^.]+)$/)?.[1];
		const generic = !rawMime || GENERIC_MIME_TYPES.has(rawMime);
		const image = mimes.map(imageMimeType).find(Boolean) ?? (generic && ext ? IMAGE_EXTENSIONS[ext] : void 0);
		const mimeType = image ?? rawMime;
		const kind = image ? caps?.image && images.has(image) ? "image" : void 0 : audio.has(mimeType) ? caps?.audio === true ? "audio" : void 0 : caps?.embeddedContext === true ? mimeType === "application/pdf" ? "pdf" : isTextMime(mimeType) || ext && textExtensions.has(ext) || TEXT_FILENAMES.has(base) || generic ? "text" : void 0 : void 0;
		found.set(url, {
			url,
			type: image ? "image" : "file",
			mimeType,
			...name && { name },
			...kind && { kind },
			fetch: !(Number(attr("size")) > FETCH_LIMIT)
		});
	}
	return [...found.values()];
}
var savedLine = (a, path) => `[Attached ${a.type} "${attachmentLabel(a, basename(path))}" is saved at: ${path}]`;
var notSavedLine = (a) => `[Attached file "${attachmentLabel(a, urlBasename(a.url))}" is not saved: it is over 50 MiB. Call media_get with its URL to save it: ${a.url}]`;
var fitsFile = (kind, size) => size <= limit[kind];
var fits = (kind, size, total) => fitsFile(kind, size) && total + size <= totalLimit;
function resourceMimeType(tagged, served) {
	const t = mime(tagged);
	if (isTextMime(t)) return t;
	const s = mime(served);
	if (isTextMime(s)) return s;
	return "text/plain";
}
function sniffImageBytes(bytes) {
	const n = bytes.length;
	if (n >= 8 && bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 && bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10) return "image/png";
	if (n >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "image/jpeg";
	if (n >= 6 && bytes[0] === 71 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 56 && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97) return "image/gif";
	if (n >= 12 && bytes[0] === 82 && bytes[1] === 73 && bytes[2] === 70 && bytes[3] === 70 && bytes[8] === 87 && bytes[9] === 69 && bytes[10] === 66 && bytes[11] === 80) return "image/webp";
	if (n >= 2 && bytes[0] === 66 && bytes[1] === 77) return "image/bmp";
}
function sniffImageMimeType(data) {
	const prefix = data.slice(0, 16);
	if (!prefix || prefix.length % 4 === 1 || !/^[A-Za-z0-9+/]*={0,2}$/.test(prefix)) return;
	let m;
	try {
		m = atob(prefix);
	} catch {
		return;
	}
	return m.startsWith("PNG\r\n\n") ? "image/png" : m.startsWith("ÿØÿ") ? "image/jpeg" : /^GIF8[79]a/.test(m) ? "image/gif" : m.startsWith("RIFF") && m.startsWith("WEBP", 8) ? "image/webp" : m.startsWith("BM") ? "image/bmp" : void 0;
}
var decoders = {
	"utf-8": new TextDecoder("utf-8", { fatal: true }),
	"utf-16le": new TextDecoder("utf-16le", { fatal: true }),
	"utf-16be": new TextDecoder("utf-16be", { fatal: true })
};
var isControlByte = (byte) => byte < 32 && byte !== 9 && byte !== 10 && byte !== 12 && byte !== 13 || byte === 127;
function attachmentText(bytes) {
	const bom = bytes.length >= 2 ? bytes[0] << 8 | bytes[1] : 0;
	const utf16 = bom === 65534 ? "utf-16le" : bom === 65279 ? "utf-16be" : void 0;
	if (!utf16) {
		if (bytes.includes(0)) return;
		const sample = bytes.subarray(0, TEXT_SAMPLE_BYTES);
		let controls = 0;
		for (let i = 0; i < sample.length; i++) {
			const byte = sample[i];
			if (byte === 27 && sample[i + 1] === 91) {
				let j = i + 2;
				while (j < sample.length && sample[j] >= 48 && sample[j] <= 63) j++;
				while (j < sample.length && sample[j] >= 32 && sample[j] <= 47) j++;
				if (j < sample.length && sample[j] >= 64 && sample[j] <= 126) {
					i = j;
					continue;
				}
				continue;
			}
			if (byte === 27 && sample[i + 1] === 93) {
				let j = i + 2;
				while (j < sample.length && !isControlByte(sample[j]) && sample[j] !== 27) j++;
				if (j < sample.length && sample[j] === 7) {
					i = j;
					continue;
				}
				if (j + 1 < sample.length && sample[j] === 27 && sample[j + 1] === 92) {
					i = j + 1;
					continue;
				}
				continue;
			}
			if (isControlByte(byte)) controls++;
		}
		if (controls * 10 > sample.length) return;
	}
	try {
		const decoded = decoders[utf16 ?? "utf-8"].decode(bytes);
		if (!decoded.includes("\0")) return decoded;
	} catch (e) {
		if (!(e instanceof TypeError)) throw e;
	}
}
var fileUri = (path) => "file://" + path.split("/").map(encodeURIComponent).join("/");
function base64(bytes) {
	const toB64 = bytes.toBase64;
	if (typeof toB64 === "function") return toB64.call(bytes);
	const chunks = [];
	for (let i = 0; i < bytes.length; i += 24576) chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 24576))));
	return chunks.join("");
}
var encoder$2 = new TextEncoder();
var byteSize = (text) => encoder$2.encode(text).length;
function chips(tags) {
	const entries = tags.filter((t) => t[0] === "buzz-tokens-v1"), serialized = entries[0]?.[1];
	if (entries.length !== 1 || entries[0]?.length !== 2 || typeof serialized !== "string" || byteSize(serialized) > 16384) return [];
	try {
		const list = JSON.parse(serialized);
		if (!Array.isArray(list) || list.length > 32) return [];
		const keys = /* @__PURE__ */ new Set();
		for (const value of list) {
			const item = fields(value);
			if (!item || byteSize(JSON.stringify(item)) > 8192) return [];
			const { id, label, kind, target } = item;
			if (typeof id !== "string" || !id || id.length > 4096 || /\p{Cc}/u.test(id) || typeof label !== "string" || !label.trim() || label.length > 256 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(label) || kind !== "folder" && (kind !== "skill" || typeof target !== "string" || !/^[\da-f]{64}$/.test(target))) return [];
			keys.add(JSON.stringify([
				kind,
				id,
				kind === "skill" ? target : ""
			]));
		}
		return keys.size === list.length ? list : [];
	} catch (e) {
		if (!(e instanceof SyntaxError)) throw e;
		return [];
	}
}
var isDirectOwnerEvent = (ev, owner) => !!owner && ev.pubkey === owner && !ev.tags.some((t) => t[0] === "relayed-from");
var pathList = (paths) => paths.map((p) => JSON.stringify(p).replace(/</g, "\\u003c").replace(/>/g, "\\u003e")).join(", ");
async function referencedChips({ agent, trigger }, host, signal) {
	if (trigger.type !== "mention" || !isDirectOwnerEvent(trigger.event, agent.owner)) return "";
	const sections = [], found = chips(trigger.event.tags);
	const folders = found.filter((c) => c.kind === "folder").map((c) => c.id);
	if (folders.length && agent.relay && host.repositoryFolders) try {
		const relay = agent.relay.trim();
		if (relay.length > 2048 || !/^(wss|https):\/\/[^/?#\\\s@]+\/?$/i.test(relay)) throw new Error("Invalid relay origin");
		const url = new URL(relay.replace(/^wss:/i, "https:"));
		url.hostname = url.hostname.replace(/\.$/, "");
		const bound = AbortSignal.any([signal, AbortSignal.timeout(4e3)]);
		const listed = new Set((await withSignal(host.repositoryFolders({
			scope: url.origin + ":" + agent.owner,
			viewer: agent.owner,
			incarnation: trigger.event.id
		}, bound), bound)).map((r) => r.path));
		const allowed = folders.filter((p) => listed.has(p));
		if (allowed.length) sections.push(`<referenced-folders>\nThe owner's message references these folders on this device (literal paths): ${pathList(allowed)}. They are context for this request, like a path in a message. You can read them. They do not choose where you work; your working-location rule does.\n</referenced-folders>`);
	} catch (e) {
		signal.throwIfAborted();
		console.warn("Could not check the referenced folders", e);
	}
	const skills = found.filter((c) => c.kind === "skill" && c.target === agent.pubkey).map((c) => c.id);
	if (skills.length) sections.push(`<referenced-skills>\nThe owner's message asks you to use these skills on this device. Read each SKILL.md before you start (literal paths): ${pathList(skills)}.\n</referenced-skills>`);
	return sections.join("\n\n");
}
var commands$1 = new Set("swarm compact goal plan schedule browser grill-me learn logout help clear init review model theme mcp skills plugins agents usage status bug memory cost resume fork rewind exit quit login doctor config permissions hooks context export add-dir credentials creds checkpoint undo redo new rename title teamwork boost".split(" "));
var SLASH_CMD_RE = /(?<=^|[\s([{"'\x60])\/([A-Za-z0-9][A-Za-z0-9_-]*(?::[A-Za-z0-9_-]+)*)(?=$|[\s)\]}"'\x60]|[.,;:!?]+(?=$|[\s)\]}"'\x60]))/gu;
var LEADING_REQUEST_CMD_RE = /^(\s*(?:@[^\s/,:;()[\]{}"'\x60]+(?:\s*\([0-9a-fA-F]{64}\))?[,:]?\s+)*)(\/[A-Za-z0-9][A-Za-z0-9_-]*(?::[A-Za-z0-9_-]+)*)(?=$|[\s)\]}"'\x60]|[.,;:!?]+(?=$|[\s)\]}"'\x60]))/u;
var ENVELOPE_SECTION_RE = /(^<(context|mention|thread-context|conversation-context|core-memory|workspace-canvas|agent-instructions|owner-instructions|plugin-instructions|interest|new-message-arrived-while-you-were-working|referenced-folders|referenced-skills|buzz-event)(?:\s[^<>]*)?>)([\s\S]*?)(<\/\2>(?=\r?$))/gm;
var EVENT_BODY_RE = /^(\r?\n?)(\{[^\r\n]*\})(\r?\nRequest: )("[^\r\n]*")(\r?\n?)$/;
var EVENT_JSON_RE = /^(\r?\n?)(\{[\s\S]*\})(\r?\n?)$/;
var quotedJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
var isSlashCommand = (text) => /^\/(?!\u2060)[^\s/]+(?:\s|$)/u.test(text.trimStart());
function advertisedCommands(values) {
	const names = new Set(values?.map((c) => c.replace(/^\/+/, "").trim().toLowerCase()).filter(Boolean));
	return names.size ? names : void 0;
}
function defuseQuotedSlashCommands(text, advertised) {
	return text.replace(SLASH_CMD_RE, (m, name) => commands$1.has(name.toLowerCase()) || advertised?.has(name.toLowerCase()) ? "/⁠" + name : m);
}
function defusePlainRequest(text, advertised, directOwner) {
	if (!directOwner) return defuseQuotedSlashCommands(text, advertised);
	const leading = LEADING_REQUEST_CMD_RE.exec(text);
	return leading ? leading[0] + defuseQuotedSlashCommands(text.slice(leading[0].length), advertised) : defuseQuotedSlashCommands(text, advertised);
}
function defuseJsonValue(value, advertised, directOwner, topLevel = false) {
	if (typeof value === "string") return defuseQuotedSlashCommands(value, advertised);
	if (Array.isArray(value)) {
		let changed = false;
		const out = value.map((item) => {
			const next = defuseJsonValue(item, advertised, directOwner);
			if (next !== item) changed = true;
			return next;
		});
		return changed ? out : value;
	}
	const obj = fields(value);
	if (!obj) return value;
	let changed = false;
	const out = Object.create(null);
	for (const [k, v] of Object.entries(obj)) {
		const next = topLevel && k === "content" && typeof v === "string" ? defusePlainRequest(v, advertised, directOwner) : defuseJsonValue(v, advertised, directOwner);
		if (next !== v) changed = true;
		out[k] = next;
	}
	return changed ? out : value;
}
function defuseRequestSlashCommands(text, advertised, directOwner = false) {
	const body = EVENT_BODY_RE.exec(text);
	if (body) try {
		const event = fields(JSON.parse(body[2])), request = JSON.parse(body[4]);
		if (event && typeof request === "string") {
			const nextEvent = defuseJsonValue(event, advertised, directOwner, true);
			const nextRequest = defusePlainRequest(request, advertised, directOwner);
			if (nextEvent === event && nextRequest === request) return text;
			return body[1] + (nextEvent === event ? body[2] : quotedJson(nextEvent)) + body[3] + (nextRequest === request ? body[4] : quotedJson(nextRequest)) + body[5];
		}
	} catch (e) {
		if (!(e instanceof SyntaxError)) throw e;
	}
	const single = EVENT_JSON_RE.exec(text);
	if (single) try {
		const event = fields(JSON.parse(single[2]));
		if (event) {
			const nextEvent = defuseJsonValue(event, advertised, directOwner, true);
			return nextEvent === event ? text : single[1] + quotedJson(nextEvent) + single[3];
		}
	} catch (e) {
		if (!(e instanceof SyntaxError)) throw e;
	}
	return defusePlainRequest(text, advertised, directOwner);
}
function defuseSlashCommands(text, advertised, directOwner = false) {
	let out = "", cursor = 0, handledBuzzEvent = false;
	for (const m of text.matchAll(ENVELOPE_SECTION_RE)) {
		const index = m.index;
		if (index > cursor) out += defuseQuotedSlashCommands(text.slice(cursor, index), advertised);
		const [, open, tag, body, close] = m;
		if (tag === "buzz-event" && !handledBuzzEvent) {
			handledBuzzEvent = true;
			out += open + defuseRequestSlashCommands(body, advertised, directOwner) + close;
		} else out += open + defuseQuotedSlashCommands(body, advertised) + close;
		cursor = index + m[0].length;
	}
	if (cursor === 0) return defuseRequestSlashCommands(text, advertised, directOwner);
	if (cursor < text.length) out += defuseQuotedSlashCommands(text.slice(cursor), advertised);
	return out;
}
function logoutCommand(trigger, agent, hasAttachments) {
	if (hasAttachments) return "none";
	const mention = trigger.type === "mention";
	let text = (mention ? trigger.event.content : "text" in trigger ? trigger.text : "").trim();
	if (!text.endsWith("/logout")) return "none";
	if (mention) {
		const bare = "@" + agent.name, prefix = [`${bare} (${agent.pubkey.toLowerCase()})`, bare].find((l) => text.startsWith(l));
		if (prefix) text = text.slice(prefix.length).trim();
	}
	return text !== "/logout" ? "none" : mention && isDirectOwnerEvent(trigger.event, agent.owner) ? "owner" : "not-owner";
}
// src/delivery-data.ts
var AttachmentError = class extends AgyError {};
function decodedBase64Bytes(data) {
	if (!data || data.length % 4 === 1) return -1;
	const pad = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
	if (pad && data.length % 4 !== 0) return -1;
	const body = pad ? data.slice(0, -pad) : data;
	if (!body || /[^A-Za-z0-9+/]/.test(body)) return -1;
	return Math.floor(data.length * 3 / 4) - pad;
}
function previewImageBlock(preview, total) {
	if (typeof preview !== "string" || !preview) return;
	const clean = /\s/.test(preview) ? preview.replace(/\s+/g, "") : preview;
	const bytes = decodedBase64Bytes(clean);
	if (bytes <= 0 || !fitsFile("image", bytes) || !fits("image", bytes, total)) return;
	const sniffed = sniffImageMimeType(clean);
	if (!sniffed) return;
	return {
		block: {
			type: "image",
			mimeType: sniffed,
			data: clean
		},
		bytes
	};
}
async function promptContent(kit, host, delivery, caps, cwd, signal, read, conversation, cursor, standalone, model) {
	const knownModel = model?.trim();
	const promptCaps = caps.promptCapabilities ? {
		...caps.promptCapabilities,
		audio: caps.promptCapabilities.audio === true && (!knownModel || /^gemini-/i.test(knownModel))
	} : caps.promptCapabilities;
	const local = new AbortController(), forward = () => local.abort(signal.reason);
	if (signal.aborted) local.abort(signal.reason);
	else signal.addEventListener("abort", forward, { once: true });
	const sig = local.signal;
	const loadAttachments = async () => {
		const blocks = [], locations = [];
		let total = 0;
		if (delivery.trigger.type !== "mention") return {
			blocks,
			locations
		};
		const atts = promptAttachments(delivery.trigger.event.tags, promptCaps);
		const load = async (name, get, timeoutMs) => {
			if (timeoutMs === void 0) try {
				return await withSignal(get(sig), sig);
			} catch {
				sig.throwIfAborted();
				throw new AttachmentError(copy.error.attachmentUnreadable(name));
			}
			const ac = new AbortController(), fwd = () => ac.abort(sig.reason);
			if (sig.aborted) ac.abort(sig.reason);
			else sig.addEventListener("abort", fwd, { once: true });
			const timer = setTimeout(() => ac.abort(/* @__PURE__ */ new Error("Attachment read timed out")), timeoutMs);
			try {
				return await withSignal(get(ac.signal), ac.signal);
			} catch {
				sig.throwIfAborted();
				throw new AttachmentError(copy.error.attachmentUnreadable(name));
			} finally {
				clearTimeout(timer);
				sig.removeEventListener("abort", fwd);
			}
		};
		const MEDIA_PREFETCH = 3;
		const fetchIdx = [];
		for (let i = 0; i < atts.length; i++) if (atts[i].fetch) fetchIdx.push(i);
		const prefetched = /* @__PURE__ */ new Map();
		let nextFetch = 0, failed = false;
		const schedule = () => {
			if (failed || sig.aborted) return;
			while (prefetched.size < MEDIA_PREFETCH && nextFetch < fetchIdx.length) {
				const i = fetchIdx[nextFetch++], att = atts[i];
				prefetched.set(i, load(att.name, () => delivery.agent.media(att.url)).then((value) => ({
					ok: true,
					value
				}), (error) => {
					failed = true;
					return {
						ok: false,
						error
					};
				}));
			}
		};
		try {
			for (let idx = 0; idx < atts.length; idx++) {
				const att = atts[idx];
				if (!att.fetch) {
					locations.push(notSavedLine(att));
					continue;
				}
				sig.throwIfAborted();
				schedule();
				const { mimeType, name, kind } = att;
				const p = prefetched.get(idx);
				prefetched.delete(idx);
				const res = await p;
				sig.throwIfAborted();
				if (!res.ok) throw res.error;
				const media = res.value;
				locations.push(savedLine(att, media.path));
				if (!kind) continue;
				if (kind === "image") {
					const fileFits = fitsFile("image", media.size);
					const budgetFits = fileFits && fits("image", media.size, total);
					if (media.data && budgetFits) {
						const sniffed = sniffImageMimeType(media.data);
						if (sniffed) {
							blocks.push({
								type: "image",
								mimeType: sniffed,
								data: media.data
							});
							total += media.size;
						}
						continue;
					}
					if (!fileFits || !budgetFits || !media.data && !read) {
						const preview = previewImageBlock(media.preview, total);
						if (preview) {
							blocks.push(preview.block);
							total += preview.bytes;
							continue;
						}
						if (!fileFits) throw new AttachmentError(copy.error.imageTooLarge(name));
						continue;
					}
					if (!read) continue;
					const bytes = await load(name, (s) => read(media.path, cwd, s), 3e4);
					sig.throwIfAborted();
					if (!fitsFile("image", bytes.length)) throw new AttachmentError(copy.error.attachmentUnreadable(name));
					if (!fits("image", bytes.length, total)) {
						const preview = previewImageBlock(media.preview, total);
						if (preview) {
							blocks.push(preview.block);
							total += preview.bytes;
						}
						continue;
					}
					const resolved = sniffImageBytes(bytes);
					if (!resolved) continue;
					blocks.push({
						type: "image",
						mimeType: resolved,
						data: base64(bytes)
					});
					total += bytes.length;
					continue;
				}
				if (!fitsFile(kind, media.size)) continue;
				if (!fits(kind, media.size, total)) continue;
				const uri = fileUri(media.path);
				const bytes = read && (kind !== "pdf" || media.size <= 15728640) ? await load(name, (s) => read(media.path, cwd, s), 3e4) : void 0;
				sig.throwIfAborted();
				if (bytes && !fitsFile(kind, bytes.length)) continue;
				if (bytes && !fits(kind, bytes.length, total)) continue;
				if (kind === "pdf") {
					blocks.push(bytes && bytes.byteLength <= 15728640 ? {
						type: "resource",
						resource: {
							uri,
							mimeType,
							blob: base64(bytes)
						}
					} : {
						type: "resource_link",
						uri,
						mimeType,
						name: name ?? media.path.split("/").at(-1),
						size: bytes?.length ?? media.size
					});
					total += bytes?.length ?? media.size;
				} else if (bytes) {
					if (kind === "text") {
						const text = attachmentText(bytes);
						if (text === void 0) continue;
						blocks.push({
							type: "resource",
							resource: {
								uri,
								mimeType: resourceMimeType(mimeType, media.type),
								text
							}
						});
					} else blocks.push({
						type: kind,
						mimeType,
						data: base64(bytes)
					});
					total += bytes.length;
				}
			}
		} finally {
			failed = true;
			prefetched.clear();
		}
		return {
			blocks,
			locations
		};
	};
	let preparedRef;
	const failSibling = (err) => {
		local.abort(err);
		throw err;
	};
	const run = (fn) => {
		try {
			return fn();
		} catch (e) {
			return Promise.reject(e);
		}
	};
	try {
		const chipsTask = conversation ? run(() => referencedChips(delivery, host, sig)).catch(failSibling) : Promise.resolve("");
		const preparedTask = conversation ? withSignal(run(() => kit.turnPrompt(delivery, conversation, { cursor })).then((p) => {
			if (sig.aborted) {
				p.restore();
				return;
			}
			preparedRef = p;
			return p;
		}), sig).catch(failSibling) : Promise.resolve(void 0);
		const singleTask = standalone ? withSignal(run(standalone), sig).catch(failSibling) : Promise.resolve(void 0);
		const [{ blocks, locations }, chips, prepared, single] = await Promise.all([
			loadAttachments().catch(failSibling),
			chipsTask,
			preparedTask,
			singleTask
		]);
		sig.throwIfAborted();
		const prompt = prepared?.text ?? (single && kit.standalonePrompt(delivery.agent, single));
		return {
			prepared,
			blocks,
			text: prompt ? [
				prompt,
				chips,
				...locations
			].filter(Boolean).join("\n\n") : prompt
		};
	} catch (err) {
		local.abort(err);
		preparedRef?.restore();
		preparedRef = void 0;
		throw err;
	} finally {
		signal.removeEventListener("abort", forward);
	}
}
var KEY_ENTRIES = [
	["input", "inputTokens"],
	["output", "outputTokens"],
	["cacheRead", "cachedReadTokens"],
	["cacheWrite", "cachedWriteTokens"]
];
var KEY_FIELDS = KEY_ENTRIES.map(([, f]) => f);
var int = (v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
function combineUsage(before, after) {
	if (!before || !after) return after ?? before;
	return Object.fromEntries(KEY_FIELDS.flatMap((k) => {
		const vals = [before[k], after[k]].filter(int);
		return vals.length ? [[k, vals.reduce((a, b) => a + b, 0)]] : [];
	}));
}
var hasUsage = (u) => !!u && KEY_FIELDS.some((k) => Number.isFinite(u[k]) && u[k] > 0);
var usdCost = (f) => f.sessionUpdate === "usage_update" && f.cost?.currency === "USD" && Number.isFinite(f.cost.amount) && f.cost.amount >= 0 ? f.cost.amount : void 0;
function readRecord(store, key) {
	const raw = store.get(key);
	if (raw === null) return;
	try {
		const v = JSON.parse(raw);
		if (v && typeof v === "object" && !Array.isArray(v)) return v;
	} catch {
		return;
	}
}
var records = (store, prefix) => store.keys(prefix).flatMap((k) => {
	const v = readRecord(store, k);
	return v === void 0 ? [] : [v];
});
var USAGE_LIMIT = 1024;
var retain = (row, n) => n >= row.observations.length ? row : {
	...row,
	revision: crypto.randomUUID(),
	observations: row.observations.slice(-n),
	gaps: [.../* @__PURE__ */ new Set([...row.gaps, copy.error.usageTrimmed])]
};
var usageMetaCache = /* @__PURE__ */ new WeakMap();
var metaCacheFor = (store) => {
	let map = usageMetaCache.get(store);
	if (!map) {
		map = /* @__PURE__ */ new Map();
		usageMetaCache.set(store, map);
	}
	return map;
};
var trimList = (store, entries, reserved, cache) => {
	let total = reserved, hasEmpty = false;
	for (const e of entries) {
		total += e.obsCount;
		if (!e.obsCount) hasEmpty = true;
	}
	if (total <= 1024 && !hasEmpty) return Promise.resolve();
	let rem = USAGE_LIMIT - reserved;
	const jobs = [];
	for (const entry of [...entries].sort((a, b) => b.lastAt - a.lastAt)) {
		if (rem <= 0 || !entry.obsCount) {
			cache.delete(entry.key);
			jobs.push(store.remove(entry.key));
		} else if (rem < entry.obsCount) {
			const row = entry.row ?? parseUsage(entry.raw);
			if (row) {
				const kept = retain(row, rem), encoded = JSON.stringify(kept);
				cache.set(entry.key, {
					raw: encoded,
					lastAt: kept.lastAt,
					obsCount: kept.observations.length
				});
				jobs.push(store.set(entry.key, encoded));
			}
		}
		rem -= entry.obsCount;
	}
	return jobs.length ? Promise.allSettled(jobs) : Promise.resolve();
};
var usageKeyRe = /^com\.squareup\.antigravity\.v1\/[^/]+\/usage\//;
var parseUsage = (raw) => {
	if (!raw) return;
	try {
		const v = JSON.parse(raw);
		if (v && typeof v === "object" && !Array.isArray(v)) return v;
	} catch {
		return;
	}
};
var usageQueues = /* @__PURE__ */ new WeakMap();
var enqueueUsage = (store, task) => {
	const run = async () => {
		try {
			await task();
		} catch (e) {
			console.warn("Antigravity usage storage failed:", e);
		}
	};
	const next = (usageQueues.get(store) ?? Promise.resolve()).then(run, run);
	usageQueues.set(store, next);
	next.then(() => {
		if (usageQueues.get(store) === next) usageQueues.delete(store);
	});
};
var flushUsage = (store) => usageQueues.get(store) ?? Promise.resolve();
var trimGrouped = async (store, entries, reserved, cache, prefix) => {
	if (prefix) return trimList(store, entries, reserved, cache);
	const byMember = /* @__PURE__ */ new Map();
	for (const entry of entries) {
		const group = usageKeyRe.exec(entry.key)?.[0];
		if (!group) continue;
		const list = byMember.get(group) ?? [];
		list.push(entry);
		byMember.set(group, list);
	}
	await Promise.all([...byMember.values()].map((list) => trimList(store, list, 0, cache)));
};
var scanAndTrim = async (store, except, reserved = 0, prefix) => {
	const scanPrefix = prefix ?? "com.squareup.antigravity.v1/";
	let scanned;
	try {
		scanned = await store.scan(scanPrefix);
	} catch {
		return;
	}
	const cache = metaCacheFor(store);
	for (const k of cache.keys()) if (k.startsWith(scanPrefix) && !Object.hasOwn(scanned, k)) cache.delete(k);
	const rows = [];
	for (const [key, raw] of Object.entries(scanned)) {
		if (key === except || !usageKeyRe.test(key)) continue;
		const hit = cache.get(key);
		if (hit && hit.raw === raw) {
			rows.push({
				key,
				raw,
				lastAt: hit.lastAt,
				obsCount: hit.obsCount
			});
			continue;
		}
		const row = parseUsage(raw);
		if (!row) {
			cache.delete(key);
			continue;
		}
		const obsCount = row.observations.length;
		cache.set(key, {
			raw,
			lastAt: row.lastAt,
			obsCount
		});
		rows.push({
			key,
			raw,
			lastAt: row.lastAt,
			obsCount,
			row
		});
	}
	await trimGrouped(store, rows, reserved, cache, prefix);
};
function trimUsage(store, except, reserved = 0, prefix) {
	enqueueUsage(store, () => scanAndTrim(store, except, reserved, prefix));
}
function recordUsage(store, member, id, place, modelOrOptions, usage, usd, resumed, wake) {
	if (!usage && usd === void 0) return;
	const prefix = STORAGE_KEYS.memberPrefix(member, "usage"), key = prefix + id;
	const tokens = Object.fromEntries(KEY_ENTRIES.flatMap(([n, f]) => int(usage?.[f]) ? [[n, usage[f]]] : []));
	const at = Date.now(), model = typeof modelOrOptions === "string" ? modelOrOptions : modelOrOptions.find((r) => r.category === "model")?.currentValue ?? "";
	const build = (prev) => {
		const oldCost = prev?.usd ?? 0, missing = resumed && !prev, dropped = usd !== void 0 && usd < oldCost;
		const cost = !missing && usd !== void 0 && usd >= oldCost && usd !== prev?.usd ? {
			usd: usd - oldCost,
			source: "Antigravity"
		} : void 0;
		if (!cost && !dropped && !missing && !Object.keys(tokens).length) return;
		const wakeKey = wake ?? prev?.wake;
		return {
			id,
			revision: crypto.randomUUID(),
			channelId: place?.channel,
			root: place?.root,
			...wakeKey && { wake: wakeKey },
			startedAt: prev?.startedAt ?? at,
			lastAt: at,
			usd: usd ?? prev?.usd,
			gaps: dropped ? [.../* @__PURE__ */ new Set([...prev?.gaps ?? [], copy.error.usageDropped])] : prev?.gaps ?? (resumed ? [copy.error.usageTrimmed] : []),
			observations: [...prev?.observations ?? [], {
				at,
				model,
				tokens,
				...cost && { cost }
			}]
		};
	};
	enqueueUsage(store, async () => {
		store.get(key);
		let raw;
		try {
			raw = await store.read(key);
		} catch {
			return;
		}
		const row = build(parseUsage(raw));
		if (!row) return;
		const kept = retain(row, USAGE_LIMIT), encoded = JSON.stringify(kept);
		if (await store.set(key, encoded)) {
			metaCacheFor(store).set(key, {
				raw: encoded,
				lastAt: kept.lastAt,
				obsCount: kept.observations.length
			});
			await scanAndTrim(store, key, Math.min(USAGE_LIMIT, kept.observations.length), prefix);
		}
	});
}
// src/mcp.ts
var search = "tool_search";
var maxBytes = 8e3;
var encoder$1 = new TextEncoder();
var eager = new Set("send reply_in_subthread self_handoff edit delete react read search channel_list channel_get users dm mem_get mem_set mem_rm notes_get notes_set media_get".split(" "));
var BUZZ_TOOL_PREFIX_LINE = "Buzz tool names: Buzz MCP tools are declared to you as `mcp_buzz_<name>` (for example `mcp_buzz_send`, `mcp_buzz_tool_search`, `mcp_buzz_tool_call`), so call the Buzz tools your instructions name bare with that prefix; native Antigravity tools take no prefix, and the `name` argument to `mcp_buzz_tool_call` stays bare (for example `\"canvas_get\"`).";
var DEFERRED_TOOLS_LINE = "Deferred Buzz tools: only the everyday Buzz tools, `tool_search` and `tool_call` are declared directly. For any Buzz tool not declared directly, including one your instructions name (for example `canvas_get`, `canvas_set`, `agent_read`, `member_add`, `watch_add`, `interest_set`, `plugin_list`), call `tool_search` to get its schema and `tool_call({ name, arguments })` to run it. If `tool_search` is not declared, run it through `tool_call` too.";
var searchTool = {
	name: search,
	description: "Find Buzz tools you do not have yet. It finds tools, not messages. If tool_call is available, pass it the returned tool's name and your arguments. Search by name or purpose: canvases (canvas_*), channel changes (channel_create, channel_update, channel_archive), members (member_*), agents and teams (agent_*, team_*), pins, tabs, the channel's repo, Buzz help, and the tools that plugins add. Exact names work too.",
	inputSchema: {
		type: "object",
		properties: { query: {
			type: "string",
			maxLength: 500
		} },
		required: ["query"]
	},
	annotations: {
		readOnlyHint: true,
		destructiveHint: false
	}
};
var callTool = {
	name: TOOL_CALL,
	description: "Invoke any Buzz MCP tool by exact name, tool_search included (it finds schemas).",
	inputSchema: {
		type: "object",
		properties: {
			name: {
				type: "string",
				description: "Exact Buzz MCP tool name."
			},
			arguments: {
				type: "object",
				description: "Arguments object for that tool."
			}
		},
		required: ["name"]
	},
	annotations: {
		readOnlyHint: false,
		openWorldHint: false
	}
};
var content = (text) => [{
	type: "text",
	text
}];
var problem = (text) => ({
	content: content(text),
	isError: true
});
var refuse = (text) => ({
	kind: "refused",
	result: problem(text)
});
var str = (v) => typeof v === "string" ? v : "";
var notFound = (name) => problem(`Tool '${name}' not found`);
function hostTools(value) {
	const list = fields(value)?.tools;
	return Array.isArray(list) ? list.filter((i) => typeof fields(i)?.name === "string") : [];
}
var listedTools = (value) => ({
	...fields(value),
	tools: [
		...hostTools(value).filter((t) => eager.has(t.name)).map((t) => isMessageTool(t.name) ? {
			...t,
			_meta: {
				...fields(t._meta),
				"antigravity/alwaysLoad": true
			}
		} : t),
		searchTool,
		callTool
	]
});
function proxyRequest(tool, args) {
	let input = fields(args);
	if (tool === "tool_call") {
		const name = str(input?.name).trim();
		if (!name) return refuse("name is required.");
		if (name === "tool_call") return refuse("Cannot invoke 'tool_call' via tool_call.");
		const inner = input?.arguments;
		input = fields(inner);
		if (inner !== void 0 && !input) return refuse("arguments must be a JSON object.");
		if (name !== search) return {
			kind: "call",
			name,
			arguments: input ?? {}
		};
	} else if (tool !== search) return;
	const query = input?.query;
	return typeof query === "string" && query.length <= 500 ? {
		kind: "search",
		query
	} : refuse("query must be a string of at most 500 characters.");
}
var TOOLS_TTL_MS = 6e4;
function serialized(v) {
	try {
		const raw = JSON.stringify(v);
		return {
			raw,
			bytes: encoder$1.encode(raw).length
		};
	} catch (err) {
		console.warn("Buzz MCP serialization failed:", err);
	}
}
function searchTools(tools, query) {
	const words = query.toLowerCase().match(/[a-z0-9_]+/g) ?? [];
	const ranked = tools.flatMap((tool) => {
		if (tool.name === search || tool.name === "tool_call") return [];
		const name = tool.name.toLowerCase(), desc = str(tool.description).toLowerCase();
		const score = words.reduce((n, w) => n + (name === w ? 100 : name.includes(w) ? 3 : Number(desc.includes(w))), 0);
		return score ? [{
			score,
			tool
		}] : [];
	}).sort((a, b) => b.score - a.score);
	const results = [], parts = [];
	let used = 12;
	for (const { tool: { name, description, inputSchema } } of ranked.slice(0, 10)) {
		const basic = {
			name,
			description: str(description)
		}, full = {
			...basic,
			inputSchema
		};
		const sep = results.length ? 1 : 0;
		const f = serialized(full);
		if (f && used + sep + f.bytes <= maxBytes) {
			results.push(full);
			parts.push(f.raw);
			used += sep + f.bytes;
			continue;
		}
		const b = serialized(basic);
		if (b && used + sep + b.bytes <= maxBytes) {
			results.push(basic);
			parts.push(b.raw);
			used += sep + b.bytes;
			continue;
		}
		if (!results.length) {
			const trunc = {
				name,
				description: cut(basic.description, 200) + " (Truncated: exceeds response budget.)"
			};
			results.push(trunc);
			parts.push(JSON.stringify(trunc));
		}
		break;
	}
	return {
		isError: false,
		structuredContent: { tools: results },
		content: content(`{"tools":[${parts.join(",")}]}`)
	};
}
function withExpectedSchema(response, schema) {
	const reply = fields(response), res = fields(reply?.result), items = res?.content;
	if (schema === void 0 || res?.isError !== true || !Array.isArray(items) || items.length !== 1 || items[0]?.type !== "text") return response;
	const text = str(items[0].text) + "\nExpected inputSchema: " + JSON.stringify(schema);
	return encoder$1.encode(text).length > maxBytes ? response : {
		...reply,
		result: {
			...res,
			content: [{
				...items[0],
				text
			}]
		}
	};
}
function withoutInstructions(response) {
	const reply = fields(response), res = fields(reply?.result);
	if (!res || !("instructions" in res)) return response;
	const clean = { ...res };
	delete clean.instructions;
	return {
		...reply,
		result: clean
	};
}
function proxyBuzzTools(handler) {
	let cachedTools, cachedByName, cachedAt = 0;
	const saveTools = (result) => {
		cachedTools = hostTools(result);
		cachedByName = new Map(cachedTools.map((t) => [t.name, t]));
		cachedAt = Date.now();
		return cachedTools;
	};
	const loadTools = async (id, force = false) => {
		if (!force && cachedTools && Date.now() - cachedAt < TOOLS_TTL_MS) return {
			tools: cachedTools,
			cached: true
		};
		const raw = await handler({
			jsonrpc: "2.0",
			id,
			method: "tools/list",
			params: {}
		}), res = fields(raw);
		if (!res?.result) return { raw };
		return {
			tools: saveTools(res.result),
			cached: false
		};
	};
	return async (message) => {
		const req = fields(message);
		if (!req) return handler(message);
		if (req.method === "initialize") return withoutInstructions(await handler(message));
		if (req.method === "tools/list") {
			const raw = await handler(message), res = fields(raw);
			if (!res?.result) return raw;
			saveTools(res.result);
			return {
				...res,
				result: listedTools(res.result)
			};
		}
		if (req.method !== "tools/call") return handler(message);
		const params = fields(req.params);
		const rawArgs = params?.arguments;
		const callArgs = rawArgs === void 0 ? void 0 : unwrapQuotedKeys(rawArgs);
		const proxy = proxyRequest(params?.name, callArgs);
		if (!proxy) return handler(params && callArgs !== rawArgs ? {
			...req,
			params: {
				...params,
				arguments: callArgs
			}
		} : message);
		const answer = (result) => ({
			jsonrpc: "2.0",
			id: req.id,
			result
		});
		if (proxy.kind === "refused") return answer(proxy.result);
		const hit = await loadTools(req.id);
		if ("raw" in hit) return hit.raw;
		if (proxy.kind === "search") return answer(searchTools(hit.tools, proxy.query));
		let chosen = cachedByName?.get(proxy.name);
		if (!chosen && hit.cached) {
			const fresh = await loadTools(req.id, true);
			if ("raw" in fresh) return fresh.raw;
			chosen = cachedByName?.get(proxy.name);
		}
		if (!chosen) return answer(notFound(proxy.name));
		let forwardArgs = proxy.arguments;
		if (Object.hasOwn(forwardArgs, "toolSummary") && !Object.hasOwn(fields(chosen.inputSchema?.properties) ?? {}, "toolSummary")) {
			const { toolSummary: _stripped, ...rest } = forwardArgs;
			forwardArgs = rest;
		}
		let reply;
		try {
			reply = await handler({
				...req,
				params: {
					...params,
					name: proxy.name,
					arguments: forwardArgs
				}
			});
		} catch (err) {
			cachedTools = void 0;
			cachedByName = void 0;
			throw err;
		}
		const replyRes = fields(fields(reply)?.result);
		if (!replyRes || replyRes.isError === true) {
			cachedTools = void 0;
			cachedByName = void 0;
		}
		return withExpectedSchema(reply, chosen.inputSchema);
	};
}
var NO_REPLY = { posted: false };
function noteFrame(facts, data) {
	if (data.status !== "failed" || data.sessionUpdate !== "tool_call" && data.sessionUpdate !== "tool_call_update") return facts;
	return formatMcpToolName(typeof data.name === "string" ? data.name : void 0, typeof data.title === "string" ? data.title : void 0, data.rawInput)?.startsWith("buzz.") ? {
		...facts,
		lastBuzzCall: "failed"
	} : facts;
}
function noteCall(facts, req, reply) {
	if (!reply?.result || reply.result.isError === true) return {
		...facts,
		lastBuzzCall: "failed"
	};
	return {
		posted: facts.posted || isMessageTool(unwrapToolCall({
			tool: String(req.params?.name),
			input: req.params?.arguments
		}).tool),
		lastBuzzCall: "worked"
	};
}
var lostReply = (turn) => turn.place && turn.trigger === "mention" && !turn.posted && !turn.hookTerminated && turn.lastBuzzCall === "failed";
// src/session-files.ts
var ROSTER_LIMIT = 262144;
var TRANSCRIPT_TAIL_LIMIT = 262144;
var BOARD_LIMIT = 4194304;
var FULL_TRANSCRIPT_LIMIT = 16777216;
var decoder = new TextDecoder();
var INBOX_FILE_CACHE_MAX_ENTRIES = 8192;
var INBOX_FILE_CACHE_MAX_BYTES = 16777216;
var PARENT_INBOX_CACHE_MAX = 16;
var mTimes = (list) => new Map(list.flatMap(({ name, mtimeMs }) => mtimeMs === void 0 ? [] : [[name, mtimeMs]]));
var rosterModel = (entry) => typeof entry?.applied_model === "string" && entry.applied_model.trim() || typeof entry?.model === "string" && entry.model.trim() || void 0;
function rosterModels(raw) {
	const out = /* @__PURE__ */ new Map(), rows = fields(decode(raw)?.members);
	if (!rows) return out;
	for (const val of Object.values(rows)) {
		const entry = fields(val), id = typeof entry?.conversation_id === "string" ? entry.conversation_id : void 0;
		const model = rosterModel(entry);
		if (id && model) out.set(id, model);
	}
	return out;
}
var freshParentSummary = () => ({
	stamps: /* @__PURE__ */ new Map(),
	latestReports: /* @__PURE__ */ new Map(),
	latestIdleReports: /* @__PURE__ */ new Map(),
	undatedReports: /* @__PURE__ */ new Map(),
	senderEntries: /* @__PURE__ */ new Map()
});
function foldParentMessage(summary, name, raw) {
	const info = classifyParentMessage(raw);
	if (info.unreadable) {
		summary.unreadable ??= {
			name,
			raw
		};
		return;
	}
	if (!info.validReport) summary.invalidReport ??= {
		name,
		raw
	};
	if (info.stopTime !== void 0 && (!summary.latestStop || info.stopTime >= summary.latestStop.time)) summary.latestStop = {
		name,
		raw,
		time: info.stopTime
	};
	if (info.reportId !== void 0) {
		if (info.reportTime !== void 0) {
			const target = info.reportIdle ? summary.latestIdleReports : summary.latestReports;
			const prev = target.get(info.reportId);
			if (!prev || info.reportTime >= prev.time) target.set(info.reportId, {
				name,
				raw,
				time: info.reportTime
			});
		} else {
			const list = summary.undatedReports.get(info.reportId);
			const item = {
				name,
				raw
			};
			if (list) list.push(item);
			else summary.undatedReports.set(info.reportId, [item]);
		}
	}
	if (info.sender && !summary.senderEntries.has(info.sender)) summary.senderEntries.set(info.sender, {
		name,
		raw
	});
}
function materializeParentSummary(summary) {
	const out = /* @__PURE__ */ new Map();
	if (summary.unreadable) out.set(summary.unreadable.name, summary.unreadable.raw);
	if (summary.invalidReport) out.set(summary.invalidReport.name, summary.invalidReport.raw);
	if (summary.latestStop) out.set(summary.latestStop.name, summary.latestStop.raw);
	for (const e of summary.latestReports.values()) out.set(e.name, e.raw);
	for (const e of summary.latestIdleReports.values()) out.set(e.name, e.raw);
	for (const list of summary.undatedReports.values()) for (const e of list) out.set(e.name, e.raw);
	for (const e of summary.senderEntries.values()) out.set(e.name, e.raw);
	return out;
}
var unavailable = (kind = "") => /* @__PURE__ */ new Error(`Antigravity ${kind}session files are unavailable.`);
var createBudget = () => {
	let rem = PROBE_BYTE_BUDGET;
	return {
		get exceeded() {
			return rem < 0;
		},
		charge(n) {
			if ((rem -= n) < 0) throw new Error("Antigravity probe byte budget exceeded.");
		}
	};
};
var terminalRecord = (id, raw, done = true) => {
	const r = decode(raw);
	return (r?.conversationId === void 0 || r.conversationId === id) && (r?.state === "SUBAGENT_STATE_KILLED" || done && r?.state === "SUBAGENT_STATE_DONE");
};
var unreadWake = (f, inbox) => f.messagesOverLimit || f.receiptsUnavailable ? void 0 : inboxUnreadWake(inbox);
function createReader(command, read) {
	const commands = slots(4);
	const call = (input, signal) => withSignal(commands(() => command?.(input) ?? Promise.resolve(null), signal), signal);
	async function listChain(id, signal, chain) {
		if (!command || !isNativeId(id)) return;
		if (chain !== void 0 && (!chain.length || chain.length > 5 || !chain.every(isNativeId))) return;
		const leaf = chain?.at(-1), hdr = chain ? `${id} ${chain.join("/")}` : id;
		if (hdr.length > 480) return;
		const first = await call(hdr, signal);
		if (first === null) return;
		const pages = [first];
		let cur = sessionFilesCursor(first);
		if (!cur) return parseSessionFiles(first, id, leaf);
		const count = (p) => p.split(/^T(?: \d+)?$/m, 1)[0].match(/^FM /gm)?.length ?? 0;
		let total = count(first);
		const limit = leaf ? MAX_MESSAGES : MAX_INBOX_DIR;
		while (cur && pages.length < 16 && total <= limit) {
			const req = `${hdr} >${cur}`;
			if (req.length > 510) return;
			const page = await call(req, signal);
			if (page === null) return;
			const next = sessionFilesCursor(page);
			if (next && next <= cur) return;
			pages.push(page);
			total += count(page);
			cur = next;
		}
		const merged = mergeSessionFilesPages(pages, !!cur);
		if (merged !== void 0) return parseSessionFiles(merged, id, leaf);
	}
	function list(id, signal, child) {
		return listChain(id, signal, child !== void 0 ? [child] : void 0);
	}
	async function transcript(sessionId, signal = new AbortController().signal) {
		if (!command || !isNativeId(sessionId)) return;
		const raw = await call(`${sessionId} ~\n`, signal);
		return raw === null ? void 0 : parseSessionTranscript(raw)?.transcript;
	}
	const entryStamp = (e) => e.mtimeMs === void 0 ? void 0 : `${e.path}:${e.mtimeMs}:${e.size ?? ""}`;
	const inboxFileCache = /* @__PURE__ */ new Map();
	let inboxCacheBytes = 0;
	const parentInboxCache = /* @__PURE__ */ new Map();
	function putInboxCache(path, stamp, body, byteLength) {
		const prev = inboxFileCache.get(path);
		if (prev) {
			inboxCacheBytes -= prev.bytes;
			inboxFileCache.delete(path);
		}
		while (inboxFileCache.size >= INBOX_FILE_CACHE_MAX_ENTRIES || inboxFileCache.size > 0 && inboxCacheBytes + byteLength > INBOX_FILE_CACHE_MAX_BYTES) {
			const oldestKey = inboxFileCache.keys().next().value;
			inboxCacheBytes -= inboxFileCache.get(oldestKey).bytes;
			inboxFileCache.delete(oldestKey);
		}
		if (byteLength <= INBOX_FILE_CACHE_MAX_BYTES) {
			inboxFileCache.set(path, {
				stamp,
				text: body,
				bytes: byteLength
			});
			inboxCacheBytes += byteLength;
		}
	}
	async function text(entry, root, signal, budget) {
		if (!read) throw unavailable();
		budget?.charge(0);
		const stamp = entry.name !== "read" && entry.path.includes("/messages/") ? entryStamp(entry) : void 0;
		if (stamp !== void 0) {
			const hit = inboxFileCache.get(entry.path);
			if (hit && hit.stamp === stamp) {
				inboxFileCache.delete(entry.path);
				inboxFileCache.set(entry.path, hit);
				return hit.text;
			}
		}
		const data = await withSignal(read(entry.path, root, signal), signal);
		if (data.byteLength > 1048576) throw new Error("Antigravity session file is too large.");
		budget?.charge(data.byteLength);
		const decoded = decoder.decode(data);
		if (stamp !== void 0) putInboxCache(entry.path, stamp, decoded, data.byteLength);
		return decoded;
	}
	async function texts(entries, root, signal, budget, concurrency = 8) {
		if (!entries.length) return /* @__PURE__ */ new Map();
		if (entries.length === 1) return /* @__PURE__ */ new Map([[entries[0].name, await text(entries[0], root, signal, budget)]]);
		if (!read) throw unavailable();
		const batch = new AbortController(), sig = AbortSignal.any([signal, batch.signal]);
		const lim = entries.length > concurrency ? slots(concurrency) : void 0;
		const load = async (e) => [e.name, await text(e, root, sig, budget)];
		try {
			return new Map(await Promise.all(entries.map((e) => lim ? lim(() => load(e), sig) : load(e))));
		} catch (err) {
			batch.abort();
			throw err;
		}
	}
	async function readParentInboxReports(id, files, signal, budget) {
		const cacheKey = `${files.root}/${id}`;
		const reportFiles = files.messages.filter((f) => f.name !== "read");
		if (!reportFiles.length) {
			parentInboxCache.delete(cacheKey);
			return /* @__PURE__ */ new Map();
		}
		const byName = new Map(reportFiles.map((f) => [f.name, f]));
		const prev = parentInboxCache.get(cacheKey);
		let summary;
		if (prev) {
			let valid = true;
			for (const [name, stamp] of prev.stamps) {
				const cur = byName.get(name);
				if (!cur || entryStamp(cur) !== stamp) {
					valid = false;
					break;
				}
			}
			if (valid) summary = prev;
		}
		if (!summary) summary = freshParentSummary();
		const added = reportFiles.filter((f) => !summary.stamps.has(f.name));
		if (added.length) {
			const loaded = await texts(added, files.root, signal, budget, 3);
			for (const entry of added) {
				const raw = loaded.get(entry.name);
				if (raw === void 0) continue;
				foldParentMessage(summary, entry.name, raw);
				const stamp = entryStamp(entry);
				if (stamp !== void 0) summary.stamps.set(entry.name, stamp);
			}
		}
		const out = materializeParentSummary(summary);
		if (added.some((e) => entryStamp(e) === void 0)) parentInboxCache.delete(cacheKey);
		else {
			parentInboxCache.delete(cacheKey);
			parentInboxCache.set(cacheKey, summary);
			if (parentInboxCache.size > PARENT_INBOX_CACHE_MAX) parentInboxCache.delete(parentInboxCache.keys().next().value);
		}
		return out;
	}
	async function readFullTranscriptSteps(root, childId, wanted, signal) {
		if (!wanted.size || !read) return;
		const path = `${root}/brain/${childId}/.system_generated/logs/transcript_full.jsonl`;
		try {
			const data = await withSignal(read(path, root, signal), signal);
			if (data.byteLength > FULL_TRANSCRIPT_LIMIT) return;
			return parseFullTranscriptSteps(decoder.decode(data), wanted);
		} catch {
			signal.throwIfAborted();
		}
	}
	async function unread(files, cwd, signal, budget) {
		const fail = {
			messages: /* @__PURE__ */ new Map(),
			receiptsUnavailable: true,
			omittedAllRead: false
		};
		if (files.messagesOverLimit || files.receiptsUnavailable) return fail;
		let omittedAllRead = false;
		try {
			const rec = files.messages.find((f) => f.name === "read");
			const raw = rec && (await texts([rec], cwd, signal, budget)).get("read");
			if (raw !== void 0) {
				const row = decode(raw);
				if (!row || !Object.values(row).every((v) => typeof v === "boolean")) return fail;
			}
			omittedAllRead = omittedMessagesRead(files.omittedMessages, raw);
			const todo = unreadMessageFiles(files.messages, raw);
			if (todo.length > 8192) return {
				...fail,
				omittedAllRead
			};
			const messages = await texts(todo, cwd, signal, budget);
			if (raw !== void 0) messages.set("read", raw);
			return {
				messages,
				receiptsUnavailable: false,
				omittedAllRead
			};
		} catch (err) {
			signal.throwIfAborted();
			if (budget?.exceeded) throw err;
			return {
				...fail,
				omittedAllRead
			};
		}
	}
	async function inbox(id, cwd, signal) {
		const files = await list(id, signal);
		if (!files) return;
		const res = await unread(files, cwd, signal);
		signal.throwIfAborted();
		return {
			files,
			...res
		};
	}
	async function bytes(file, root, limit, signal) {
		if (!file || file.size > limit || !read) return;
		try {
			const d = await withSignal(read(file.path, root, signal), signal);
			if (d.byteLength <= limit) return d;
		} catch (err) {
			signal.throwIfAborted();
			const code = err?.code;
			if (code !== "ENOENT" && code !== "ENOTDIR" && !/\b(?:ENOENT|ENOTDIR)\b|no such file|not found/i.test(String(err))) throw err;
		}
	}
	async function rosterOf(files, signal, budget) {
		const d = await bytes(files.swarm.members, files.root, ROSTER_LIMIT, signal);
		if (d) {
			budget?.charge(d.byteLength);
			return decoder.decode(d);
		}
	}
	async function observe(parent, chain, root, signal, budget) {
		const child = chain.at(-1), l = await listChain(parent, signal, chain);
		if (l?.root !== root) return;
		const box = l.messages.length ? await texts(l.messages, root, signal, budget) : /* @__PURE__ */ new Map();
		const prog = swarmWorkerProgress(l.transcript);
		return {
			files: l,
			inbox: box,
			step: prog.maxStepMs,
			wake: unreadWake(l, box),
			noTranscript: (l.transcriptBytes === void 0 || l.transcriptBytes === 0) && !l.transcript.trim(),
			token: `${child}:${l.transcriptBytes ?? 0}:${prog.lastStepIndex}`
		};
	}
	const terminalRecords = /* @__PURE__ */ new Map();
	const getTerminalCache = (cacheKey, currentNames) => {
		let verified = terminalRecords.get(cacheKey);
		if (!verified) {
			if (terminalRecords.size >= 128) terminalRecords.delete(terminalRecords.keys().next().value);
			verified = /* @__PURE__ */ new Map();
			terminalRecords.set(cacheKey, verified);
		} else {
			terminalRecords.delete(cacheKey);
			terminalRecords.set(cacheKey, verified);
		}
		for (const name of [...verified.keys()]) if (!currentNames.has(name)) verified.delete(name);
		return verified;
	};
	async function descendantWork(rootId, rootDir, chain, parentFiles, parentInbox, inheritedStop, signal, budget, state) {
		if (chain.length - 1 >= 4 || !parentFiles.children.length) return {
			state: "idle",
			tokens: []
		};
		if (budget.exceeded) return {
			state: "unknown",
			tokens: []
		};
		const parentId = chain.at(-1), parentMtimes = mTimes(parentFiles.messages);
		const effectiveStop = Math.max(inheritedStop, latestStopNotice(parentInbox));
		const verified = getTerminalCache(`${rootId}/${chain.join("/")}`, new Set(parentFiles.children.map((f) => f.name)));
		const tokens = [];
		let live = false, unknown = false;
		for (const entry of parentFiles.children) {
			if (signal.aborted) return {
				state: "unknown",
				tokens: []
			};
			if (state.visited.has(entry.name)) continue;
			const stamp = entryStamp(entry);
			if (stamp !== void 0 && verified.get(entry.name)?.stamp === stamp) {
				state.visited.add(entry.name);
				continue;
			}
			if (state.checks >= 64 || budget.exceeded) {
				unknown = true;
				break;
			}
			state.visited.add(entry.name);
			state.checks++;
			const rec = await text(entry, rootDir, signal, budget).catch(() => void 0);
			if (signal.aborted) return {
				state: "unknown",
				tokens: []
			};
			if (rec === void 0) {
				unknown = true;
				continue;
			}
			if (terminalRecord(entry.name, rec)) {
				if (stamp !== void 0) verified.set(entry.name, {
					stamp,
					body: rec
				});
				continue;
			}
			const nextChain = [...chain, entry.name];
			const obs = await observe(rootId, nextChain, rootDir, signal, budget).catch(() => void 0);
			if (signal.aborted) return {
				state: "unknown",
				tokens: []
			};
			if (!obs) {
				unknown = true;
				continue;
			}
			const direct = evaluateDescendantChild({
				parentId,
				ancestorIds: [rootId, ...chain],
				parentMessages: parentInbox,
				parentMtimes,
				parentMessagesComplete: parentFiles.messagesComplete,
				inheritedStop,
				childId: entry.name,
				record: rec,
				inbox: obs.inbox,
				transcript: obs.files.transcript,
				step: Number.isFinite(obs.step) ? obs.step : void 0,
				wake: obs.wake,
				noTranscript: obs.noTranscript,
				processStartedAt: state.processStartedAt,
				now: state.now
			});
			if (direct === "finished" || direct === "stopped") continue;
			if (direct === "live") {
				live = true;
				tokens.push(obs.token);
				continue;
			}
			if (direct === "unknown") {
				unknown = true;
				continue;
			}
			const nested = await descendantWork(rootId, rootDir, nextChain, obs.files, obs.inbox, effectiveStop, signal, budget, state);
			if (nested.state === "live") {
				live = true;
				tokens.push(obs.token, ...nested.tokens);
			} else if (nested.state === "unknown") unknown = true;
		}
		return {
			state: live ? "live" : unknown ? "unknown" : "idle",
			tokens
		};
	}
	async function plannerFinal(id, stepIndex, signal) {
		if (!command || !isNativeId(id) || !Number.isSafeInteger(stepIndex) || stepIndex < 0) return false;
		try {
			return isTranscriptPlannerFinal(await transcript(id, signal), stepIndex);
		} catch {
			signal.throwIfAborted();
			return false;
		}
	}
	async function baseline(id, cwd, signal, includeUser = false) {
		const r = await inbox(id, cwd, signal).catch(() => void 0);
		if (r) return capturePendingReplyBaseline(r.messages, r.files.transcript, r.receiptsUnavailable, includeUser);
	}
	async function pendingState(id, cwd, signal, base, includeUser = false, since) {
		const r = await inbox(id, cwd, signal).catch(() => void 0);
		if (!r) return { status: "unknown" };
		if (pendingReply(r.messages, r.files.transcript, since, r.receiptsUnavailable, base, includeUser)) return {
			status: "pending",
			transcript: r.files.transcript
		};
		const badMessage = [...r.messages].some(([k, v]) => k !== "read" && !decode(v));
		if (r.receiptsUnavailable || r.files.messagesOverLimit || !r.omittedAllRead || badMessage) return {
			status: "unknown",
			transcript: r.files.transcript
		};
		return {
			status: "clear",
			transcript: r.files.transcript
		};
	}
	async function pending(id, cwd, signal, base, includeUser = false, since) {
		return (await pendingState(id, cwd, signal, base, includeUser, since)).status === "pending";
	}
	let liveRound = 0;
	async function live(id, signal, base, processStartedAt, now, released, since) {
		if (!command || !read || !isNativeId(id)) return "idle";
		const budget = createBudget();
		try {
			const files = await list(id, signal);
			if (!files || (files.swarm.members?.size ?? 0) > ROSTER_LIMIT) return "unknown";
			const raw = await bytes(files.swarm.members, files.root, Infinity, signal);
			if (raw && raw.length > ROSTER_LIMIT) return "unknown";
			if (raw) budget.charge(raw.length);
			const members = raw && decoder.decode(raw), swarmIds = childRosterIds(members), parkedSwarmIds = parkedMembers(members);
			const byName = new Map(files.children.map((f) => [f.name, f]));
			const verified = getTerminalCache(id, new Set(byName.keys()));
			const childPlan = prioritizeProbeChildren([...byName.keys()].filter((n) => {
				const s = entryStamp(byName.get(n));
				return s === void 0 || verified.get(n)?.stamp !== s;
			}), /* @__PURE__ */ new Set(), swarmIds, 64, liveRound++ * 64);
			const children = await texts(childPlan.selected.map((n) => byName.get(n)), files.root, signal, budget, 3);
			for (const [name, body] of children) {
				const entry = byName.get(name), s = entry && entryStamp(entry);
				if (s !== void 0 && terminalRecord(name, body)) verified.set(name, {
					stamp: s,
					body
				});
			}
			const full = hasLiveSwarmRoster(members) || aliveChildren(children).some((c) => !swarmIds.has(c)) || pendingBackgroundTasks(files.transcript, /* @__PURE__ */ new Map(), 0, released).length > 0;
			const canSummarizeParent = !files.messagesOverLimit && !files.omittedMessages.length;
			const obs = full ? await (async () => {
				if (canSummarizeParent) {
					const summary = await readParentInboxReports(id, files, signal, budget);
					const unreadObs = await unread(files, files.root, signal, budget);
					const merged = new Map(summary);
					for (const [k, v] of unreadObs.messages) merged.set(k, v);
					return {
						messages: merged,
						omittedAllRead: unreadObs.omittedAllRead,
						receiptsUnavailable: unreadObs.receiptsUnavailable
					};
				}
				return {
					messages: await texts(files.messages, files.root, signal, budget, 3),
					omittedAllRead: files.messagesComplete,
					receiptsUnavailable: files.receiptsUnavailable
				};
			})().catch((err) => {
				if (budget.exceeded) throw err;
				return {
					messages: /* @__PURE__ */ new Map(),
					omittedAllRead: false,
					receiptsUnavailable: true
				};
			}) : await unread(files, files.root, signal, budget);
			const { messages, receiptsUnavailable } = obs;
			const plan = prioritizeProbeChildren(idleInboxIds({
				messages,
				members,
				children
			}), /* @__PURE__ */ new Set(), swarmIds);
			const inboxes = /* @__PURE__ */ new Map(), steps = /* @__PURE__ */ new Map(), wakes = /* @__PURE__ */ new Map(), noTranscript = /* @__PURE__ */ new Set();
			const childTranscripts = /* @__PURE__ */ new Map(), childMessagesIncomplete = /* @__PURE__ */ new Set();
			const observed = /* @__PURE__ */ new Map();
			await Promise.all(plan.selected.map(async (c) => {
				const r = await observe(id, [c], files.root, signal, budget).catch(() => void 0);
				inboxes.set(c, r?.inbox);
				if (r) {
					observed.set(c, {
						files: r.files,
						inbox: r.inbox
					});
					childTranscripts.set(c, r.files.transcript);
					if (r.files.messagesOverLimit || r.files.receiptsUnavailable || !r.files.messagesComplete) childMessagesIncomplete.add(c);
				}
				if (r && Number.isFinite(r.step)) steps.set(c, r.step);
				if (r?.wake !== void 0) wakes.set(c, r.wake);
				if (r?.noTranscript) noTranscript.add(c);
			}));
			signal.throwIfAborted();
			const msgMtimes = mTimes(files.messages), rootStop = latestStopNotice(messages);
			const childDescendantsLive = /* @__PURE__ */ new Set(), childDescendantsUnknown = /* @__PURE__ */ new Set();
			for (const [c, o] of observed) {
				const isParkedSwarm = parkedSwarmIds.has(c);
				if (swarmIds.has(c) && !isParkedSwarm || !o.files.children.length) continue;
				if (!isParkedSwarm && hasChildOpenWork(id, c, messages, o.inbox, msgMtimes, o.files.transcript, wakes.get(c))) continue;
				const step = steps.get(c), wake = wakes.get(c), noTr = noTranscript.has(c);
				if (isStoppedByNotice(rootStop, o.inbox, step, wake, false, now) || isStoppedByNotice(processStartedAt, o.inbox, step, wake, true, now, noTr)) continue;
				const res = await descendantWork(id, files.root, [c], o.files, o.inbox, rootStop, signal, budget, {
					visited: /* @__PURE__ */ new Set([id, c]),
					checks: 0,
					processStartedAt,
					now
				});
				signal.throwIfAborted();
				if (res.state === "live") {
					childDescendantsLive.add(c);
					break;
				}
				if (res.state === "unknown") childDescendantsUnknown.add(c);
			}
			const work = liveWorkAtIdle({
				parentId: id,
				messages,
				children,
				inboxes,
				members,
				transcript: files.transcript,
				receiptsUnavailable,
				messagesComplete: obs.omittedAllRead && !receiptsUnavailable,
				messagesOverLimit: files.messagesOverLimit,
				childSteps: steps,
				childUnreadWake: wakes,
				childNoTranscript: noTranscript,
				childTranscripts,
				childMessagesIncomplete,
				childDescendantsLive,
				childDescendantsUnknown,
				messageMtimes: msgMtimes,
				processStartedAt,
				now,
				releasedCommands: released,
				pendingReplySince: since
			}, base, since);
			return work === "idle" && (plan.truncated || childPlan.truncated || budget.exceeded) ? "unknown" : work;
		} catch (err) {
			if (budget.exceeded) return "unknown";
			throw err;
		}
	}
	let probeRound = 0;
	async function childWork(id, tracked, signal, processStartedAt, now) {
		const files = await list(id, signal);
		if (!files) return {};
		const budget = createBudget(), roster = files.swarm.members ? await rosterOf(files, signal, budget).catch(() => void 0) : void 0;
		const members = childRosterIds(roster), resting = restingMembers(roster);
		const eligible = new Set([...members].filter((c) => c !== id && !resting.has(c)));
		const unresolvedIds = new Set([...tracked.values()].filter((c) => c.status === "launched" || c.status === "running").flatMap((c) => c.sessions));
		const trackedIds = new Set([...tracked.values()].filter((c) => c.status !== "finished").flatMap((c) => c.sessions));
		const offset = probeRound++ * 64, byName = new Map(files.children.map((f) => [f.name, f]));
		const records = /* @__PURE__ */ new Map(), failedChildren = /* @__PURE__ */ new Set(), inboxes = /* @__PURE__ */ new Map();
		const verified = getTerminalCache(id, new Set(byName.keys()));
		const unchecked = [];
		for (const [name, e] of byName) {
			const s = entryStamp(e), hit = s !== void 0 ? verified.get(name) : void 0;
			if (hit && hit.stamp === s) records.set(name, hit.body);
			else unchecked.push(name);
		}
		const plan = prioritizeProbeChildren(unchecked, trackedIds, eligible, 64, offset, unresolvedIds);
		const unlisted = prioritizeProbeChildren([...eligible].filter((c) => !byName.has(c)), trackedIds, eligible, 64, offset, unresolvedIds);
		const childSteps = /* @__PURE__ */ new Map(), childUnreadWake = /* @__PURE__ */ new Map(), childNoTranscript = /* @__PURE__ */ new Set(), childTranscripts = /* @__PURE__ */ new Map(), tokens = /* @__PURE__ */ new Map();
		const observed = /* @__PURE__ */ new Map();
		const canReadReports = !files.messagesOverLimit && !files.omittedMessages.length;
		const reportFiles = files.messages.filter((f) => f.name !== "read"), obs = /* @__PURE__ */ new Map();
		let reportsTask, truncated = unlisted.truncated;
		const inspect = (c) => {
			if (signal.aborted || obs.has(c)) return;
			if (obs.size >= 64) {
				truncated = true;
				return;
			}
			if (canReadReports && reportFiles.length) reportsTask ??= readParentInboxReports(id, files, signal, budget).catch(() => void 0);
			obs.set(c, (async () => {
				const r = budget.exceeded ? void 0 : await observe(id, [c], files.root, signal, budget).catch(() => void 0);
				if (!r) {
					failedChildren.add(c);
					return;
				}
				inboxes.set(c, r.inbox);
				observed.set(c, {
					files: r.files,
					inbox: r.inbox
				});
				childTranscripts.set(c, r.files.transcript);
				if (Number.isFinite(r.step)) childSteps.set(c, r.step);
				if (r.wake !== void 0) childUnreadWake.set(c, r.wake);
				if (r.noTranscript) childNoTranscript.add(c);
				tokens.set(c, r.token);
			})());
		};
		for (const c of unlisted.selected) inspect(c);
		const lim = plan.selected.length > 3 ? slots(3) : void 0;
		await Promise.all(plan.selected.map(async (c) => {
			const e = byName.get(c);
			const raw = await (lim ? lim(() => text(e, files.root, signal, budget), signal) : text(e, files.root, signal, budget)).catch(() => void 0);
			if (raw === void 0) {
				failedChildren.add(c);
				if (eligible.has(c)) inspect(c);
				return;
			}
			records.set(c, raw);
			if (terminalRecord(c, raw)) {
				const s = entryStamp(e);
				if (s !== void 0) verified.set(c, {
					stamp: s,
					body: raw
				});
				return;
			}
			if (eligible.has(c) || !members.has(c) && aliveChildren(/* @__PURE__ */ new Map([[c, raw]])).length) inspect(c);
		}));
		const reports = reportsTask ? await reportsTask : obs.size > 0 && canReadReports ? /* @__PURE__ */ new Map() : void 0;
		if (obs.size) await Promise.all(obs.values());
		if (signal.aborted) return {};
		const msgMtimes = mTimes(files.messages), rootStop = reports ? latestStopNotice(reports) : -Infinity;
		const childDescendantsLive = /* @__PURE__ */ new Set(), childDescendantsUnknown = /* @__PURE__ */ new Set();
		if (reports) for (const [c, o] of observed) {
			if (members.has(c) || !o.files.children.length || hasChildOpenWork(id, c, reports, o.inbox, msgMtimes, o.files.transcript, childUnreadWake.get(c))) continue;
			const step = childSteps.get(c), wake = childUnreadWake.get(c), noTr = childNoTranscript.has(c);
			if (isStoppedByNotice(rootStop, o.inbox, step, wake, false, now) || isStoppedByNotice(processStartedAt, o.inbox, step, wake, true, now, noTr)) continue;
			const res = await descendantWork(id, files.root, [c], o.files, o.inbox, rootStop, signal, budget, {
				visited: /* @__PURE__ */ new Set([id, c]),
				checks: 0,
				processStartedAt,
				now
			});
			if (signal.aborted) return {};
			if (res.state === "live") {
				childDescendantsLive.add(c);
				if (res.tokens.length) tokens.set(c, [tokens.get(c), ...res.tokens].filter(Boolean).sort().join(","));
			} else if (res.state === "unknown") childDescendantsUnknown.add(c);
		}
		const children = reconcileChildren(id, tracked, reports, records, inboxes, roster, {
			messageMtimes: msgMtimes,
			processStartedAt,
			childSteps,
			childUnreadWake,
			childNoTranscript,
			childTranscripts,
			childDescendantsLive,
			childDescendantsUnknown,
			failedChildren,
			reportsFailed: reportsTask !== void 0 && !reports,
			budgetExceeded: plan.truncated || truncated || budget.exceeded,
			now
		});
		const running = new Set([...children.values()].filter((c) => c.status === "running").flatMap((c) => c.sessions));
		return {
			children,
			token: [...tokens].filter(([c]) => running.has(c)).map(([, v]) => v).sort().join("|")
		};
	}
	async function swarmProgress(id, signal = new AbortController().signal, processStartedAt) {
		if (!command || !isNativeId(id)) return { status: "unknown" };
		const raw = await call(`${id} @`, signal).catch(() => null), parent = raw === null ? void 0 : parseSessionFiles(raw, id);
		if (!parent) return { status: "unknown" };
		if (!parent.swarm.members) return { status: "idle" };
		if (!read || parent.swarm.members.size > ROSTER_LIMIT) return { status: "unknown" };
		const readRoster = async () => {
			const body = await rosterOf(parent, signal).catch(() => void 0);
			if (body === void 0) return;
			const doc = decode(body);
			if (!doc) return;
			if (doc.members !== void 0) {
				const rows = fields(doc.members);
				if (!rows || Object.values(rows).some((v) => !fields(v))) return;
			}
			return body;
		};
		const hasIncompleteLiveMember = (body) => {
			const rows = fields(decode(body)?.members);
			if (!rows) return false;
			return Object.entries(rows).some(([name, entry]) => {
				const m = fields(entry);
				if (!m || name === "coordinator" || m.role === "coordinator") return false;
				if (m.killed === true || /^(?:KILLED|STOPPED)$/.test(String(m.phase ?? "")) || /^(?:KILLED|STOPPED)$/.test(String(m.desired_state ?? ""))) return false;
				return typeof m.conversation_id !== "string" || !isNativeId(m.conversation_id);
			});
		};
		const rosterBefore = await readRoster();
		if (rosterBefore === void 0) return { status: "unknown" };
		let unknown = hasIncompleteLiveMember(rosterBefore);
		const workingBefore = workingSwarmMembers(rosterBefore);
		const liveMembers = liveSwarmMembers(rosterBefore).filter((c) => c !== id).sort();
		if (!liveMembers.length) return unknown ? { status: "unknown" } : { status: "idle" };
		const truncated = liveMembers.length > 32;
		const candidates = liveMembers.slice(0, 32);
		const checkedIds = new Set(candidates);
		const workers = (await Promise.all(candidates.map(async (c) => {
			const row = await call(`${id} @${c}`, signal).catch(() => null);
			if (row === null) {
				unknown = true;
				return;
			}
			const parsed = parseSessionFiles(row, id), tr = parsed ?? parseSessionTranscript(row);
			if (!tr || tr.root !== parent.root) {
				unknown = true;
				return;
			}
			const file = parsed?.children.find((e) => e.name === c);
			if (file) {
				const rec = await text(file, parent.root, signal).catch(() => void 0);
				if (rec !== void 0 && terminalRecord(c, rec, false)) return;
			}
			if (tr.transcriptBytes === void 0) {
				unknown = true;
				return;
			}
			return {
				id: c,
				bytes: tr.transcriptBytes,
				prog: swarmWorkerProgress(tr.transcript, processStartedAt)
			};
		}))).filter((e) => e !== void 0);
		if (signal.aborted) return { status: "unknown" };
		const rosterAfter = await readRoster();
		if (rosterAfter === void 0 || hasIncompleteLiveMember(rosterAfter)) unknown = true;
		const workingAfter = workingSwarmMembers(rosterAfter);
		if (liveSwarmMembers(rosterAfter).filter((c) => c !== id).some((c) => !checkedIds.has(c)) || [...workingAfter].some((c) => !checkedIds.has(c))) unknown = true;
		let parentStopTask, lazyBudget;
		const getParentStop = () => parentStopTask ??= (async () => {
			const pf = await list(id, signal);
			if (!pf || pf.root !== parent.root || !pf.messages.length) return -Infinity;
			lazyBudget ??= createBudget();
			return latestStopNotice(await texts(pf.messages, pf.root, signal, lazyBudget, 3));
		})().catch(() => -Infinity);
		const isStoppedCanceledWorker = async (c, lastStepTime) => {
			if (lastStepTime === void 0) return false;
			const stop = await getParentStop();
			if (!Number.isFinite(stop)) return false;
			const cf = await list(id, signal, c).catch(() => void 0);
			if (!cf || cf.root !== parent.root) return false;
			lazyBudget ??= createBudget();
			const box = cf.messages.length ? await texts(cf.messages, parent.root, signal, lazyBudget, 3).catch(() => void 0) : /* @__PURE__ */ new Map();
			if (!box) return false;
			return isStoppedByNotice(stop, box, lastStepTime, unreadWake(cf, box), false);
		};
		const tokens = /* @__PURE__ */ new Map();
		let holdsDeadline = false;
		for (const { id: c, bytes, prog } of workers) {
			const working = workingBefore.has(c) || workingAfter.has(c);
			if (working && prog.lastStepCanceled && await isStoppedCanceledWorker(c, prog.lastStepTime)) continue;
			if (working || prog.hasRunningCommand || prog.hasUntimedRunningCommand) tokens.set(c, `${bytes}:${prog.lastStepIndex}`);
			if (prog.hasRunningCommand || working && prog.hasOpenToolCall) holdsDeadline = true;
		}
		if (signal.aborted) return { status: "unknown" };
		if (tokens.size || holdsDeadline) return {
			status: "active",
			activity: {
				tokens,
				holdsDeadline
			}
		};
		return unknown || truncated ? { status: "unknown" } : { status: "idle" };
	}
	async function readChildSteps(id, calls, signal) {
		const steps = /* @__PURE__ */ new Map();
		if (!command) return steps;
		const parent = await list(id, signal);
		if (!parent) throw unavailable();
		if (!parent.children.length) return steps;
		const parentMtimes = mTimes(parent.messages);
		const batch = new AbortController(), sig = AbortSignal.any([signal, batch.signal]);
		let box, rosterTask;
		try {
			const results = await Promise.all(parent.children.map(async (file) => {
				const c = file.name, l = await list(id, sig, c);
				if (l?.root !== parent.root) throw unavailable("child ");
				if (!l.transcript) return;
				const launchMsgs = await texts(l.messages, l.root, sig), launch = childLaunches(id, launchMsgs).find((r) => calls.has(r.id));
				if (!launch) return;
				let done = false, rosterText;
				try {
					rosterText = await (rosterTask ??= rosterOf(parent, sig));
					if (childRosterIds(rosterText).has(c)) done = deadMembers(rosterText).has(c) || terminalRecord(c, await text(file, parent.root, sig), false);
					else {
						const reports = await (box ??= !parent.messagesOverLimit && !parent.omittedMessages.length ? readParentInboxReports(id, parent, sig) : texts(parent.messages, parent.root, sig));
						done = childTranscriptFinalized(id, c, await text(file, parent.root, sig), reports, launchMsgs, parentMtimes, l.transcript, unreadWake(l, launchMsgs));
					}
				} catch {
					sig.throwIfAborted();
				}
				const wantedFull = cutEditStepIndices(l.transcript);
				const fullSteps = wantedFull.size ? await readFullTranscriptSteps(parent.root, c, wantedFull, sig) : void 0;
				const rows = transcriptSteps(l.transcript, c, launch.prompt, done, (l.transcriptBytes ?? 0) > TRANSCRIPT_TAIL_LIMIT, fullSteps);
				if (!rows.length) return;
				const model = rosterModels(rosterText).get(c) ?? latestPlannerModel(l.transcript);
				return {
					id: launch.id,
					rows: [{
						kind: "notice",
						severity: "info",
						title: copy.activity.childSteps,
						...model && { description: model }
					}, ...rows]
				};
			}));
			for (const res of results) if (res) steps.set(res.id, [...steps.get(res.id) ?? [], ...res.rows]);
			return steps;
		} catch (err) {
			batch.abort();
			throw err;
		}
	}
	async function readSwarmSteps(id, signal = new AbortController().signal) {
		signal.throwIfAborted();
		if (!command || !read || !isNativeId(id)) return [];
		const parent = await list(id, signal);
		if (!parent) throw unavailable();
		if (!parent.swarm.members) return [];
		const [roster, board] = await Promise.all([rosterOf(parent, signal), bytes(parent.swarm.board, parent.root, BOARD_LIMIT, signal)]);
		if (!roster) return [];
		const members = JSON.parse(roster)?.members;
		if (!members || typeof members !== "object") return [];
		const briefs = /* @__PURE__ */ new Map();
		if (board) {
			const clipped = board.length > ROSTER_LIMIT, tail = decoder.decode(board.subarray(Math.max(0, board.length - ROSTER_LIMIT)));
			const start = clipped ? tail.indexOf("\n") : -1;
			for (const line of (clipped && start < 0 ? "" : tail.slice(start + 1)).split("\n")) {
				const row = decode(line), m = row?.kind === "brief" && typeof row.text === "string" ? /^@([a-z0-9][a-z0-9_-]{0,23})\b\s*(.*)$/is.exec(row.text.trim()) : null;
				if (m?.[1] && !briefs.has(m[1])) briefs.set(m[1], m[2].trim());
			}
		}
		const support = /^(?:narrator|monitor)(?:-\d+)?$/i, ended = deadMembers(roster);
		const workers = [];
		for (const [name, raw] of Object.entries(members)) {
			const entry = fields(raw), role = typeof entry?.role === "string" ? entry.role : "", c = entry?.conversation_id;
			if (typeof c !== "string" || !isNativeId(c) || name === "coordinator" || role === "coordinator" || support.test(name) || support.test(role)) continue;
			workers.push({
				name,
				c,
				entry
			});
			if (workers.length >= 32) break;
		}
		if (!workers.length) return [];
		const batch = new AbortController(), sig = AbortSignal.any([signal, batch.signal]);
		try {
			return (await Promise.all(workers.map(async ({ name, c, entry }) => {
				const rawText = await call(`${id} ~${c}\n`, sig), l = rawText === null ? void 0 : parseSessionTranscript(rawText);
				if (l?.root !== parent.root) throw unavailable("swarm ");
				const wantedFull = cutEditStepIndices(l.transcript);
				const fullSteps = wantedFull.size ? await readFullTranscriptSteps(parent.root, c, wantedFull, sig) : void 0;
				const brief = briefs.get(name) ?? "", rows = transcriptSteps(l.transcript, c, brief, ended.has(c), (l.transcriptBytes ?? 0) > TRANSCRIPT_TAIL_LIMIT, fullSteps);
				if (!rows.length) return [];
				const model = rosterModel(entry) ?? latestPlannerModel(l.transcript);
				return [{
					kind: "notice",
					severity: "info",
					title: model ? `${name} (${model})` : name,
					...brief && { description: cut(brief, 400) }
				}, ...rows];
			}))).flat();
		} catch (err) {
			batch.abort();
			throw err;
		}
	}
	return {
		list,
		transcript,
		baseline,
		pending,
		pendingState,
		plannerFinal,
		live,
		childWork,
		swarmProgress,
		readChildSteps,
		readSwarmSteps
	};
}
var SessionFilesReader = function SessionFilesReader(command, read) {
	return Object.setPrototypeOf(createReader(command, read), Object.getPrototypeOf(this));
};
// src/turn.ts
var second = 1e3;
var minute = 6e4;
var hour = 60 * minute;
var encoder = new TextEncoder();
var PROMPT_SILENCE_MS = 15 * minute;
var SILENCE_OUTCOME_TIMEOUT_MS = 5e3;
var HOLD_PROBE_TIMEOUT_MS = 1e4;
var UNSETTLED_REPLY_VERIFY_MS = 10 * second;
45 * minute;
var HOOK_CONTINUE_BASELINE_MAX_RETRIES = 3;
var CLOCK_SLICE_MS = minute;
var HOLD_SILENCE_MS = 30 * minute;
var SCHEDULE_HOLD_MAX_MS = 4 * hour;
var OPEN_REPLY_MS = 2 * minute;
var HOLD_QUIET_MS = 3e3;
var UNREQUESTED_CANCEL_EXIT_GRACE_MS = 3e3;
var CANCEL_WAIT_MS = 15e3;
var PARK_IDLE_MS = 30 * minute;
var PARK_REQUEST_MS = 3e4;
var PIN_MAX_MS = 4 * hour;
var runUsesProcess = (run, proc) => run.member === proc.member && (proc.lane === void 0 || (run.execKey ?? run.key) === proc.lane);
var reservationUsesProcess = (res, proc) => res.member === proc.member && (proc.lane === void 0 || res.key === proc.lane);
function isProcessInUse(proc, runs, reservations, ignoreRun) {
	if (proc.active > 0) return true;
	for (const r of runs) if (r !== ignoreRun && runUsesProcess(r, proc)) return true;
	for (const res of reservations) if (reservationUsesProcess(res, proc)) return true;
	return false;
}
var initialResumeState = (resume) => ({
	attempt: resume ? "resume" : "fresh",
	process: "original"
});
function resumeStep(state, method, error, disconnect) {
	if (verificationChallenge(error)) return { step: "fail" };
	const unauth = error instanceof AcpError && error.code === -32e3;
	if (unauth && state.attempt !== "reauthed") return {
		step: "reauthenticate_then_retry",
		next: {
			...state,
			attempt: "reauthed"
		}
	};
	if (method === "session/new" || unauth || isDiskFullError(error) || isMcpInitFailure(error)) return { step: "fail" };
	const attempt = state.attempt === "reauthed" ? "reauthed" : "fresh";
	if (error instanceof SetupTimeoutError || isResumeConnectionLoss(error, disconnect)) return state.process === "replaced" ? { step: "fail" } : {
		step: "fresh_on_new_process",
		next: {
			process: "replaced",
			attempt
		}
	};
	return {
		step: "fresh_on_this_process",
		next: {
			process: state.process,
			attempt
		}
	};
}
function settingOutcome(category, explicit, offered, error, empty = false) {
	if (error !== void 0) return category === "thought_level" && error instanceof AcpError && error.code === -32602 ? "skip" : "fail";
	if (category === "model" && empty) return "empty_catalog";
	if (offered) return "apply";
	if (category === "model" && explicit) return "set";
	return explicit && category !== "thought_level" ? "fail" : "skip";
}
function systemPromptPlacement(caps, text, eagerMcpServers = []) {
	const append = caps._meta?.antigravity?.systemPrompt?.append === true;
	const agy = {
		...append && { systemPrompt: { append: text } },
		...eagerMcpServers.length && { eagerMcpServers: [...eagerMcpServers] }
	};
	const params = Object.keys(agy).length ? { _meta: { antigravity: agy } } : {};
	return append ? { params } : {
		params,
		prompt: text
	};
}
var sessionCloseStep = (connected, retiring, supported, busy) => !connected || retiring ? "skip" : supported && !busy ? "close" : "retire";
var isSilentCompaction = (before, after) => before !== void 0 && after !== void 0 && Number.isFinite(before) && before >= 2e4 && after > 0 && after < before / 2;
async function instructionDigest(text) {
	return base64(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
var sendInstructions = (slash, compacted, prior, current) => !slash && (compacted || prior !== current);
var isRoomError = (error) => error === "Too many processes are running" || error === "Too many MCP servers are running";
var emptyCarryover = (now) => ({
	tools: /* @__PURE__ */ new Map(),
	children: /* @__PURE__ */ new Map(),
	replyOpen: false,
	last: now
});
var cloneCarryover = (c) => ({
	...c,
	tools: new Map(c.tools),
	children: new Map(c.children)
});
var TEXT_UPDATES = /* @__PURE__ */ new Set([
	"agent_message",
	"agent_message_chunk",
	"agent_thought",
	"agent_thought_chunk"
]);
var OPEN_UPDATES = /* @__PURE__ */ new Set([
	"tool_call",
	"tool_call_update",
	"plan",
	"plan_update",
	"plan_removed",
	"compaction_update",
	"compaction_summary_chunk"
]);
var OUT_UPDATES = /* @__PURE__ */ new Set([
	"agent_message",
	"agent_message_chunk",
	"agent_thought",
	"agent_thought_chunk",
	"tool_call",
	"tool_call_update",
	"tool_call_content_chunk",
	"terminal_output_chunk",
	"terminal_update",
	"plan",
	"plan_update",
	"plan_removed",
	"compaction_update",
	"compaction_summary_chunk"
]);
var isTextUpdate = (k) => typeof k === "string" && TEXT_UPDATES.has(k);
var isOpenUpdate = (k) => typeof k === "string" && OPEN_UPDATES.has(k);
var isOutUpdate = (k) => typeof k === "string" && OUT_UPDATES.has(k);
var isCmdUpdate = (k) => k === "tool_call_update" || k === "tool_call_content_chunk" || typeof k === "string" && k.startsWith("terminal_");
var DISCOVER_RE = /^(?:run |running )?(?:send_message|manage_subagents|post_message)\??$/i;
var EXACT_TASK_ID_RE = /^[A-Za-z0-9-]+\/task-\d+$/;
var LAUNCH_TASK_ID_RE = /^Tool is running as a background task with task id: ([A-Za-z0-9-]+\/task-\d+)(?:\r?\n|$)/u;
var TASK_ID_FIELDS = [
	"taskId",
	"task_id",
	"backgroundTaskId",
	"background_task_id"
];
var plainObj = (v) => v && typeof v === "object" && !Array.isArray(v) ? v : void 0;
function addLaunchTaskIds(text, out) {
	if (typeof text !== "string") return;
	const id = LAUNCH_TASK_ID_RE.exec(text)?.[1];
	if (id) out.add(id);
}
function extractFrameTaskIds(frame) {
	const found = /* @__PURE__ */ new Set();
	const addStructured = (obj) => {
		if (!obj) return;
		for (const k of TASK_ID_FIELDS) {
			const raw = obj[k], v = typeof raw === "string" ? raw.trim() : "";
			if (EXACT_TASK_ID_RE.test(v)) found.add(v);
		}
	};
	addStructured(plainObj(frame._meta?.antigravity));
	if (typeof frame.rawOutput === "string") addLaunchTaskIds(frame.rawOutput, found);
	else {
		const rawOut = plainObj(frame.rawOutput);
		if (rawOut) {
			addStructured(rawOut);
			addLaunchTaskIds(rawOut.output, found);
			addLaunchTaskIds(rawOut.text, found);
			addLaunchTaskIds(rawOut.message, found);
		}
	}
	const scanContent = (entry) => {
		if (typeof entry === "string") {
			addLaunchTaskIds(entry, found);
			return;
		}
		const rec = plainObj(entry);
		if (!rec) return;
		addLaunchTaskIds(rec.text, found);
		const inner = plainObj(rec.content);
		if (inner) addLaunchTaskIds(inner.text, found);
	};
	if (Array.isArray(frame.content)) for (const item of frame.content) scanContent(item);
	else scanContent(frame.content);
	return [...found];
}
function mergeTaskId(existing, foundIds) {
	if (existing.taskIdConflict) return {
		taskId: void 0,
		taskIdConflict: true
	};
	const merged = new Set(existing.taskId ? [existing.taskId] : []);
	for (const id of foundIds) merged.add(id);
	if (merged.size > 1) return {
		taskId: void 0,
		taskIdConflict: true
	};
	if (merged.size === 1) return {
		taskId: [...merged][0],
		taskIdConflict: void 0
	};
	return {
		taskId: void 0,
		taskIdConflict: void 0
	};
}
var finished = (t) => t?.status === "completed" || t?.status === "cancelled" || t?.status === "failed";
var running = (t) => t.status === "running" || t.status === "in_progress";
var plainTool = (t) => !t.mcp && !t.proxied && (!t.kind || t.kind === "other");
var nativeTool = (t, name) => isNativeTool(name, t.name, t.title, t.kind, t.mcp);
var isSchedule = (t) => nativeTool(t, "schedule") && !t.daemon;
var isWorkflow = (t) => nativeTool(t, "run_workflow");
var isCommand = (t) => t.kind === "execute" && !t.proxied && !t.mcp;
var isDetachableCommand = (t) => !!t && isCommand(t) && running(t) && !t.daemon;
var longRunning = (t) => running(t) && (isSchedule(t) || isWorkflow(t));
var blockingChildren = (children) => {
	for (const c of children.values()) if (c.status === "running" || c.status === "launched") return true;
	return false;
};
var isDetachedCommand = (t) => t.detached !== void 0 && isCommand(t) && !t.daemon;
var isReleasedDetachedCommand = (t, now) => isDetachedCommand(t) && (t.detached === "released" || now !== void 0 && running(t) && t.progressAt !== void 0 && now - t.progressAt >= 18e5);
function hasReleasedRunningCommand(state, now) {
	for (const t of state.tools.values()) if (running(t) && isReleasedDetachedCommand(t, now)) return true;
	return false;
}
var isAwaitedCommand = (t, now) => running(t) && isCommand(t) && !t.daemon && !isReleasedDetachedCommand(t, now);
var parkedTool = (t, now) => !t.daemon && !finished(t) && t.status !== "pending" && t.status !== "requiresAction" && t.status !== void 0 && !isReleasedDetachedCommand(t, now);
function hasParkedWork(state, now) {
	if (blockingChildren(state.children)) return true;
	for (const t of state.tools.values()) if (parkedTool(t, now)) return true;
	return false;
}
function releasedCommands(carry, now) {
	if (!carry?.tools.size) return;
	let toolIds, taskIds, taskOwners, activeToolIds;
	const activeTaskIds = /* @__PURE__ */ new Set();
	for (const [id, t] of carry.tools) if (isReleasedDetachedCommand(t, now)) (toolIds ??= /* @__PURE__ */ new Set()).add(id);
	else if (!finished(t)) {
		(activeToolIds ??= /* @__PURE__ */ new Set()).add(id);
		if (!t.taskIdConflict && t.taskId) activeTaskIds.add(t.taskId);
	}
	if (!toolIds) return;
	for (const id of toolIds) {
		const t = carry.tools.get(id);
		if (!t.taskIdConflict && t.taskId && !activeTaskIds.has(t.taskId)) {
			(taskIds ??= /* @__PURE__ */ new Set()).add(t.taskId);
			(taskOwners ??= /* @__PURE__ */ new Map()).set(t.taskId, id);
		}
	}
	return {
		toolIds,
		...taskIds && { taskIds },
		...taskOwners && { taskOwners },
		...activeToolIds && { activeToolIds }
	};
}
function releaseSilentDetached(carry, now) {
	for (const [id, t] of carry.tools) if (t.detached === "awaited" && isReleasedDetachedCommand(t, now)) carry.tools.set(id, {
		...t,
		detached: "released"
	});
}
function shiftToolProgress(carry, delta) {
	if (!(delta > 0)) return;
	for (const [id, t] of carry.tools) if (t.progressAt !== void 0) carry.tools.set(id, {
		...t,
		progressAt: t.progressAt + delta
	});
}
var pendingQuestion = (s) => !!s.asking && s.tools.get(s.asking.id)?.status === "pending";
var toolFrame = (f) => (f.sessionUpdate === "tool_call" || f.sessionUpdate === "tool_call_update") && typeof f.toolCallId === "string";
var sleepTime = (now, expected) => now - expected > 1e4 ? now - expected : 0;
function scheduleSleepAware(fn, ms, clock = Date.now) {
	let cancelled = false, timer;
	let deadline = clock() + Math.max(0, ms);
	const armNext = (now) => {
		if (cancelled) return;
		const delay = Math.min(CLOCK_SLICE_MS, Math.max(0, deadline - now));
		const expected = now + delay;
		timer = setTimeout(() => {
			timer = void 0;
			if (cancelled) return;
			const fired = clock();
			deadline += sleepTime(fired, expected);
			if (fired >= deadline) {
				cancelled = true;
				fn();
			} else armNext(fired);
		}, delay);
	};
	armNext(clock());
	return () => {
		cancelled = true;
		clearTimeout(timer);
		timer = void 0;
	};
}
var parkDeadline = (p) => Math.max(p.at, p.carryover.last) + PARK_IDLE_MS;
function recordFrame(state, frame, now, seq) {
	const kind = frame.sessionUpdate, isTool = toolFrame(frame);
	const prevTool = isTool ? state.tools.get(frame.toolCallId) : void 0;
	const cmdProgress = !state.replyOpen && kind === "tool_call_update" && isDetachableCommand(prevTool) && frame.rawInput?.IsDaemon !== true && (frame.status === void 0 || frame.status === "running" || frame.status === "in_progress");
	if (isOutUpdate(kind) || kind === "usage_update") state.last = now;
	if (kind === "usage_update") state.replyOpen = false;
	else if (!cmdProgress && (isOpenUpdate(kind) || (kind === "agent_message_chunk" || kind === "agent_thought_chunk") && typeof frame.content?.text === "string" && !!frame.content.text.trim())) state.replyOpen = true;
	if (!isTool) {
		if (kind === "tool_call_content_chunk" && typeof frame.toolCallId === "string") {
			const existing = state.tools.get(frame.toolCallId);
			if (existing) state.tools.set(frame.toolCallId, {
				...existing,
				progressAt: now
			});
		}
		if (state.asking && kind === "agent_message_chunk" && frame.content?.type === "text" && typeof frame.content.text === "string") state.asking = {
			...state.asking,
			text: state.asking.text + frame.content.text
		};
		return;
	}
	const id = frame.toolCallId, freshCall = kind === "tool_call" && finished(prevTool);
	const tool = freshCall ? {
		seq,
		status: "pending",
		progressAt: now
	} : {
		seq,
		...prevTool,
		progressAt: now
	};
	for (const k of [
		"name",
		"title",
		"kind",
		"status"
	]) if (typeof frame[k] === "string") tool[k] = frame[k];
	const swarm = frame._meta?.antigravity?.swarm, action = swarm?.action ?? frame.rawInput?.action;
	if (swarm?.tool === "swarm") tool.name = "swarm";
	if (typeof action === "string") tool.swarmAdd = action.trim().toLowerCase() === "add";
	if (typeof frame.rawInput?.IsDaemon === "boolean") tool.daemon = frame.rawInput.IsDaemon;
	if (frame.rawInput?.questions !== void 0) tool.questions = frame.rawInput.questions;
	if (frame._meta?.is_mcp_tool_call === true) tool.mcp = true;
	if (isProxiedMcpTool(tool.name, tool.title) || typeof frame.rawInput?.ServerName === "string" && frame.rawInput.ServerName.trim() && typeof frame.rawInput?.ToolName === "string" && frame.rawInput.ToolName.trim()) tool.proxied = true;
	const mergedTask = mergeTaskId(tool, extractFrameTaskIds(frame));
	if (mergedTask.taskIdConflict) {
		delete tool.taskId;
		tool.taskIdConflict = true;
	} else if (mergedTask.taskId) tool.taskId = mergedTask.taskId;
	const childId = frame.rawOutput?.conversation_id;
	if (typeof childId === "string" && isNativeId(childId.trim())) tool.childSession = childId.trim();
	state.tools.set(id, tool);
	if (freshCall) {
		if (state.asking?.id === id) state.asking = void 0;
		if (state.children.get(id)?.status === "finished") state.children.delete(id);
	}
	const externalMcp = !!(tool.mcp || tool.proxied);
	if (externalMcp) {
		state.children.delete(id);
		if (state.asking?.id === id) state.asking = void 0;
	}
	if (plainTool(tool) && (isSubagentTool(tool.name, tool.title) || tool.swarmAdd && isSwarmTool(tool.name, tool.title))) {
		const cur = state.children.get(id), sessions = new Set(cur?.sessions);
		if (tool.childSession) sessions.add(tool.childSession);
		state.children.set(id, {
			sessions: [...sessions],
			status: tool.status === "failed" || tool.status === "cancelled" ? "finished" : cur?.status ?? "launched"
		});
	}
	if (frame.status === "pending" && isQuestionTool(tool.name, tool.title, externalMcp)) state.asking = {
		id,
		text: ""
	};
}
function question(state) {
	if (!pendingQuestion(state)) return;
	const asking = state.asking, raw = state.tools.get(asking.id)?.questions, groups = [];
	if (Array.isArray(raw)) for (const row of raw) {
		const prompt = typeof row?.question === "string" && row.question.trim();
		if (!prompt) continue;
		const opts = Array.isArray(row.options) ? row.options.filter((v) => typeof v === "string" && !!v.trim()) : [];
		groups.push([prompt, ...opts.map((o, i) => `- [${i + 1}] ${o.trim()}`)]);
	}
	const text = asking.text.trim();
	if (text && groups.flat().every((line) => text.split("\n").some((v) => v.trim() === line))) return text;
	return groups.map((g) => g.join("\n")).join("\n\n") || void 0;
}
function createWarm(io) {
	let phase = "busy", parking, timer, timerAt, accepted;
	const isParked = () => phase === "parked_quiet" || phase === "parked_waking";
	const clearTimer = () => {
		clearTimeout(timer);
		timer = void 0;
		timerAt = void 0;
	};
	function arm(now) {
		if (!parking || !isParked()) {
			clearTimer();
			return;
		}
		const delay = parking.pin?.probe !== void 0 ? CLOCK_SLICE_MS : Math.min(CLOCK_SLICE_MS, Math.max(0, Math.max(parkDeadline(parking), parking.pin?.recheck ?? 0) - now));
		const target = now + delay;
		if (timerAt !== void 0 && timerAt >= now && timerAt <= target) return;
		clearTimeout(timer);
		timerAt = target;
		timer = setTimeout(() => {
			timer = void 0;
			timerAt = void 0;
			tick(Date.now(), target);
		}, delay);
	}
	function tick(now, expected) {
		const p = parking;
		if (!isParked() || !p) return;
		const late = sleepTime(now, expected);
		p.at += late;
		shiftToolProgress(p.carryover, late);
		p.carryover.last += late;
		if (p.pin) {
			p.pin.recheck += late;
			if (p.pin.since !== void 0) p.pin.since += late;
		}
		releaseSilentDetached(p.carryover, now);
		if (now < Math.max(parkDeadline(p), p.pin?.recheck ?? 0) || p.pin?.probe !== void 0) return arm(now);
		p.pin = {
			recheck: now,
			...p.pin,
			probe: now
		};
		let live = pendingQuestion(p.carryover);
		if (!live) {
			for (const t of p.carryover.tools.values()) if (longRunning(t) || isCommand(t) && parkedTool(t, now)) {
				live = true;
				break;
			}
		}
		if (live) onLiveWork(now, now, "live");
		else {
			arm(now);
			io.probeLiveWork(now);
		}
	}
	function isCurrentWake(period, allowAccepted = false) {
		return !!period && (phase === "parked_waking" ? parking?.period === period : allowAccepted && (phase === "acquiring" || phase === "busy") && accepted === period);
	}
	function requestClose(reason) {
		if (phase === "closing" || phase === "closed") return;
		clearTimer();
		phase = "closing";
		const l = copy.activity.warmClosed, wakes = parking?.wakes ?? 0;
		const n = reason === "wake_limit" ? {
			title: l.wakeLimitTitle,
			description: l.wakeLimitDescription(8),
			notifyThread: true
		} : reason === "buffer_limit" ? {
			title: l.bufferLimitTitle,
			description: l.bufferLimitDescription,
			notifyThread: false
		} : reason === "dropped" ? {
			title: l.droppedWakeTitle,
			description: l.droppedWakeDescription,
			notifyThread: false
		} : void 0;
		if (n) io.recordNotice({
			reason,
			wakes,
			...n
		});
		io.closeSession(reason);
	}
	function onLiveWork(probe, now, work) {
		const p = parking;
		if (!isParked() || !p || p.pin?.probe !== probe) return;
		const deadline = parkDeadline(p), since = p.pin.since ?? now, expired = now - since >= PIN_MAX_MS;
		const releasedCmd = work === "idle" && hasReleasedRunningCommand(p.carryover, now);
		if ((work === "idle" && !releasedCmd || expired) && now >= deadline) return requestClose("idle");
		p.pin = work === "idle" && !releasedCmd ? void 0 : {
			since,
			recheck: expired ? deadline : now + PARK_IDLE_MS,
			reason: releasedCmd ? "released_command" : "live"
		};
		arm(now);
	}
	function onHeldRequest(now) {
		const p = parking;
		if (!p?.supportsWake || !isParked()) return;
		const first = phase === "parked_quiet";
		if (first && p.wakes >= 8) return requestClose("wake_limit");
		p.carryover.last = Math.max(p.carryover.last, now);
		phase = "parked_waking";
		if (first) p.wakes++;
		arm(now);
		if (first) io.requestWake(p.period);
	}
	function onHeldCancelled(now, nextPeriod, hasOtherHeld) {
		const p = parking;
		if (phase !== "parked_waking" || !p || hasOtherHeld || p.wakeFromFrame) return;
		phase = "parked_quiet";
		p.wakes = Math.max(0, p.wakes - 1);
		p.period = nextPeriod;
		arm(now);
	}
	return {
		get phase() {
			return phase;
		},
		set phase(v) {
			phase = v;
		},
		get parking() {
			return parking;
		},
		set parking(v) {
			parking = v;
		},
		get parked() {
			return isParked();
		},
		isCurrentWake,
		onLiveWork,
		onHeldRequest,
		onHeldCancelled,
		requestClose,
		park(now, period, carryover, wakes, supportsWake = true) {
			if (phase !== "busy" && phase !== "acquiring") return;
			parking = {
				period,
				at: now,
				carryover: cloneCarryover(carryover),
				wakes,
				supportsWake,
				frames: [],
				toolFrameIdx: /* @__PURE__ */ new Map(),
				bytes: 0
			};
			phase = "parked_quiet";
			accepted = void 0;
			arm(now);
		},
		onFrame(now, frame) {
			const p = parking;
			if (!p || !isParked() && phase !== "acquiring") return;
			const isTool = toolFrame(frame);
			const evidence = (frame.sessionUpdate === "agent_message_chunk" || frame.sessionUpdate === "agent_message") && typeof frame.content?.text === "string" && !!frame.content.text.trim() || isTool && (frame.status === "completed" || frame.status === "failed");
			const waking = evidence && phase === "parked_quiet" && p.supportsWake;
			if (waking && p.wakes >= 8) return requestClose("wake_limit");
			recordFrame(p.carryover, frame, now, 0);
			p.carryover.last = now;
			if (p.pin && isParked()) p.pin = {
				recheck: p.pin.recheck,
				...p.pin.reason && { reason: p.pin.reason }
			};
			const idx = frame.sessionUpdate === "tool_call_update" && isTool ? p.toolFrameIdx?.get(frame.toolCallId) ?? -1 : -1;
			const old = idx >= 0 ? p.frames[idx] : void 0, data = old ? {
				...old.frame,
				...frame,
				sessionUpdate: old.frame.sessionUpdate
			} : frame;
			const bytes = encoder.encode(JSON.stringify(data)).byteLength, size = p.bytes + bytes - (old?.bytes ?? 0);
			if (size > 4194304) {
				if (isParked()) {
					if (waking) p.wakes++;
					requestClose("buffer_limit");
				}
				return;
			}
			p.bytes = size;
			if (old) p.frames[idx] = {
				frame: data,
				bytes
			};
			else {
				const pos = p.frames.push({
					frame: data,
					bytes
				}) - 1;
				if (isTool) {
					const map = p.toolFrameIdx ??= /* @__PURE__ */ new Map();
					if (frame.sessionUpdate === "tool_call" || !map.has(frame.toolCallId)) map.set(frame.toolCallId, pos);
				}
			}
			if (evidence && isParked() && p.supportsWake) p.wakeFromFrame = true;
			if (waking) onHeldRequest(now);
			else arm(now);
		},
		onWakeDropped(period) {
			if (phase === "parked_waking" && isCurrentWake(period)) requestClose("dropped");
		},
		beginAcquire(period) {
			if (!isParked() || period !== void 0 && !isCurrentWake(period)) return false;
			clearTimer();
			phase = "acquiring";
			accepted = period;
			return true;
		},
		activate() {
			if (phase !== "acquiring") return;
			const d = parking;
			parking = void 0;
			phase = "busy";
			return d;
		},
		markClosed() {
			clearTimer();
			phase = "closed";
			parking = void 0;
		}
	};
}
var WarmController = function WarmController(io) {
	return Object.setPrototypeOf(createWarm(io), Object.getPrototypeOf(this));
};
function hasCarryoverRetiringWork(carry, opts, at = Date.now()) {
	return !!opts.liveWirePrompt || !!opts.hasOutlivingSteer || !!opts.openHooks || !!opts.frames || hasParkedWork(carry, at) || hasReleasedRunningCommand(carry, at) || pendingQuestion(carry);
}
function hasRetiringWork(s, at = Date.now()) {
	const p = s.ctrl.parking;
	if (!p) return false;
	const liveWirePrompt = s.hasLiveWirePrompt ? s.hasLiveWirePrompt(at, p.carryover) : !!s.openWirePrompts;
	return hasCarryoverRetiringWork(p.carryover, {
		liveWirePrompt,
		hasOutlivingSteer: s.hasOutlivingSteer,
		openHooks: s.openHooks,
		frames: p.frames.length
	}, at);
}
function canReuseWarm(slot, req, at = Date.now()) {
	const { ctrl } = slot, retiringWake = slot.processPhase === "retiring" && req.wakePeriod !== void 0;
	const retiringLive = slot.processPhase === "retiring" && req.wakePeriod === void 0 && !req.requireQuiet && hasRetiringWork(slot, at);
	if (!ctrl.parked || !slot.sameProcess || !slot.processConnected || slot.serverClosed || slot.processPhase !== "ready" && !retiringWake && !retiringLive) return false;
	if (slot.cwd !== req.cwd || slot.identity !== req.identity || slot.sessionId !== req.savedSessionId && !(retiringWake && req.savedSessionId === void 0)) return false;
	if (req.conversation && (!slot.conversation || Object.entries(req.conversation).some(([k, v]) => slot.conversation?.[k] !== v))) return false;
	if (req.wakePeriod !== void 0 && !ctrl.isCurrentWake(req.wakePeriod)) return false;
	return !req.requireQuiet || ctrl.phase === "parked_quiet" && !hasRetiringWork(slot, at);
}
function baseQuietSlot(s, at) {
	const p = s.ctrl.parking;
	const wireOpen = s.hasLiveWirePrompt ? s.hasLiveWirePrompt(at) : !!s.openWirePrompts;
	return !!p && s.ctrl.phase === "parked_quiet" && !s.hasOutlivingSteer && !wireOpen && !s.openHooks && !p.frames.length && !hasParkedWork(p.carryover, at) && !pendingQuestion(p.carryover) && ![...p.carryover.tools.values()].some(longRunning);
}
function isQuietSlot(s, at = Date.now()) {
	const p = s.ctrl.parking;
	return baseQuietSlot(s, at) && !p.pin && !hasReleasedRunningCommand(p.carryover, at);
}
function isReleasedCommandSlot(s, at) {
	const p = s.ctrl.parking;
	return baseQuietSlot(s, at) && hasReleasedRunningCommand(p.carryover, at) && (!p.pin || p.pin.probe === void 0 && p.pin.reason === "released_command");
}
function selectRoom(slots, frees = () => true, at = Date.now()) {
	const last = (s) => Math.max(s.ctrl.parking.at, s.ctrl.parking.carryover.last);
	const pickOldest = (candidates) => candidates.reduce((old, s) => !old || last(s) < last(old) ? s : old, void 0);
	const eligible = slots.filter(frees);
	return pickOldest(eligible.filter((s) => isQuietSlot(s, at))) ?? pickOldest(eligible.filter((s) => isReleasedCommandSlot(s, at)));
}
function createTurnMachine(options, io) {
	let phase = "prompting", promptSeq = 0, wakes = options.wakes ?? 0;
	let firstBaseline, holdBaseline, promptLog;
	let state = options.carryover ? cloneCarryover(options.carryover) : emptyCarryover(options.now);
	let heard = options.now, agentHeard = options.now, toolProgress = options.now;
	let quietUntil, verifyAt, resumeAt, cancelUntil = 0, timerAt;
	let childPoll;
	let readingChildren;
	let childProbe = 0, replyProbe = 0, silenceProbe = 0, verifyProbe = 0, verifyRetries = 0, holdProbe = 0, hookContinueProbe = 0, hookContinueRetries = 0;
	let readingReply, wire = false, steerCount = 0, openTools = 0;
	let advanced = 1, toolEpoch = 1, swarms, swarmSeed = 0, nextSwarmSeed = 0, stopsSwarmWork = false;
	let answered = false, sentTool = false, human = false, steered = false, followUp = false, blankRetried = false, enteredHold = false, compactLog = false, hookTerminated = false;
	let unsettledReplySeen = false, awaitingContinuationOutput = false;
	let wireInputs = { kind: "idle" };
	let hookContinueBaseline = "idle";
	let preStopMax, preStopInode, hookContinuedAt, continuationsSinceBaseline = 0;
	let continued, drain, scheduleStarted;
	const totalUserInputs = (log) => log === void 0 ? void 0 : log.max < 0 ? 0 : log.userInputs === void 0 ? void 0 : log.userInputs + (log.type === 14 ? 1 : 0);
	const exactPersistedInputsBetween = (prior, next) => {
		if (prior.inode && next.inode && prior.inode !== next.inode || next.max < prior.max) return;
		if (next.max === prior.max) return 0;
		const a = totalUserInputs(prior), b = totalUserInputs(next);
		return a !== void 0 && b !== void 0 && b >= a ? b - a : void 0;
	};
	const reconcileWireInputs = (cur, nextLog, nextAnchor = nextLog) => {
		if (cur.kind === "idle" || nextLog === void 0 || cur.kind === "uncertain") return cur;
		if (cur.kind === "unanchored") return nextLog.max < 0 && nextAnchor !== void 0 ? {
			kind: "exact",
			anchor: nextAnchor,
			pending: cur.pending
		} : {
			kind: "uncertain",
			pending: cur.pending
		};
		const delta = exactPersistedInputsBetween(cur.anchor, nextLog);
		if (delta === void 0 || nextAnchor === void 0) return {
			kind: "uncertain",
			pending: cur.pending
		};
		return {
			kind: "exact",
			anchor: nextAnchor,
			pending: Math.max(0, cur.pending - delta)
		};
	};
	const advanceWireInputs = (prev, nextLog, isSteer) => {
		if (!isSteer) return nextLog !== void 0 ? {
			kind: "exact",
			anchor: nextLog,
			pending: 1
		} : {
			kind: "unanchored",
			pending: 1
		};
		const base = reconcileWireInputs(prev, nextLog);
		if (base.kind === "idle") return nextLog !== void 0 ? {
			kind: "exact",
			anchor: nextLog,
			pending: 1
		} : {
			kind: "unanchored",
			pending: 1
		};
		return {
			...base,
			pending: base.pending + 1
		};
	};
	const reconcileForStop = (wasSteered, cur, nextLog, nextAnchor = nextLog) => {
		const next = reconcileWireInputs(cur, nextLog, nextAnchor);
		if (!wasSteered) return {
			steered: false,
			wireInputs: next
		};
		if (next.kind === "exact" && next.pending === 0) return {
			steered: false,
			wireInputs: next
		};
		return {
			steered: true,
			wireInputs: next
		};
	};
	const decrementBlockedSteer = (wasSteered, cur) => {
		if (!wasSteered || cur.kind === "idle") return {
			steered: wasSteered,
			wireInputs: cur
		};
		const pending = Math.max(0, cur.pending - 1);
		if (cur.kind === "exact" && pending === 0) return {
			steered: false,
			wireInputs: {
				...cur,
				pending: 0
			}
		};
		return {
			steered: true,
			wireInputs: {
				...cur,
				pending
			}
		};
	};
	const hasUncertainSteerInputs = () => steered && (wireInputs.kind !== "exact" || promptLog !== void 0 && wireInputs.anchor !== promptLog);
	const requiredInputs = () => !steered ? 0 : wireInputs.kind === "exact" && (promptLog === void 0 || wireInputs.anchor === promptLog) ? wireInputs.pending : Infinity;
	const hookContinueCtx = (now) => ({
		...preStopMax !== void 0 && { preStopMax },
		...preStopInode !== void 0 && { preStopInode },
		hookContinuedAt: hookContinuedAt ?? now,
		continuationsSinceBaseline: Math.max(1, continuationsSinceBaseline)
	});
	const canArmBaselineVerify = () => !hasUncertainSteerInputs() && (promptLog !== void 0 || hookContinueBaseline === "needed" || hookContinueBaseline === "ambiguous" || hookContinueBaseline === "acquiring");
	const mergeSwarms = (base, next) => {
		if (!base?.size && !next?.size) return;
		const merged = new Map(base);
		if (next) for (const [id, tok] of next) merged.set(id, tok);
		return merged;
	};
	const takeSnap = (p) => ({
		stamp: toolProgress,
		heard,
		agentHeard,
		wire,
		promptLog,
		holdLog: holdBaseline,
		phase: p,
		wakes,
		asking: state.asking,
		swarmSeed,
		swarms,
		enteredHold: enteredHold || phase === "probing_hold_outcome",
		compactLog,
		answered,
		sentTool,
		human,
		steered,
		wireInputs,
		hookTerminated,
		unsettledReplySeen,
		awaitingContinuationOutput,
		hookContinueBaseline: hookContinueBaseline === "acquiring" ? "needed" : hookContinueBaseline,
		hookContinueRetries,
		preStopMax,
		preStopInode,
		hookContinuedAt,
		continuationsSinceBaseline,
		resumeAt,
		continued
	});
	const previous = /* @__PURE__ */ new Map();
	const curPhase = () => phase, curReading = () => readingChildren;
	const retiring = () => phase === "probing_silence_outcome";
	const inactive = () => retiring() || phase === "cancelling" || phase === "awaiting_cancel_exit" || phase === "draining_failure" || phase === "ended";
	const isHoldPhase = () => phase === "holding" || phase === "probing_hold_outcome";
	const isWatching = (p = phase) => p === "prompting" || p === "verifying_unsettled_reply" || p === "probing_silence_work";
	const activeChildren = () => {
		const out = [];
		for (const c of state.children.values()) if (c.status !== "finished") for (const s of c.sessions) out.push(s);
		return out;
	};
	const isActiveChild = (id) => {
		for (const c of state.children.values()) if (c.status !== "finished" && c.sessions.includes(id)) return true;
		return false;
	};
	const needsChildCheck = (id, c) => c.status !== "finished" && (!state.tools.has(id) || finished(state.tools.get(id)));
	const turnSince = (b) => Math.min(b.max, firstBaseline?.max ?? Infinity);
	const clearTimer = () => {
		timerAt = void 0;
		io.clearTimer();
	};
	const cancelVerify = () => {
		verifyAt = void 0;
		verifyRetries = 0;
		if (phase === "verifying_unsettled_reply") {
			verifyProbe++;
			phase = "prompting";
		}
	};
	const armSilence = (now) => arm(now, Math.min(heard + PROMPT_SILENCE_MS, verifyAt ?? Infinity));
	const bumpSilence = (now) => {
		heard = agentHeard = now;
		armSilence(now);
	};
	const canVerifyUnsettled = (now) => {
		if (wire || hasUncertainSteerInputs() || promptLog === void 0 && hookContinueBaseline !== "needed" && hookContinueBaseline !== "ambiguous" || awaitingContinuationOutput || steerCount || state.replyOpen || pendingQuestion(state) || answered && !sentTool && !followUp || curReading()) return false;
		for (const t of state.tools.values()) if (!finished(t) && !isDetachableCommand(t)) return false;
		const b = busy(now);
		return !b.blocked && (!b.command || !!options.canDetachCommands);
	};
	function arm(now, at = Infinity) {
		const end = Math.min(at, curReading() ? Infinity : childPoll?.next ?? Infinity);
		if (!Number.isFinite(end)) return;
		const delay = Math.min(CLOCK_SLICE_MS, Math.max(0, end - now));
		const target = now + delay;
		if (timerAt !== void 0 && timerAt >= now && timerAt <= target) return;
		timerAt = target;
		io.setTimer(delay);
	}
	function scanChildren(discover = false, repeat = false) {
		if (readingChildren) {
			readingChildren.again ||= repeat || discover;
			readingChildren.discovery ||= discover;
			return;
		}
		const children = /* @__PURE__ */ new Map();
		for (const [id, c] of state.children) if (c.status === "resting" || needsChildCheck(id, c)) children.set(id, c);
		if (!children.size && !discover) return;
		readingChildren = {
			seq: ++childProbe,
			again: false,
			discovery: discover
		};
		io.probeChildren(childProbe, children);
	}
	function busy(now) {
		releaseSilentDetached(state, now);
		let hasSched = false, hasWorkflow = false, command = false, commandDeadline = -Infinity;
		for (const t of state.tools.values()) {
			if (running(t)) {
				if (options.settleSchedules === false && isSchedule(t)) hasSched = true;
				if (isWorkflow(t)) hasWorkflow = true;
			}
			if (!isAwaitedCommand(t, now)) continue;
			command = true;
			const end = t.detached === "awaited" ? (t.progressAt ?? now) + HOLD_SILENCE_MS : toolProgress + HOLD_SILENCE_MS;
			if (end > commandDeadline) commandDeadline = end;
		}
		scheduleStarted = hasSched ? scheduleStarted ?? now : void 0;
		const scheduled = scheduleStarted !== void 0 && now < scheduleStarted + 144e5;
		return {
			blocked: blockingChildren(state.children) || openTools > 0 || io.hasOpenAgentRequests(activeChildren()) || !!io.hasOpenHooks?.() || hasWorkflow || scheduled,
			command,
			commandDeadline: command ? commandDeadline : Infinity,
			scheduleDeadline: scheduled ? scheduleStarted + SCHEDULE_HOLD_MAX_MS : Infinity
		};
	}
	function stop(result, now) {
		if (phase === "ended") return;
		verifyAt = void 0;
		resumeAt = void 0;
		verifyProbe++;
		phase = "ended";
		state.last = Math.max(state.last, now);
		clearTimer();
		io.disableSteer();
		if (result.failure?.broken) io.forgetSession();
		io.finish(result);
	}
	function terminalize(status, keepChildren = false, keepCommands = false) {
		const ids = [];
		for (const [id, t] of state.tools) {
			if (finished(t)) continue;
			if (keepChildren && state.children.has(id)) continue;
			if (keepCommands && isDetachableCommand(t)) continue;
			ids.push(id);
		}
		if (ids.length) io.terminalizeTools(ids, status);
		if (keepChildren || keepCommands) {
			for (const [id, t] of [...state.tools.entries()]) {
				if (keepChildren && state.children.has(id)) continue;
				if (keepCommands && isDetachableCommand(t)) {
					state.tools.set(id, {
						...t,
						detached: "released"
					});
					continue;
				}
				state.tools.delete(id);
			}
			if (!keepChildren) state.children.clear();
		} else {
			state.tools.clear();
			state.children.clear();
		}
	}
	function complete(now) {
		clearTimer();
		if (steerCount) {
			phase = "waiting_steers";
			return;
		}
		stop({
			outcome: "ok",
			...hookTerminated && { hookTerminated: true }
		}, now);
	}
	function fail(failure, now, restart, preserve = true) {
		if (restart) io.requireRestart();
		terminalize("failed", preserve && !failure.quota, preserve && !restart && !failure.broken && !failure.signInRequired && !failure.verificationRequired);
		const res = {
			outcome: "failed",
			failure,
			...(hasParkedWork(state, now) || hasReleasedRunningCommand(state, now)) && { reportBackground: true }
		};
		if (openTools) {
			drain = res;
			phase = "draining_failure";
			clearTimer();
			io.disableSteer();
			io.drainTools();
		} else stop(res, now);
	}
	function checkReply() {
		if (readingReply !== void 0) return;
		clearTimer();
		readingReply = ++replyProbe;
		io.probePendingReply(replyProbe, human);
	}
	function hold(now, entered) {
		phase = "holding";
		wire = true;
		enteredHold = entered;
		quietUntil = void 0;
		toolProgress = state.last = now;
		scanChildren(false, true);
		if (!entered && !curReading()) checkReply();
		else evaluate(now);
	}
	function endHold(now) {
		if (steerCount) {
			phase = "waiting_steers";
			compactLog = enteredHold;
			return;
		}
		if (enteredHold && holdBaseline) {
			phase = "probing_hold_outcome";
			clearTimer();
			io.probeHoldLog(++holdProbe, holdBaseline.max, turnSince(holdBaseline));
		} else complete(now);
	}
	function evaluate(now) {
		if (phase !== "holding") return;
		const { blocked, command, commandDeadline, scheduleDeadline } = busy(now);
		if (blocked || curReading() || command && now < commandDeadline) {
			enteredHold = true;
			return arm(now, Math.min(scheduleDeadline, command && commandDeadline > now ? commandDeadline : now + HOLD_SILENCE_MS));
		}
		if (command) return endHold(now);
		quietUntil ??= state.last + (state.replyOpen ? OPEN_REPLY_MS : HOLD_QUIET_MS);
		if (now < quietUntil) return arm(now, quietUntil);
		if (!state.replyOpen) return checkReply();
		io.captureBaseline(human);
		endHold(now);
	}
	function promptBusy(now) {
		if (busy(now).blocked) return true;
		for (const t of state.tools.values()) if (!finished(t) && !isReleasedDetachedCommand(t, now) && !(now - agentHeard >= 18e5 && running(t) && isCommand(t) && (t.seq ?? 0) < advanced)) return true;
		return false;
	}
	function retire(now) {
		cancelVerify();
		clearTimer();
		io.retirePrompt();
		phase = "probing_silence_outcome";
		if (promptLog) io.probeSilenceLog(++silenceProbe, promptLog.max, turnSince(promptLog));
		else if ((hookContinueBaseline === "ambiguous" || hookContinueBaseline === "needed" || hookContinueBaseline === "acquiring") && io.probeHookContinueBaseline) {
			hookContinueBaseline = "acquiring";
			silenceProbe++;
			io.probeHookContinueBaseline(++hookContinueProbe, hookContinueCtx(now));
		} else onSilenceLog(++silenceProbe, now);
	}
	function errorOutcome(failure, now, restart = true) {
		if (failure.retry && !continued && !hookTerminated) {
			continued = failure;
			clearTimer();
			const delay = failure.resumeDelayMs ?? 0;
			if (delay > 0) {
				phase = "awaiting_resume";
				resumeAt = now + delay;
				io.onAwaitingResume?.(delay);
				arm(now, resumeAt);
			} else {
				phase = "prompting";
				io.sendContinue();
			}
		} else fail(failure, now, restart);
	}
	function settleSteers(now) {
		if (phase !== "waiting_steers" || steerCount) return;
		if (hookTerminated) complete(now);
		else if (compactLog) endHold(now);
		else if (options.postPromptStream !== false && (busy(now).blocked || curReading())) hold(now, true);
		else complete(now);
	}
	function finishStopped(now, close = false) {
		terminalize("cancelled");
		stop({ outcome: "stopped" }, now);
		if (close) {
			io.abortPrompt();
			io.cancelOrCloseRpc();
		}
	}
	function onSilenceLog(seq, now, after) {
		if (seq !== silenceProbe || !retiring()) return;
		const row = promptLog && logStepAfter(promptLog, after);
		const failure = turnFailure("end_turn", row, void 0) ?? (!stopsSwarmWork && isFinishedReply(row, requiredInputs()) ? void 0 : {
			message: copy.error.silent,
			broken: false,
			retry: false
		});
		if (failure) terminalize("failed");
		io.releaseRetired(io.hasSiblingSession() ? "session" : "process");
		stop(failure ? {
			outcome: "failed",
			failure,
			retired: true
		} : {
			outcome: "ok",
			retired: true,
			...hookTerminated && { hookTerminated: true }
		}, now);
	}
	function onToolSettled(now) {
		openTools = Math.max(0, openTools - 1);
		if (phase === "probing_hold_outcome") {
			holdProbe++;
			phase = "holding";
		}
		if (phase === "holding") evaluate(now);
		else if (phase === "draining_failure" && !openTools && drain && !(drain.reportBackground && curReading())) stop(drain, now);
	}
	return {
		get phase() {
			return phase;
		},
		get promptSeq() {
			return promptSeq;
		},
		get wakes() {
			return wakes;
		},
		get firstBaseline() {
			return firstBaseline;
		},
		get holdBaseline() {
			return holdBaseline;
		},
		get retiring() {
			return retiring();
		},
		get inactive() {
			return inactive();
		},
		get hookTerminated() {
			return hookTerminated;
		},
		onHookTerminated() {
			if (!inactive()) hookTerminated = true;
		},
		hasPriorPrompt: (seq) => previous.has(seq),
		activeChildren,
		isActiveChild,
		hasOpenQuestion: () => pendingQuestion(state),
		carryover: () => {
			const at = state.last;
			const tools = /* @__PURE__ */ new Map();
			for (const [id, t] of state.tools) {
				if (finished(t)) continue;
				const progressAt = t.progressAt ?? at;
				const detached = isCommand(t) && !t.daemon ? t.detached === "released" || at - progressAt >= 18e5 ? "released" : "awaited" : t.detached;
				tools.set(id, {
					...t,
					seq: 0,
					progressAt,
					...detached !== void 0 && { detached }
				});
			}
			return {
				...state,
				replyOpen: false,
				tools,
				children: new Map(state.children)
			};
		},
		onPromptStarted(now, seq, baseline, isHuman = false) {
			if (inactive()) return;
			const prev = phase, hadPrior = promptSeq !== 0 || prev !== "prompting";
			const priorWireInputs = wireInputs;
			if (isHuman && hadPrior) previous.set(promptSeq, takeSnap(prev === "waiting_steers" || prev === "awaiting_resume" ? prev : isHoldPhase() ? "holding" : "prompting"));
			else previous.clear();
			steered = isHuman && hadPrior;
			wireInputs = advanceWireInputs(priorWireInputs, baseline, steered);
			const resumeSilence = promptSeq !== 0 && !wire && isWatching(prev);
			cancelVerify();
			resumeAt = void 0;
			if (prev === "awaiting_resume" && isHuman) continued = void 0;
			if (!promptSeq) firstBaseline = baseline;
			promptSeq = seq;
			promptLog = baseline;
			holdBaseline = readingReply = state.asking = void 0;
			if (prev === "probing_silence_work") silenceProbe++;
			if (prev === "probing_hold_outcome") holdProbe++;
			wire = answered = sentTool = unsettledReplySeen = awaitingContinuationOutput = false;
			hookContinueBaseline = "idle";
			hookContinueRetries = 0;
			preStopMax = preStopInode = hookContinuedAt = void 0;
			continuationsSinceBaseline = 0;
			hookContinueProbe++;
			if (hadPrior) hookTerminated = false;
			phase = "prompting";
			if (isHuman) {
				human = true;
				wakes = 0;
			}
			if (!resumeSilence) {
				heard = agentHeard = state.last = now;
				swarms = void 0;
				stopsSwarmWork = false;
				swarmSeed = ++nextSwarmSeed;
				if (options.hasSwarmProbe) io.seedSwarm(swarmSeed);
			}
			if (!previous.size && state.children.size) scanChildren();
			arm(now, resumeSilence && prev === "probing_silence_work" ? now : heard + PROMPT_SILENCE_MS);
		},
		onPromptBlocked(seq, now) {
			if (inactive()) return;
			state.last = Math.max(state.last, now);
			if (seq !== promptSeq) {
				const keys = [...previous.keys()], idx = keys.indexOf(seq);
				if (idx <= 0) return;
				const removed = previous.get(seq), prior = previous.get(keys[idx - 1]);
				prior.asking = removed.asking ?? prior.asking;
				prior.answered ||= removed.answered;
				prior.sentTool ||= removed.sentTool;
				prior.hookTerminated ||= removed.hookTerminated;
				if (removed.awaitingContinuationOutput) {
					prior.awaitingContinuationOutput = true;
					prior.unsettledReplySeen = false;
				}
				if ((removed.hookContinueBaseline === "needed" || removed.hookContinueBaseline === "ambiguous") && prior.promptLog === void 0) {
					prior.hookContinueBaseline = prior.hookContinueBaseline === "needed" || removed.hookContinueBaseline === "needed" ? "needed" : "ambiguous";
					prior.hookContinueRetries = Math.max(prior.hookContinueRetries, removed.hookContinueRetries);
					if (prior.preStopMax === void 0) {
						prior.preStopMax = removed.preStopMax;
						prior.preStopInode = removed.preStopInode;
					}
					if (removed.hookContinuedAt !== void 0) prior.hookContinuedAt = prior.hookContinuedAt !== void 0 ? Math.max(prior.hookContinuedAt, removed.hookContinuedAt) : removed.hookContinuedAt;
					prior.continuationsSinceBaseline = Math.max(prior.continuationsSinceBaseline, removed.continuationsSinceBaseline);
				}
				if (removed.swarmSeed === prior.swarmSeed) prior.swarms = mergeSwarms(prior.swarms, removed.swarms);
				if (removed.steered) {
					let unbroken = true;
					for (const laterKey of keys.slice(idx + 1)) {
						const later = previous.get(laterKey);
						if (!later.steered || later.wireInputs.kind === "idle") {
							unbroken = false;
							break;
						}
						const dec = decrementBlockedSteer(later.steered, later.wireInputs);
						later.steered = dec.steered;
						later.wireInputs = dec.wireInputs;
					}
					if (unbroken && steered && wireInputs.kind !== "idle") {
						const dec = decrementBlockedSteer(steered, wireInputs);
						steered = dec.steered;
						wireInputs = dec.wireInputs;
					}
				}
				previous.delete(seq);
				if (phase === "prompting" && !wire) armSilence(now);
				return;
			}
			const row = [...previous].at(-1);
			if (!row) return;
			const [prior, s] = row;
			previous.delete(prior);
			promptSeq = prior;
			const same = isWatching() && swarmSeed === s.swarmSeed;
			cancelVerify();
			phase = s.phase;
			heard = same ? Math.max(heard, s.heard) : s.heard;
			agentHeard = same ? Math.max(agentHeard, s.agentHeard) : s.agentHeard;
			swarmSeed = s.swarmSeed;
			swarms = same ? mergeSwarms(s.swarms, swarms) : s.swarms;
			toolProgress = Math.max(toolProgress, s.stamp);
			wire = s.wire;
			promptLog = s.promptLog;
			holdBaseline = s.holdLog;
			state.asking ??= s.asking;
			answered ||= s.answered;
			sentTool ||= s.sentTool;
			hookTerminated ||= s.hookTerminated;
			human = s.human;
			steered = s.steered;
			wireInputs = s.wireInputs;
			wakes = s.wakes;
			compactLog = s.compactLog;
			awaitingContinuationOutput ||= s.awaitingContinuationOutput;
			unsettledReplySeen = awaitingContinuationOutput ? false : s.unsettledReplySeen;
			if (promptLog !== void 0) {
				hookContinueBaseline = "idle";
				hookContinueRetries = 0;
				preStopMax = preStopInode = hookContinuedAt = void 0;
				continuationsSinceBaseline = 0;
			} else {
				hookContinueBaseline = s.hookContinueBaseline;
				hookContinueRetries = s.hookContinueRetries;
				preStopMax = s.preStopMax;
				preStopInode = s.preStopInode;
				hookContinuedAt = s.hookContinuedAt;
				continuationsSinceBaseline = s.continuationsSinceBaseline;
			}
			resumeAt = s.resumeAt;
			continued = s.continued;
			hookContinueProbe++;
			enteredHold = s.enteredHold || toolProgress > s.stamp;
			quietUntil = readingReply = void 0;
			if (phase === "holding") evaluate(now);
			else if (phase === "waiting_steers") settleSteers(now);
			else if (phase === "awaiting_resume") {
				if (resumeAt !== void 0 && now >= resumeAt && !steerCount) {
					resumeAt = void 0;
					phase = "prompting";
					clearTimer();
					io.sendContinue();
				} else if (resumeAt !== void 0) arm(now, resumeAt);
			} else if (wire) {
				clearTimer();
				arm(now);
			} else armSilence(now);
		},
		onPromptWireSettled(seq) {
			if (seq === promptSeq && !inactive()) {
				cancelVerify();
				wire = true;
				steered = false;
				wireInputs = { kind: "idle" };
				phase = "prompting";
				clearTimer();
			}
		},
		onSyncCarryover(now, carryover) {
			state = {
				...cloneCarryover(carryover),
				last: Math.max(carryover.last, now)
			};
		},
		onWakeReplayed(now, carryover, nextWakes, log) {
			state = {
				...cloneCarryover(carryover),
				last: Math.max(carryover.last, now)
			};
			wakes = nextWakes;
			holdBaseline = log;
			wire = true;
			if (options.postPromptStream === false) complete(now);
			else hold(now, true);
		},
		onFrame(now, frame) {
			const kind = frame.sessionUpdate;
			if (inactive()) {
				if (phase === "draining_failure" && drain?.reportBackground && (state.children.has(frame.toolCallId) || kind === "agent_message" || kind === "agent_message_chunk" || kind === "usage_update")) {
					recordFrame(state, frame, now, advanced);
					io.reportChildFrame(frame);
					scanChildren(false, true);
				}
				return;
			}
			const isTool = toolFrame(frame), hasToolId = typeof frame.toolCallId === "string";
			const old = hasToolId ? state.tools.get(frame.toolCallId) : void 0, wasReplyOpen = state.replyOpen;
			const isText = isTextUpdate(kind);
			const emptyText = isText && typeof frame.content?.text === "string" && !frame.content.text.trim();
			if (isTool && !old || isText && !emptyText && frame.content?.text !== "") advanced = ++toolEpoch;
			recordFrame(state, frame, now, toolEpoch);
			const tool = hasToolId ? state.tools.get(frame.toolCallId) : void 0;
			if (isTool && tool && tool.status !== old?.status) {
				if (tool.status === "completed" && isQuestionTool(tool.name, tool.title, tool.mcp)) answered = true;
				const discover = !tool.mcp && !tool.proxied && DISCOVER_RE.test(tool.name ?? tool.title ?? "");
				if ((running(tool) || tool.status === "completed") && (discover || state.children.has(frame.toolCallId) || isSwarmTool(tool.name, tool.title, tool.mcp))) scanChildren(discover, true);
			}
			if (kind === "usage_update") scanChildren();
			const progressed = isOutUpdate(kind), ignoreEmpty = emptyText && !wasReplyOpen;
			if (progressed && isWatching() && !wire) {
				const isCmdUpd = isCmdUpdate(kind);
				let moved = false, detachableCmdProgress = false;
				if (isCmdUpd) {
					if (tool) {
						moved = isCommand(tool) && running(tool) && (tool.seq ?? 0) < advanced;
						detachableCmdProgress = !wasReplyOpen && !!options.canDetachCommands && isDetachableCommand(old) && isDetachableCommand(tool);
					} else {
						let hasCmd = false, allOld = true, allDetachable = true;
						for (const r of state.tools.values()) {
							if (!isCommand(r) || !running(r)) continue;
							hasCmd = true;
							if ((r.seq ?? 0) >= advanced) allOld = false;
							if (!isDetachableCommand(r)) allDetachable = false;
						}
						moved = hasCmd && allOld;
						detachableCmdProgress = !wasReplyOpen && !!options.canDetachCommands && hasCmd && allDetachable;
					}
				}
				if (!ignoreEmpty && !detachableCmdProgress) {
					cancelVerify();
					unsettledReplySeen = false;
					awaitingContinuationOutput = false;
					if (hookContinueBaseline === "needed" && io.probeHookContinueBaseline) {
						hookContinueBaseline = "acquiring";
						io.probeHookContinueBaseline(++hookContinueProbe, hookContinueCtx(now));
					}
				}
				if (!moved && !ignoreEmpty) {
					if (phase === "probing_silence_work") {
						silenceProbe++;
						phase = "prompting";
					}
					heard = agentHeard = now;
				}
				if (phase === "prompting") armSilence(now);
			}
			if (kind === "usage_update" && !wire && isWatching()) {
				cancelVerify();
				if (phase === "probing_silence_work") {
					silenceProbe++;
					phase = "prompting";
				}
				if (!awaitingContinuationOutput) {
					unsettledReplySeen = true;
					if (!steerCount && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.()) verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
				}
				armSilence(now);
			}
			if ((progressed && !ignoreEmpty || kind === "usage_update") && (isHoldPhase() || phase === "waiting_steers")) {
				if (progressed) toolProgress = now;
				enteredHold = true;
				quietUntil = readingReply = void 0;
				if (phase !== "waiting_steers") {
					if (phase === "probing_hold_outcome") holdProbe++;
					phase = "holding";
					evaluate(now);
				}
			}
		},
		onAgentRequestChanged(now, closed) {
			if (!wire && isWatching()) {
				cancelVerify();
				if (closed) {
					if (phase === "probing_silence_work") {
						silenceProbe++;
						phase = "prompting";
					}
					bumpSilence(now);
				} else if (phase === "prompting") armSilence(now);
			}
			if (closed) state.last = toolProgress = now;
			if (isHoldPhase()) {
				if (phase === "probing_hold_outcome") holdProbe++;
				phase = "holding";
				evaluate(now);
			}
		},
		onHookActivity(now, closed) {
			if (inactive()) return;
			if (!wire && isWatching()) {
				cancelVerify();
				if (closed) {
					if (phase === "probing_silence_work") {
						silenceProbe++;
						phase = "prompting";
					}
					heard = agentHeard = now;
					if (unsettledReplySeen && !awaitingContinuationOutput && !steerCount && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.()) verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
					armSilence(now);
				} else if (phase === "prompting") armSilence(now);
			}
			if (closed) state.last = toolProgress = now;
			if (isHoldPhase()) {
				if (phase === "probing_hold_outcome") holdProbe++;
				phase = "holding";
				evaluate(now);
			}
		},
		onHookContinued(now, freshLog) {
			if (inactive()) return;
			cancelVerify();
			unsettledReplySeen = false;
			awaitingContinuationOutput = true;
			const hadLog = promptLog !== void 0 || hookContinueBaseline !== "idle" || [...previous.values()].some((s) => s.promptLog !== void 0 || s.hookContinueBaseline !== "idle");
			const advance = (base) => freshLog && (!base?.inode || !freshLog.inode || freshLog.inode === base.inode) ? !base || freshLog.max >= base.max ? freshLog : base : void 0;
			const prevLog = promptLog;
			promptLog = advance(promptLog);
			const curSteer = reconcileForStop(steered, wireInputs, freshLog, promptLog);
			steered = curSteer.steered;
			wireInputs = curSteer.wireInputs;
			hookContinueProbe++;
			if (promptLog === void 0 && hadLog) {
				if (prevLog !== void 0) {
					preStopMax = prevLog.max;
					preStopInode = prevLog.inode;
					continuationsSinceBaseline = 1;
				} else continuationsSinceBaseline++;
				hookContinuedAt = now;
				hookContinueBaseline = "needed";
				hookContinueRetries = 0;
			} else {
				preStopMax = preStopInode = hookContinuedAt = void 0;
				continuationsSinceBaseline = 0;
				hookContinueBaseline = "idle";
				hookContinueRetries = 0;
			}
			for (const snap of previous.values()) {
				const snapPrev = snap.promptLog;
				snap.promptLog = advance(snap.promptLog);
				snap.unsettledReplySeen = false;
				snap.awaitingContinuationOutput = true;
				const snapSteer = reconcileForStop(snap.steered, snap.wireInputs, freshLog, snap.promptLog);
				snap.steered = snapSteer.steered;
				snap.wireInputs = snapSteer.wireInputs;
				if (snap.promptLog === void 0 && hadLog) {
					if (snapPrev !== void 0) {
						snap.preStopMax = snapPrev.max;
						snap.preStopInode = snapPrev.inode;
						snap.continuationsSinceBaseline = 1;
					} else snap.continuationsSinceBaseline++;
					snap.hookContinuedAt = now;
					snap.hookContinueBaseline = "needed";
					snap.hookContinueRetries = 0;
				} else {
					snap.preStopMax = snap.preStopInode = snap.hookContinuedAt = void 0;
					snap.continuationsSinceBaseline = 0;
					snap.hookContinueBaseline = "idle";
					snap.hookContinueRetries = 0;
				}
			}
			if (!wire && isWatching()) {
				if (phase === "probing_silence_work") {
					silenceProbe++;
					phase = "prompting";
				}
				bumpSilence(now);
			}
			if (isHoldPhase()) {
				if (phase === "probing_hold_outcome") holdProbe++;
				if (freshLog) holdBaseline = freshLog;
				phase = "holding";
				enteredHold = true;
				quietUntil = readingReply = void 0;
				evaluate(now);
			}
		},
		onHookContinueBaseline(seq, now, res) {
			if (seq !== hookContinueProbe || hookContinueBaseline !== "acquiring" || inactive() && !retiring()) return;
			if (res.status === "resolved") {
				hookContinueBaseline = "idle";
				hookContinueRetries = 0;
				preStopMax = preStopInode = hookContinuedAt = void 0;
				continuationsSinceBaseline = 0;
				const freshLog = res.log;
				promptLog = freshLog.type === 15 && freshLog.status !== 3 && freshLog.max >= 0 ? {
					...freshLog,
					max: freshLog.max - 1
				} : freshLog;
				const resolvedSteer = reconcileForStop(steered, wireInputs, freshLog, promptLog);
				steered = resolvedSteer.steered;
				wireInputs = resolvedSteer.wireInputs;
				if (phase === "probing_silence_outcome") io.probeSilenceLog(silenceProbe, promptLog.max, turnSince(promptLog));
				else if (phase === "verifying_unsettled_reply") {
					if (canVerifyUnsettled(now)) io.probeUnsettledReply(++verifyProbe, promptLog.max, turnSince(promptLog), human);
					else {
						phase = "prompting";
						armSilence(now);
					}
				} else if (!wire && phase === "prompting" && unsettledReplySeen && !awaitingContinuationOutput && !steerCount && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.() && verifyAt === void 0) {
					verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
					armSilence(now);
				}
				return;
			}
			if (res.status === "ambiguous" || res.status === "failed" && hookContinueRetries + 1 < HOOK_CONTINUE_BASELINE_MAX_RETRIES) {
				if (res.status === "failed") {
					hookContinueRetries++;
					hookContinueBaseline = "needed";
				} else hookContinueBaseline = "ambiguous";
				if (phase === "probing_silence_outcome") onSilenceLog(silenceProbe, now);
				else if (phase === "verifying_unsettled_reply") {
					phase = "prompting";
					if (canVerifyUnsettled(now) && verifyRetries < 2) {
						verifyRetries++;
						verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
					}
					armSilence(now);
				} else if (!wire && phase === "prompting" && unsettledReplySeen && !awaitingContinuationOutput && !steerCount && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.() && verifyAt === void 0) {
					verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
					armSilence(now);
				}
				return;
			}
			hookContinueBaseline = "failed";
			if (phase === "probing_silence_outcome") onSilenceLog(silenceProbe, now);
			else if (phase === "verifying_unsettled_reply") {
				phase = "prompting";
				armSilence(now);
			}
		},
		onChildFrame(now, id, frame) {
			if (inactive() || !isActiveChild(id) || !isOutUpdate(frame.sessionUpdate)) return;
			toolProgress = now;
			if (isWatching() && !wire) {
				cancelVerify();
				if (phase === "probing_silence_work") {
					silenceProbe++;
					phase = "prompting";
				}
				bumpSilence(now);
			}
			if (phase === "holding") evaluate(now);
		},
		onReplyProbe(seq, now, pending) {
			if (phase !== "holding" || seq !== readingReply) return;
			readingReply = void 0;
			if (pending) {
				state.replyOpen = enteredHold = true;
				quietUntil = now + OPEN_REPLY_MS;
				evaluate(now);
			} else {
				const b = busy(now);
				if (b.blocked || b.command || curReading()) evaluate(now);
				else endHold(now);
			}
		},
		onChildrenProbe(seq, now, found, token) {
			const req = readingChildren;
			if (req?.seq !== seq || inactive() && phase !== "draining_failure") return;
			readingChildren = void 0;
			if (req.again) scanChildren(req.discovery);
			if (!curReading()) {
				const children = new Map(state.children);
				for (const [id, c] of children) if (needsChildCheck(id, c)) children.set(id, found?.get(id) ?? {
					...c,
					status: "resting"
				});
				for (const [id, c] of found ?? []) if (!children.has(id) && c.status === "running") children.set(id, c);
				const wasRunning = [...state.children.values()].some((c) => c.status === "running");
				state.children = children;
				const delay = childPoll && childPoll.token === token ? childPoll.delay < 2e3 ? 2e3 : 5e3 : 1e3;
				childPoll = blockingChildren(children) ? {
					next: now + delay,
					delay,
					token
				} : void 0;
				if (phase === "holding" && wasRunning && !childPoll) state.last = now;
			}
			if (curPhase() === "holding") {
				if (!enteredHold && !curReading() && !busy(now).blocked) checkReply();
				else evaluate(now);
			} else if (curPhase() === "draining_failure" && !openTools && !curReading() && drain) stop(drain, now);
			else if (curPhase() === "prompting" && !wire) armSilence(now);
			else arm(now);
		},
		onSwarmSeed(seq, probe) {
			if (!wire && seq === swarmSeed && isWatching() && probe?.status === "active") swarms = mergeSwarms(probe.activity.tokens, swarms);
		},
		onSwarmProbe(seq, now, probe = { status: "unknown" }) {
			if (seq !== silenceProbe || phase !== "probing_silence_work") return;
			if (probe.status === "unknown") {
				stopsSwarmWork ||= !!swarms?.size;
				if (promptBusy(now)) {
					phase = "prompting";
					heard = now;
					armSilence(now);
				} else retire(now);
				return;
			}
			if (probe.status === "idle") {
				stopsSwarmWork = false;
				if (promptBusy(now)) {
					phase = "prompting";
					heard = now;
					armSilence(now);
				} else retire(now);
				return;
			}
			const { activity } = probe;
			const progressed = [...activity.tokens].some(([id, tok]) => swarms?.get(id) !== tok);
			swarms = mergeSwarms(swarms, activity.tokens);
			stopsSwarmWork = activity.holdsDeadline || activity.tokens.size > 0;
			if (progressed || activity.holdsDeadline || promptBusy(now)) {
				if (progressed) agentHeard = now;
				phase = "prompting";
				heard = now;
				armSilence(now);
			} else retire(now);
		},
		onUnsettledReplyProbe(seq, now, res = {}) {
			if (seq !== verifyProbe || phase !== "verifying_unsettled_reply") return;
			const row = promptLog && logStepAfter(promptLog, res.after);
			const failure = turnFailure("end_turn", row, void 0);
			const b = busy(now);
			const needInputs = requiredInputs();
			const laggingSteer = needInputs > 0 && row?.type === 15 && row.status === 3 && (row.userInputs ?? 0) < needInputs;
			if (!canVerifyUnsettled(now) || res.swarmActive || res.pendingReply || failure || !isFinishedReply(row, needInputs)) {
				phase = "prompting";
				if ((res.lagging || laggingSteer) && canVerifyUnsettled(now) && !failure && !res.swarmActive && !res.pendingReply && verifyRetries < 2) {
					verifyRetries++;
					verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
				}
				armSilence(now);
				return;
			}
			if (b.command && options.canDetachCommands) {
				stop({
					outcome: "ok",
					detached: true,
					...hookTerminated && { hookTerminated: true }
				}, now);
				return;
			}
			io.retirePrompt();
			stop({
				outcome: "ok",
				retired: true,
				...hookTerminated && { hookTerminated: true }
			}, now);
			io.releaseRetired(io.hasSiblingSession() ? "session" : "process");
		},
		onSilenceLog,
		onHoldLog(seq, now, after, failure) {
			if (phase !== "probing_hold_outcome" || seq !== holdProbe) return;
			const row = holdBaseline && logStepAfter(holdBaseline, after), err = failure ?? turnFailure("end_turn", row, now);
			if (err) return errorOutcome(err, now, !err.keepProcess);
			const b = busy(now);
			if (b.blocked || curReading() || b.command && now < b.commandDeadline) {
				holdBaseline = row ?? holdBaseline;
				phase = "holding";
				enteredHold = true;
				quietUntil = void 0;
				scanChildren(false, true);
				evaluate(now);
			} else complete(now);
		},
		onContinuationFailed(seq, now, survives) {
			if (seq === promptSeq && continued && phase === "prompting") fail(continued, now, true, survives);
		},
		onPromptSettled(seq, now, reason, opts = {}) {
			if (seq !== promptSeq || retiring() || phase === "awaiting_resume" || phase === "ended" || phase === "draining_failure" || phase === "awaiting_cancel_exit") return;
			cancelVerify();
			previous.clear();
			if (opts.requested || phase === "cancelling") return finishStopped(now);
			if (reason === "cancelled") {
				phase = "awaiting_cancel_exit";
				cancelUntil = now + UNREQUESTED_CANCEL_EXIT_GRACE_MS;
				io.disableSteer();
				return arm(now, cancelUntil);
			}
			if (opts.failure) return errorOutcome(opts.failure, now, !(opts.keepProcess || opts.failure.keepProcess));
			const msg = reason === "error" ? opts.errorMessage || copy.error.providerTurnFailed : reason === "max_tokens" ? copy.error.maxTokens : reason === "max_turn_requests" ? copy.error.maxTurnRequests : void 0;
			if (msg) return fail({
				message: msg,
				broken: false,
				retry: false
			}, now, false);
			steered = false;
			wireInputs = { kind: "idle" };
			if (hookTerminated) return complete(now);
			const ask = question(state);
			if (ask) {
				io.postQuestion(ask);
				return complete(now);
			}
			if (answered && !sentTool && !followUp) {
				followUp = true;
				clearTimer();
				return io.sendFollowUp();
			}
			if (opts.blankReply && !sentTool && !blankRetried && !curReading() && !busy(now).blocked && !busy(now).command) {
				blankRetried = true;
				clearTimer();
				return io.sendFollowUp();
			}
			if (options.postPromptStream === false) return complete(now);
			state.replyOpen = false;
			holdBaseline = opts.holdBaseline;
			const b = busy(now);
			hold(now, b.blocked || b.command);
		},
		onTick(now, expected) {
			timerAt = void 0;
			if (childPoll && now >= childPoll.next && !inactive()) {
				childPoll.next = now + childPoll.delay;
				scanChildren();
			}
			const sleep = sleepTime(now, expected);
			if (sleep) shiftToolProgress(state, sleep);
			if (phase === "cancelling" || phase === "awaiting_cancel_exit") {
				cancelUntil += sleep;
				if (now < cancelUntil) arm(now, cancelUntil);
				else finishStopped(now, phase === "cancelling");
			} else if (phase === "awaiting_resume") {
				if (resumeAt !== void 0) resumeAt += sleep;
				if (resumeAt !== void 0 && now < resumeAt) arm(now, resumeAt);
				else if (!steerCount) {
					resumeAt = void 0;
					phase = "prompting";
					clearTimer();
					io.sendContinue();
				}
			} else if (phase === "holding") evaluate(now);
			else if (phase === "prompting" && !wire) {
				if (sleep) {
					heard = agentHeard = now;
					if (verifyAt !== void 0) verifyAt += sleep;
				}
				if (verifyAt !== void 0 && now >= verifyAt) {
					verifyAt = void 0;
					if (canVerifyUnsettled(now)) {
						if (promptLog === void 0) {
							if ((hookContinueBaseline === "needed" || hookContinueBaseline === "ambiguous") && io.probeHookContinueBaseline) {
								phase = "verifying_unsettled_reply";
								hookContinueBaseline = "acquiring";
								return io.probeHookContinueBaseline(++hookContinueProbe, hookContinueCtx(now));
							}
						} else {
							phase = "verifying_unsettled_reply";
							return io.probeUnsettledReply(++verifyProbe, promptLog.max, turnSince(promptLog), human);
						}
					}
				}
				if (now >= heard + 9e5) {
					if (promptBusy(now)) heard = now;
					else if (options.hasSwarmProbe) {
						phase = "probing_silence_work";
						return io.probeSwarm(++silenceProbe);
					} else return retire(now);
				}
				armSilence(now);
			}
		},
		onSteerQueued(now) {
			if (inactive()) return;
			steerCount++;
			cancelVerify();
			if (now !== void 0 && !wire && phase === "prompting") armSilence(now);
		},
		onSteerSettled(now) {
			steerCount = Math.max(0, steerCount - 1);
			if (phase === "awaiting_resume" && !steerCount && resumeAt !== void 0) {
				if (now >= resumeAt) {
					resumeAt = void 0;
					phase = "prompting";
					clearTimer();
					io.sendContinue();
					return;
				}
				arm(now, resumeAt);
			}
			if (!wire && phase === "prompting" && !steerCount && unsettledReplySeen && !awaitingContinuationOutput && canArmBaselineVerify() && !pendingQuestion(state) && !io.hasOpenHooks?.()) {
				verifyAt = now + UNSETTLED_REPLY_VERIFY_MS;
				armSilence(now);
			}
			settleSteers(now);
		},
		onToolStarted() {
			openTools++;
			sentTool = true;
		},
		onToolSettled,
		onToolsDrained(now) {
			openTools = 0;
			onToolSettled(now);
		},
		onTransportFailed(now, message = copy.error.processDisconnected) {
			if (phase === "cancelling") return finishStopped(now);
			if (inactive() && phase !== "awaiting_cancel_exit") return;
			cancelVerify();
			terminalize("failed");
			stop({
				outcome: "failed",
				failure: {
					message,
					broken: false,
					retry: false
				}
			}, now);
		},
		onStop(now) {
			if (phase === "ended" || phase === "cancelling" || retiring()) return;
			const watching = isWatching();
			cancelVerify();
			if (!watching) {
				io.sendCancel();
				return finishStopped(now);
			}
			phase = "cancelling";
			cancelUntil = now + CANCEL_WAIT_MS;
			io.disableSteer();
			io.sendCancel();
			arm(now, cancelUntil);
		}
	};
}
// src/runtime.ts
var stopped = {
	ok: true,
	stopped: true
};
var wakeStamp = "\nAntigravity wake: ";
var HEX64 = /^[0-9a-f]{64}$/i;
var now = () => Date.now();
var TURN_FOLDER_MESSAGES = {
	"assigned-folder-unavailable": "The assigned conversation folder could not be verified. Check it and retry.",
	"fallback-workspace-unavailable": "The agent workspace could not be verified. Check it and retry.",
	"fallback-session-unavailable": "The agent could not start this turn. Check its configuration and retry.",
	"folder-fallback-target-changed": "The message's agent conversation changed. Review it and send a new message."
};
var turnFolderErrorCode = (err) => {
	const code = err && typeof err === "object" && "code" in err ? err.code : void 0;
	return typeof code === "string" && Object.hasOwn(TURN_FOLDER_MESSAGES, code) ? code : void 0;
};
var failed = (error, signedOut = false, errorCode, connectionLost) => {
	const lostConn = !signedOut && !errorCode && (connectionLost ?? isConnectionLostMessage(error));
	return {
		ok: false,
		error,
		...signedOut && { signedOut: true },
		...lostConn && { connectionLost: true },
		...errorCode && { errorCode }
	};
};
var signedOutRenewal = /* @__PURE__ */ new WeakMap();
var failedOut = (error, signedOut, renewalAtStart, errorCode, connectionLost) => {
	const res = failed(error, signedOut, errorCode, connectionLost);
	if (signedOut) signedOutRenewal.set(res, renewalAtStart);
	return res;
};
var isReusableFailure = (f) => !!f && (f.keepProcess === true || !f.broken && !f.retry && !f.signInRequired && !f.connectionLost && f.message !== copy.error.emptyTurn && f.message !== copy.error.connectionLost && f.message !== copy.error.diskFull && f.message !== copy.error.wrongArchitecture && f.message !== copy.error.permissionDenied && f.message !== copy.error.silent);
var laneKey = (m, k) => JSON.stringify([m, k]);
var sessionKey = (m, k) => STORAGE_KEYS.memberPrefix(m, "session") + k;
var procId = (a, c) => JSON.stringify([
	a.method,
	a.project,
	a.location,
	c.workspace
]);
var agentIdentity = (a) => typeof a?.pubkey === "string" && a.pubkey && typeof a.relay === "string" && a.relay ? {
	pubkey: a.pubkey,
	relay: a.relay
} : void 0;
var sameAgent = (a, b) => a.pubkey === b.pubkey && a.relay === b.relay;
var foreground = (p) => p.phase === "ready" || p.phase === "starting";
var retireProc = (p) => {
	if (p.phase === "ready") p.phase = "retiring";
};
var safeWarnError = (err) => err instanceof AcpError ? `${err.message} (${err.method} ${err.code})` : err instanceof Error ? providerFailureMessage(err.message) : providerFailureMessage(String(err));
var warning = (task) => (err) => console.warn(`Antigravity ${task}: ${safeWarnError(err)}`);
var closeRpc = (rpc, task = "close", err) => {
	rpc.close(err).catch(warning(task));
};
var cancellation = () => new DOMException("Stopped", "AbortError");
var anySig = (a, b) => b ? AbortSignal.any([a, b]) : a;
var commands = (v) => Array.isArray(v) ? v.map((r) => typeof r?.name === "string" ? r.name.trim().toLowerCase() : "") : [];
var eventText = ({ trigger }) => trigger.type === "mention" ? trigger.event.content : "text" in trigger ? trigger.text : trigger.slug;
var isWake = ({ trigger }) => trigger.type === "plugin" && "plugin" in trigger && trigger.plugin === "com.squareup.antigravity";
var wakePeriod = (d) => isWake(d) && "text" in d.trigger ? d.trigger.text.split(wakeStamp)[1] : void 0;
var mcpError = (id, message = copy.error.parkedToolUnavailable) => ({
	jsonrpc: "2.0",
	id,
	error: {
		code: -32e3,
		message
	}
});
var optVal = (s, cat) => s.options.find((r) => r.category === cat)?.currentValue;
var sameLane = (r, m, k) => r.member === m && (k === void 0 || r.key === k);
var usagePlace = (k) => {
	const [channel = k, root] = k.split("/");
	return {
		channel,
		root
	};
};
var isMetaUpdate = (k) => k === "available_commands_update" || k === "config_option_update" || k === "current_mode_update";
var AGENT_TEXT_UPDATES = /* @__PURE__ */ new Set([
	"agent_message",
	"agent_message_chunk",
	"agent_thought",
	"agent_thought_chunk"
]);
var isToolUpdateKind = (k) => k === "tool_call" || k === "tool_call_update" || k === "tool_call_content_chunk";
var WRITING_SIG = stepSignature({ tool: "Writing reply" });
var THINKING_SIG = stepSignature({ tool: "Thinking" });
var explicitModelOf = (model) => model === void 0 ? void 0 : model === "agy:default" ? "" : configuredModel(model);
var selected = (d) => {
	const c = config(d.config), cfgModel = configuredModel(c.model), model = explicitModelOf(d.model) ?? cfgModel;
	return {
		model,
		effort: d.effort ?? (model === cfgModel ? c.effort : "")
	};
};
var applyRoutePick = (d, picked) => ({
	...d,
	model: picked.model === "agy:default" ? "" : picked.model ?? "",
	effort: picked.effort,
	route: void 0
});
function steerSelectionConsistent(next, nextCfg, orig, opts) {
	if (!next.model && (!!next.route || isRouteModel(nextCfg.model))) return !next.effort || next.effort === (opts.period ? opts.curEffort : orig.effort);
	const wanted = selected(next);
	return opts.period ? (wanted.model || opts.defaultModel || opts.curModel) === opts.curModel && (wanted.effort || opts.defaultEffort || opts.curEffort) === opts.curEffort : wanted.model === orig.model && wanted.effort === orig.effort;
}
function threadRootFromTags(tags) {
	let root, reply;
	for (const [kind, id, , rel] of tags) if (kind === "e" && id && HEX64.test(id)) {
		if (rel === "root") root = id.toLowerCase();
		if (rel === "reply") reply = id.toLowerCase();
	}
	return reply ? root ?? reply : void 0;
}
var placedRoot = (d) => d.place ? "topLevel" in d.place ? void 0 : d.place.root : d.placement ? "topLevel" in d.placement ? void 0 : d.placement.root : void 0;
var parseJson = (raw) => {
	try {
		const v = raw === null ? void 0 : JSON.parse(raw);
		return v && typeof v === "object" && !Array.isArray(v) ? v : void 0;
	} catch {
		return;
	}
};
function author(d) {
	const ev = "event" in d.trigger ? d.trigger.event : void 0;
	return {
		...typeof ev?.id === "string" && ev.id && { eventId: ev.id },
		...typeof ev?.pubkey === "string" && ev.pubkey && { authorPubkey: ev.pubkey }
	};
}
function targetRoot(d, place) {
	if (place.root || place.topLevel) return place.root;
	const placed = placedRoot(d);
	if (placed) return placed;
	const { trigger } = d;
	if (trigger.type !== "mention") return "root" in trigger ? trigger.root : void 0;
	return threadRootFromTags(trigger.event.tags) ?? (HEX64.test(trigger.event.id) ? trigger.event.id : void 0);
}
function steerText(text) {
	const tag = "new-message-arrived-while-you-were-working", open = "\n<buzz-event>\n", close = "\n</buzz-event>";
	const once = (v) => text.includes(v) && text.indexOf(v) === text.lastIndexOf(v);
	return (once(open) && once(close) ? text.replace(open, `\n<${tag}>\n`).replace(close, `\n</${tag}>`) : `<${tag}>\n${text.trim()}\n</${tag}>`) + "\n\nNote: A new message arrived while you were working. Continue your in-progress work and incorporate the new message if it's relevant; if it's unrelated, you may briefly acknowledge it and carry on.";
}
function deadline(signal, ms, task, error = new DOMException("Probe timed out", "TimeoutError")) {
	const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(error), ms), combined = AbortSignal.any([signal, ctrl.signal]);
	let run;
	try {
		run = task(combined);
	} catch (thrown) {
		clearTimeout(timer);
		return Promise.reject(thrown);
	}
	return new Promise((resolve, reject) => {
		const stop = () => {
			clearTimeout(timer);
			combined.removeEventListener("abort", onAbort);
		};
		const onAbort = () => {
			stop();
			reject(combined.reason);
		};
		if (combined.aborted) onAbort();
		else combined.addEventListener("abort", onAbort, { once: true });
		run.then((v) => {
			stop();
			resolve(v);
		}, (r) => {
			stop();
			reject(r);
		});
	});
}
var ReplaceProcess = class extends Error {
	saved;
	next;
	original;
	constructor(saved, next, original) {
		super(copy.error.processDisconnected);
		this.saved = saved;
		this.next = next;
		this.original = original;
	}
};
var Retired = class extends AgyError {
	constructor() {
		super(copy.error.processDisconnected);
	}
};
var AccountChanged = class extends AgyError {
	lost;
	constructor(lost) {
		super(lost ? copy.error.signInRequired : copy.error.signInChanged);
		this.lost = lost;
	}
};
var AccountChanging = class extends AgyError {
	constructor() {
		super(copy.error.signInChanging);
	}
};
var PromptSkipped = class extends Error {
	withdrawn;
	constructor(withdrawn) {
		super("ACP prompt was skipped before writing");
		this.withdrawn = withdrawn;
	}
};
var FallbackTurnError = class extends AgyError {
	code;
	constructor(code) {
		super(TURN_FOLDER_MESSAGES[code]);
		this.code = code;
	}
};
var TurnProviderError = class extends AgyError {
	connectionLost;
	constructor(message, connectionLost) {
		super(message);
		this.connectionLost = connectionLost;
	}
};
var UnconfirmedSignInRequired = class extends Error {
	causeError;
	fallbackError;
	constructor(causeError, fallbackError) {
		super();
		this.causeError = causeError;
		this.fallbackError = fallbackError;
	}
};
var isAmbiguousSignInError = (err) => err instanceof UnconfirmedSignInRequired || isNoBrowserError(err) || err instanceof AcpError && err.method !== "logout" && !verificationChallenge(err) && err.code === -32e3 && !AUTH_GRANT_RE.test(acpErrorText(err));
function createRuntime(host, account, kit, store, activity, signInLink = "") {
	const members = /* @__PURE__ */ new Map(), processes = /* @__PURE__ */ new Set(), warm = /* @__PURE__ */ new Map();
	const runs = /* @__PURE__ */ new Set(), reservations = /* @__PURE__ */ new Set(), listeners = /* @__PURE__ */ new Set();
	const lanes = /* @__PURE__ */ new Map(), tools = /* @__PURE__ */ new Map(), newSessions = /* @__PURE__ */ new Set();
	const savedCache = /* @__PURE__ */ new Map(), savedRevs = /* @__PURE__ */ new Map(), savedStoreRev = /* @__PURE__ */ new Map();
	const conversationCache = /* @__PURE__ */ new Map();
	const hookProcs = /* @__PURE__ */ new Map(), bridgeAbort = new AbortController();
	const readLimit = slots(8), setupFolder = host.setupFolder?.bind(host) ?? account.setupFolder;
	let disposed = false, hookBridge = INITIAL_HOOK_BRIDGE;
	const upgradeProcDiskFull = (proc, err, signal) => {
		if (!isCrashLogCandidate(err)) return Promise.resolve(err);
		if (proc?.crashProbe && proc.crashProbe.error === err) return signal ? withSignal(proc.crashProbe.promise, signal) : proc.crashProbe.promise;
		return upgradeDiskFull(setupFolder, proc?.folder?.folder, err, signal);
	};
	const readFile = (path, cwd, signal) => readLimit(() => host.read(path, cwd), signal);
	const files = new SessionFilesReader(host.sessionFiles, host.read ? readFile : void 0);
	const changed = () => {
		for (const cb of listeners) cb();
	};
	const warmOf = (m, k) => warm.get(laneKey(m, k));
	const findRuns = (m, k) => [...runs].filter((r) => sameLane(r, m, k));
	const hasRun = (m, k) => {
		for (const r of runs) if (sameLane(r, m, k)) return true;
		return false;
	};
	const hasRes = (m, k) => {
		for (const r of reservations) if (sameLane(r, m, k)) return true;
		return false;
	};
	const writeSaved = (sk, value, job, onFail) => {
		const rev = (savedRevs.get(sk) ?? 0) + 1, had = savedCache.has(sk), prev = savedCache.get(sk);
		savedRevs.set(sk, rev);
		savedCache.set(sk, value);
		savedStoreRev.delete(sk);
		return job.then((ok) => {
			if (!ok) {
				if (savedRevs.get(sk) === rev) {
					savedStoreRev.delete(sk);
					if (had) savedCache.set(sk, prev);
					else savedCache.delete(sk);
				}
				onFail?.();
			}
			return ok;
		});
	};
	const saved = (m, k) => {
		const sk = sessionKey(m, k);
		return savedCache.has(sk) ? savedCache.get(sk) ?? void 0 : readRecord(store, sk);
	};
	const save = (m, k, row) => writeSaved(sessionKey(m, k), row, store.set(sessionKey(m, k), JSON.stringify(row)));
	const forget = (m, k, id) => {
		if (id !== void 0 && saved(m, k)?.id !== id) return Promise.resolve(true);
		const job = writeSaved(sessionKey(m, k), null, store.remove(sessionKey(m, k)), changed);
		changed();
		return job;
	};
	async function readSaved(m, k, signal) {
		const sk = sessionKey(m, k), storeRev = store.revision?.();
		if (storeRev !== void 0 && savedStoreRev.get(sk) === storeRev && savedCache.has(sk)) return savedCache.get(sk) ?? void 0;
		const rev = savedRevs.get(sk) ?? 0;
		store.get(sk);
		const revBefore = store.revision?.();
		try {
			const parsed = parseJson(await withSignal(store.read(sk), signal));
			if ((savedRevs.get(sk) ?? 0) !== rev) return saved(m, k);
			savedCache.set(sk, parsed ?? null);
			if (revBefore !== void 0 && store.revision?.() === revBefore) savedStoreRev.set(sk, revBefore);
			return parsed;
		} catch (err) {
			signal?.throwIfAborted();
			warning("session read")(err);
			return saved(m, k);
		}
	}
	const patchSaved = (s, fn) => {
		const row = saved(s.member, s.key), next = row?.id === s.id ? fn(row) : void 0;
		if (next) save(s.member, s.key, next);
	};
	const clearDigest = (s) => patchSaved(s, (r) => {
		if (r.lastInstructionsDigest === void 0) return;
		const next = { ...r };
		delete next.lastInstructionsDigest;
		return next;
	});
	const saveCost = (s) => patchSaved(s, (r) => s.cost !== void 0 && s.cost > 0 && r.lastUsdCost !== s.cost ? {
		...r,
		lastUsdCost: s.cost
	} : void 0);
	const hasSibling = (p, id) => p.active > 1 || p.sessions.size > (p.sessions.has(id) ? 1 : 0);
	const touchWarm = (s) => {
		warm.delete(s.lane);
		warm.set(s.lane, s);
	};
	const invalidateBaseline = (s) => {
		s.baselineAbort?.abort();
		s.baselineAbort = void 0;
	};
	const setTitle = (s, v) => {
		if (typeof v !== "string" || !v.trim() || !s.named) return;
		const cb = s.named;
		s.named = void 0;
		cb(v.trim());
	};
	const learn = (s, v, fallback) => {
		if (!Array.isArray(v)) return;
		s.options = v;
		if (s.lastLearnedOptions === v && s.lastLearnedFallback === fallback) return;
		s.lastLearnedOptions = v;
		s.lastLearnedFallback = fallback;
		account.learn(s.proc.auth, s.options, fallback);
	};
	const assigned = (m, place) => place ? host.conversationFolder?.(m, {
		channelId: place.channel,
		...place.root && { root: place.root }
	}) : void 0;
	const viable = (s, proc, row, cwd, conv, period, quiet = false) => canReuseWarm({
		ctrl: s.ctrl,
		sessionId: s.id,
		sameProcess: s.proc === proc,
		processConnected: proc.rpc.connected,
		processPhase: proc.phase,
		serverClosed: !!s.serverClosed,
		identity: s.proc.identity,
		cwd: s.cwd,
		conversation: s.meta,
		openWirePrompts: s.openWirePrompts,
		hasLiveWirePrompt: (at, carry) => s.hasLiveWirePrompt(at, carry),
		hasOutlivingSteer: s.hasOutlivingSteer,
		openHooks: s.openHooks
	}, {
		savedSessionId: row?.id,
		identity: proc.identity,
		cwd,
		conversation: conv,
		wakePeriod: period,
		requireQuiet: quiet
	});
	const handleMetaFrame = (s, data) => {
		if (data.sessionUpdate === "available_commands_update") s.commands = commands(data.availableCommands);
		if (data.sessionUpdate === "session_info_update") {
			setTitle(s, data.title);
			return true;
		}
		return false;
	};
	const clearAssistantText = (s) => {
		s.lastAssistantText = "";
		s.resetAssistantText = false;
		s.lastAssistantTextCapped = false;
		s.assistantLeak = createLeakScanner();
	};
	const appendAssistantChunk = (s, chunk, stripLeadingNl) => {
		if (!chunk) return false;
		if (Boolean(s.lastAssistantText && !s.resetAssistantText)) {
			if (!s.lastAssistantTextCapped) {
				const combined = s.lastAssistantText + chunk;
				s.lastAssistantText = cut(combined, 16384);
				if (combined.length >= 16384) s.lastAssistantTextCapped = true;
			}
			return true;
		}
		const normalized = stripLeadingNl ? chunk.replace(/^(?:\r?\n)+/, "") : chunk;
		if (!normalized.trim()) return false;
		s.lastAssistantText = cut(normalized, 16384);
		s.resetAssistantText = false;
		s.lastAssistantTextCapped = normalized.length >= 16384;
		return true;
	};
	const flushAssistantText = (s) => {
		const leak = s.assistantLeak;
		if (leak.mode === "text" && leak.held && !(leak.heldBlank && !(s.lastAssistantText && !s.resetAssistantText))) appendAssistantChunk(s, leak.held, leak.afterLeak);
		s.assistantLeak = createLeakScanner();
	};
	const readAssistantText = (s) => {
		const leak = s.assistantLeak;
		if (leak.mode !== "text" || !leak.held) return s.lastAssistantText;
		if (Boolean(s.lastAssistantText && !s.resetAssistantText)) return s.lastAssistantTextCapped ? s.lastAssistantText : cut(s.lastAssistantText + leak.held, 16384);
		if (leak.heldBlank) return s.lastAssistantText;
		const normalized = leak.afterLeak ? leak.held.replace(/^(?:\r?\n)+/, "") : leak.held;
		return normalized.trim() ? cut(normalized, 16384) : s.lastAssistantText;
	};
	const trackAssistantText = (s, data) => {
		const kind = data.sessionUpdate;
		if ((kind === "agent_message" || kind === "agent_message_chunk") && typeof data.content?.text === "string" && data.content.text) s.assistantLeak = stepLeakScanner(s.assistantLeak, data.content.text, 0, () => Boolean(s.lastAssistantText && !s.resetAssistantText), (text, stripLeadingNl) => appendAssistantChunk(s, text, stripLeadingNl), void 0, 0).state;
		else if (kind === "tool_call") {
			flushAssistantText(s);
			s.resetAssistantText = true;
		}
	};
	const parkFrame = (s, data, fallback) => {
		if (data.sessionUpdate === "config_option_update") learn(s, data.configOptions, fallback);
		else if (data.sessionUpdate !== "available_commands_update" && data.sessionUpdate !== "current_mode_update") {
			invalidateBaseline(s);
			s.ctrl.onFrame(now(), data);
		}
	};
	const trackTool = (m, task) => {
		const pending = tools.get(m) ?? /* @__PURE__ */ new Set();
		tools.set(m, pending);
		pending.add(task);
		return task.finally(() => {
			pending.delete(task);
			if (!pending.size) tools.delete(m);
		});
	};
	const releaseHeld = (s, active) => {
		s.proc.rpc.holdPermissions(s.id);
		for (const rel of [...s.heldPermissions]) rel(active);
		for (const call of [...s.heldCalls.values()]) call.release(active);
	};
	const teardownSlot = (s) => {
		saveCost(s);
		invalidateBaseline(s);
		s.baselineTask = void 0;
		s.mcpReady?.abort.abort();
		s.mcpReady = void 0;
		releaseHeld(s, false);
		s.hookEffects.clear();
		s.pendingHookNotices.length = 0;
		s.outlivingSteers = 0;
		s.wirePrompts.clear();
		s.openHooks = 0;
		clearAssistantText(s);
		s.hookNotice = s.hookActivity = s.hookContinued = void 0;
		s.disconnect = s.handler = s.tools = s.frame = s.progress = s.named = void 0;
	};
	const cancelReservations = (m, k) => {
		const matched = [...reservations].filter((r) => (m === void 0 || r.member === m) && (k === void 0 || r.key === k));
		for (const r of matched) r.cancel();
		for (const r of matched) r.flush?.();
	};
	const resultFor = (run, d, res) => run.owner === d || !res.ok || res.stopped ? res : { ok: res.ok };
	const cancelNative = (s) => {
		if (!disposed && s.proc.rpc.connected) s.proc.rpc.notify("session/cancel", { sessionId: s.id }).catch((err) => {
			if (!disposed) warning("cancel")(err);
		});
	};
	const finishRec = (rec, outcome, error, term, keepCommands) => rec({
		type: "finish",
		outcome,
		...error && { error },
		...term && { terminalizeSubagents: true },
		...keepCommands && { keepCommands: true }
	});
	const closeUnhealthy = (s) => closeSlot(s, "unhealthy");
	function closeIdle(p) {
		if (!p.rpc.connected || p.phase === "closed" || p.active) return;
		let parked = false;
		for (const s of warm.values()) if (s.proc === p && s.ctrl.phase !== "closed") {
			parked = true;
			break;
		}
		if (p.phase === "retiring" && parked) return;
		if (p.phase !== "retiring" && p.phase !== "draining_leaked" && (parked || isProcessInUse(p, runs, reservations))) return;
		closeRpc(p.rpc);
	}
	function evict(p, reason) {
		for (const s of warm.values()) if (s.proc === p && s.ctrl.parked) closeSlot(s, reason);
	}
	function leak(p) {
		if (!p.rpc.connected || p.phase === "draining_leaked") return;
		p.phase = "draining_leaked";
		evict(p, "unhealthy");
		closeIdle(p);
	}
	function closeSlot(s, reason) {
		if (s.ctrl.phase !== "closing" && s.ctrl.phase !== "closed") s.ctrl.requestClose(reason);
		return s.close ?? Promise.resolve();
	}
	function disposeSlot(s) {
		if (s.close) return s.close;
		const { proc, lane, id, caps, server } = s;
		teardownSlot(s);
		s.close = Promise.resolve().then(async () => {
			await closeNative(proc, caps, id);
			if (server) await server.close().catch(warning("tools close"));
			s.ctrl.markClosed();
			if (warm.get(lane) === s) warm.delete(lane);
			if (proc.sessions.get(id) === s) {
				proc.sessions.delete(id);
				proc.updating.delete(id);
			}
			closeIdle(proc);
			if (!disposed) changed();
		});
		return s.close;
	}
	function parkWait(s, setup, settle, signal) {
		if (signal?.aborted) return Promise.resolve(settle(false));
		return new Promise((resolve) => {
			let settled = false, cleanup;
			const done = (active, cancelled = false) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				signal?.removeEventListener("abort", onAbort);
				cleanup?.();
				if (cancelled) s.ctrl.onHeldCancelled(now(), crypto.randomUUID(), s.heldPermissions.size > 0 || s.heldCalls.size > 0);
				resolve(settle(active));
			};
			const onAbort = () => done(false, true);
			const timer = setTimeout(() => done(false), PARK_REQUEST_MS);
			signal?.addEventListener("abort", onAbort, { once: true });
			cleanup = setup(done);
			invalidateBaseline(s);
			s.ctrl.onHeldRequest(now());
		});
	}
	function held(s, message, id) {
		const prev = s.heldCalls.get(id);
		if (prev) return prev.result;
		let entry;
		const result = parkWait(s, (done) => {
			entry = {
				release: done,
				result: Promise.resolve()
			};
			s.heldCalls.set(id, entry);
			return () => {
				if (s.heldCalls.get(id) === entry) s.heldCalls.delete(id);
			};
		}, (active) => active && s.tools ? s.tools(message, true).catch(() => mcpError(id)) : mcpError(id));
		entry.result = result;
		return result;
	}
	function holdPermission(s, signal) {
		if (!(s.ctrl.parked || s.ctrl.phase === "acquiring") || !s.ctrl.parking?.supportsWake) return Promise.resolve(false);
		return parkWait(s, (done) => {
			s.heldPermissions.add(done);
			return () => {
				s.heldPermissions.delete(done);
			};
		}, (active) => active, signal);
	}
	function captureBaseline(s, includeUser) {
		if (!host.sessionFiles || disposed) return;
		const task = (s.baselineTask ?? Promise.resolve()).then(async () => {
			if (s.close || disposed || s.baselineTask !== task) return;
			const stop = new AbortController();
			s.baselineAbort = stop;
			try {
				const next = await deadline(stop.signal, HOLD_PROBE_TIMEOUT_MS, (sig) => files.baseline(s.id, s.cwd, sig, includeUser));
				if (next && !stop.signal.aborted) s.baseline = mergePendingReplyBaseline(s.baseline, next);
			} catch {
				return;
			} finally {
				if (s.baselineAbort === stop) s.baselineAbort = void 0;
			}
		});
		s.baselineTask = task;
		task.finally(() => {
			if (s.baselineTask === task) s.baselineTask = void 0;
		});
	}
	function park(s, carry, wakes) {
		saveCost(s);
		s.tools = s.handler = s.disconnect = s.progress = void 0;
		flushAssistantText(s);
		s.resetAssistantText = true;
		const supportsWake = !!host.wake && supportsPostPromptStream(s.proc.version);
		s.proc.rpc.holdPermissions(s.id, supportsWake ? (signal) => holdPermission(s, signal) : void 0);
		s.frame = (frame) => {
			if (!handleMetaFrame(s, frame)) parkFrame(s, frame);
		};
		touchWarm(s);
		s.ctrl.park(now(), crypto.randomUUID(), carry, wakes, supportsWake);
		changed();
	}
	function parkAfter(s, healthy, signal, carry, wakes, run) {
		const at = now();
		const needsWake = hasParkedWork(carry, at) || [...carry.tools.values()].some((t) => t.detached !== "released" && (t.status === "running" || t.status === "in_progress"));
		if (disposed || !healthy || signal.aborted || !s.place || run?.ephemeral || s.serverClosed || !s.proc.rpc.connected || warm.get(s.lane) !== s || !s.caps.sessionCapabilities?.close || s.proc.phase !== "ready" && !(s.proc.phase === "retiring" && hasCarryoverRetiringWork(carry, {
			liveWirePrompt: s.hasLiveWirePrompt(at, carry),
			hasOutlivingSteer: s.hasOutlivingSteer,
			openHooks: s.openHooks
		}, at)) || needsWake && !host.wake) return false;
		if (run?.place && run.owner) {
			s.place = run.place;
			s.agent = run.owner.agent;
			s.wakeRoot = targetRoot(run.owner, run.place);
		}
		park(s, carry, wakes);
		return true;
	}
	function reserve(lane) {
		const previous = lanes.get(lane);
		let release;
		const gate = new Promise((r) => {
			release = () => r();
		});
		lanes.set(lane, gate);
		gate.then(() => {
			if (lanes.get(lane) === gate) lanes.delete(lane);
		});
		return {
			previous,
			release
		};
	}
	function enqueue(member, key, outer, flags, exec, reserved) {
		const lane = reserved ?? reserve(laneKey(member, key)), stop = new AbortController(), signal = anySig(stop.signal, outer);
		const run = {
			member,
			key,
			started: now(),
			renewalAtStart: account.renewals,
			verificationAtStart: account.verificationSeq,
			stop,
			reply: NO_REPLY,
			...flags,
			result: Promise.resolve(stopped)
		};
		const previous = lane.previous?.catch(() => void 0);
		runs.add(run);
		run.result = exec(run, signal, previous ? withSignal(previous, signal) : void 0).finally(() => {
			runs.delete(run);
			for (const p of processes) if (p.member === member) closeIdle(p);
			changed();
		});
		(previous ? Promise.allSettled([previous, run.result]) : run.result).then(lane.release, lane.release);
		return run;
	}
	function failureInfo(err, generation) {
		const errorCode = turnFolderErrorCode(err);
		const verification = !errorCode ? verificationChallenge(err) : void 0;
		if (verification && generation !== void 0) account.noteVerification(generation, verification.url);
		const authOffline = !errorCode && !verification && err instanceof AuthOfflineError;
		const signIn = !errorCode && !verification && !authOffline && isSignInRequired(err), cleared = signIn && generation !== void 0 ? account.invalidate(generation) : void 0;
		const signedOut = signIn || err instanceof AccountChanged && err.lost;
		const detail = signIn ? signInDetail(err) : "";
		const exitFailure = err instanceof ProcessExited ? classifyProcessExit(err.code, err.stderr) : void 0;
		const wrongArch = !exitFailure && isWrongArchError(err);
		const permDenied = !exitFailure && !wrongArch && isPermissionDeniedError(err);
		const mcpInit = isMcpInitFailure(err);
		const diskFull = !exitFailure && !wrongArch && !permDenied && !mcpInit && isDiskFullError(err);
		const acpQuota = !errorCode && !verification && !signIn && !authOffline && err instanceof AcpError && err.code === -32003 ? classifyAcpRpcError(err.code, err.data, acpErrorText(err), now()) : void 0;
		const base = errorCode ? err instanceof Error && err.message ? err.message : TURN_FOLDER_MESSAGES[errorCode] : verification ? copy.error.accountVerification : authOffline ? copy.error.authOffline : signIn ? detail ? `${copy.error.signInRequired} ${detail}` : copy.error.signInRequired : exitFailure ? exitFailure.message : wrongArch ? copy.error.wrongArchitecture : permDenied ? copy.error.permissionDenied : mcpInit ? copy.error.mcpServerInitFailed : diskFull ? copy.error.diskFull : acpQuota ? acpQuota.message : err instanceof AgyError ? err.message : copy.error.turnFailed;
		const message = errorCode ? base : copy.error.withSettingsLink(base, signInLink);
		const failedModel = err instanceof ModelUnavailableError ? err.model.trim() : "";
		const acpText = err instanceof AcpError ? acpErrorText(err) : "";
		return {
			message,
			errorCode,
			signedOut,
			connectionLost: !signedOut && !verification && !errorCode && (authOffline || (err instanceof TurnProviderError ? err.connectionLost : err instanceof AcpError ? !acpQuota && !exitFailure && !wrongArch && !permDenied && !mcpInit && !diskFull && !hasHttpStatus(acpText, void 0, err.data) && isConnectionLostMessage(acpText) : isConnectionLostMessage(base))),
			failedModel: failedModel && failedModel.length <= 200 ? failedModel : void 0,
			notify: !(err instanceof AccountChanged || err instanceof AccountChanging || signIn && cleared === false),
			stopped: err instanceof AccountChanged && !err.lost
		};
	}
	async function resolveUnconfirmedSignIn(err, generation, signal) {
		if (!isAmbiguousSignInError(err)) return err;
		if (signal?.aborted || disposed) return err;
		const fallback = err instanceof UnconfirmedSignInRequired && err.fallbackError !== void 0 ? err.fallbackError : new AgyError(copy.error.turnFailed);
		if (generation !== void 0 && generation !== account.generation) return new AccountChanged(account.lastChange === "lost");
		if (generation === void 0) return fallback;
		const status = await account.confirmSignedOut(generation, signal);
		if (signal?.aborted || disposed) return err;
		if (generation !== account.generation) return new AccountChanged(account.lastChange === "lost");
		if (status === "offline") return new AuthOfflineError();
		if (status === "signed-out") return err instanceof UnconfirmedSignInRequired ? err.causeError : err;
		return fallback;
	}
	function scanMcp(proc, signal) {
		const path = proc.profile;
		if (!path || !host.read || !host.mcpWait) return;
		return withSignal(readFile(path + "/config/mcp_config.json", path, signal), signal).then((bytes) => {
			const text = new TextDecoder().decode(bytes);
			return {
				names: mcpServerNames(text).filter((n) => n !== "buzz"),
				buzz: hasUserBuzzMcp(text)
			};
		}, () => ({
			names: [],
			buzz: false
		}));
	}
	function placeKey(member, place) {
		const { channelId: channel, root } = place;
		if (!root || members.get(member)?.scope === "channel" && !place.isolated) return channel;
		const thread = `${channel}/${root}`;
		if (place.isolated || saved(member, thread) || hasRun(member, thread)) return thread;
		if (findRuns(member, channel).some((r) => r.whole)) return channel;
		const row = saved(member, channel);
		return row && row.wholeUnderThreadScope !== false ? channel : thread;
	}
	function newSlot(proc, caps, run, delivery, cwd, meta, result, server) {
		const lane = laneKey(run.member, run.execKey ?? run.key), { id, previous, opened, mcp } = result;
		const metrics = proc.openingMetrics.get(id), savedCost = previous?.lastUsdCost;
		proc.openingMetrics.delete(id);
		const ctrl = new WarmController({
			requestWake: (period) => {
				const place = slot.place;
				if (!host.wake || !place) return;
				const current = () => !disposed && warm.get(lane) === slot && ctrl.isCurrentWake(period, true);
				const drop = () => {
					if (warm.get(lane) === slot) ctrl.onWakeDropped(period);
				};
				const payload = {
					channel: place.channel,
					...slot.wakeRoot ? { root: slot.wakeRoot } : place.topLevel ? { topLevel: true } : {},
					text: copy.activity.backgroundWake + wakeStamp + period
				};
				Promise.resolve().then(() => current() ? host.wake(slot.member, payload, { current }) : void 0).then((res) => {
					if (res?.status === "dropped") drop();
				}, drop);
			},
			recordNotice: (notice) => {
				activity?.(slot.member, slot.key, {
					type: "notice",
					severity: "warning",
					title: notice.title,
					description: notice.description
				});
				if (notice.notifyThread && slot.place && slot.agent && !disposed) {
					const place = slot.wakeRoot && !slot.place.topLevel && !slot.place.root ? {
						...slot.place,
						root: slot.wakeRoot
					} : slot.place;
					kit.reply(slot.agent, place, copy.activity.wakeLimitThreadNotice(8)).catch(warning("wake notice"));
				}
			},
			probeLiveWork: (probe) => {
				const at = now();
				if (slot.hasLiveWirePrompt(at) || slot.hasOutlivingSteer || slot.openHooks > 0) {
					if (warm.get(lane) === slot) ctrl.onLiveWork(probe, at, "live");
					return;
				}
				const released = releasedCommands(slot.ctrl.parking?.carryover, at);
				const task = async (sig) => {
					if (slot.baselineTask) await withSignal(slot.baselineTask, sig);
					return files.live(id, sig, slot.baseline, proc.startedAt, now(), released, slot.turnPromptSentAt);
				};
				deadline(proc.rpc.gone, HOLD_PROBE_TIMEOUT_MS, task).catch(() => "unknown").then((work) => {
					if (warm.get(lane) === slot) ctrl.onLiveWork(probe, now(), work);
				});
			},
			closeSession: () => {
				disposeSlot(slot);
			}
		});
		const pending = proc.pendingSessions.get(id);
		proc.pendingSessions.delete(id);
		const slot = {
			member: run.member,
			key: run.key,
			lane,
			place: run.place,
			proc,
			id,
			caps,
			cwd,
			agent: delivery?.agent,
			meta,
			server,
			ctrl,
			options: Array.isArray(opened.configOptions) ? opened.configOptions : [],
			defaults: { ...previous?.defaults },
			commands: proc.updating.get(id),
			answeredModel: previous?.answeredModel,
			digest: previous?.lastInstructionsDigest,
			context: metrics?.context,
			cost: metrics?.cost ?? (savedCost !== void 0 && Number.isFinite(savedCost) && savedCost >= 0 ? savedCost : void 0),
			compactions: metrics?.compactions ?? 0,
			coveredCompactions: 0,
			modelBound: false,
			mcpReady: mcp ? startMcpWait(id, mcp, proc.rpc.gone) : void 0,
			hookEffects: pending?.hookEffects ?? /* @__PURE__ */ new Map(),
			pendingHookNotices: pending?.notices ?? [],
			lastAssistantText: pending?.lastAssistantText ?? "",
			resetAssistantText: pending?.resetAssistantText ?? false,
			lastAssistantTextCapped: pending?.lastAssistantTextCapped ?? false,
			assistantLeak: pending?.assistantLeak ?? createLeakScanner(),
			heldCalls: /* @__PURE__ */ new Map(),
			heldPermissions: /* @__PURE__ */ new Set(),
			outlivingSteers: 0,
			get hasOutlivingSteer() {
				return this.outlivingSteers > 0;
			},
			wirePrompts: /* @__PURE__ */ new Set(),
			get openWirePrompts() {
				return this.wirePrompts.size;
			},
			hasLiveWirePrompt(at = now(), carry = ctrl.parking?.carryover) {
				if (!this.wirePrompts.size) return false;
				const rel = releasedCommands(carry, at)?.toolIds;
				for (const entry of this.wirePrompts) if (!entry.detachedTools?.size || !rel || ![...entry.detachedTools].every((tid) => rel.has(tid))) return true;
				return false;
			},
			openHooks: proc.openHooks.get(id) ?? 0
		};
		proc.sessions.set(id, slot);
		if (run.place && server && !run.ephemeral) warm.set(lane, slot);
		return slot;
	}
	async function withRoom(action, signal, needsProcess = false) {
		for (;;) {
			signal.throwIfAborted();
			try {
				return await action();
			} catch (err) {
				const warmSlots = !disposed && !signal.aborted && isRoomError(err) ? [...warm.values()] : void 0;
				const room = warmSlots && selectRoom(warmSlots, (s) => {
					if (!needsProcess) return true;
					if (isProcessInUse(s.proc, runs, reservations)) return false;
					for (const o of warmSlots) if (o !== s && o.proc === s.proc) return false;
					return true;
				});
				if (!room) throw err;
				await closeSlot(room, "evicted");
				if (room.proc.rpc.connected && needsProcess) throw err;
				if (!room.proc.rpc.connected) await withSignal(room.proc.rpc.close(), AbortSignal.timeout(5e3)).catch(() => void 0);
			}
		}
	}
	async function authenticate(proc, signal) {
		try {
			await proc.rpc.call("authenticate", { methodId: proc.authMethod ?? proc.auth.method }, signal);
		} catch (err) {
			const offline = await upgradeAuthOffline(setupFolder, proc.folder?.folder, err, signal);
			if (offline instanceof AuthOfflineError) throw offline;
			if (usesBrowser(proc.auth.method) && signal.reason instanceof SetupTimeoutError) throw new SignInRequired();
			throw authFailure(err);
		}
	}
	async function reauthenticate(proc, signal) {
		return withSignal(proc.authenticating ??= deadline(proc.rpc.gone, 12e4, (s) => authenticate(proc, s), new SetupTimeoutError()).finally(() => {
			proc.authenticating = void 0;
		}), signal);
	}
	async function handleHookBridge(message) {
		const req = parseHookBridgeRequest(message);
		if (!req) return {
			jsonrpc: "2.0",
			id: message?.id ?? null,
			error: {
				code: -32601,
				message: "Method not found"
			}
		};
		const proc = hookProcs.get(req.secret);
		if (!proc) return {
			jsonrpc: "2.0",
			id: req.id,
			error: {
				code: -32600,
				message: "Unknown hook caller"
			}
		};
		if (disposed || hookBridge.phase !== "open" || hookBridge.server.url !== proc.hookUrl) return req.event === "pre" ? HOOK_BRIDGE_UNAVAILABLE_PRE : HOOK_EMPTY;
		const convId = typeof req.input.conversationId === "string" ? req.input.conversationId : "";
		const rootId = typeof req.input.rootConversationId === "string" ? req.input.rootConversationId : "";
		const exact = convId ? proc.sessions.get(convId) : void 0;
		const parent = !exact && rootId ? proc.sessions.get(rootId) : void 0;
		const fallbackParent = !exact && !parent && convId && !rootId && proc.sessions.size === 1 ? proc.sessions.values().next().value : void 0;
		const pendingExact = !exact && !parent && !fallbackParent && convId ? proc.pendingSessions.get(convId) : void 0;
		const pendingParent = !exact && !parent && !fallbackParent && !pendingExact && rootId ? proc.pendingSessions.get(rootId) : void 0;
		const session = exact ?? parent ?? fallbackParent;
		const pending = pendingExact ?? pendingParent;
		const target = session ?? pending;
		const isSubagent = !!(parent ?? fallbackParent ?? pendingParent) && !!convId;
		if (!target) return req.event === "pre" ? HOOK_SESSION_UNAVAILABLE_PRE : HOOK_EMPTY;
		const scopeId = convId || target.id;
		const queueEffect = (effect) => {
			if (!effect) return;
			const prev = target.hookEffects.get(scopeId) ?? EMPTY_HOOK_EFFECTS;
			const next = queueHookEffects(prev, effect);
			if (next !== prev) target.hookEffects.set(scopeId, next);
			if (effect.terminateReason !== void 0) {
				const live = session ?? proc.sessions.get(target.id);
				if (live) {
					if (live.hookNotice) live.hookNotice(effect.terminateReason, !isSubagent);
					else live.pendingHookNotices.push(effect.terminateReason);
				} else if (pending) pending.notices.push(effect.terminateReason);
			}
		};
		if (req.event === "preinv") {
			const current = target.hookEffects.get(scopeId);
			if (!current) return HOOK_EMPTY;
			const { next, response } = drainPreInvocation(current);
			if (next === EMPTY_HOOK_EFFECTS) target.hookEffects.delete(scopeId);
			else target.hookEffects.set(scopeId, next);
			return response;
		}
		const setHooks = (count) => {
			if (count > 0) proc.openHooks.set(target.id, count);
			else proc.openHooks.delete(target.id);
			const live = proc.sessions.get(target.id);
			if (live) live.openHooks = Math.max(0, count);
			return live;
		};
		const beginHook = () => {
			setHooks((proc.openHooks.get(target.id) ?? 0) + 1)?.hookActivity?.(false);
		};
		const endHook = () => {
			const next = Math.max(0, (proc.openHooks.get(target.id) ?? 0) - 1);
			const live = setHooks(next);
			live?.hookActivity?.(true);
			if (!next && !disposed && live && proc.phase === "retiring" && warm.get(live.lane) === live && live.ctrl.parked && isQuietSlot(live)) closeSlot(live, "replaced");
		};
		const dispatch = async (event, input) => {
			try {
				return {
					ok: true,
					output: await host.dispatchHook(event, input, {
						agent: target.member,
						session: target.id
					})
				};
			} catch (err) {
				warning(`${event} hook`)(err);
				return {
					ok: false,
					output: void 0
				};
			}
		};
		const transcriptPath = typeof req.input.transcriptPath === "string" && req.input.transcriptPath ? req.input.transcriptPath : void 0;
		beginHook();
		try {
			if (req.event === "stop") {
				if (!isSubagent) {
					if (session?.compacting) return HOOK_EMPTY;
					const lastAssistant = readAssistantText(target);
					const res = await dispatch("Stop", {
						session_id: target.id,
						cwd: target.cwd,
						hook_event_name: "Stop",
						...transcriptPath && { transcript_path: transcriptPath },
						stop_hook_active: req.input.continuationActive === true,
						...lastAssistant && { last_assistant_message: lastAssistant }
					});
					const translated = res.ok ? translateStopOutput(res.output, req.input) : HOOK_EMPTY;
					const textTarget = session ?? proc.sessions.get(target.id) ?? target;
					if (translated.decision === "continue") {
						clearAssistantText(textTarget);
						await (session ?? proc.sessions.get(target.id))?.hookContinued?.();
					} else textTarget.hookEffects.delete(scopeId);
					return translated;
				}
				if (convId) {
					const res = await dispatch("SubagentStop", {
						session_id: target.id,
						agent_id: convId,
						cwd: target.cwd,
						hook_event_name: "SubagentStop",
						...transcriptPath && { transcript_path: transcriptPath },
						stop_hook_active: req.input.continuationActive === true
					});
					const translated = res.ok ? translateStopOutput(res.output, req.input) : HOOK_EMPTY;
					if (translated.decision !== "continue") target.hookEffects.delete(scopeId);
					return translated;
				}
				return HOOK_EMPTY;
			}
			const rawTool = extractAgyToolCall(req.input);
			if (req.event === "pre" && !rawTool.name) return HOOK_BRIDGE_UNAVAILABLE_PRE;
			const { toolName, toolInput, rewrite } = normalizeHookTool(rawTool.name, rawTool.args);
			const toolUseId = rawTool.id;
			if (req.event === "pre") {
				const pendingTerminate = target.hookEffects.get(scopeId)?.terminateReason;
				if (pendingTerminate !== void 0) return {
					decision: "deny",
					reason: pendingTerminate || "Turn terminated by Buzz hook"
				};
				const res = await dispatch("PreToolUse", {
					session_id: target.id,
					cwd: target.cwd,
					hook_event_name: "PreToolUse",
					...transcriptPath && { transcript_path: transcriptPath },
					tool_name: toolName,
					tool_input: toolInput,
					...toolUseId && { tool_use_id: toolUseId }
				});
				if (!res.ok) return HOOK_DISPATCH_FAILED_PRE;
				const translated = translatePreToolUseOutput(res.output, rewrite, toolInput);
				queueEffect(translated.effect);
				return translated.agy;
			}
			const errorText = typeof req.input.error === "string" && req.input.error.trim() ? req.input.error : void 0;
			const event = errorText ? "PostToolUseFailure" : "PostToolUse";
			const res = await dispatch(event, {
				session_id: target.id,
				cwd: target.cwd,
				hook_event_name: event,
				...transcriptPath && { transcript_path: transcriptPath },
				tool_name: toolName,
				tool_input: toolInput,
				...toolUseId && { tool_use_id: toolUseId },
				...errorText ? { error: errorText } : { tool_response: extractAgyPostToolResult(req.input) }
			});
			if (res.ok) queueEffect(translatePostToolUseOutput(res.output));
			return HOOK_EMPTY;
		} finally {
			endHook();
		}
	}
	async function ensureHookBridge(signal) {
		const currentBridge = () => hookBridge;
		const state = currentBridge();
		if (disposed || state.phase === "closed") return;
		if (state.phase === "open") return state.server;
		if (state.phase === "opening") return withSignal(state.opening, signal);
		let opening;
		opening = (async () => {
			try {
				const srv = await deadline(bridgeAbort.signal, 3e4, (sig) => withRoom(() => {
					const serve = host.serve(handleHookBridge, { sharedSession: true });
					serve.then((s) => sig.aborted ? s.close() : void 0).catch(warning("hooks close"));
					return serve;
				}, sig), new SetupTimeoutError());
				const entry = {
					url: srv.url,
					token: extractBearerToken(srv.headers) ?? "",
					close: srv.close
				};
				const cur = currentBridge();
				if (disposed || cur.phase !== "opening" || cur.opening !== opening) {
					await srv.close().catch(warning("hooks close"));
					return;
				}
				hookBridge = {
					phase: "open",
					server: entry
				};
				srv.closed.then(() => {
					const cur = currentBridge();
					if (cur.phase === "open" && cur.server === entry) {
						hookBridge = INITIAL_HOOK_BRIDGE;
						for (const p of processes) if (p.hookUrl === entry.url && p.phase !== "closed" && p.phase !== "draining_leaked") {
							const wasStarting = p.phase === "starting";
							p.phase = "draining_leaked";
							evict(p, "unhealthy");
							if (!wasStarting) closeIdle(p);
						}
					}
				});
				return entry;
			} catch (err) {
				const cur = currentBridge();
				if (cur.phase === "opening" && cur.opening === opening) hookBridge = INITIAL_HOOK_BRIDGE;
				throw err;
			}
		})();
		opening.catch(warning("hooks open"));
		hookBridge = {
			phase: "opening",
			opening
		};
		return withSignal(opening, signal);
	}
	async function initialize(proc, cwd, savedRow) {
		return deadline(proc.rpc.gone, 12e4, async (signal) => {
			let plan;
			if (account.folders && proc.lane !== void 0) {
				const row = proc.ephemeral ? void 0 : savedRow ? savedRow.value : await readSaved(proc.member, proc.lane, signal);
				const pendingPlan = account.folders.conversation(row?.identity === proc.identity ? row.id : void 0, !!proc.ephemeral);
				try {
					plan = await withSignal(pendingPlan, signal);
				} catch (err) {
					if (proc.ephemeral) pendingPlan.then((p) => account.release({
						folder: p.folder,
						bound: new Set(p.bound),
						ephemeral: p.ephemeral
					}), warning("ephemeral folder"));
					throw err;
				}
				proc.folder = {
					folder: plan.folder,
					bound: new Set(plan.bound),
					...plan.ephemeral && { ephemeral: true }
				};
				if (plan.clear) {
					const path = dataFolderPath(plan.folder);
					const obs = [...processes].filter((r) => r !== proc && r.folder && dataFolderPath(r.folder.folder) === path);
					const done = await withSignal(Promise.all(obs.map(async (o) => {
						const rejected = await o.rpc.close().then(() => false, () => true);
						return {
							exited: o.rpc.childExited,
							rejected
						};
					})), signal);
					if (account.hasUnconfirmedExit(path)) done.push({
						exited: false,
						rejected: false
					});
					if (!mayClear(done)) throw new AgyError(copy.error.profileFailed);
				}
			}
			const bridge = await ensureHookBridge(signal);
			if (!bridge) throw cancellation();
			const launch = await account.launch(proc.auth, signal, {
				extra: [
					"--process-per-session",
					"--dangerously-skip-permissions",
					"--add-dir",
					cwd
				],
				plan
			});
			const secret = crypto.randomUUID();
			proc.hookSecret = secret;
			proc.hookUrl = bridge.url;
			hookProcs.set(secret, proc);
			launch.env = {
				...launch.env,
				BUZZ_AGY_HOOK_URL: bridge.url,
				...bridge.token && { BUZZ_AGY_HOOK_TOKEN: bridge.token },
				BUZZ_AGY_HOOK_SECRET: secret
			};
			proc.profile = launch.profile;
			proc.startedAt = now();
			const hello = await withSignal(proc.rpc.start((id, opts) => withRoom(() => host.spawn(id, opts), signal, true), cwd, launch, proc.agent, { signal }), signal);
			const resolved = resolveAcpAuthMethod(proc.auth.method, hello);
			if (!resolved.ok) throw new AgyError(resolved.error);
			proc.authMethod = resolved.methodId;
			proc.version = typeof hello.agentInfo?.version === "string" ? hello.agentInfo.version : void 0;
			host.initialized?.(proc.version);
			if (disposed || !proc.rpc.connected) throw cancellation();
			if (proc.phase !== "starting" || hookBridge.phase !== "open" || hookBridge.server.url !== proc.hookUrl) {
				proc.phase = "draining_leaked";
				throw new Retired();
			}
			if (outdatedAcpVersion(proc.version)) throw new AgyError(copy.status.outdated(proc.version ?? ""));
			try {
				await authenticate(proc, signal);
			} catch (err) {
				if (isSignInRequired(err) && !(err instanceof SignInRequired && AUTH_GRANT_RE.test(err.detail)) && !(err instanceof AcpError && AUTH_GRANT_RE.test(acpErrorText(err)))) throw new UnconfirmedSignInRequired(err);
				throw err;
			}
			if (proc.phase !== "starting" || hookBridge.phase !== "open" || hookBridge.server.url !== proc.hookUrl) {
				proc.phase = "draining_leaked";
				throw new Retired();
			}
			proc.phase = "ready";
			return hello.agentCapabilities ?? {};
		}, new SetupTimeoutError());
	}
	async function startProcess(req) {
		const { member, key, cfg, authSignal: signal, run, agent, replacing, preferred, waking, cwdOverride, savedRow } = req;
		let cwd;
		if (cwdOverride) cwd = cwdOverride;
		else {
			if (run.folderFallback && !isWorkspaceValid(cfg.workspace)) throw new FallbackTurnError("fallback-workspace-unavailable");
			try {
				cwd = await withSignal(host.resolveDirectory(cfg.workspace), signal);
			} catch (err) {
				signal.throwIfAborted();
				if (run.folderFallback) throw new FallbackTurnError("fallback-workspace-unavailable");
				throw err;
			}
		}
		if (disposed) throw cancellation();
		const adm = turnAdmission({
			signedIn: account.signedIn(),
			operation: account.operation()
		});
		if (adm === "changing") throw new AccountChanging();
		if (adm === "signed-out") throw new SignInRequired();
		const { auth } = account.snapshot(), generation = account.generation, identity = procId(auth, cfg);
		const lane = account.folders ? key : void 0, wanted = members.get(member);
		if (wanted && wanted.workspace !== cfg.workspace) throw cancellation();
		const match = (p) => p.member === member && p.lane === lane && sameAgent(p.agent, agent) && p.rpc.connected;
		let proc = !replacing && preferred && match(preferred) && (foreground(preferred) || waking && preferred.phase === "retiring") ? preferred : replacing ? void 0 : [...processes].find((v) => match(v) && foreground(v));
		if (!proc && preferred && preferred.member === member && preferred.lane === lane && !sameAgent(preferred.agent, agent) && preferred.rpc.connected && !preferred.active) {
			closeRpc(preferred.rpc);
			evict(preferred, "replaced");
		}
		if (proc && (proc.generation !== generation || proc.identity !== identity)) {
			closeRpc(proc.rpc);
			evict(proc, "replaced");
			proc = void 0;
		}
		if (proc && proc.auth.method === "agent-platform" && needsAdcAgeRecycle(proc.version) && !waking && proc.phase === "ready" && now() - proc.startedAt >= 27e5) {
			if (!(isProcessInUse(proc, runs, reservations, run) || [...proc.sessions.values()].some((s) => s.ctrl.phase !== "closed" && !isQuietSlot(s)))) {
				retireProc(proc);
				for (const s of [...proc.sessions.values()]) if (s.ctrl.parked) closeSlot(s, "replaced");
				closeIdle(proc);
				proc = void 0;
			}
		}
		if (!proc) {
			const updates = updateStepsPlans();
			let created;
			const rpc = createAcp(({ sessionId, update, _meta }) => {
				if (!update || typeof update !== "object") return;
				created.resumingReset.get(sessionId)?.();
				const replay = _meta?.isReplay === true, child = multiplexedChildSessionId(sessionId, update);
				if (child !== void 0) {
					if (!replay) for (const s of created.sessions.values()) s.progress?.(child, update);
					return;
				}
				if (update.sessionUpdate === "available_commands_update") created.updating.set(sessionId, commands(update.availableCommands));
				const slot = created.sessions.get(sessionId);
				if (update.sessionUpdate === "usage_update" || update.sessionUpdate === "compaction_update" && update.status === "completed") {
					const m = slot ?? created.openingMetrics.get(sessionId) ?? {}, prev = m.context, c = usdCost(update);
					if (c !== void 0) m.cost = c;
					if (!replay && update.sessionUpdate === "usage_update" && Number.isFinite(update.used) && update.used > 0) m.context = update.used;
					if (isSilentCompaction(prev, m.context) || update.sessionUpdate === "compaction_update") {
						m.compactions = (m.compactions ?? 0) + 1;
						if (slot) clearDigest(slot);
					}
					if (!slot) created.openingMetrics.set(sessionId, m);
				}
				const data = updates(sessionId, update);
				if (!data) return;
				const textTarget = slot ?? created.pendingSessions.get(sessionId);
				if (textTarget && !replay) trackAssistantText(textTarget, data);
				slot?.frame?.(data, replay);
				if (!replay) {
					for (const s of created.sessions.values()) if (s !== slot) s.progress?.(sessionId, data);
				}
			}, (reason) => {
				const wasActive = created.active > 0 || created.phase === "starting";
				created.phase = "closed";
				processes.delete(created);
				if (created.hookSecret) hookProcs.delete(created.hookSecret);
				created.pendingSessions.clear();
				created.openHooks.clear();
				created.resumingReset.clear();
				evict(created, "unhealthy");
				const folder = created.folder;
				if (!disposed && wasActive && setupFolder && isCrashLogCandidate(reason)) created.crashProbe = {
					error: reason,
					promise: upgradeDiskFull(setupFolder, folder?.folder, reason).catch(() => reason)
				};
				if (folder) {
					const releasable = shouldReleaseFolder(folder), probe = created.crashProbe?.promise;
					account.reserveExit(dataFolderPath(folder.folder), created.rpc, () => {
						const drop = () => {
							if (!disposed || releasable) account.release(folder);
						};
						if (probe) probe.finally(drop);
						else drop();
					}, releasable);
				}
			}, (sid, closed) => {
				for (const s of created.sessions.values()) s.progress?.(sid, void 0, closed);
			});
			proc = created = {
				member,
				lane,
				...run.ephemeral && { ephemeral: true },
				agent,
				auth,
				identity,
				generation,
				rpc,
				phase: "starting",
				ready: Promise.resolve({}),
				active: 0,
				startedAt: now(),
				sessions: /* @__PURE__ */ new Map(),
				pendingSessions: /* @__PURE__ */ new Map(),
				openHooks: /* @__PURE__ */ new Map(),
				updating: /* @__PURE__ */ new Map(),
				openingMetrics: /* @__PURE__ */ new Map(),
				resumingReset: /* @__PURE__ */ new Map()
			};
			processes.add(proc);
			proc.ready = initialize(proc, cwd, savedRow).catch(async (err) => {
				if (proc.hookSecret) hookProcs.delete(proc.hookSecret);
				const upgraded = await upgradeProcDiskFull(proc, err);
				closeRpc(rpc);
				throw upgraded;
			});
		}
		run.generation = proc.generation;
		return {
			cwd,
			process: proc
		};
	}
	async function launch(req) {
		const started = await startProcess(req);
		return {
			...started,
			caps: await withSignal(started.process.ready, req.authSignal)
		};
	}
	async function sessionDirectory(member, key, cwd, signal, place) {
		const folder = assigned(member, place);
		if (!folder) return cwd;
		try {
			return await withSignal(host.resolveDirectory(folder, { create: false }), signal);
		} catch {
			signal.throwIfAborted();
			const stale = warmOf(member, key);
			if (stale?.ctrl.parked) await closeUnhealthy(stale);
			throw new AgyError(copy.error.folderMissing(folder));
		}
	}
	async function closeNative(proc, caps, id) {
		const decide = () => sessionCloseStep(proc.rpc.connected, !foreground(proc) && !hasSibling(proc, id), !!caps.sessionCapabilities?.close, proc.rpc.hasOpenAgentRequests(id));
		const init = decide();
		if (init === "skip") return;
		if (init === "retire") return leak(proc);
		const skipped = /* @__PURE__ */ new Error("The session ends with its process.");
		try {
			await proc.rpc.call("session/close", { sessionId: id }, AbortSignal.timeout(SESSION_CLOSE_TIMEOUT_MS), void 0, () => {
				const next = decide();
				if (next === "close") return;
				if (next === "retire") leak(proc);
				return skipped;
			});
		} catch (err) {
			if (err !== skipped) {
				warning("session close")(err);
				leak(proc);
			}
		}
	}
	function startMcpWait(id, mcp, procSignal) {
		const abort = new AbortController();
		let buzz = false;
		return {
			task: deadline(anySig(procSignal, abort.signal), 4500, async (wait) => {
				const scanned = await withSignal(mcp.scan, wait);
				buzz = scanned.buzz;
				if (scanned.names.length && host.mcpWait) await withSignal(host.mcpWait([
					mcpWaitMode(!!account.folders, id),
					mcp.requestedAt,
					...scanned.names
				].join("\n") + "\n").catch(() => null), wait);
			}).then(() => buzz, () => buzz),
			abort
		};
	}
	async function waitMcp(s, signal, record) {
		const setup = s.mcpReady;
		if (!setup) return;
		const buzz = await withSignal(setup.task, signal);
		if (s.mcpReady === setup) {
			s.mcpReady = void 0;
			if (buzz) record({
				type: "notice",
				severity: "warning",
				...copy.activity.userMcpBuzzCollision
			});
		}
	}
	async function openNative(proc, caps, params, signal, run, row, state, compact = false) {
		if (row && !caps.sessionCapabilities?.resume) throw new AgyError(copy.error.sessionUnavailable);
		const scan = scanMcp(proc, signal);
		let cur = row, attempt = state ?? initialResumeState(!!row), recovered = state !== void 0;
		const cwd = typeof params.cwd === "string" ? params.cwd : "";
		const addPending = (id) => {
			if (!proc.pendingSessions.has(id)) proc.pendingSessions.set(id, {
				id,
				member: run.member,
				cwd,
				hookEffects: /* @__PURE__ */ new Map(),
				notices: [],
				lastAssistantText: "",
				resetAssistantText: false,
				lastAssistantTextCapped: false,
				assistantLeak: createLeakScanner()
			});
		};
		for (;;) {
			const method = cur ? "session/resume" : "session/new", previous = cur;
			let requestedAt = 0, pendingId;
			if (cur?.id) {
				pendingId = cur.id;
				addPending(cur.id);
			}
			try {
				const resumeId = method === "session/resume" ? cur?.id : void 0;
				const registerActivity = resumeId ? (reset) => {
					proc.resumingReset.set(resumeId, reset);
					return () => {
						if (proc.resumingReset.get(resumeId) === reset) proc.resumingReset.delete(resumeId);
					};
				} : void 0;
				const opening = setupCall(proc.rpc, method, cur ? {
					...params,
					sessionId: cur.id
				} : params, void 0, () => {
					if (!foreground(proc)) return new Retired();
					requestedAt = now();
				}, registerActivity);
				opening.then((res) => {
					const id = previous?.id ?? res.sessionId;
					if (signal.aborted && typeof id === "string" && id) {
						proc.pendingSessions.delete(id);
						proc.openingMetrics.delete(id);
						proc.updating.delete(id);
						closeNative(proc, caps, id);
					}
				}, (err) => {
					if (err instanceof SetupTimeoutError) leak(proc);
				});
				const opened = await withSignal(opening, signal), id = previous?.id ?? opened.sessionId;
				if (typeof id !== "string" || !id) throw new AgyError(copy.error.noSessionId);
				pendingId = id;
				addPending(id);
				if (account.folders && proc.folder) {
					signal.throwIfAborted();
					await account.bind(proc.folder, id, signal);
				}
				return {
					opened,
					id,
					previous,
					recovered,
					mcp: scan ? {
						scan,
						requestedAt
					} : void 0
				};
			} catch (err) {
				if (pendingId) proc.pendingSessions.delete(pendingId);
				signal.throwIfAborted();
				if (err instanceof Retired) throw err;
				err = await upgradeProcDiskFull(proc, err, signal);
				signal.throwIfAborted();
				const ver = verificationChallenge(err);
				if (ver) throw ver;
				const step = resumeStep(attempt, method, err, proc.rpc.gone.reason);
				if (step.step === "fail") throw err;
				if (step.step === "reauthenticate_then_retry") try {
					await reauthenticate(proc, signal);
				} catch (reauthErr) {
					signal.throwIfAborted();
					if (reauthErr instanceof AuthOfflineError || reauthErr instanceof AccountVerificationRequired || reauthErr instanceof SetupTimeoutError || reauthErr instanceof ProcessExited || proc.rpc.gone.aborted || !(reauthErr instanceof AcpError || reauthErr instanceof AgyError)) throw reauthErr;
					if (reauthErr instanceof SignInRequired) {
						if (AUTH_GRANT_RE.test(reauthErr.detail)) throw reauthErr;
						throw new UnconfirmedSignInRequired(reauthErr);
					}
					if (reauthErr instanceof AcpError && isSignInRequired(reauthErr)) {
						if (AUTH_GRANT_RE.test(acpErrorText(reauthErr))) throw reauthErr;
						throw new UnconfirmedSignInRequired(reauthErr);
					}
					const authSuffix = reauthErr instanceof AgyError && reauthErr.message.startsWith(`${copy.error.authFailed} `) ? reauthErr.message.slice(copy.error.authFailed.length + 1) : reauthErr.message;
					throw new UnconfirmedSignInRequired(new SignInRequired(signInDetail(reauthErr) || safeAuthReason(authSuffix) || signInDetail(err)), reauthErr);
				}
				else {
					if (!cur || compact) throw err;
					if (step.step === "fresh_on_new_process") throw new ReplaceProcess(cur, step.next, err);
					proc.updating.delete(cur.id);
					proc.openingMetrics.delete(cur.id);
					forget(run.member, run.key, cur.id);
					cur = void 0;
					recovered = true;
				}
				attempt = step.next;
			}
		}
	}
	async function awaitWarm(lane, signal) {
		const pending = warm.get(lane);
		if (pending?.close) await withSignal(pending.close, signal);
		return warm.get(lane);
	}
	async function getSlot(proc, caps, run, delivery, cwd, meta, signal, fallback, placement, row, retry, lost, preServe) {
		const lane = laneKey(run.member, run.execKey ?? run.key), period = wakePeriod(delivery);
		const existing = run.place && !run.ephemeral ? await awaitWarm(lane, signal) : void 0;
		if (!period && !foreground(proc) && !(existing?.ctrl.parked && viable(existing, proc, row, cwd, meta, period))) throw new Retired();
		if (existing?.ctrl.parked) {
			if (viable(existing, proc, row, cwd, meta, period)) {
				existing.ctrl.beginAcquire(period);
				if (period) delivery.accepted?.();
				existing.place = run.place;
				existing.agent = delivery.agent;
				touchWarm(existing);
				existing.disconnect = () => lost?.abort(new AgyError(copy.error.toolsDisconnected));
				return {
					slot: existing,
					fresh: false,
					resumed: false,
					recovered: false
				};
			}
			if (period) return;
			await withSignal(closeSlot(existing, "replaced"), signal);
		}
		if (period) return;
		signal.throwIfAborted();
		if (row && !caps.sessionCapabilities?.resume) throw new AgyError(copy.error.sessionUnavailable);
		let slot, serverClosed = false, server;
		if (preServe) {
			preServe.bind(void 0, fallback);
			server = await withSignal(preServe.promise, signal);
			preServe.claim();
			serverClosed = preServe.isClosed();
		} else {
			const serve = withRoom(() => host.serve(async (message) => {
				const req = message ?? {};
				if (req.method === "notifications/cancelled") {
					slot?.heldCalls.get(req.params?.requestId)?.release(false, true);
					return;
				}
				if (req.method !== "tools/call") return trackTool(run.member, (slot?.handler ?? fallback)(message));
				if (slot?.tools) return slot.tools(message);
				if (slot && (slot.ctrl.parked || slot.ctrl.phase === "acquiring") && slot.ctrl.parking?.supportsWake && (typeof req.id === "number" || typeof req.id === "string")) return held(slot, message, req.id);
				return mcpError(req.id, "No active turn");
			}), signal);
			trackTool(run.member, serve.then((srv) => signal.aborted ? srv.close() : void 0)).catch(warning("tools close"));
			server = await withSignal(serve, signal);
			server.closed.then(() => {
				serverClosed = true;
				if (slot) {
					slot.serverClosed = true;
					slot.disconnect?.();
					if (slot.ctrl.parked) closeUnhealthy(slot);
				} else lost?.abort(new AgyError(copy.error.toolsDisconnected));
			});
		}
		try {
			const res = await openNative(proc, caps, {
				cwd,
				...placement.params,
				mcpServers: [{
					type: "http",
					name: "buzz",
					url: server.url,
					headers: server.headers
				}]
			}, signal, run, row, retry);
			slot = newSlot(proc, caps, run, delivery, cwd, meta, res, server);
			if (preServe) {
				preServe.bind(slot, fallback);
				serverClosed = preServe.isClosed();
			}
			slot.serverClosed = serverClosed;
			slot.disconnect = () => lost?.abort(new AgyError(copy.error.toolsDisconnected));
			if (serverClosed) slot.disconnect();
			return {
				slot,
				fresh: !res.previous,
				resumed: !!res.previous,
				recovered: res.recovered
			};
		} catch (err) {
			await server.close().catch(warning("tools close"));
			if (err instanceof ReplaceProcess && !proc.rpc.connected) await proc.rpc.close().catch(() => void 0);
			throw err;
		}
	}
	async function applySettings(slot, delivery, signal, allowRetiring = false, fresh = false, resumed = false) {
		const releasePerm = slot.proc.rpc.allowWhile(slot.id, signal);
		try {
			const { model, effort } = selected(delivery);
			for (const [cat, explicit] of [["model", model], ["thought_level", effort]]) {
				const row = slot.options.find((o) => o.category === cat), offered = choices(row?.options);
				const key = cat === "model" ? cat : `${cat}/${optVal(slot, "model") ?? ""}`;
				if (row && slot.defaults[key] === void 0) slot.defaults[key] = row.currentValue;
				const val = explicit || slot.defaults[key];
				if (cat === "model" && !offered.length && (!!row || slot.options.length > 0 || fresh || resumed && !!explicit)) {
					retireProc(slot.proc);
					throw new AgyError(slot.proc.auth.method === "agent-platform" ? copy.error.catalogUnavailableAgentPlatform : copy.error.catalogUnavailable);
				}
				const avail = offered.some((i) => i.id === val);
				const bindModel = cat === "model" && !slot.modelBound && !!val && !!row && avail;
				if (!val || row?.currentValue === val && !bindModel) {
					if (cat === "model" && !!val && row?.currentValue === val) slot.modelBound = true;
					continue;
				}
				const action = settingOutcome(cat, !!explicit, avail);
				if (action === "fail" || action === "set" && !row) throw cat === "model" ? new ModelUnavailableError(val) : new AgyError(copy.error.settingNotOffered);
				if (action === "skip" || !row) {
					if (!explicit) {
						if (typeof row?.currentValue === "string") slot.defaults[key] = row.currentValue;
						else delete slot.defaults[key];
					}
					continue;
				}
				let resp;
				try {
					resp = await setupCall(slot.proc.rpc, "session/set_config_option", {
						sessionId: slot.id,
						configId: row.id,
						value: val
					}, signal, () => foreground(slot.proc) || allowRetiring && slot.proc.phase === "retiring" ? void 0 : new Retired());
				} catch (err) {
					if (settingOutcome(cat, !!explicit, avail, err) === "skip") continue;
					if (action === "set" && err instanceof AcpError && err.code === -32602) throw cat === "model" ? new ModelUnavailableError(val) : new AgyError(copy.error.settingNotOffered);
					throw err;
				}
				learn(slot, resp.configOptions);
				if (slot.options.find((o) => o.id === row.id)?.currentValue !== val) {
					const msg = action === "set" ? copy.error.settingNotOffered : copy.error.settingRejected;
					throw cat === "model" ? new ModelUnavailableError(val, msg) : new AgyError(msg);
				}
				if (cat === "model") slot.modelBound = true;
			}
		} finally {
			releasePerm();
		}
	}
	async function drive(slot, run, ownerSignal, record, fulfilled) {
		const { delivery, saved: savedRow, fresh, period, compact, lost } = fulfilled, { proc, id, cwd, caps } = slot, { rpc } = proc;
		const signal = anySig(ownerSignal, lost), postStream = !compact && supportsPostPromptStream(proc.version);
		const recent = slot.ctrl.phase === "acquiring" ? slot.ctrl.parking : void 0, fallbackModel = fresh ? optVal(slot, "model") : void 0;
		const model = () => {
			const v = optVal(slot, "model");
			return typeof v === "string" && v ? v : void 0;
		};
		let driving = true, started = false, active = false, completed = false, sent = false, keepAlive = false, providerConfirmed = false;
		let transport, questionFailure, ending;
		let usage, cost, timer, endedModel = "";
		let shown = delivery, firstPrepared, cursor = fulfilled.recovered ? void 0 : savedRow?.cursor;
		let sequence = 0, release, question, previousStep = "";
		let settleVerifiedSteers;
		const runningTools = /* @__PURE__ */ new Set(), stepTools = /* @__PURE__ */ new Map();
		const livePrompts = /* @__PURE__ */ new Map(), observations = /* @__PURE__ */ new Map(), readingOutcomes = /* @__PURE__ */ new Set(), deferred = /* @__PURE__ */ new Map();
		const turnWirePrompts = /* @__PURE__ */ new Set();
		let resolveDone, rejectDone;
		const done = new Promise((res, rej) => {
			resolveDone = res;
			rejectDone = rej;
		});
		done.catch(warning("turn"));
		const clearTimer = () => {
			clearTimeout(timer);
			timer = void 0;
		};
		const disableSteer = () => {
			active = false;
			run.steer = void 0;
		};
		const answeredPreviously = () => !!model() && model() === slot.answeredModel;
		const probe = (task, max = HOLD_PROBE_TIMEOUT_MS) => deadline(signal, max, task).catch(() => void 0);
		const runProbe = (task, cb, guard = true, max = HOLD_PROBE_TIMEOUT_MS) => {
			probe(task, max).then((v) => {
				if (!guard || !signal.aborted && !completed) cb(v);
			});
		};
		const checkpoint = () => {
			if (!run.place || compact || run.ephemeral) return;
			save(run.member, run.key, {
				id,
				key: run.key,
				at: now(),
				cursor,
				cwd,
				identity: proc.identity,
				defaults: slot.defaults,
				wholeUnderThreadScope: run.whole,
				...slot.answeredModel && { answeredModel: slot.answeredModel },
				...slot.digest && slot.compactions === slot.coveredCompactions && { lastInstructionsDigest: slot.digest },
				...slot.cost !== void 0 && slot.cost > 0 && { lastUsdCost: slot.cost }
			});
		};
		function abortPrompts(reason) {
			for (const p of livePrompts.values()) p.abort.abort(reason);
			livePrompts.clear();
		}
		async function probeLog(since, readSig, turnSince = since) {
			if (!host.sessionLog || !/^\w[\w-]{0,63}$/.test(id)) return;
			try {
				return parseSessionLog(await withSignal(host.sessionLog(`${id} ${since}${turnSince === since ? "" : " " + turnSince}`), readSig) ?? "");
			} catch {
				signal.throwIfAborted();
			}
		}
		async function withPlannerFinal(row, since, readSig, allowUnverified) {
			if (!row || row.max <= since || row.type !== 15 || row.status !== 3) return row;
			if (host.sessionFiles) return {
				...row,
				plannerFinal: await files.plannerFinal(id, row.max, readSig).catch(() => false)
			};
			return allowUnverified ? {
				...row,
				plannerFinal: row.plannerFinal ?? true
			} : row;
		}
		async function resolveCompletedPlanner(last, turnSince, readSig) {
			if (last?.type !== 17) return;
			if (last.completedPlannerResponse !== void 0) return last.completedPlannerResponse;
			if (!host.sessionFiles) return;
			return hasTranscriptCompletedPlannerResponse(await files.transcript(id, readSig).catch(() => void 0), turnSince);
		}
		async function pendingReply(readSig, include) {
			if (slot.baselineTask) await withSignal(slot.baselineTask, readSig).catch(() => void 0);
			return files.pending(id, cwd, readSig, slot.baseline, include, slot.turnPromptSentAt);
		}
		function failTransport(error) {
			if (!driving || completed || machine.retiring) return;
			transport = { error };
			if (!rpc.connected || lost?.aborted && !ownerSignal.aborted) run.terminalize = true;
			const message = (error instanceof ProcessExited ? classifyProcessExit(error.code, error.stderr) : void 0)?.message ?? (isWrongArchError(error) ? copy.error.wrongArchitecture : isPermissionDeniedError(error) ? copy.error.permissionDenied : isMcpInitFailure(error) ? copy.error.mcpServerInitFailed : error instanceof AgyError ? error.message : copy.error.processDisconnected);
			machine.onTransportFailed(now(), message);
			if (!completed) {
				completed = true;
				disableSteer();
				clearTimer();
				abortPrompts(error);
				rejectDone(error);
			}
		}
		async function drain() {
			const live = AbortSignal.any([signal, rpc.gone]);
			while (runningTools.size) await withSignal(Promise.allSettled([...runningTools]), live);
		}
		function display(data, replay) {
			if (handleMetaFrame(slot, data)) return;
			const kind = data.sessionUpdate;
			if (!replay && kind === "tool_call" && typeof data.toolCallId === "string" && data.toolCallId) shown?.action?.(data.toolCallId);
			if (shown?.step && !(kind === "agent_message_chunk" && previousStep === WRITING_SIG || kind === "agent_thought_chunk" && previousStep === THINKING_SIG)) {
				const step = stepFromUpdate(data, stepTools), sig = step && stepSignature(step);
				if (step && sig && sig !== previousStep) {
					previousStep = sig;
					if (step.origin !== void 0) shown.step(step.tool, step.target, step.origin);
					else if (step.target !== void 0) shown.step(step.tool, step.target);
					else shown.step(step.tool);
				}
			}
			if (kind === "config_option_update") learn(slot, data.configOptions, fallbackModel);
			const usd = usdCost(data);
			if (usd !== void 0) cost = usd;
			record({
				type: "update",
				data
			});
		}
		const machine = createTurnMachine({
			now: now(),
			postPromptStream: postStream,
			carryover: recent?.carryover,
			wakes: period ? recent?.wakes : 0,
			hasSwarmProbe: !!host.sessionFiles,
			settleSchedules: !!run.place && !run.ephemeral && !!host.wake && !!caps.sessionCapabilities?.close && postStream,
			canDetachCommands: !!run.place && !run.ephemeral && !!host.wake && !!caps.sessionCapabilities?.close && postStream
		}, {
			setTimer: (ms) => {
				if (!driving) return;
				clearTimer();
				const expected = now() + ms, scheduled = setTimeout(() => {
					if (timer === scheduled) {
						timer = void 0;
						machine.onTick(now(), expected);
					}
				}, ms);
				timer = scheduled;
			},
			clearTimer,
			hasOpenAgentRequests: (children) => {
				if (rpc.hasOpenAgentRequests(id)) return true;
				for (const k of children) if (rpc.hasOpenAgentRequests(k)) return true;
				return false;
			},
			hasOpenHooks: () => (proc.openHooks.get(id) ?? 0) > 0,
			hasSiblingSession: () => hasSibling(proc, id),
			probeSilenceLog: (seq, since, turnSince) => runProbe(async (s) => withPlannerFinal(await probeLog(since, s, turnSince), since, s, true), (log) => machine.onSilenceLog(seq, now(), log), false, SILENCE_OUTCOME_TIMEOUT_MS),
			probeUnsettledReply: (seq, since, turnSince, inc) => runProbe(async (s) => {
				if (!host.sessionFiles) return {};
				const after = await probeLog(since, s, turnSince);
				if (!after || after.max <= since || after.type !== 15 || after.status !== 3) return { after };
				if (slot.baselineTask) await withSignal(slot.baselineTask, s).catch(() => void 0);
				const [inboxRes, swarmRes] = await Promise.all([files.pendingState(id, cwd, s, slot.baseline, inc, slot.turnPromptSentAt).catch(() => ({
					status: "unknown",
					transcript: void 0
				})), files.swarmProgress(id, s, proc.startedAt).catch(() => ({ status: "unknown" }))]);
				const finalState = inboxRes.transcript !== void 0 ? transcriptPlannerFinalState(inboxRes.transcript, after.max) : "not_final";
				if (finalState !== "final") return {
					after: {
						...after,
						plannerFinal: false
					},
					lagging: finalState === "lagging" && inboxRes.status === "clear" && swarmRes.status === "idle"
				};
				if (inboxRes.status !== "clear" || swarmRes.status !== "idle") return {
					after: {
						...after,
						plannerFinal: true
					},
					pendingReply: inboxRes.status !== "clear",
					swarmActive: swarmRes.status !== "idle"
				};
				const recheck = await probeLog(since, s, turnSince);
				if (!recheck || recheck.max !== after.max || recheck.type !== 15 || recheck.status !== 3 || after.inode && recheck.inode !== after.inode) return { after: recheck ?? {
					...after,
					plannerFinal: false
				} };
				const verified = {
					...after,
					plannerFinal: true
				};
				if (!slot.log || logStepAfter(slot.log, verified)) slot.log = verified;
				return {
					after: verified,
					pendingReply: false,
					swarmActive: false
				};
			}, (res) => machine.onUnsettledReplyProbe(seq, now(), res ?? {}), true, HOLD_PROBE_TIMEOUT_MS),
			probeHookContinueBaseline: (seq, ctx) => runProbe(async (s) => {
				const log = await probeLog(-1, s);
				if (!log) return { status: "failed" };
				if (log.type !== 15 || log.status !== 3 || log.max < 0 || !host.sessionFiles) return {
					status: "resolved",
					log
				};
				const transcript = await files.transcript(id, s).catch(() => void 0);
				if (!transcript) return { status: "ambiguous" };
				const isFinalPlanner = (row) => row.type === "PLANNER_RESPONSE" && row.status === "DONE" && (row.tool_calls == null || Array.isArray(row.tool_calls) && row.tool_calls.length === 0) && (row.truncated_fields == null || Array.isArray(row.truncated_fields) && !row.truncated_fields.includes("tool_calls"));
				const sameInode = !ctx.preStopInode || !log.inode || ctx.preStopInode === log.inode;
				const preStopMax = sameInode && ctx.preStopMax !== void 0 ? ctx.preStopMax : -1;
				const priorFinals = [];
				let rowAtMax;
				for (const line of lines(transcript)) {
					const row = decode(line);
					if (!row || !Number.isSafeInteger(row.step_index) || row.step_index <= preStopMax || row.step_index > log.max) continue;
					if (row.step_index === log.max) rowAtMax = row;
					else if (isFinalPlanner(row)) priorFinals.push(row.step_index);
				}
				const byCount = sameInode && ctx.preStopMax !== void 0 && priorFinals.length >= ctx.continuationsSinceBaseline;
				if (!rowAtMax) return byCount ? {
					status: "resolved",
					log: {
						...log,
						max: priorFinals.at(-1),
						userInputs: void 0
					}
				} : { status: "ambiguous" };
				if (!isFinalPlanner(rowAtMax)) return {
					status: "resolved",
					log
				};
				const rawCreated = typeof rowAtMax.created_at === "string" ? rowAtMax.created_at : "";
				const createdMs = rawCreated ? Date.parse(rawCreated) : NaN;
				const msPrecision = /\.\d+/.test(rawCreated);
				const stopSec = Math.floor(ctx.hookContinuedAt / 1e3) * 1e3;
				const definitelyPost = byCount || Number.isFinite(createdMs) && (msPrecision ? createdMs >= ctx.hookContinuedAt : createdMs > stopSec);
				const definitelyPre = !byCount && Number.isFinite(createdMs) && (msPrecision ? createdMs < ctx.hookContinuedAt : createdMs < stopSec);
				if (definitelyPost) {
					const priorFinal = priorFinals.at(-1);
					return {
						status: "resolved",
						log: priorFinal !== void 0 ? {
							...log,
							max: priorFinal,
							userInputs: void 0
						} : {
							...log,
							max: log.max - 1
						}
					};
				}
				if (definitelyPre) return {
					status: "resolved",
					log
				};
				return { status: "ambiguous" };
			}, (res) => machine.onHookContinueBaseline(seq, now(), res ?? { status: "failed" }), false),
			probeHoldLog: (seq, since, turnSince) => {
				const base = machine.holdBaseline;
				runProbe(async (s) => {
					const log = await probeLog(since, s, turnSince);
					const row = base && logStepAfter(base, log);
					return {
						log,
						completedPlanner: row?.type === 17 ? await resolveCompletedPlanner(row, turnSince, s) : void 0
					};
				}, (res) => {
					const log = res?.log;
					if (log) slot.log = log;
					const err = turnFailure("end_turn", base && logStepAfter(base, log), now(), answeredPreviously(), model(), res?.completedPlanner);
					const reusable = isReusableFailure(err);
					if (reusable) keepAlive = true;
					machine.onHoldLog(seq, now(), log, reusable && err ? {
						...err,
						keepProcess: true
					} : err);
				});
			},
			probePendingReply: (seq, inc) => runProbe((s) => pendingReply(s, inc), (v) => machine.onReplyProbe(seq, now(), !!v)),
			probeChildren: (seq, children) => runProbe((s) => files.childWork(id, children, s, proc.startedAt, now()), (v) => machine.onChildrenProbe(seq, now(), v?.children, v?.token)),
			seedSwarm: (seq) => runProbe((s) => files.swarmProgress(id, s, proc.startedAt), (v) => machine.onSwarmSeed(seq, v), false),
			probeSwarm: (seq) => runProbe((s) => files.swarmProgress(id, s, proc.startedAt), (v) => machine.onSwarmProbe(seq, now(), v ?? { status: "unknown" }), false),
			captureBaseline: (inc) => {
				if (run.place && !run.ephemeral) captureBaseline(slot, inc);
			},
			onAwaitingResume: () => record({
				type: "notice",
				severity: "info",
				title: copy.activity.retryingAuth
			}),
			sendContinue: () => {
				const prev = machine.promptSeq;
				submit([{
					type: "text",
					text: "continue"
				}], { continuation: prev }).catch((err) => {
					machine.onContinuationFailed(machine.promptSeq || prev, now(), rpc.connected && !lost?.aborted);
					if (!completed && machine.promptSeq === prev) failTransport(err);
				});
			},
			sendFollowUp: () => {
				submit([{
					type: "text",
					text: copy.followUpPrompt
				}], { followUp: true }).catch(failTransport);
			},
			requireRestart: () => retireProc(proc),
			terminalizeTools: (ids, status) => {
				for (const toolCallId of ids) record({
					type: "update",
					data: {
						sessionUpdate: "tool_call_update",
						toolCallId,
						status
					}
				});
			},
			reportChildFrame: (data) => display(data, false),
			sendCancel: () => cancelNative(slot),
			abortPrompt: () => abortPrompts(ownerSignal.reason ?? new AgyError(copy.error.silent)),
			cancelOrCloseRpc: () => {
				if (hasSibling(proc, id)) cancelNative(slot);
				else closeRpc(rpc, "release");
			},
			retirePrompt: () => {
				disableSteer();
				rpc.disallow(id);
				abortPrompts(new PromptSkipped(false));
			},
			releaseRetired: (target) => {
				if (target === "session") {
					retireProc(proc);
					cancelNative(slot);
				} else closeRpc(rpc, "release");
			},
			disableSteer,
			drainTools: () => {
				const doneDrain = () => machine.onToolsDrained(now());
				drain().then(doneDrain, doneDrain);
			},
			forgetSession: () => {
				slot.answeredModel = void 0;
				if (run.place && !run.ephemeral) forget(run.member, run.key, id);
			},
			postQuestion: (text) => {
				if (run.place && run.owner) question = Promise.all([question, withSignal(kit.reply(run.owner.agent, run.place, text, { notifyOwner: true }), ownerSignal).then(() => {
					run.reply = {
						...run.reply,
						posted: true
					};
					record({
						type: "posted",
						text
					});
				}, (error) => {
					if (!ownerSignal.aborted) questionFailure ??= { error };
				})]);
			},
			finish: (res) => {
				if (completed) return;
				completed = true;
				ending = res;
				if (res.outcome === "ok" && (res.retired || res.detached)) settleVerifiedSteers?.(!!res.retired);
				if (res.outcome === "stopped") abortPrompts(ownerSignal.aborted ? ownerSignal.reason : cancellation());
				if (transport && res.outcome === "failed") {
					abortPrompts(transport.error);
					rejectDone(transport.error);
				} else resolveDone(res);
			}
		});
		slot.frame = (data, replay) => {
			if (handleMetaFrame(slot, data) || signal.aborted || completed || machine.retiring) return;
			if (!active && slot.ctrl.phase === "acquiring") return parkFrame(slot, data, fallbackModel);
			if (!active && machine.phase !== "draining_failure") {
				if (data.sessionUpdate === "config_option_update") learn(slot, data.configOptions, fallbackModel);
				return;
			}
			if (active) {
				if (slot.baselineTask && !isMetaUpdate(data.sessionUpdate)) invalidateBaseline(slot);
				run.reply = noteFrame(run.reply, data);
				display(data, replay);
			}
			if (replay) return;
			const out = observations.get(machine.promptSeq), kind = data.sessionUpdate;
			if (out) {
				if (AGENT_TEXT_UPDATES.has(kind) && data.content != null) {
					const isThought = kind === "agent_thought" || kind === "agent_thought_chunk";
					const isMsg = kind === "agent_message" || kind === "agent_message_chunk";
					const hasText = typeof data.content.text === "string" ? !!data.content.text.trim() : data.content.type !== "text";
					out.output ||= hasText;
					if (isThought && hasText) out.sawThought = true;
					if (isMsg && typeof data.content.text === "string") {
						if (data.content.text.length > 0 && !data.content.text.trim()) out.sawBlankMessage = true;
						if (out.text.length < 512) out.text += data.content.text;
					}
				}
				if (isToolUpdateKind(kind)) out.output = out.tool = true;
				if (kind === "plan" || kind === "plan_update") out.output = true;
				if (kind === "usage_update" && (usdCost(data) ?? 0) > out.previousCost) out.usage = true;
				if (out.usage || !out.slash && (out.output || out.tool)) providerConfirmed = true;
			}
			machine.onFrame(now(), data);
		};
		slot.progress = (child, data, closed) => {
			if (!active || completed || machine.retiring || signal.aborted) return;
			if (data && child !== id) machine.onChildFrame(now(), child, data);
			else if (!data && (child === id || machine.isActiveChild(child))) machine.onAgentRequestChanged(now(), !!closed);
		};
		const runTool = (handler) => async (message, isHeld = false) => {
			const req = message ?? {};
			if (!active || signal.aborted || (run.owner ?? delivery)?.current() === false) return mcpError(req.id, "No active turn");
			const task = trackTool(run.member, handler(message));
			runningTools.add(task);
			machine.onToolStarted();
			try {
				const res = await task;
				if (!isHeld) run.reply = noteCall(run.reply, req, res);
				const call = unwrapToolCall({
					tool: String(req.params?.name),
					input: req.params?.arguments
				});
				const text = call.input?.text;
				if (isMessageTool(call.tool) && res?.result && !res.result.isError && typeof text === "string" && text.trim()) {
					const msgId = (Array.isArray(res.result.content) ? res.result.content : []).map((r) => r?.type === "text" && typeof r.text === "string" ? /\bsent ([0-9a-f]{64})\b/.exec(r.text)?.[1] : void 0).find(Boolean);
					record({
						type: "posted",
						text,
						...msgId && { messageId: msgId }
					});
				}
				return res;
			} finally {
				runningTools.delete(task);
				machine.onToolSettled(now());
			}
		};
		const onStop = () => {
			if (completed) return;
			for (const p of livePrompts.values()) if (!p.started) p.abort.abort(ownerSignal.reason);
			if (started) machine.onStop(now());
			else failTransport(ownerSignal.reason);
		};
		const onLost = () => failTransport(lost?.reason ?? new AgyError(copy.error.toolsDisconnected));
		const onGone = () => {
			if (!ownerSignal.aborted && machine.phase !== "ended") failTransport(rpc.gone.reason ?? new AgyError(copy.error.processDisconnected));
			else if (ownerSignal.aborted && started) machine.onTransportFailed(now());
		};
		ownerSignal.addEventListener("abort", onStop, { once: true });
		lost?.addEventListener("abort", onLost, { once: true });
		rpc.gone.addEventListener("abort", onGone, { once: true });
		const endingPrompt = () => completed || machine.retiring || machine.phase === "draining_failure" || machine.phase === "ended";
		function runInOrder(seq, fn) {
			if (endingPrompt()) return;
			if (seq === machine.promptSeq) fn();
			else if (machine.hasPriorPrompt(seq)) deferred.set(seq, fn);
		}
		async function writePrompt(content, hooks) {
			if (!driving || completed || machine.inactive) return false;
			if (slot.mcpReady) await waitMcp(slot, signal, record);
			const before = hooks.hasBefore ? hooks.before : !compact && host.sessionLog ? await probe((s) => probeLog(-1, s)) : void 0;
			signal.throwIfAborted();
			if (!driving || completed || machine.inactive) return false;
			if (hooks.delivery?.current() === false) return "withdrawn";
			const seq = ++sequence, abort = new AbortController();
			let submittedModel = model() ?? "";
			const txt = content.find((r) => r.type === "text")?.text, slashCommand = typeof txt === "string" && isSlashCommand(txt);
			const prompt = {
				abort,
				started: false,
				slash: slashCommand,
				output: false,
				tool: false,
				sawBlankMessage: false,
				sawThought: false,
				text: "",
				usage: false,
				previousCost: 0
			};
			livePrompts.set(seq, prompt);
			const begin = () => {
				submittedModel = model() ?? submittedModel;
				prompt.started = true;
				prompt.previousCost = slot.cost ?? 0;
				observations.set(seq, prompt);
				for (const k of observations.keys()) if (k !== machine.promptSeq && k !== seq && !machine.hasPriorPrompt(k)) observations.delete(k);
				if (!deferredStart) clearAssistantText(slot);
				if (!compact && !hooks.human && hooks.continuation === void 0 && !hooks.followUp) slot.turnPromptSentAt = now();
				started = active = true;
				machine.onPromptStarted(now(), seq, before, hooks.human);
			};
			const deferredStart = started && hooks.delivery !== void 0;
			if (!deferredStart) begin();
			const cancelAdmission = deferredStart ? scheduleSleepAware(() => abort.abort(new AgyError(copy.error.silent)), PROMPT_SILENCE_MS, now) : void 0;
			const write = { confirmed: false };
			let resolveWritten;
			const outgoing = new Promise((r) => {
				resolveWritten = r;
			});
			const wireEntry = {};
			slot.wirePrompts.add(wireEntry);
			turnWirePrompts.add(wireEntry);
			const releaseWirePrompt = () => {
				slot.wirePrompts.delete(wireEntry);
				turnWirePrompts.delete(wireEntry);
				if (turnEnded && !disposed && !slot.hasLiveWirePrompt(now()) && !slot.hasOutlivingSteer && !slot.openHooks && proc.phase === "retiring" && warm.get(slot.lane) === slot && slot.ctrl.parked && isQuietSlot(slot)) closeSlot(slot, "replaced");
			};
			const response = rpc.call("session/prompt", {
				sessionId: id,
				prompt: content
			}, anySig(abort.signal, lost), () => {
				write.confirmed = true;
				hooks.written?.(() => abort.abort(new PromptSkipped(false)), seq);
				resolveWritten();
			}, () => {
				cancelAdmission?.();
				if (signal.aborted || completed || machine.inactive) return new PromptSkipped(false);
				if (hooks.delivery?.current() === false) return new PromptSkipped(true);
				if (hooks.canWrite?.() === false) return hooks.human ? new PromptSkipped(false) : new Retired();
				if (deferredStart) begin();
				hooks.delivery?.accepted?.();
			});
			const isCurrent = () => seq === machine.promptSeq && !endingPrompt();
			response.then((res) => {
				releaseWirePrompt();
				livePrompts.delete(seq);
				if (turnEnded) {
					if (!disposed && hasUsage(res?.usage)) try {
						recordUsage(store, run.member, id, run.place ?? (compact ? usagePlace(run.key) : void 0), submittedModel || endedModel, res.usage, void 0, !fresh, fulfilled.usageWake);
					} catch (err) {
						warning("usage")(err);
					}
					if (write.confirmed) hooks.settled?.(res, void 0, false);
					return;
				}
				usage = combineUsage(usage, res.usage);
				if (write.confirmed) hooks.settled?.(res, void 0, isCurrent());
				runInOrder(seq, () => {
					if (ownerSignal.aborted || res.stopReason === "cancelled") return machine.onPromptSettled(seq, now(), res.stopReason, { requested: ownerSignal.aborted });
					if (res.stopReason === "error") {
						const raw = typeof res.error?.message === "string" ? res.error.message : "";
						const classified = raw ? classifyErrorText(raw, now(), submittedModel, res.error) : void 0;
						if (classified?.signInRequired) return failTransport(new SignInRequired(classified.detail));
						const keepProcess = !!classified && isReusableFailure(classified);
						if (keepProcess) keepAlive = true;
						return machine.onPromptSettled(seq, now(), "error", classified ? {
							failure: classified,
							keepProcess
						} : { errorMessage: raw ? providerFailureMessage(raw) : void 0 });
					}
					machine.onPromptWireSettled(seq);
					readingOutcomes.add(seq);
					(async () => {
						const turnSince = before ? logTurnStart(before, machine.firstBaseline) : -1;
						const after = before ? await probe((s) => probeLog(before.max, s, turnSince)) : void 0;
						const last = before && logStepAfter(before, after), holdBaseline = after ?? before;
						const ev = last ?? (before && after && (!before.inode || before.inode === after.inode) ? after : void 0);
						const completedPlanner = last?.type === 17 ? await probe((s) => resolveCompletedPlanner(last, turnSince, s)) : void 0;
						let failure = turnFailure(res.stopReason, last, now(), answeredPreviously(), submittedModel, completedPlanner);
						let hasPending = false;
						if (!failure && res.stopReason === "end_turn" && !isCorroboratedLostConnection({
							text: prompt.text,
							sawTool: prompt.tool,
							after: ev
						}) && isSilentEmptyTurn({
							sawOutput: prompt.output,
							hasUsage: prompt.usage || hasUsage(res.usage),
							before,
							after,
							slashCommand
						}) && hooks.human && postStream && host.sessionFiles) hasPending = !!await probe((s) => pendingReply(s, true));
						runInOrder(seq, () => {
							if (!failure && res.stopReason === "end_turn") {
								if (isCorroboratedLostConnection({
									text: prompt.text,
									sawTool: prompt.tool,
									after: ev
								})) failure = {
									message: copy.error.connectionLost,
									broken: false,
									retry: false,
									connectionLost: true
								};
								else if (!machine.hookTerminated && !hasPending && isSilentEmptyTurn({
									sawOutput: prompt.output,
									hasUsage: prompt.usage || hasUsage(res.usage),
									before,
									after,
									slashCommand
								})) failure = {
									message: copy.error.emptyTurn,
									broken: false,
									retry: false
								};
							}
							if (!failure && (!slashCommand || prompt.usage || hasUsage(res.usage))) providerConfirmed = true;
							if (holdBaseline) slot.log = holdBaseline;
							const blankReply = !failure && res.stopReason === "end_turn" && !slashCommand && (hooks.delivery ?? delivery)?.trigger.type === "mention" && prompt.sawBlankMessage && !prompt.sawThought && !prompt.output && !prompt.tool && !run.reply.posted;
							const keepProcess = isReusableFailure(failure);
							if (keepProcess) keepAlive = true;
							machine.onPromptSettled(seq, now(), res.stopReason, {
								failure,
								holdBaseline,
								keepProcess,
								blankReply
							});
						});
					})().catch(failTransport).finally(() => {
						readingOutcomes.delete(seq);
					});
				});
			}, (err) => {
				releaseWirePrompt();
				livePrompts.delete(seq);
				if (turnEnded && !hooks.settled) return;
				if (err instanceof PromptSkipped) {
					if (write.confirmed) hooks.settled?.(void 0, void 0, !completed && (seq === machine.promptSeq || machine.hasPriorPrompt(seq)));
					return;
				}
				if (err instanceof Retired) return;
				if (ownerSignal.aborted) {
					if (write.confirmed) hooks.settled?.({ stopReason: "cancelled" });
					if (seq === machine.promptSeq) machine.onPromptSettled(seq, now(), "cancelled", { requested: true });
					return;
				}
				const blocked = isPromptBlockedError(err);
				if (hooks.human && write.confirmed && blocked) {
					retireProc(proc);
					if (endingPrompt()) {
						hooks.blocked?.(err);
						return;
					}
					const wasCurrent = seq === machine.promptSeq;
					deferred.delete(seq);
					machine.onPromptBlocked(seq, now());
					const restored = machine.promptSeq, prior = observations.get(restored);
					if (prior && prior !== prompt) {
						prior.output ||= prompt.output;
						prior.tool ||= prompt.tool;
						prior.usage ||= prompt.usage;
						prior.sawBlankMessage ||= prompt.sawBlankMessage;
						prior.sawThought ||= prompt.sawThought;
						prior.text = cut(prior.text + prompt.text, 512);
					}
					observations.delete(seq);
					hooks.blocked?.(err);
					if (!wasCurrent || endingPrompt()) return;
					if (restored !== seq) {
						const prev = deferred.get(restored);
						if (prev) {
							deferred.delete(restored);
							prev();
							return;
						}
						if (livePrompts.get(restored)?.started || readingOutcomes.has(restored) || machine.phase === "holding" || machine.phase === "waiting_steers" || machine.phase === "probing_hold_outcome" || machine.phase === "awaiting_resume") return;
					}
					return failTransport(err);
				}
				const handleError = (finalErr) => {
					if (ownerSignal.aborted) {
						if (write.confirmed) hooks.settled?.({ stopReason: "cancelled" });
						return;
					}
					if (write.confirmed) hooks.settled?.(void 0, finalErr, isCurrent());
					if (turnEnded) return;
					if (hooks.continuation !== void 0) return machine.onContinuationFailed(seq, now(), rpc.connected && !lost?.aborted);
					runInOrder(seq, () => {
						if (finalErr instanceof AcpError && !blocked && !isSignInRequired(finalErr) && (finalErr.code === -32003 || finalErr.code === -32602 || finalErr.code === -32603)) {
							if (isMcpInitFailure(finalErr)) {
								keepAlive = true;
								return machine.onPromptSettled(seq, now(), "error", {
									failure: {
										message: copy.error.mcpServerInitFailed,
										broken: false,
										retry: false,
										keepProcess: true
									},
									keepProcess: true
								});
							}
							const rawText = acpErrorText(finalErr);
							const classified = classifyAcpRpcError(finalErr.code, finalErr.data, rawText, now(), submittedModel);
							if (classified?.signInRequired) return failTransport(new SignInRequired(classified.detail));
							if (classified || finalErr.code === -32602) {
								keepAlive = !classified || isReusableFailure(classified);
								if (classified && !(finalErr.code === -32602 && /^(?:invalid params|internal error|unknown error)$/i.test(classified.message))) return machine.onPromptSettled(seq, now(), "error", {
									failure: classified,
									keepProcess: keepAlive
								});
								const detail = rawText ? providerFailureMessage(rawText) : "";
								const fallback = providerFailureMessage(finalErr.message);
								const errorMessage = detail && !/^(?:invalid params|internal error|unknown error)$/i.test(detail) ? detail : fallback || copy.error.acpRejected(finalErr.method, finalErr.code);
								return machine.onPromptSettled(seq, now(), "error", {
									errorMessage,
									keepProcess: keepAlive
								});
							}
						}
						if (blocked) retireProc(proc);
						failTransport(finalErr);
					});
				};
				if (isCrashLogCandidate(err)) return upgradeProcDiskFull(proc, err).then(handleError);
				handleError(err);
			}).catch(failTransport);
			try {
				await Promise.race([outgoing, response]);
			} catch (err) {
				if (err instanceof PromptSkipped) return err.withdrawn ? "withdrawn" : false;
				throw err;
			} finally {
				cancelAdmission?.();
			}
			return write.confirmed;
		}
		let submission = Promise.resolve();
		function submit(content, hooks = {}) {
			const next = submission.then(() => writePrompt(content, hooks));
			submission = next.then(() => void 0, () => void 0);
			return next;
		}
		const steerItems = [];
		let turnEnded = false;
		let outlivingCleanup = "none";
		const hasPendingWritten = () => steerItems.some((i) => i.state === "pending" && i.written);
		const syncSteerOutliving = (i) => {
			const live = i.state === "pending" && i.written;
			if (live === i.countedOutliving) return;
			i.countedOutliving = live;
			slot.outlivingSteers = Math.max(0, slot.outlivingSteers + (live ? 1 : -1));
		};
		const clearSteerTimer = (i) => {
			i.cancelTimer?.();
			i.cancelTimer = void 0;
		};
		const dropSteerRes = (i) => {
			if (reservations.delete(i.res)) changed();
		};
		const finalizeSteer = (i, nextState) => {
			i.state = nextState;
			clearSteerTimer(i);
			dropSteerRes(i);
			syncSteerOutliving(i);
		};
		const steerFailureInfo = (resp, err) => {
			if (err !== void 0) return failureInfo(err, run.generation);
			const rawErr = typeof resp?.error?.message === "string" ? resp.error.message : "";
			const classified = rawErr ? classifyErrorText(rawErr, void 0, void 0, resp?.error) : void 0;
			if (classified?.verificationRequired) return failureInfo(new AccountVerificationRequired(classified.verificationUrl), run.generation);
			if (classified?.signInRequired) return failureInfo(new SignInRequired(classified.detail), run.generation);
			return {
				message: classified?.message ?? (rawErr ? providerFailureMessage(rawErr) : copy.error.providerTurnFailed),
				notify: false,
				stopped: false,
				signedOut: false,
				connectionLost: classified?.connectionLost ?? (!hasHttpStatus(rawErr, void 0, resp?.error) && isConnectionLostMessage(rawErr))
			};
		};
		const releaseSteerLane = (i) => {
			if (i.laneReleased) return;
			i.laneReleased = true;
			if (i.lane.previous) i.lane.previous.then(i.lane.release, i.lane.release);
			else i.lane.release();
		};
		const releaseAbandonedOutliving = () => {
			if (!turnEnded || outlivingCleanup !== "close" && outlivingCleanup !== "cancel" || disposed || hasPendingWritten()) return Promise.resolve();
			const needsCancel = outlivingCleanup === "cancel";
			outlivingCleanup = "released";
			if (warm.get(slot.lane) === slot && !slot.ctrl.parked) return Promise.resolve();
			retireProc(proc);
			if (needsCancel) cancelNative(slot);
			if (warm.get(slot.lane) === slot && slot.ctrl.parked) {
				if (needsCancel || isQuietSlot(slot)) return closeUnhealthy(slot);
				return Promise.resolve();
			}
			closeIdle(proc);
			return Promise.resolve();
		};
		const flushSteers = () => {
			if (!ending?.detached && hasPendingWritten()) return;
			for (const i of steerItems) {
				if (i.state === "pending") return;
				if (i.state !== "retry" || i.scheduled) continue;
				i.scheduled = true;
				clearSteerTimer(i);
				dropSteerRes(i);
				syncSteerOutliving(i);
				if (!disposed && !ownerSignal.aborted && i.next.current()) {
					const reserved = i.laneReleased ? void 0 : i.lane;
					i.laneReleased = true;
					i.resolve(schedule(i.next, run.key, void 0, i.place, void 0, run.key, reserved));
				} else {
					releaseSteerLane(i);
					i.resolve(stopped);
				}
			}
		};
		settleVerifiedSteers = (retired) => {
			for (const i of steerItems) if (retired) {
				if (i.state !== "pending" || !i.written) continue;
				finalizeSteer(i, "accepted");
				releaseSteerLane(i);
				i.resolve(run.result.then((r) => resultFor(run, i.next, r)));
			} else if (i.state === "pending" || i.state === "retry" && !i.scheduled) {
				i.detached = true;
				if (i.state === "pending" && i.written && i.seq === machine.promptSeq) i.verifiedDetached = true;
				releaseSteerLane(i);
			}
			releaseAbandonedOutliving();
			flushSteers();
		};
		const cancelSteer = (i, abortLiveRpc) => {
			if (i.state !== "pending" && i.state !== "retry" || i.scheduled) return Promise.resolve();
			if (!i.written) i.restore?.();
			finalizeSteer(i, "done");
			if (abortLiveRpc) {
				if (i.written && turnEnded && !i.detached && (outlivingCleanup === "none" || outlivingCleanup === "close")) outlivingCleanup = "cancel";
				i.abort?.();
			}
			const closing = releaseAbandonedOutliving();
			releaseSteerLane(i);
			i.resolve(stopped);
			return closing;
		};
		const cancelAllSteers = () => {
			for (const i of steerItems) cancelSteer(i, turnEnded);
		};
		const expireSteer = (i) => {
			if (i.state !== "pending") return;
			if (i.detached && i.verifiedDetached) {
				finalizeSteer(i, "accepted_cutoff");
				releaseSteerLane(i);
				flushSteers();
				i.resolve(run.result.then((r) => resultFor(run, i.next, r)));
				return;
			}
			finalizeSteer(i, "done");
			if (i.written) {
				if (turnEnded && !i.detached && (outlivingCleanup === "none" || outlivingCleanup === "close")) outlivingCleanup = "cancel";
				i.abort?.();
			}
			releaseAbandonedOutliving();
			releaseSteerLane(i);
			flushSteers();
			const message = i.detached ? copy.error.detachedSteerSilent : copy.error.silent;
			i.resolve((async () => {
				if (!disposed && i.next.current()) await kit.reply(i.next.agent, i.place, message, { notifyOwner: false });
				return failed(message);
			})());
		};
		ownerSignal.addEventListener("abort", cancelAllSteers, { once: true });
		async function runPromptHook(prompt) {
			try {
				return interpretUserPromptSubmit(await withSignal(host.dispatchHook("UserPromptSubmit", {
					session_id: id,
					cwd,
					hook_event_name: "UserPromptSubmit",
					prompt
				}, {
					agent: run.member,
					session: id
				}), signal));
			} catch (err) {
				signal.throwIfAborted();
				warning("UserPromptSubmit hook")(err);
				return interpretUserPromptSubmit(void 0);
			}
		}
		let steers = Promise.resolve(), baseCursor = cursor, originalNamed = slot.named;
		const enteredSteers = [];
		const initialShown = shown, initialOwner = run.owner, initialPlace = run.place;
		const hasOpenRequests = () => {
			if (rpc.hasOpenAgentRequests(id)) return true;
			for (const k of machine.activeChildren()) if (rpc.hasOpenAgentRequests(k)) return true;
			return false;
		};
		function installSteer(firstSubmission) {
			if (!delivery || !run.place || compact || run.folderFallback) return;
			const orig = selected(delivery), cfg = config(delivery.config), origFolder = assigned(run.member, run.place), topLevel = run.place.topLevel;
			run.steer = (next, nextPlace) => {
				const nextCfg = config(next.config), curModel = model(), curEffort = optVal(slot, "thought_level");
				const consistent = steerSelectionConsistent(next, nextCfg, orig, {
					period,
					curModel,
					curEffort,
					defaultModel: slot.defaults.model,
					defaultEffort: slot.defaults[`thought_level/${curModel ?? ""}`]
				});
				if (completed || machine.inactive || !rpc.connected || !foreground(proc) || signal.aborted || hasOpenRequests() || machine.hasOpenQuestion() || !consistent || nextCfg.workspace !== cfg.workspace || nextCfg.scope !== cfg.scope || nextCfg.instructions !== cfg.instructions || next.team !== delivery.team || nextPlace.topLevel !== topLevel || assigned(run.member, nextPlace) !== origFolder) return;
				machine.onSteerQueued(now());
				let resolve;
				const result = new Promise((r) => {
					resolve = r;
				});
				let prepared;
				const restore = () => {
					const p = prepared;
					prepared = void 0;
					p?.restore();
				};
				const res = {
					member: run.member,
					key: run.key,
					at: now(),
					cancel: () => {
						cancelSteer(item, turnEnded);
					},
					flush: flushSteers
				};
				const item = {
					state: "pending",
					next,
					place: nextPlace,
					lane: reserve(slot.lane),
					written: false,
					laneReleased: false,
					scheduled: false,
					detached: false,
					verifiedDetached: false,
					countedOutliving: false,
					res,
					restore,
					result,
					resolve
				};
				reservations.add(res);
				steerItems.push(item);
				changed();
				const markRetry = () => {
					if (item.state !== "pending") return;
					clearSteerTimer(item);
					item.state = "retry";
					syncSteerOutliving(item);
					if (ending?.detached) {
						item.detached = true;
						releaseSteerLane(item);
					}
					if (turnEnded && !item.detached && proc.phase === "retiring" && outlivingCleanup === "none") outlivingCleanup = "close";
					releaseAbandonedOutliving();
					flushSteers();
				};
				const dropDone = () => {
					if (item.state !== "pending") return;
					finalizeSteer(item, "done");
					releaseSteerLane(item);
					item.resolve(stopped);
					flushSteers();
				};
				const task = async () => {
					try {
						await firstSubmission;
						await submission;
						if (item.state !== "pending") return;
						if (ownerSignal.aborted || !next.current()) return dropDone();
						if (turnEnded || completed || lost?.aborted) return markRetry();
						const built = await promptContent(kit, host, next, caps, cwd, signal, host.read && readFile, nextPlace, cursor, void 0, model() ?? selected(next).model);
						prepared = built.prepared;
						if (!built.text || !next.current() || item.state !== "pending" || ownerSignal.aborted) {
							restore();
							return dropDone();
						}
						if (turnEnded || completed || !active) {
							restore();
							return markRetry();
						}
						const promptHook = await runPromptHook(built.text);
						if (item.state !== "pending" || ownerSignal.aborted || !next.current()) {
							restore();
							return dropDone();
						}
						if (turnEnded || completed || !active) {
							restore();
							return markRetry();
						}
						if (promptHook.blocked) {
							restore();
							record({
								type: "notice",
								severity: "info",
								title: copy.activity.promptBlocked,
								...promptHook.reason && { description: promptHook.reason }
							});
							finalizeSteer(item, "done");
							releaseSteerLane(item);
							item.resolve({ ok: true });
							flushSteers();
							return;
						}
						const sections = parsePromptSections(built.text);
						const opts = advertisedCommands(proc.updating.get(id) ?? slot.commands);
						const accepted = await submit([
							{
								type: "text",
								text: steerText(defuseSlashCommands(built.text, opts, false))
							},
							...promptHook.additionalContext ? [{
								type: "text",
								text: defuseQuotedSlashCommands(promptHook.additionalContext, opts)
							}] : [],
							...built.blocks
						], {
							delivery: next,
							human: true,
							canWrite: () => item.state === "pending" && active && foreground(proc) && !hasOpenRequests() && !machine.hasOpenQuestion(),
							written: (cancel, seq) => {
								item.written = true;
								item.seq = seq;
								item.abort = cancel;
								syncSteerOutliving(item);
								enteredSteers.push({
									delivery: next,
									place: nextPlace,
									cursor: prepared?.cursor,
									shown: next.step ? next : void 0
								});
								cursor = prepared?.cursor;
								checkpoint();
								run.owner = next;
								run.place = nextPlace;
								run.wakeRoot = targetRoot(next, nextPlace);
								slot.agent = next.agent;
								if (nextPlace.topLevel) slot.named ??= next.named;
								if (next.step) {
									shown?.superseded?.();
									shown = next;
									previousStep = "";
								}
								record({
									type: "steer",
									asked: eventText(next),
									...author(next),
									...sections.length && { sections }
								});
								next.acknowledged?.({ steering: true });
							},
							blocked: (err) => {
								if (item.state === "accepted_cutoff") {
									item.state = "done";
									if (disposed || ownerSignal.aborted || !next.current()) return;
									const info = failureInfo(err ?? new AgyError(copy.error.turnFailed), run.generation);
									if (info.stopped) return;
									if (info.signedOut) account.noteSignedOutHandoff(run.renewalAtStart);
									kit.reply(next.agent, nextPlace, info.message, { notifyOwner: info.notify }).catch(warning("failure reply"));
									return;
								}
								if (item.state !== "pending") return;
								const idx = enteredSteers.findIndex((r) => r.delivery === next);
								if (idx >= 0) enteredSteers.splice(idx, 1);
								const prior = enteredSteers.at(-1);
								restore();
								if (!turnEnded && !completed) {
									cursor = prior ? prior.cursor : baseCursor;
									checkpoint();
									run.owner = prior?.delivery ?? initialOwner;
									run.place = prior?.place ?? initialPlace;
									run.wakeRoot = run.owner && run.place ? targetRoot(run.owner, run.place) : void 0;
									slot.agent = (run.owner ?? delivery).agent;
									slot.named = originalNamed ?? enteredSteers.find((r) => r.place.topLevel && r.delivery.named)?.delivery.named;
									const restoredShown = [...enteredSteers].reverse().find((r) => r.shown)?.shown ?? initialShown;
									if (shown !== restoredShown) {
										shown = restoredShown;
										previousStep = "";
									}
								}
								markRetry();
							},
							settled: (resp, err, current) => {
								if (item.state === "accepted_cutoff") {
									item.state = "done";
									if (!(resp?.stopReason === "error" || err instanceof AcpError || isSignInRequired(err) || isDiskFullError(err) || err instanceof ProcessExited && err.code !== 0 && err.code !== null) || current || disposed || ownerSignal.aborted || !next.current()) return;
									(async () => {
										let finalErr = err !== void 0 ? await upgradeProcDiskFull(proc, err) : void 0;
										if (finalErr !== void 0) finalErr = await upgradeAuthOffline(setupFolder, proc.folder?.folder, finalErr, ownerSignal);
										if (finalErr !== void 0) finalErr = await resolveUnconfirmedSignIn(finalErr, run.generation, ownerSignal);
										if (disposed || ownerSignal.aborted || !next.current()) return;
										const info = steerFailureInfo(resp, finalErr);
										if (info.stopped) return;
										if (info.signedOut) account.noteSignedOutHandoff(run.renewalAtStart);
										await kit.reply(next.agent, nextPlace, info.message, { notifyOwner: info.notify }).catch(warning("failure reply"));
									})();
									return;
								}
								if (item.state !== "pending") return;
								if (err === void 0 && resp !== void 0 && resp.stopReason !== "error" && resp.stopReason !== "cancelled") {
									finalizeSteer(item, "accepted");
									releaseAbandonedOutliving();
									releaseSteerLane(item);
									item.resolve(run.result.then((r) => resultFor(run, next, r)));
									flushSteers();
									return;
								}
								finalizeSteer(item, "done");
								releaseAbandonedOutliving();
								releaseSteerLane(item);
								if (current) {
									item.resolve(run.result.then((r) => resultFor(run, next, r)));
									flushSteers();
									return;
								}
								flushSteers();
								if (resp?.stopReason === "cancelled" || err === void 0 && resp === void 0) {
									item.resolve(stopped);
									return;
								}
								item.resolve((async () => {
									let finalErr = err !== void 0 ? await upgradeProcDiskFull(proc, err) : void 0;
									if (finalErr !== void 0) finalErr = await upgradeAuthOffline(setupFolder, proc.folder?.folder, finalErr, ownerSignal);
									if (finalErr !== void 0) finalErr = await resolveUnconfirmedSignIn(finalErr, run.generation, ownerSignal);
									if (disposed || ownerSignal.aborted) return stopped;
									const info = steerFailureInfo(resp, finalErr);
									if (turnEnded && !disposed && next.current()) await kit.reply(next.agent, nextPlace, info.message, { notifyOwner: info.notify }).catch(warning("failure reply"));
									return info.stopped ? stopped : failedOut(info.message, info.signedOut, run.renewalAtStart, void 0, info.connectionLost);
								})());
							}
						});
						if (accepted !== true) {
							restore();
							if (accepted === "withdrawn" || ownerSignal.aborted) dropDone();
							else markRetry();
						}
					} catch (err) {
						if (!item.written) restore();
						if (item.state !== "pending" || item.written) return;
						if (err instanceof AttachmentError) {
							finalizeSteer(item, "done");
							releaseSteerLane(item);
							flushSteers();
							const { message, notify } = failureInfo(err, run.generation);
							item.resolve(kit.reply(next.agent, nextPlace, message, { notifyOwner: notify }).catch(warning("failure reply")).then(() => failed(message)));
						} else markRetry();
					} finally {
						machine.onSteerSettled(now());
					}
				};
				steers = steers.then(task);
				steers.catch(failTransport);
				return {
					result,
					stop: async () => {
						if (!turnEnded) {
							run.stop.abort();
							cancelSteer(item, false);
							await Promise.allSettled([run.result, result]);
							return;
						}
						const closing = cancelSteer(item, true);
						flushSteers();
						await Promise.allSettled([result, closing]);
					}
				};
			};
		}
		try {
			if (compact) slot.compacting = true;
			signal.throwIfAborted();
			rpc.gone.throwIfAborted();
			if (delivery?.named && run.place?.topLevel && !run.ephemeral) slot.named = delivery.named;
			originalNamed = slot.named;
			learn(slot, slot.options, fallbackModel);
			const keepAt = now();
			const keepRetiring = !period && !!recent && hasCarryoverRetiringWork(recent.carryover, {
				liveWirePrompt: slot.hasLiveWirePrompt(keepAt, recent.carryover),
				hasOutlivingSteer: slot.hasOutlivingSteer,
				openHooks: slot.openHooks,
				frames: recent.frames.length
			}, keepAt);
			if (!compact) {
				record({
					type: "session",
					id
				});
				if (fulfilled.recovered) record({
					type: "notice",
					severity: "info",
					...copy.error.sessionResetNotice
				});
				if (delivery && !period) await applySettings(slot, delivery, signal, keepRetiring, !!fresh, !!fulfilled.resumed);
				if (slot.answeredModel && model() !== slot.answeredModel) slot.answeredModel = void 0;
			}
			const finishResult = (value, healthy) => ({
				result: value,
				healthy,
				ending,
				carry: machine.carryover(),
				wakes: machine.wakes
			});
			const built = delivery && !period ? await promptContent(kit, host, delivery, caps, cwd, signal, host.read && readFile, run.place, cursor, fulfilled.standalone, model() ?? selected(delivery).model) : void 0;
			firstPrepared = built?.prepared;
			if (delivery && (!period && !built?.text || !delivery.current())) return finishResult(stopped, false);
			signal.throwIfAborted();
			slot.handler = fulfilled.handler;
			if (fulfilled.handler) slot.tools = runTool(fulfilled.handler);
			slot.hookNotice = (reason, root) => {
				record({
					type: "notice",
					severity: "info",
					title: copy.activity.hookStopped,
					...reason && { description: reason }
				});
				if (root) machine.onHookTerminated();
			};
			slot.hookActivity = (closed) => {
				if (!completed && !machine.retiring && !signal.aborted) machine.onHookActivity(now(), closed);
			};
			slot.hookContinued = async () => {
				if (completed || machine.inactive || signal.aborted) return;
				const freshLog = !compact && host.sessionLog ? await probe((s) => probeLog(-1, s), 1500) : void 0;
				if (!completed && !machine.inactive && !signal.aborted) machine.onHookContinued(now(), freshLog);
			};
			for (const reason of slot.pendingHookNotices.splice(0)) slot.hookNotice(reason, false);
			if (slot.hookEffects.get(id)?.terminateReason !== void 0) machine.onHookTerminated();
			if (!compact) release = rpc.allowWhile(id, signal);
			const acquiring = slot.ctrl.phase === "acquiring", handoff = acquiring ? slot.ctrl.activate() : void 0;
			if (acquiring) {
				active = true;
				if (!period && handoff) machine.onSyncCarryover(now(), handoff.carryover);
				for (const item of handoff?.frames ?? []) display(item.frame, false);
				releaseHeld(slot, !!fulfilled.handler);
			}
			if (compact) {
				await deadline(AbortSignal.any([signal, rpc.gone]), 2e3, async (wait) => {
					if (slot.commands === void 0) await withSignal(new Promise((ready) => {
						const prev = slot.frame;
						slot.frame = (frame, replay) => {
							prev?.(frame, replay);
							if (frame.sessionUpdate === "available_commands_update") {
								slot.frame = prev;
								ready();
							}
						};
					}), wait);
					if (!slot.commands?.includes("compact")) throw new AgyError(copy.error.compactUnsupported);
				}, new AgyError(copy.error.compactUnsupported));
				await submit([{
					type: "text",
					text: "/compact"
				}], { canWrite: () => foreground(proc) });
			} else if (period && delivery) {
				invalidateBaseline(slot);
				sent = true;
				installSteer();
				delivery.acknowledged?.();
				const before = slot.log ?? (host.sessionLog && await probe((s) => probeLog(-1, s))) ?? void 0;
				if (!completed && !machine.inactive) {
					started = active = true;
					machine.onWakeReplayed(now(), handoff?.carryover ?? emptyCarryover(now()), handoff?.wakes ?? 0, before);
				}
			} else if (delivery && built?.text) {
				const { text, blocks: attachments } = built;
				const writing = (async () => {
					const promptHook = await runPromptHook(text);
					if (!driving || completed || machine.inactive || signal.aborted) return false;
					if (!delivery.current()) return "withdrawn";
					if (promptHook.blocked) {
						record({
							type: "notice",
							severity: "info",
							title: copy.activity.promptBlocked,
							...promptHook.reason && { description: promptHook.reason }
						});
						return "blocked";
					}
					if (slot.baselineTask) await withSignal(slot.baselineTask, signal).catch(() => void 0);
					invalidateBaseline(slot);
					const instr = fulfilled.placement?.prompt;
					const [base, digest, , before] = await Promise.all([
						fulfilled.resumed && host.sessionFiles ? probe((s) => files.baseline(id, cwd, s)) : void 0,
						instr === void 0 ? void 0 : instructionDigest(instr),
						slot.mcpReady ? waitMcp(slot, signal, record) : void 0,
						!compact && host.sessionLog ? probe((s) => probeLog(-1, s)) : void 0
					]);
					if (base) slot.baseline = mergePendingReplyBaseline(slot.baseline, base);
					signal.throwIfAborted();
					if (!driving || completed || machine.inactive) return false;
					const opts = advertisedCommands(proc.updating.get(id) ?? slot.commands);
					const directOwner = delivery.trigger.type === "mention" && isDirectOwnerEvent(delivery.trigger.event, delivery.agent.owner);
					const defusedText = defuseSlashCommands(text, opts, directOwner);
					const include = digest !== void 0 && sendInstructions(isSlashCommand(defusedText), slot.compactions !== slot.coveredCompactions, slot.digest, digest);
					const sections = parsePromptSections(text);
					return submit([
						{
							type: "text",
							text: defusedText
						},
						...include && instr !== void 0 ? [{
							type: "text",
							text: defuseQuotedSlashCommands(instr, opts)
						}] : [],
						...promptHook.additionalContext ? [{
							type: "text",
							text: defuseQuotedSlashCommands(promptHook.additionalContext, opts)
						}] : [],
						...attachments
					], {
						delivery,
						hasBefore: true,
						before,
						canWrite: () => foreground(proc) || keepRetiring && proc.phase === "retiring",
						written: () => {
							run.prompted = true;
							sent = true;
							baseCursor = cursor = firstPrepared?.cursor ?? cursor;
							if (include) {
								slot.digest = digest;
								slot.coveredCompactions = slot.compactions;
							}
							checkpoint();
							if (sections.length) record({
								type: "prompt",
								sections
							});
							delivery.acknowledged?.();
						}
					});
				})();
				installSteer(writing);
				const written = await writing;
				if (written === "blocked") return finishResult({ ok: true }, !fresh);
				if (written !== true) return finishResult(stopped, false);
			}
			const final = await done;
			await question;
			if (questionFailure) throw questionFailure.error;
			if (final.outcome === "stopped") {
				retireProc(proc);
				if (!rpc.connected) run.terminalize = true;
				await drain().catch(() => void 0);
				return finishResult(stopped, false);
			}
			if (final.outcome === "failed") {
				if (final.failure?.signInRequired) throw new SignInRequired(final.failure.detail);
				if (final.failure?.verificationRequired) throw new AccountVerificationRequired(final.failure.verificationUrl);
				if (final.failure?.modelUnavailable) throw new ModelUnavailableError(final.failure.modelUnavailable, final.failure.message);
				if (final.failure?.connectionLost !== void 0) throw new TurnProviderError(final.failure.message, final.failure.connectionLost);
				throw new AgyError(final.failure?.message ?? copy.error.turnFailed);
			}
			if (providerConfirmed && run.generation !== void 0) account.clearVerification(run.generation, run.verificationAtStart);
			if (compact) {
				slot.compactions++;
				clearDigest(slot);
			} else if (model()) {
				slot.answeredModel = model();
				if (run.place && sent && !run.ephemeral) patchSaved(slot, (r) => r.answeredModel !== slot.answeredModel ? {
					...r,
					answeredModel: slot.answeredModel
				} : void 0);
			}
			await drain();
			signal.throwIfAborted();
			if (final.hookTerminated) run.hookTerminated = true;
			return finishResult({ ok: true }, (sent || !!compact) && !final.retired);
		} finally {
			if (compact) slot.compacting = false;
			endedModel = model() ?? "";
			driving = false;
			turnEnded = true;
			disableSteer();
			slot.frame = slot.progress = slot.tools = slot.handler = slot.hookNotice = slot.hookActivity = slot.hookContinued = void 0;
			release?.();
			clearTimer();
			ownerSignal.removeEventListener("abort", onStop);
			ownerSignal.removeEventListener("abort", cancelAllSteers);
			rpc.gone.removeEventListener("abort", onGone);
			lost?.removeEventListener("abort", onLost);
			if (ownerSignal.aborted) cancelAllSteers();
			else {
				for (const i of steerItems) syncSteerOutliving(i);
				if (hasPendingWritten() && !ending?.detached && proc.phase === "retiring" && outlivingCleanup === "none") outlivingCleanup = "close";
				for (const i of steerItems) if (i.state === "pending" && i.cancelTimer === void 0) i.cancelTimer = scheduleSleepAware(() => expireSteer(i), PROMPT_SILENCE_MS, now);
				flushSteers();
			}
			if (!sent) firstPrepared?.restore();
			if (run.place && !run.ephemeral) saveCost(slot);
			try {
				recordUsage(store, run.member, id, run.place ?? (compact ? usagePlace(run.key) : void 0), endedModel, usage, cost, !fresh, fulfilled.usageWake);
			} catch (err) {
				warning("usage")(err);
			}
			const finalCarry = machine.carryover();
			if (ending?.detached && turnWirePrompts.size) {
				const detachedIds = /* @__PURE__ */ new Set();
				for (const [toolId, t] of finalCarry.tools) if (t.detached === "awaited") detachedIds.add(toolId);
				if (detachedIds.size) {
					for (const entry of turnWirePrompts) if (slot.wirePrompts.has(entry)) entry.detachedTools = detachedIds;
				}
			}
			if (!ending?.failure?.signInRequired && (ending?.reportBackground || keepAlive) && parkAfter(slot, true, signal, finalCarry, machine.wakes, run) && ending?.outcome === "failed" && hasReleasedRunningCommand(finalCarry, now())) run.keepCommands = true;
		}
	}
	async function execute(delivery, run, owner, record, standalone, usageWake) {
		run.verificationAtStart = account.verificationSeq;
		const cfg = config(delivery.config), period = wakePeriod(delivery);
		const agent = agentIdentity(delivery.agent);
		if (!agent) throw new AgyError(copy.error.credentialBindFailed);
		let fallbackFolder;
		if (run.folderFallback && run.place && host.probeDirectory && kit.resolveConversationFolder) {
			const resolved = await withSignal(kit.resolveConversationFolder(delivery, run.place, {
				assigned: assigned(run.member, run.place),
				workspace: cfg.workspace,
				probe: host.probeDirectory
			}), owner);
			if (!resolved) throw new FallbackTurnError("folder-fallback-target-changed");
			if (resolved.folder) {
				fallbackFolder = resolved.folder;
				if (resolved.folder.fallback) {
					run.ephemeral = true;
					run.execKey = `${run.key}/fallback/${crypto.randomUUID()}`;
				}
			}
		}
		const execKey = run.execKey ?? run.key, lane = laneKey(run.member, execKey);
		let retry, retired = false;
		for (;;) {
			const lost = new AbortController(), signal = AbortSignal.any([owner, lost.signal]);
			let curWarm = run.ephemeral ? void 0 : warm.get(lane), proc, slot;
			let preServer, preServerClaimed = false, preServerAbandoned = false;
			try {
				const hasSavedRow = !!(run.place && !run.ephemeral && !retry);
				const row = hasSavedRow ? await readSaved(run.member, run.key, signal) : void 0;
				if (run.place && !run.ephemeral && !period && curWarm?.ctrl.parked && curWarm.id !== row?.id) {
					await withSignal(closeSlot(curWarm, "replaced"), signal);
					curWarm = warm.get(lane);
				}
				const keepRetiring = !period && !run.ephemeral && !!curWarm?.ctrl.parked && hasRetiringWork(curWarm);
				const launched = await startProcess({
					member: run.member,
					key: execKey,
					cfg,
					authSignal: signal,
					run,
					agent,
					replacing: !!retry || retired,
					preferred: curWarm?.proc,
					waking: curWarm?.ctrl.isCurrentWake(period, true) || keepRetiring,
					cwdOverride: run.ephemeral ? fallbackFolder?.cwd : void 0,
					...hasSavedRow && { savedRow: { value: row } }
				});
				proc = launched.process;
				proc.active++;
				const promptTask = (fallbackFolder ? Promise.resolve(fallbackFolder.cwd) : assigned(run.member, run.place) ? sessionDirectory(run.member, run.key, launched.cwd, signal, run.place) : Promise.resolve(launched.cwd)).then((cwd) => withSignal(kit.systemPrompt(delivery, {
					scope: cfg.scope,
					cwd,
					instructions: cfg.instructions,
					...cwd !== launched.cwd && { workspace: launched.cwd },
					...run.place && { conversation: run.place }
				}), signal).then((instr) => ({
					cwd,
					instr
				})));
				let preServe;
				if (!period && (run.ephemeral || !curWarm && !warm.get(lane))) {
					let boundSlot, boundFallback, preClosed = false;
					const promise = withRoom(() => host.serve(async (message) => {
						const req = message ?? {};
						if (req.method === "notifications/cancelled") {
							boundSlot?.heldCalls.get(req.params?.requestId)?.release(false, true);
							return;
						}
						if (req.method !== "tools/call") return boundFallback ? trackTool(run.member, (boundSlot?.handler ?? boundFallback)(message)) : mcpError(req.id, "No active turn");
						if (boundSlot?.tools) return boundSlot.tools(message);
						if (boundSlot && (boundSlot.ctrl.parked || boundSlot.ctrl.phase === "acquiring") && boundSlot.ctrl.parking?.supportsWake && (typeof req.id === "number" || typeof req.id === "string")) return held(boundSlot, message, req.id);
						return mcpError(req.id, "No active turn");
					}), signal).then((srv) => {
						if (signal.aborted || preServerAbandoned) {
							srv.close().catch(warning("tools close"));
							return srv;
						}
						preServer = srv;
						srv.closed.then(() => {
							preClosed = true;
							if (preServerAbandoned) return;
							if (boundSlot) {
								boundSlot.serverClosed = true;
								boundSlot.disconnect?.();
								if (boundSlot.ctrl.parked) closeUnhealthy(boundSlot);
							} else lost.abort(new AgyError(copy.error.toolsDisconnected));
						});
						return srv;
					});
					trackTool(run.member, promise.then(() => void 0, () => void 0));
					preServe = {
						promise,
						claim: () => {
							preServerClaimed = true;
						},
						bind: (s, fb) => {
							boundSlot = s;
							boundFallback = fb;
						},
						isClosed: () => preClosed
					};
				}
				const [caps, { cwd, instr }] = await Promise.all([withSignal(proc.ready, signal), promptTask]);
				const matched = row && row.identity === proc.identity && (!row.cwd || row.cwd === cwd) ? row : void 0;
				const system = [
					instr,
					BUZZ_TOOL_PREFIX_LINE,
					DEFERRED_TOOLS_LINE
				].filter(Boolean).join("\n\n");
				const meta = {
					system,
					instructions: cfg.instructions,
					scope: cfg.scope,
					team: delivery.team,
					topLevel: !!run.place?.topLevel
				};
				const placement = systemPromptPlacement(caps, system, ["buzz"]);
				const handler = proxyBuzzTools(kit.tools(delivery.agent, run.place, {
					...host.read && { read: (path) => readFile(path, cwd, signal) },
					contextTokens: () => slot?.context ?? (matched ? proc?.openingMetrics.get(matched.id)?.context : void 0)
				}));
				const opened = await getSlot(proc, caps, run, delivery, cwd, meta, signal, handler, placement, matched, retry, lost, preServe);
				if (!opened) {
					delivery.ignored?.();
					return stopped;
				}
				slot = opened.slot;
				if (run.place) {
					slot.wakeRoot = targetRoot(delivery, run.place) ?? slot.wakeRoot;
					run.wakeRoot = slot.wakeRoot;
				}
				const res = await drive(slot, run, owner, record, {
					delivery,
					handler,
					saved: matched,
					fresh: opened.fresh,
					resumed: opened.resumed,
					recovered: opened.recovered,
					placement,
					standalone,
					period,
					lost: lost.signal,
					usageWake
				});
				if (!slot.ctrl.parked) parkAfter(slot, res.healthy, signal, res.carry, res.wakes, run);
				return res.result;
			} catch (err) {
				if (owner.aborted || disposed || !delivery.current() || run.generation !== account.generation) throw err;
				err = await upgradeProcDiskFull(proc, err, owner);
				if (err instanceof UnconfirmedSignInRequired) {
					const offline = await upgradeAuthOffline(setupFolder, proc?.folder?.folder, err.causeError, owner);
					if (offline instanceof AuthOfflineError) throw offline;
				} else if (isSignInRequired(err)) {
					const offline = await upgradeAuthOffline(setupFolder, proc?.folder?.folder, err, owner);
					if (offline instanceof AuthOfflineError) throw offline;
				}
				if (owner.aborted || disposed || !delivery.current() || run.generation !== account.generation) throw err;
				if (err instanceof ReplaceProcess && !retry && !run.ephemeral) {
					forget(run.member, run.key, err.saved.id);
					retry = err.next;
				} else if (err instanceof Retired && !retired) retired = true;
				else throw err instanceof ReplaceProcess ? err.original : err;
			} finally {
				if (!preServerClaimed) {
					preServerAbandoned = true;
					if (preServer) {
						const srv = preServer;
						preServer = void 0;
						await srv.close().catch(warning("tools close"));
					}
				}
				if (slot && !slot.ctrl.parked) await closeUnhealthy(slot);
				else if (!slot && !period && !run.ephemeral && curWarm?.ctrl.parked) await closeUnhealthy(curWarm);
				if (proc) {
					proc.active--;
					closeIdle(proc);
				}
			}
		}
	}
	function schedule(delivery, key, outer, conversation, standalone, activityKey = key, reserved, folderFallback = false) {
		const member = delivery.agent.key, runId = outer ? key : crypto.randomUUID();
		const record = (event) => activity?.(member, activityKey, event, runId);
		const run = enqueue(member, key, outer, {
			owner: delivery,
			place: conversation,
			whole: config(delivery.config).scope === "thread" && conversation?.channel === key,
			...folderFallback && { folderFallback: true }
		}, async (r, signal, previous) => {
			const expired = () => outer?.aborted && signal.reason === outer.reason && (outer.reason?.name === "TimeoutError" || /deadline/i.test(outer.reason?.message ?? ""));
			let began = false;
			try {
				if (previous) await previous;
				if (disposed || !delivery.current()) return stopped;
				signal.throwIfAborted();
				const ownWake = isWake(delivery), slot = ownWake ? warmOf(member, key) : void 0;
				if (ownWake && !slot?.ctrl.isCurrentWake(wakePeriod(delivery))) {
					delivery.ignored?.();
					return stopped;
				}
				let activeDelivery = delivery;
				if (!ownWake && delivery.route) {
					const picked = await withSignal(delivery.route(), signal);
					if (!picked || disposed || !delivery.current()) return stopped;
					signal.throwIfAborted();
					activeDelivery = applyRoutePick(delivery, picked);
				}
				const newSession = !!conversation && !ownWake && newSessions.delete(laneKey(member, key));
				const wakes = slot?.ctrl.parking?.wakes;
				const asked = ownWake ? wakes === void 0 ? copy.activity.backgroundWake : copy.activity.backgroundWakeCount(wakes, 8) : eventText(delivery);
				record({
					type: "start",
					where: conversation?.where ?? copy.activity.standalone,
					conversation: !!conversation,
					asked,
					...author(delivery),
					...newSession && { newSession: true }
				});
				began = true;
				const res = await execute(activeDelivery, r, signal, record, standalone, conversation ? void 0 : activityKey);
				if (expired()) throw new AgyError(copy.error.turnTimeout);
				const stop = "stopped" in res && !!res.stopped;
				if (!stop && lostReply({
					place: !!r.place,
					trigger: delivery.trigger.type,
					hookTerminated: r.hookTerminated,
					...r.reply
				})) throw new AgyError(copy.error.replyNotPosted);
				finishRec(record, stop ? "stopped" : "done", void 0, stop && r.terminalize);
				return res;
			} catch (err) {
				if (expired()) {
					if (began) finishRec(record, "failed", copy.error.turnTimeout, r.terminalize);
					return failed(copy.error.turnTimeout);
				}
				if (signal.aborted || disposed) {
					if (began) finishRec(record, "stopped", void 0, r.terminalize);
					return stopped;
				}
				err = await resolveUnconfirmedSignIn(err, r.generation, signal);
				if (signal.aborted || disposed) {
					if (began) finishRec(record, "stopped", void 0, r.terminalize);
					return stopped;
				}
				const info = failureInfo(r.folderFallback && !r.prompted && !turnFolderErrorCode(err) && !isSignInRequired(err) && !(err instanceof AuthOfflineError) && !verificationChallenge(err) && !isDiskFullError(err) && !(err instanceof AccountChanged) && !(err instanceof AccountChanging) && !(err instanceof ModelUnavailableError) && !(err instanceof AttachmentError) ? new FallbackTurnError("fallback-session-unavailable") : err, r.generation);
				if (began) finishRec(record, info.stopped ? "stopped" : "failed", info.stopped ? void 0 : info.message, r.terminalize, !info.stopped && r.keepCommands);
				if (r.place) {
					const activeOwner = r.owner ?? delivery;
					const failedModel = usesSavedModel(activeOwner, config(activeOwner.config).model) ? info.failedModel : void 0;
					try {
						await withSignal(kit.reply(activeOwner.agent, r.place, info.message, {
							notifyOwner: info.notify,
							...failedModel && { modelUnavailable: failedModel }
						}), signal);
					} catch (replyErr) {
						if (signal.aborted || disposed) return stopped;
						if (!info.signedOut && !info.stopped && !info.errorCode) throw replyErr;
						warning("failure reply")(replyErr);
					}
				}
				return info.stopped ? stopped : failedOut(info.message, info.signedOut, r.renewalAtStart, info.errorCode, info.connectionLost);
			}
		}, reserved);
		delivery.interruptible?.(async () => {
			run.stop.abort();
			await run.result;
		});
		changed();
		return run.result.then((res) => resultFor(run, delivery, res));
	}
	async function logout(delivery, place, owner) {
		const runId = crypto.randomUUID(), record = (e) => activity?.(delivery.agent.key, place.key, e, runId);
		record({
			type: "start",
			where: place.where,
			conversation: true,
			asked: "/logout",
			...author(delivery)
		});
		const err = !owner ? copy.signIn.logoutNotOwner : account.operation() !== "idle" ? copy.error.signInChanging : await account.signOut();
		const text = err ? copy.error.withSettingsLink(err, signInLink) : copy.signIn.signedOutFromChat;
		if (err) finishRec(record, "failed", text);
		try {
			await kit.reply(delivery.agent, place, text, { notifyOwner: false });
			if (!err) record({
				type: "posted",
				text
			});
		} finally {
			if (!err) finishRec(record, "done");
		}
		return err ? failed(text) : { ok: true };
	}
	async function compactTurn(run, cfg, row, signal, record, agent) {
		run.verificationAtStart = account.verificationSeq;
		const stale = await awaitWarm(laneKey(run.member, run.key), signal);
		if (stale?.ctrl.parked) {
			if (stale.id !== row.id) await withSignal(closeSlot(stale, "replaced"), signal);
			else if (stale.ctrl.phase !== "parked_quiet" || hasRetiringWork(stale)) throw new AgyError(copy.error.compactBusy);
		}
		const { process: proc, cwd, caps } = await launch({
			member: run.member,
			key: run.key,
			cfg,
			run,
			agent,
			authSignal: signal,
			savedRow: { value: row }
		});
		proc.active++;
		let slot;
		try {
			const folder = await sessionDirectory(run.member, run.key, cwd, signal, usagePlace(run.key));
			if (row.identity !== proc.identity || row.cwd && row.cwd !== folder) throw new AgyError(copy.error.sessionUnavailable);
			const prior = await awaitWarm(laneKey(run.member, run.key), signal);
			if (prior?.ctrl.parked) {
				if (viable(prior, proc, row, folder)) {
					if (!viable(prior, proc, row, folder, void 0, void 0, true)) throw new AgyError(copy.error.compactBusy);
					prior.ctrl.beginAcquire();
					invalidateBaseline(prior);
					slot = prior;
				} else await withSignal(closeSlot(prior, "replaced"), signal);
			}
			if (!slot) {
				const res = await openNative(proc, caps, {
					cwd: folder,
					mcpServers: []
				}, signal, run, row, void 0, true);
				slot = newSlot(proc, caps, run, void 0, folder, {
					system: "",
					instructions: cfg.instructions,
					scope: cfg.scope,
					team: void 0,
					topLevel: false
				}, res);
			}
			const res = await drive(slot, run, signal, record, {
				resumed: true,
				compact: true
			});
			parkAfter(slot, res.healthy, signal, res.carry, res.wakes);
			return res.result;
		} catch (err) {
			if (!signal.aborted && !disposed) {
				err = await upgradeProcDiskFull(proc, err, signal);
				if (err instanceof UnconfirmedSignInRequired) {
					const offline = await upgradeAuthOffline(setupFolder, proc.folder?.folder, err.causeError, signal);
					if (offline instanceof AuthOfflineError) throw offline;
				} else if (isSignInRequired(err)) {
					const offline = await upgradeAuthOffline(setupFolder, proc.folder?.folder, err, signal);
					if (offline instanceof AuthOfflineError) throw offline;
				}
			}
			if (isMissingSessionError(err)) {
				forget(run.member, run.key, row.id);
				throw new AgyError(copy.error.sessionUnavailable);
			}
			throw err;
		} finally {
			if (slot && !slot.ctrl.parked) await closeUnhealthy(slot);
			proc.active--;
			closeIdle(proc);
		}
	}
	async function retire(member) {
		cancelReservations(member);
		conversationCache.delete(member);
		const active = findRuns(member);
		for (const r of active) r.stop.abort();
		const settled = await Promise.allSettled([
			...[...processes].filter((p) => p.member === member).map((p) => p.rpc.close()),
			...active.map((r) => r.result),
			...[...warm.values()].filter((s) => s.member === member).map((s) => closeSlot(s, "disposed"))
		]);
		await Promise.allSettled(tools.get(member) ?? []);
		changed();
		for (const v of settled) if (v.status === "rejected") throw v.reason;
	}
	async function evictIdleProcess() {
		if (disposed) return false;
		const isProcIdle = (p) => p.rpc.connected && (p.phase === "ready" || p.phase === "retiring") && p.openHooks.size === 0 && !isProcessInUse(p, runs, reservations);
		const waitClose = (task) => {
			let timer;
			return Promise.race([task.catch(() => void 0), new Promise((resolve) => {
				timer = setTimeout(resolve, 5e3);
			})]).finally(() => clearTimeout(timer));
		};
		let emptyProc;
		for (const p of processes) {
			if (!isProcIdle(p) || p.sessions.size !== 0 || p.pendingSessions.size !== 0) continue;
			let hasWarm = false;
			for (const s of warm.values()) if (s.proc === p && s.ctrl.phase !== "closed") {
				hasWarm = true;
				break;
			}
			if (!hasWarm && (!emptyProc || p.startedAt < emptyProc.startedAt)) emptyProc = p;
		}
		if (emptyProc) {
			retireProc(emptyProc);
			await waitClose(emptyProc.rpc.close());
			return !emptyProc.rpc.connected || emptyProc.rpc.childExited;
		}
		const warmSlots = warm.size ? [...warm.values()] : [];
		const room = selectRoom(warmSlots, (s) => {
			if (!isProcIdle(s.proc) || s.proc.pendingSessions.size !== 0) return false;
			for (const o of s.proc.sessions.values()) if (o !== s && o.ctrl.phase !== "closed") return false;
			for (const o of warmSlots) if (o !== s && o.proc === s.proc && o.ctrl.phase !== "closed") return false;
			return true;
		});
		if (!room) return false;
		retireProc(room.proc);
		await waitClose(closeSlot(room, "evicted").then(() => room.proc.rpc.close()));
		return !room.proc.rpc.connected || room.proc.rpc.childExited;
	}
	function onBinaryUpdated() {
		if (disposed) return;
		for (const proc of [...processes]) {
			if (!foreground(proc) || !proc.rpc.connected) continue;
			let busy = isProcessInUse(proc, runs, reservations);
			const parkedSlots = [];
			for (const s of warm.values()) {
				if (s.proc !== proc || s.ctrl.phase === "closed") continue;
				if (!busy && s.ctrl.phase !== "closing" && !isQuietSlot(s)) busy = true;
				if (s.ctrl.parked) parkedSlots.push(s);
			}
			proc.phase = "retiring";
			if (!busy) {
				for (const s of parkedSlots) closeSlot(s, "replaced");
				closeIdle(proc);
			}
		}
	}
	const unwatch = account.subscribe(() => {
		for (const p of processes) if (p.generation !== account.generation) {
			closeRpc(p.rpc, "account close", new AccountChanged(account.lastChange === "lost"));
			evict(p, "replaced");
		}
		changed();
	});
	try {
		trimUsage(store);
	} catch (err) {
		warning("usage")(err);
	}
	const sync = (agents) => {
		const old = new Map(members);
		members.clear();
		for (const a of agents) members.set(a.key, config(a.config));
		for (const [m, prev] of old) if (members.get(m)?.workspace !== prev.workspace) retire(m).catch(warning("retire"));
	};
	const usage = async (member, { since, signal }) => {
		signal.throwIfAborted();
		await withSignal(flushUsage(store), signal);
		const prefix = STORAGE_KEYS.memberPrefix(member, "usage");
		for (const k of store.keys(prefix)) store.get(k);
		return Object.values(await withSignal(store.scan(prefix), signal)).flatMap((raw) => {
			const v = parseJson(raw);
			return v && v.lastAt >= since ? [v] : [];
		});
	};
	const sessionState = (member, place) => {
		const key = placeKey(member, place), run = findRuns(member, key)[0];
		if (run) return run.compact ? "compacting" : "active";
		if (hasRes(member, key)) return "active";
		return saved(member, key) ? "idle" : "unavailable";
	};
	const session = async (member, place, action, agent) => {
		const key = placeKey(member, place);
		if (action === "compact") {
			const cfg = members.get(member), row = await readSaved(member, key);
			if (!cfg || !row) throw new AgyError(copy.error.sessionUnavailable);
			if (hasRun(member, key) || hasRes(member, key)) throw new AgyError(copy.error.compactBusy);
			const bound = agentIdentity(agent);
			if (!bound) throw new AgyError(copy.error.credentialBindFailed);
			const id = crypto.randomUUID(), record = (e) => activity?.(member, key, e, id);
			const { result } = enqueue(member, key, void 0, {
				compact: true,
				whole: !!row.wholeUnderThreadScope
			}, async (r, signal, previous) => {
				try {
					if (previous) await previous;
					record({
						type: "start",
						conversation: true,
						asked: "/compact"
					});
					let res;
					try {
						res = await compactTurn(r, cfg, row, signal, record, bound);
					} catch (err) {
						if (!(err instanceof Retired) || signal.aborted || disposed || r.generation !== account.generation) throw err;
						res = await compactTurn(r, cfg, row, signal, record, bound);
					}
					finishRec(record, "stopped" in res ? "stopped" : "done");
					return res;
				} catch (err) {
					if (signal.aborted) {
						finishRec(record, "stopped");
						return stopped;
					}
					err = await resolveUnconfirmedSignIn(err, r.generation, signal);
					if (signal.aborted) {
						finishRec(record, "stopped");
						return stopped;
					}
					const info = failureInfo(err, r.generation);
					finishRec(record, "failed", info.message);
					return failed(info.message, info.signedOut, info.errorCode, info.connectionLost);
				}
			});
			changed();
			const outcome = await result;
			if ("stopped" in outcome) throw new AgyError(copy.error.compactInterrupted);
			if (!outcome.ok) throw new AgyError(outcome.error);
			return;
		}
		cancelReservations(member, key);
		const active = findRuns(member, key);
		for (const r of active) r.stop.abort();
		await Promise.allSettled(active.map((r) => r.result));
		const slot = warmOf(member, key);
		if (slot) await closeSlot(slot, "replaced");
		if (action === "new") {
			if (!await forget(member, key)) throw new AgyError(copy.error.sessionResetFailed);
			newSessions.add(laneKey(member, key));
		}
		changed();
	};
	const deliverResult = (p) => p.then((res) => {
		const r0 = !res.ok && res.signedOut ? signedOutRenewal.get(res) : void 0;
		if (r0 !== void 0) account.noteSignedOutHandoff(r0);
		return res;
	});
	return {
		subscribe: (listener) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		offered: () => account.offered(),
		readFile,
		readChildSteps: files.readChildSteps,
		readSwarmSteps: files.readSwarmSteps,
		run: async (delivery) => {
			const { agent, trigger } = delivery, cfg = config(delivery.config), conv = await kit.conversation(delivery, cfg.scope);
			if (!conv) {
				delivery.ignored?.();
				return;
			}
			delivery.signal.throwIfAborted();
			const { key } = conv;
			if (isWake(delivery)) {
				if (!host.wake || !warmOf(agent.key, key)?.ctrl.isCurrentWake(wakePeriod(delivery))) {
					delivery.ignored?.();
					return;
				}
				return delivery.workingUntil(deliverResult(schedule(delivery, key, void 0, conv)));
			}
			const cmd = logoutCommand(trigger, agent, trigger.type === "mention" && trigger.event.tags.some((p) => p[0] === "imeta"));
			if (cmd !== "none") return delivery.workingUntil(logout(delivery, conv, cmd === "owner"));
			const folderFallback = !!(host.probeDirectory && kit.resolveConversationFolder && await withSignal(kit.resolveConversationFolder(delivery, conv, {
				assigned: void 0,
				workspace: cfg.workspace,
				probe: host.probeDirectory
			}), delivery.signal));
			const matching = findRuns(agent.key, key), steer = !folderFallback && matching.length === 1 ? matching[0]?.steer?.(delivery, conv) : void 0;
			if (steer) {
				delivery.interruptible?.(steer.stop);
				delivery.workingUntil(deliverResult(steer.result));
			} else delivery.workingUntil(deliverResult(schedule(delivery, key, void 0, conv, void 0, key, void 0, folderFallback)));
		},
		runOnce: (turn) => schedule(turn.delivery, `${turn.key}/${crypto.randomUUID()}`, turn.signal, void 0, turn.prompt, turn.key),
		sync,
		usage,
		sessionState,
		session,
		retire,
		onBinaryUpdated,
		evictIdleProcess,
		conversations: (member) => {
			const rev = store.revision?.();
			if (rev !== void 0) {
				const cached = conversationCache.get(member);
				if (cached && cached.rev === rev) return cached.value;
			}
			const list = Object.freeze(records(store, STORAGE_KEYS.memberPrefix(member, "session")).map(({ key, at }) => ({
				key,
				at
			})).sort((a, b) => b.at - a.at));
			if (rev !== void 0) conversationCache.set(member, {
				rev,
				value: list
			});
			return list;
		},
		sessions: (member) => {
			const rows = /* @__PURE__ */ new Map();
			for (const s of warm.values()) if (s.member === member && s.ctrl.parked && s.ctrl.parking) rows.set(s.key, {
				key: s.key,
				at: Math.max(s.ctrl.parking.at, s.ctrl.parking.carryover.last),
				busy: false
			});
			for (const r of reservations) if (r.member === member) rows.set(r.key, {
				key: r.key,
				at: Math.max(r.at, rows.get(r.key)?.at ?? 0),
				busy: true
			});
			for (const r of runs) if (r.member === member && (r.place || r.compact)) rows.set(r.key, {
				key: r.key,
				at: r.started,
				busy: true
			});
			return [...rows.values()];
		},
		dispose: () => {
			if (!disposed) {
				disposed = true;
				unwatch();
				newSessions.clear();
				cancelReservations();
				const prevBridge = hookBridge;
				hookBridge = { phase: "closed" };
				bridgeAbort.abort(cancellation());
				if (prevBridge.phase === "open") prevBridge.server.close().catch(warning("hooks close"));
				else if (prevBridge.phase === "opening") prevBridge.opening.then((s) => s?.close()).catch(warning("hooks close"));
				hookProcs.clear();
				for (const r of runs) r.stop.abort();
				for (const s of warm.values()) {
					teardownSlot(s);
					s.ctrl.markClosed();
					s.server?.close().catch(warning("tools close"));
				}
				warm.clear();
				listeners.clear();
				savedCache.clear();
				savedRevs.clear();
				savedStoreRev.clear();
				conversationCache.clear();
			}
			for (const p of processes) closeRpc(p.rpc);
		}
	};
}
var Runtime = function Runtime(host, account, kit, store, activity, signInLink = "") {
	return Object.setPrototypeOf(createRuntime(host, account, kit, store, activity, signInLink), Object.getPrototypeOf(this));
};
// src/index.tsx
var inject = [
	"react",
	"agents",
	"host",
	"navigation"
];
var plugin = "com.squareup.antigravity";
var FOCUS_RECHECK_MS = 6e4;
var schema = {
	model: "string",
	effort: "string",
	scope: ["thread", "channel"]
};
var synced = (from) => {
	const v = from;
	return Object.fromEntries(Object.keys(schema).filter((k) => k in v).map((k) => [k, v[k]]));
};
function apply(ctx) {
	const nav = globalThis.navigator;
	const plat = nav?.userAgentData?.platform || nav?.platform;
	if (plat ? /^win|\bwindows\b/i.test(plat) : /\bwindows\b/i.test(nav?.userAgent ?? "")) return;
	const React = ctx.react, h = React.createElement, host = ctx.host;
	const { agents } = ctx, harness = agents.harness;
	const rawUi = ctx.ui ?? ctx.reflect?.get("ui");
	const rawAgentsUi = agents.ui;
	if (!harness || !agents.storage || !host.spawn || !host.runCommand || !host.serveMcp || !host.resolveDirectory || !host.readFile || typeof agents.dispatchHook !== "function" || !rawUi?.Button || !rawUi.Input || !rawUi.Field || !rawUi.Dialog || !rawUi.Select || !rawUi.SettingsGroup || !rawUi.PreferenceRow || !rawUi.RelativeTime || !rawAgentsUi?.Transcript || !rawAgentsUi.Subview || !rawAgentsUi.useOpenTranscript || !rawAgentsUi.SaveButton) return;
	const ui = rawUi, agentsUi = rawAgentsUi;
	const providerKey = (ctx.pluginOwner?.id ?? plugin) + "/" + TYPE_ID;
	const storage = createStore(agents.storage, globalThis.localStorage);
	const activity = new Activity(storage);
	const cmd = (name) => (input) => host.runCommand(name, input);
	const initialized = (v) => readiness.learnVersion(v);
	const account = new Account({
		spawn: host.spawn.bind(host),
		initialized,
		profile: cmd("profile"),
		shellKey: () => host.runCommand("login-shell-key"),
		setupFolder: cmd("setup-folder")
	}, storage, true);
	account.folders?.sweep();
	const readiness = new Readiness(hostSources(host, storage, account.probeLaunch));
	const wake = agents.supportsGuardedWake === true ? agents.wake.bind(agents) : void 0;
	const probeDirectory = typeof host.probeDirectory === "function" ? host.probeDirectory.bind(host) : void 0;
	const hasFolderFallback = !!probeDirectory && typeof harness.resolveConversationFolder === "function";
	const dispatchHook = (event, input, context) => agents.dispatchHook(providerKey, event, input, context, {
		accepts: acceptsHookOutput,
		milliseconds: HOOK_TIMEOUT_MS,
		compose: nativeHookOutput
	});
	const runtime = new Runtime({
		spawn: host.spawn.bind(host),
		serve: host.serveMcp.bind(host),
		resolveDirectory: host.resolveDirectory.bind(host),
		probeDirectory,
		wake,
		initialized,
		dispatchHook,
		repositoryFolders: host.repositoryFolders?.bind(host),
		conversationFolder: agents.conversationFolder.bind(agents),
		read: (path, cwd) => host.readFile(path, { cwd }),
		sessionLog: cmd("session-log"),
		sessionFiles: cmd("session-files"),
		mcpWait: cmd("agy-check")
	}, account, harness, storage, activity.record, "buzz://settings?section=agents&provider=" + encodeURIComponent(providerKey));
	const openProvider = () => {
		ctx.navigation.open({
			version: 1,
			kind: "settings",
			section: "agents",
			provider: providerKey
		});
	};
	const views = agentViews(React, {
		ui,
		account,
		readiness,
		openProvider,
		SaveButton: agentsUi.SaveButton
	});
	const provider = providerState(readiness, account);
	const style = document.createElement("style");
	style.dataset.plugin = plugin;
	style.textContent = settingsStyles + activityStyles;
	document.head.append(style);
	const sync = () => {
		const state = agents.snapshot();
		if (state.status === "loading") return;
		if (state.status === "ready") activity.prune((k) => agents.snapshot().status !== "ready" || agents.memberships(k).length > 0);
		runtime.sync(state.running.filter((a) => a.type === providerKey));
	};
	const unsubscribe = agents.subscribe(sync);
	sync();
	readiness.check();
	let unregister, lastFocusCheck = 0;
	ctx.effect(() => readiness.onInstalled(() => {
		runtime.onBinaryUpdated();
		account.refreshIfStale?.(readiness.snapshot().version);
	}));
	ctx.effect(() => host.onProcessLimit?.(() => runtime.evictIdleProcess()) ?? (() => {}));
	ctx.effect(() => {
		const onFocus = () => {
			const now = Date.now(), { phase } = readiness.snapshot();
			if (phase === "ready" && now - lastFocusCheck < FOCUS_RECHECK_MS) return;
			lastFocusCheck = now;
			readiness.check();
		};
		globalThis.addEventListener?.("focus", onFocus);
		return () => {
			globalThis.removeEventListener?.("focus", onFocus);
		};
	});
	ctx.effect(() => () => {
		style.remove();
		unsubscribe();
		readiness.dispose();
		runtime.dispose();
		account.dispose();
		activity.dispose();
		if (typeof unregister === "function") unregister();
	});
	const icon = React.forwardRef(({ size = "1em", ...props }, ref) => h("svg", {
		ref,
		width: size,
		height: size,
		viewBox: "0 0 32 32",
		xmlns: "http://www.w3.org/2000/svg",
		...props
	}, h("image", {
		href: ANTIGRAVITY_LOGO,
		width: "32",
		height: "32"
	})));
	const type = {
		id: TYPE_ID,
		...copy.type,
		icon,
		hooks: { events: ANTIGRAVITY_HOOK_EVENTS },
		skillFolders: [
			"~/.gemini/config/skills",
			"~/.gemini/antigravity-cli/skills",
			"~/.agents/skills"
		],
		conversationSections: true,
		notes: true,
		invocationRouting: true,
		conversationAddsAttention: true,
		timeoutMs: 12e4,
		resumes: true,
		createModelReportsReadiness: true,
		credentialsRenewed: (listener) => account.credentialsRenewed(listener),
		conversationFolders: true,
		...hasFolderFallback && { turnFolderFallback: true },
		...wake && { supportsGuardedWake: true },
		defaults: () => ({ config: { ...DEFAULT_CONFIG } }),
		settingsProposal: {},
		readModelSettings: (saved, context) => readModelSettings(saved, account.offered(), context),
		syncedSettings: {
			schema,
			withSynced: (saved, values) => ({
				...config(saved),
				...synced(DEFAULT_CONFIG),
				...synced(values)
			})
		},
		importShared: ({ runtime: r, model }) => r === "antigravity" ? {
			...DEFAULT_CONFIG,
			model
		} : void 0,
		exportShared: (saved) => ({
			runtime: TYPE_ID,
			model: config(saved).model
		}),
		Create: views.Create,
		CreateAction: views.CreateAction,
		CreateConfiguration: views.CreateConfiguration,
		CreateModel: views.CreateModel,
		CreateThinking: views.CreateThinking,
		adopt: (carry, saved) => ({
			...saved,
			instructions: carry.instructions ?? saved.instructions,
			workspace: carry.workspace ?? saved.workspace,
			scope: carry.sessionScope === "channel" || carry.sessionScope === "thread" ? carry.sessionScope : saved.scope
		}),
		carry(saved) {
			const { instructions, workspace, scope } = config(saved);
			return {
				...instructions.trim() ? { instructions } : {},
				...workspace !== DEFAULT_CONFIG.workspace ? { workspace } : {},
				...scope !== DEFAULT_CONFIG.scope ? { sessionScope: scope } : {}
			};
		},
		describeMigration(saved) {
			const { model, effort, scope } = config(saved);
			return [
				{
					id: "model",
					label: copy.model.title,
					isOverride: !!model
				},
				{
					id: "thinking",
					label: copy.thinking.title,
					isOverride: !!effort
				},
				{
					id: "sessions",
					label: copy.sessions.title,
					isOverride: scope !== "thread",
					unchangedKey: scope
				}
			];
		},
		summary: ({ config: raw }) => {
			const { model } = config(raw);
			return account.offered().models.find((m) => m.id === model)?.label ?? (model || copy.defaultLabel);
		},
		provider: {
			...provider,
			check: readiness.check,
			DialogBody: views.ProviderDialogBody,
			get attentionAction() {
				const { phase } = readiness.snapshot();
				if (phase === "outdated" || phase === "ready" && !account.signedIn()) return openProvider;
			}
		},
		sessions: {
			list(member) {
				const saved = runtime.conversations(member), live = new Map(runtime.sessions(member).map((r) => [r.key, r]));
				const known = new Set(saved.map((r) => r.key));
				return [...[...live.values()].filter((r) => !known.has(r.key)), ...saved].map(({ key, at }) => {
					const [channelId = key, root] = key.split("/"), active = live.get(key);
					return {
						channelId,
						...root && { root },
						at: at ?? Date.now(),
						...active && { status: active.busy === false ? copy.activity.idle : copy.sessions.working }
					};
				});
			},
			subscribe: runtime.subscribe
		},
		sessionControls: {
			scope: (agent) => config(agent.config).scope,
			state: (agent, place) => runtime.sessionState(agent.key, place),
			run: (agent, place, action) => runtime.session(agent.key, place, action, agent),
			subscribe: runtime.subscribe
		},
		tabs: [{
			id: "settings",
			title: copy.tab.settings,
			role: "settings",
			splitSettings: true,
			reconcilesConfig: true,
			component: views.SettingsTab
		}, {
			id: "activity",
			title: copy.tab.activity,
			role: "activity",
			component: createActivityTab(React, activity, agents, agentsUi, ui, runtime.readChildSteps, runtime.readSwarmSteps, runtime)
		}],
		models(agent) {
			const { model, effort } = config(agent.config), offered = account.offered();
			const concrete = configuredModel(model), current = model || "agy:default";
			const defaultEntry = {
				id: DEFAULT_MODEL_ID,
				label: copy.defaultLabel,
				efforts: effortsFor(offered, ""),
				...offered.defaultModel && { resolvedModel: offered.defaultModel }
			};
			return {
				current,
				models: (concrete || !offered.models.length ? offered.models : [defaultEntry, ...offered.models]).map(({ id, label, efforts = [], ...rest }) => ({
					...rest,
					id,
					label,
					efforts,
					...id === current && efforts.some((e) => e.id === effort) && { effort }
				}))
			};
		},
		run: runtime.run,
		runOnce: runtime.runOnce,
		async readFile(agent, path, signal) {
			const { workspace } = config(agent.config);
			signal.throwIfAborted();
			if (!isWorkspaceValid(workspace)) throw new Error(copy.workspace.correct(copy.workspace.invalid));
			const cwd = await withSignal(host.resolveDirectory(workspace), signal);
			signal.throwIfAborted();
			return withSignal(runtime.readFile(path, cwd, signal), signal);
		},
		usage: (agent, options) => runtime.usage(agent.key, options),
		retire: runtime.retire
	};
	unregister = agents.register(type);
}
export { apply, inject };

function exitCode(code: number | null) {
  return code === null ? "" : " with code " + code;
}
function formatResetTime(reset?: string, now = Date.now()) {
  const date = new Date(reset || NaN);
  if (!Number.isFinite(+date)) return undefined;
  const sameDay = date.toDateString() === new Date(now).toDateString();
  return sameDay ? date.toLocaleTimeString(undefined, { timeStyle: "short" })
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
function usageLimit(reset?: string, now = Date.now()) {
  const time = formatResetTime(reset, now);
  return "Antigravity reached its usage limit. Try again " + (time ? "after " + time + "." : "later.");
}
function thirdPartyUsageLimit(reset?: string, now = Date.now()) {
  const time = formatResetTime(reset, now);
  return "Third-party model quota reached. Try again " + (time ? "after " + time : "later") + ", or switch to a Gemini model in the agent's Settings.";
}
function settingsLink(message: string, link: string): string {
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

export const copy = {
  type: {
    title: "Antigravity",
    description: "Antigravity on this computer, with its own models, sign-in, and skills. Each thread keeps a continuing session.",
    protectionUnavailable: "Antigravity runs tools in its own agy process. Buzz can't confine them yet, so protected agents can't use Antigravity.",
    migrationWarning: "Switching away from Antigravity stops running Antigravity sessions and background work on this computer. Conversation history is kept.",
  },
  tab: {
    settings: "Settings",
    activity: "Activity",
  },
  activity: {
    shortened: "[Shortened on this device]",
    earlierOutput: "[Earlier output truncated]",
    commandTruncated: "[Command truncated]",
    image: "[Image]",
    empty: "No activity on this device yet. Mention the agent to see its activity here.",
    missing: (count: number) => "No activity for this conversation here. This device keeps the latest " + count + " conversations.",
    userMcpBuzzCollision: {
      title: "Conflicting \"buzz\" MCP server in mcp_config.json",
      description: "Your ~/.gemini/config/mcp_config.json defines a \"buzz\" server. Remove or rename it so Antigravity doesn't load it alongside Buzz's tools.",
    },
    reading: "Reading the Antigravity session…",
    backgroundWake: "Antigravity has an update from background work.",
    backgroundWakeCount: (count: number, limit: number) => "Background wake (" + count + " of " + limit + ")",
    wakeLimitThreadNotice: (limit: number) => "Antigravity paused background work after " + limit + " automatic updates. Send a message to continue.",
    warmClosed: {
      wakeLimitTitle: "Background session closed",
      wakeLimitDescription: (limit: number) => "Paused background work reached the " + limit + "-wake limit. Send a message to continue.",
      bufferLimitTitle: "Background session closed",
      bufferLimitDescription: "Buffered background output exceeded the 4 MiB limit while paused. Send a message to continue.",
      droppedWakeTitle: "Background session closed",
      droppedWakeDescription: "Buzz could not deliver a background wake for this conversation, so the paused session was closed.",
    },
    failed: "Could not read the Antigravity session",
    recentConversations: "Recent conversations",
    emptyRecent: "No other conversations saved in this app yet.",
    noSessionHere: (name: string) => "No " + name + " session here yet",
    startHint: (place: "thread" | "channel") => "One starts when you mention the agent in this " + place + ".",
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
      error: "Error",
    },
  },
  defaultLabel: "Antigravity default",
  notOffered: (id: string) => id + " (unavailable)",
  model: {
    title: "Model",
    optionDescription: "Use Antigravity's default model.",
    offered: "Models from Antigravity.",
    signInToLoad: "Sign in to Antigravity to load models.",
    signIn: "Sign in…",
    unavailableHint: "This model isn't available. Choose another model to continue.",
  },
  thinking: {
    title: "Thinking",
    optionDescription: "Use Antigravity's thinking default.",
  },
  workspace: {
    label: "Workspace",
    description: "The folder Antigravity works in. Use ~/ for your home folder.",
    invalid: "Enter an absolute or ~/… workspace path.",
    correct: (reason: string) => reason + " Update Workspace in Settings.",
  },
  instructions: {
    label: "Instructions",
    description: "What this agent should know and how it should work.",
    optional: "Optional",
    placeholder: "Help me plan my week and prioritize tasks.",
  },
  sessions: {
    title: "Session scope",
    subtitle: "Each one is a continuing Antigravity session.",
    thread: {
      label: "One session per thread",
      description: "One Antigravity session per Buzz thread",
    },
    channel: {
      label: "One session per channel",
      description: "One Antigravity session per channel",
    },
    working: "Working",
  },
  signIn: {
    title: "Sign in",
    method: "Sign-in method",
    description: "Google account and Gemini Enterprise use your existing plan. API keys and Agent Platform bill for usage.",
    keyGuide: {
      prompt: "No key yet?",
      link: "Generate a Gemini API key",
      url: "https://ai.google.dev/gemini-api/docs/api-key",
    },
    labels: {
      "oauth-personal": "Google account",
      "oauth-business": "Gemini Enterprise",
      "gemini-api-key": "Gemini API key",
      "agent-platform": "Agent Platform (Vertex AI)",
    } as Readonly<Record<string, string>>,
    project: {
      label: "GCP project",
      description: "Required for Gemini Enterprise and Agent Platform.",
      placeholder: "my-project-id",
    },
    location: {
      label: "GCP location",
      description: "Use global for Gemini Enterprise and Agent Platform unless a region is required.",
      placeholder: "global",
    },
    issue: {
      enterprise: "Gemini Enterprise needs a GCP project and location.",
      platform: "Agent Platform needs a GCP project and location.",
    },
    status: {
      signedOut: (label: string, browser: boolean) => browser ? "Sign in with " + label + " to use Antigravity." : "Connect with " + label + " to load models.",
      browser: "Finish sign-in in your browser.",
      verifying: "Checking sign-in and loading models…",
      signedIn: (label: string) => "Signed in with " + label + ".",
      signingOut: "Signing out…",
      confirmSwitch: "Change Antigravity sign-in on this computer? Running agents sharing it will stop. Conversation history is kept.",
      confirmSignInAgain: (browser: boolean) => (browser ? "Sign in to Antigravity again" : "Reconnect Antigravity") + " on this computer? Running agents sharing it will stop. Conversation history is kept.",
      confirmSignOut: "Sign out of Antigravity on this computer? Running agents sharing it will stop. Conversation history is kept.",
    },
    action: {
      signIn: "Sign in",
      signInAgain: "Sign in again",
      connect: "Connect",
      retrySignIn: "Retry sign-in",
      retryConnect: "Retry connection",
      cancel: "Cancel",
      signOut: "Sign out",
      refresh: "Refresh models",
    },
    timeout: {
      notResponding: "Antigravity did not respond. Its runtime may not run on this machine.",
      unreachable: "Antigravity could not reach Google. Check this machine's network connection, then start sign-in again.",
      expired: "Google sign-in expired. Start sign-in again.",
      authenticated: "Antigravity accepted the sign-in, but did not finish opening its session. Start sign-in again.",
      signOut: "Antigravity sign-out timed out.",
      refresh: "Antigravity model refresh timed out. Try again or check Google sign-in.",
    },
    failure: {
      exited: (code: number | null) => "Antigravity exited unexpectedly" + exitCode(code) + ". Start sign-in again.",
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
      credentials: "Antigravity could not authenticate with the configured credentials.",
    },
    hint: {
      notStarted: "Antigravity has not started after 90 seconds. Its runtime may be stuck starting on this machine.",
      noResponse: "Antigravity has not reached Google after 30 seconds. Check this machine's network connection. Broken IPv6 is a common cause.",
    },
    logoutUnsupported: "This Antigravity version doesn't support sign-out. Update Antigravity.",
    signOutFailed: "Antigravity sign-out failed. Try again.",
    refreshSignIn: "Sign in to Antigravity before refreshing models.",
    refreshFailed: "Could not refresh Antigravity models. The previous model list is unchanged.",
    signedOutFromChat: "Signed out of Antigravity on this computer.",
    logoutNotOwner: "Only this agent's owner can sign out of Antigravity from chat.",
    noModels: "Antigravity offered no models.",
    noModelsAgentPlatform: "Antigravity offered no models for Agent Platform. Check that your GCP quota project can access businessaicode.googleapis.com (USER_PROJECT_DENIED), or run `gcloud auth application-default set-quota-project <project>` and try again.",
    failed: "Antigravity couldn't sign in. Try again.",
  },
  create: {
    models: "Models and thinking levels load from Antigravity after sign-in.",
    inlineMissing: "Install Antigravity to load models.",
  },
  status: {
    checking: "Checking Antigravity…",
    ready: (version: string) => ["Antigravity", version, "is installed."].filter(Boolean).join(" "),
    outdated: (version: string) => "Antigravity " + (version || "on this computer") + " is too old for Buzz. Update to 1.5.1 or later.",
    missing: "Antigravity is not installed.",
    installing: "Installing Antigravity…",
    failed: "Antigravity did not install.",
    notFoundAfterInstall: "Could not put Antigravity in ~/.local/bin. Check free disk space and directory access, then try again.",
  },
  install: {
    notAntigravity: "The downloaded runtime did not identify as the expected Google Antigravity release.",
    timedOut: "Antigravity did not start within 90 seconds, so Buzz could not check it. Try again.",
    ipv6: "Antigravity requires IPv6 socket support. Enable IPv6 in this environment. On WSL, remove ipv6.disable=1 from .wslconfig and run wsl --shutdown.",
    largePages: "Google's linux-arm64 Antigravity runtime needs a kernel with 4 KiB memory pages, and this kernel uses larger pages (as on Asahi Linux or Raspberry Pi 5). Run Antigravity agents on a computer whose kernel uses 4 KiB pages.",
    muslUnsupported: "Google's Linux Antigravity runtime requires glibc (2.26 or newer) and does not publish musl builds (such as Alpine Linux). Run Antigravity agents on macOS or a glibc-based Linux computer.",
    wrongArchitecture: "The Antigravity binary cannot run on this computer's CPU architecture or operating system (ENOEXEC). Reinstall Antigravity for this platform, then try again.",
    permissionDenied: "Antigravity does not have permission to run or access this folder (EPERM). On macOS, check System Settings → Privacy & Security → Files and Folders, then try again.",
    missingLibrary: (lib: string) => "The downloaded Antigravity runtime could not load a required system library (" + lib + "). Install the missing library (such as libstdc++ or libgcc) or update your system, then try again.",
    couldNotStart: "The downloaded Antigravity runtime could not start in this environment.",
    couldNotStartWithCode: (code: number) => "The downloaded Antigravity runtime could not start in this environment (exited" + exitCode(code) + ").",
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
    updateAvailable: (version: string) => "Antigravity " + version + " is available.",
    updateLocation: "The update installs agy in ~/.local/bin. If your agy comes from somewhere else on your PATH, such as Homebrew, update it there.",
    updateTo: (version: string) => "Update to " + version,
    updatingTo: (version: string) => "Updating Antigravity to " + version + "…",
    updateCheckFailed: "Could not check for Antigravity updates.",
    outputLabel: "Setup output",
    manual: "Or install it yourself using",
    guide: "Google's install guide",
    guideUrl: "https://antigravity.google/docs/getting-started",
    keys: "Antigravity keeps its own credentials; Buzz stores none.",
  },
  followUpPrompt: "Nothing from your last turn was posted to Buzz. If you have a reply, post it now with `send`.",
  error: {
    parkedToolUnavailable: "Buzz could not run this tool now. Try again.",
    usageLimit: usageLimit,
    thirdPartyUsageLimit: thirdPartyUsageLimit,
    serverOverloaded: "Antigravity's model service is temporarily overloaded. Try again in a moment.",
    authOffline: "Antigravity could not reach Google to verify your sign-in. Check your network or VPN connection, then try again.",
    eligibilityFailed: (reason: string) => "Google account eligibility check failed: " + reason,
    responseTooLarge: "Antigravity returned a response larger than Buzz's 128 MiB frame limit. Start a new message or reduce tool output size.",
    wrongArchitecture: "The Antigravity binary cannot run on this computer's CPU architecture or operating system (ENOEXEC). Reinstall Antigravity in Settings, then try again.",
    permissionDenied: "Antigravity does not have permission to run or access the workspace folder (EPERM). On macOS, check System Settings → Privacy & Security → Files and Folders, then try again.",
    diskFull: "Antigravity could not save the turn because the disk or database is full. Free up disk space, then try again.",
    mcpServerInitFailed: "An MCP server configured in ~/.gemini/config/mcp_config.json failed to start. Check or disable the server, then try again.",
    tlsUntrusted: "Antigravity could not verify the server's TLS certificate. Check your VPN or system root certificates (or SSL_CERT_FILE), then try again.",
    brokenSession: "Antigravity can no longer use this saved session. Your next message starts a new session, which won't remember this one.",
    inlineMediaBudgetExceeded: "Antigravity hit its inline media limit for this session and can no longer continue it. Your next message starts a fresh session, which won't remember this one.",
    providerTurnFailed: "Antigravity stopped this turn because of an error.",
    emptyMcpEnum: (name: string) => 'An external MCP tool has an invalid empty enum on "' + name + '". Check or disable the offending server in ~/.gemini/config/mcp_config.json, then try again.',
    accountVerification: "Verify your Google account in Antigravity settings, then try again.",
    maxTurnRequests: "The agent stopped because it reached its request limit for this turn.",
    maxTokens: "Antigravity reached the response length limit. Send a follow-up to continue.",
    noSpawn: "This Buzz version can't run the Antigravity installer. Install it yourself with Google's install guide.",
    noRelease: "Buzz couldn't get a valid Antigravity release for this computer. Check your connection, confirm you're on macOS or Linux (Intel or ARM), or install it yourself.",
    installFailed: (code: number | null) => code === null ? "The installer stopped before it finished." : "The installer exited" + exitCode(code) + ".",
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
      licenseDenied: "This Google account does not have a valid Antigravity license (#3501).",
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
      description: "Buzz couldn't reopen the saved session. The new session doesn't remember the earlier one.",
    },
    folderMissing: (path: string) => "The conversation's assigned folder isn't available anymore: " + path + ".",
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
    acpRejected: (method: string, code: number) => "Antigravity rejected " + method + " (ACP " + code + "). Check the agent's Settings and try again.",
    compactUnsupported: "Antigravity doesn't support compacting sessions. Start a new session instead.",
    compactBusy: "Wait for the active turn to finish first.",
    compactInterrupted: "Compaction was interrupted.",
    toolsDisconnected: "Buzz tools disconnected during the turn. Try again.",
    credentialBindFailed: "Antigravity could not bind the agent's Buzz credential.",
    processDisconnected: "Antigravity disconnected before the turn finished. Try again.",
    processDisconnectedWithCode: (code: number) => "Antigravity exited unexpectedly (code " + code + ") before the turn finished. Try again.",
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
    attachmentUnreadable: (name?: string) => "Couldn't read " + (name ? 'the attachment "' + name + '"' : "an attachment") + ". Send the message again with the file attached.",
    imageTooLarge: (name?: string) => (name ? 'The image "' + name + '" is' : "An image is") + " too large. Antigravity accepts images up to 10 MiB, and 15 MiB of images, audio, PDFs and text files in one message.",
  },
} as const;

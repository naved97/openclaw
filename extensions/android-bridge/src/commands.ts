import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { parseDeviceList, runAdb } from "./adb.js";

type AdbConfig = {
  adbPath?: string;
  defaultDevice?: string;
  allowShell?: boolean;
};

function getConfig(api: OpenClawPluginApi): AdbConfig {
  const cfg = api.runtime.config.loadConfig();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (cfg as any)?.plugins?.["android-bridge"] ?? {};
}

function adbOpts(api: OpenClawPluginApi, serial?: string) {
  const cfg = getConfig(api);
  return {
    adbPath: cfg.adbPath,
    deviceSerial: serial ?? cfg.defaultDevice,
  };
}

function formatHelp(): string {
  return [
    "Android Bridge commands:",
    "",
    "/adb devices              — list connected devices",
    "/adb screenshot [serial]  — capture screen (returns path or base64)",
    "/adb tap <x> <y> [serial] — tap at coordinates",
    "/adb swipe <x1> <y1> <x2> <y2> [serial] — swipe gesture",
    "/adb input <text> [serial]— type text",
    "/adb key <keycode> [serial]— send keyevent (e.g. KEYCODE_HOME)",
    "/adb app list [serial]    — list installed packages",
    "/adb app start <pkg> [serial] — launch an app by package name",
    "/adb app stop <pkg> [serial]  — force-stop an app",
    "/adb shell <cmd> [serial] — run arbitrary adb shell command (must be enabled in config)",
    "",
    "Serial is optional when a defaultDevice is set in config.",
  ].join("\n");
}

export function registerCommands(api: OpenClawPluginApi): void {
  api.registerCommand({
    name: "adb",
    description: "Control an Android device via ADB (screenshot, tap, input, shell, apps).",
    acceptsArgs: true,
    handler: async (ctx) => {
      const tokens = (ctx.args ?? "").trim().split(/\s+/).filter(Boolean);
      const sub = tokens[0]?.toLowerCase() ?? "";

      if (!sub || sub === "help") {
        return { text: formatHelp() };
      }

      // /adb devices
      if (sub === "devices") {
        try {
          const out = await runAdb(["devices"], adbOpts(api));
          const serials = parseDeviceList(out);
          if (serials.length === 0) {
            return { text: "No devices connected." };
          }
          return { text: `Connected devices:\n${serials.map((s) => `  • ${s}`).join("\n")}` };
        } catch (e) {
          return { text: `adb error: ${String(e)}` };
        }
      }

      // /adb screenshot [serial]
      if (sub === "screenshot") {
        const serial = tokens[1];
        const opts = adbOpts(api, serial);
        try {
          // Save to device temp, pull back
          const remotePath = "/sdcard/openclaw_screenshot.png";
          await runAdb(["shell", "screencap", "-p", remotePath], opts);
          const localPath = `/tmp/openclaw_screenshot_${Date.now()}.png`;
          await runAdb(["pull", remotePath, localPath], opts);
          await runAdb(["shell", "rm", remotePath], opts);
          return { text: `Screenshot saved to: ${localPath}` };
        } catch (e) {
          return { text: `Screenshot failed: ${String(e)}` };
        }
      }

      // /adb tap <x> <y> [serial]
      if (sub === "tap") {
        const x = tokens[1];
        const y = tokens[2];
        const serial = tokens[3];
        if (!x || !y || Number.isNaN(Number(x)) || Number.isNaN(Number(y))) {
          return { text: "Usage: /adb tap <x> <y> [serial]" };
        }
        try {
          await runAdb(["shell", "input", "tap", x, y], adbOpts(api, serial));
          return { text: `Tapped (${x}, ${y}).` };
        } catch (e) {
          return { text: `Tap failed: ${String(e)}` };
        }
      }

      // /adb swipe <x1> <y1> <x2> <y2> [serial]
      if (sub === "swipe") {
        const [, x1, y1, x2, y2, serial] = tokens;
        if (!x1 || !y1 || !x2 || !y2) {
          return { text: "Usage: /adb swipe <x1> <y1> <x2> <y2> [serial]" };
        }
        try {
          await runAdb(["shell", "input", "swipe", x1, y1, x2, y2], adbOpts(api, serial));
          return { text: `Swiped (${x1},${y1}) → (${x2},${y2}).` };
        } catch (e) {
          return { text: `Swipe failed: ${String(e)}` };
        }
      }

      // /adb input <text> [serial]
      if (sub === "input") {
        // Everything after "input" except possibly a trailing serial
        const text = tokens.slice(1).join(" ");
        if (!text) {
          return { text: "Usage: /adb input <text>" };
        }
        try {
          // Escape spaces for adb shell input text
          const escaped = text.replace(/ /g, "%s");
          await runAdb(["shell", "input", "text", escaped], adbOpts(api));
          return { text: `Typed: "${text}"` };
        } catch (e) {
          return { text: `Input failed: ${String(e)}` };
        }
      }

      // /adb key <keycode> [serial]
      if (sub === "key") {
        const keycode = tokens[1];
        const serial = tokens[2];
        if (!keycode) {
          return { text: "Usage: /adb key <keycode>  (e.g. KEYCODE_HOME, KEYCODE_BACK)" };
        }
        try {
          await runAdb(["shell", "input", "keyevent", keycode], adbOpts(api, serial));
          return { text: `Sent keyevent: ${keycode}` };
        } catch (e) {
          return { text: `Key failed: ${String(e)}` };
        }
      }

      // /adb app ...
      if (sub === "app") {
        const appSub = tokens[1]?.toLowerCase();

        if (appSub === "list") {
          const serial = tokens[2];
          try {
            const out = await runAdb(["shell", "pm", "list", "packages"], adbOpts(api, serial));
            const pkgs = out
              .split("\n")
              .map((l) => l.replace("package:", "").trim())
              .filter(Boolean);
            return { text: `Installed packages (${pkgs.length}):\n${pkgs.join("\n")}` };
          } catch (e) {
            return { text: `App list failed: ${String(e)}` };
          }
        }

        if (appSub === "start") {
          const pkg = tokens[2];
          const serial = tokens[3];
          if (!pkg) return { text: "Usage: /adb app start <package> [serial]" };
          try {
            await runAdb(
              ["shell", "monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"],
              adbOpts(api, serial),
            );
            return { text: `Launched: ${pkg}` };
          } catch (e) {
            return { text: `App start failed: ${String(e)}` };
          }
        }

        if (appSub === "stop") {
          const pkg = tokens[2];
          const serial = tokens[3];
          if (!pkg) return { text: "Usage: /adb app stop <package> [serial]" };
          try {
            await runAdb(["shell", "am", "force-stop", pkg], adbOpts(api, serial));
            return { text: `Force-stopped: ${pkg}` };
          } catch (e) {
            return { text: `App stop failed: ${String(e)}` };
          }
        }

        return { text: "Usage: /adb app list | start <pkg> | stop <pkg>" };
      }

      // /adb shell <cmd> [serial]  — gated behind allowShell config
      if (sub === "shell") {
        const cfg = getConfig(api);
        if (!cfg.allowShell) {
          return {
            text: "Shell access is disabled. Set plugins.android-bridge.allowShell = true in your config to enable it.",
          };
        }
        const cmd = tokens.slice(1).join(" ");
        if (!cmd) return { text: "Usage: /adb shell <command>" };
        try {
          const out = await runAdb(["shell", cmd], adbOpts(api));
          return { text: out || "(no output)" };
        } catch (e) {
          return { text: `Shell error: ${String(e)}` };
        }
      }

      return { text: `Unknown subcommand: ${sub}\n\n${formatHelp()}` };
    },
  });
}

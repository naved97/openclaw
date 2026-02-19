import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type AdbRunOptions = {
  adbPath?: string;
  deviceSerial?: string;
  timeoutMs?: number;
};

/**
 * Run an adb command and return stdout.
 * Throws on non-zero exit or timeout.
 */
export async function runAdb(args: string[], opts: AdbRunOptions = {}): Promise<string> {
  const bin = opts.adbPath ?? "adb";
  const deviceArgs = opts.deviceSerial ? ["-s", opts.deviceSerial] : [];
  const fullArgs = [...deviceArgs, ...args];

  const { stdout } = await execFileAsync(bin, fullArgs, {
    timeout: opts.timeoutMs ?? 15_000,
    encoding: "utf8",
  });

  return stdout.trim();
}

/**
 * Parse `adb devices` output into a list of connected serials.
 */
export function parseDeviceList(raw: string): string[] {
  return raw
    .split("\n")
    .slice(1) // skip "List of devices attached" header
    .map((line) => line.trim())
    .filter((line) => line.endsWith("device"))
    .map((line) => line.split(/\s+/)[0] ?? "");
}

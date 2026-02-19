import { describe, expect, it } from "vitest";
import { parseDeviceList } from "./adb.js";

describe("parseDeviceList", () => {
  it("returns empty array when no devices connected", () => {
    const raw = "List of devices attached\n";
    expect(parseDeviceList(raw)).toEqual([]);
  });

  it("parses a single connected device", () => {
    const raw = "List of devices attached\nemulator-5554\tdevice\n";
    expect(parseDeviceList(raw)).toEqual(["emulator-5554"]);
  });

  it("parses multiple devices", () => {
    const raw = ["List of devices attached", "emulator-5554\tdevice", "R5CW31ABXYZ\tdevice"].join(
      "\n",
    );
    expect(parseDeviceList(raw)).toEqual(["emulator-5554", "R5CW31ABXYZ"]);
  });

  it("ignores devices in unauthorized or offline state", () => {
    const raw = [
      "List of devices attached",
      "emulator-5554\tdevice",
      "R5CW31ABXYZ\tunauthorized",
      "192.168.1.10:5555\toffline",
    ].join("\n");
    expect(parseDeviceList(raw)).toEqual(["emulator-5554"]);
  });

  it("handles extra whitespace in lines", () => {
    const raw = "List of devices attached\n  emulator-5554  device  \n";
    expect(parseDeviceList(raw)).toEqual(["emulator-5554"]);
  });
});

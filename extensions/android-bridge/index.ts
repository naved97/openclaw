import type { OpenClawPluginApi } from "openclaw/plugin-sdk";
import { registerCommands } from "./src/commands.js";

export default function register(api: OpenClawPluginApi) {
  registerCommands(api);
}

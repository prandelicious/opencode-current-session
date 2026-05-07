import { chmod, copyFile, mkdir, writeFile } from "node:fs/promises"
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const pluginTarget =
  process.env.OPENCODE_PLUGIN_TARGET ??
  resolve(process.env.HOME, ".config/opencode/plugins/current-session.ts")
const binTarget =
  process.env.OPENCODE_CURRENT_SESSION_BIN ??
  resolve(process.env.HOME, ".local/bin/opencode-current-session")

await mkdir(dirname(pluginTarget), { recursive: true })
await copyFile(resolve(root, "src/plugin.ts"), pluginTarget)

await mkdir(dirname(binTarget), { recursive: true })
await writeFile(
  binTarget,
  `#!/usr/bin/env sh\nexec bun ${JSON.stringify(resolve(root, "dist/cli.js"))} "$@"\n`
)
await chmod(binTarget, 0o755)

console.log(`Installed current-session plugin to ${pluginTarget}`)
console.log(`Installed opencode-current-session CLI to ${binTarget}`)

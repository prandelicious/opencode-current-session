import { appendFile, chmod, mkdir, rename, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

export type CurrentSessionEntry = {
  version: 1
  timestamp: string
  source: "session.created" | "chat.message" | "tool.execute.after"
  sessionID: string
  directory: string
  worktree: string
  title?: string
  parentID?: string
  isSubagent: boolean
}

type PluginContext = {
  directory: string
  worktree: string
}

type SessionInfo = {
  id?: unknown
  parentID?: unknown
  title?: unknown
}

export function getStateDir(): string {
  return (
    process.env.OPENCODE_CURRENT_SESSION_DIR ??
    `${process.env.HOME}/.local/state/opencode/current-session`
  )
}

export function statePaths(stateDir = getStateDir()): {
  current: string
  history: string
} {
  return {
    current: join(stateDir, "current.json"),
    history: join(stateDir, "history.jsonl"),
  }
}

export function entryFromSessionCreated(
  info: SessionInfo,
  ctx: PluginContext
): CurrentSessionEntry | undefined {
  if (typeof info.id !== "string") return undefined

  const title = typeof info.title === "string" ? info.title : undefined
  const parentID = typeof info.parentID === "string" ? info.parentID : undefined

  return {
    version: 1,
    timestamp: new Date().toISOString(),
    source: "session.created",
    sessionID: info.id,
    directory: ctx.directory,
    worktree: ctx.worktree,
    ...(title ? { title } : {}),
    ...(parentID ? { parentID } : {}),
    isSubagent: Boolean(parentID) || Boolean(title?.endsWith(" subagent)")),
  }
}

export function entryFromHook(
  source: "chat.message" | "tool.execute.after",
  sessionID: string,
  ctx: PluginContext,
  knownSubagents: ReadonlySet<string>
): CurrentSessionEntry | undefined {
  if (!sessionID) return undefined

  return {
    version: 1,
    timestamp: new Date().toISOString(),
    source,
    sessionID,
    directory: ctx.directory,
    worktree: ctx.worktree,
    isSubagent: knownSubagents.has(sessionID),
  }
}

export async function writeSessionEntry(entry: CurrentSessionEntry): Promise<void> {
  const paths = statePaths()
  await mkdir(dirname(paths.current), { recursive: true, mode: 0o700 })

  const line = `${JSON.stringify(entry)}\n`
  await appendFile(paths.history, line, { mode: 0o600 })

  if (!entry.isSubagent) {
    await atomicWriteJson(paths.current, entry)
  }

  await Promise.all([
    chmod(dirname(paths.current), 0o700).catch(() => {}),
    chmod(paths.history, 0o600).catch(() => {}),
    chmod(paths.current, 0o600).catch(() => {}),
  ])
}

async function atomicWriteJson(path: string, value: CurrentSessionEntry): Promise<void> {
  const tmpPath = `${path}.${process.pid}.${Date.now()}.${Math.random()
    .toString(36)
    .slice(2)}.tmp`
  await writeFile(tmpPath, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 })
  await rename(tmpPath, path)
}

import type { Plugin } from "@opencode-ai/plugin"
import { appendFile, chmod, mkdir, rename, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

type CurrentSessionEntry = {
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

function getStateDir(): string {
  return (
    process.env.OPENCODE_CURRENT_SESSION_DIR ??
    `${process.env.HOME}/.local/state/opencode/current-session`
  )
}

function statePaths(): { current: string; history: string } {
  const stateDir = getStateDir()
  return {
    current: join(stateDir, "current.json"),
    history: join(stateDir, "history.jsonl"),
  }
}

function entryFromSessionCreated(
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

function entryFromHook(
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

async function writeSessionEntry(entry: CurrentSessionEntry): Promise<void> {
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

export const CurrentSession: Plugin = async (ctx) => {
  const knownSubagents = new Set<string>()

  async function record(entry: CurrentSessionEntry | undefined): Promise<void> {
    if (!entry) return
    if (entry.isSubagent) knownSubagents.add(entry.sessionID)
    await writeSessionEntry(entry)
  }

  return {
    event: async ({ event }) => {
      const eventType = (event as { type?: string }).type
      if (eventType !== "session.created") return

      const properties = (event as { properties?: unknown }).properties as
        | Record<string, unknown>
        | undefined
      const info = properties?.info
      if (!info || typeof info !== "object") return

      await record(entryFromSessionCreated(info, ctx))
    },

    "chat.message": async (input) => {
      await record(entryFromHook("chat.message", input.sessionID, ctx, knownSubagents))
    },

    "tool.execute.after": async (input) => {
      await record(entryFromHook("tool.execute.after", input.sessionID, ctx, knownSubagents))
    },
  }
}

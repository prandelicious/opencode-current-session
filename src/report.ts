import { readFile } from "node:fs/promises"
import { getStateDir, statePaths, type CurrentSessionEntry } from "./index.js"

export type LoadCurrentSessionOptions = {
  stateDir?: string
  sessionID?: string
  directory?: string
  title?: string
  index?: number
}

export async function loadCurrentSession(
  options: LoadCurrentSessionOptions = {}
): Promise<CurrentSessionEntry> {
  if (options.sessionID || options.directory || options.title || options.index !== undefined) {
    const entries = await loadSessionHistory(options)
    const match = selectSession(entries, options)
    if (!match) throw new Error("No matching OpenCode session found in history.jsonl")
    return match
  }

  const paths = statePaths(options.stateDir ?? getStateDir())
  const contents = await readFile(paths.current, "utf8")
  return JSON.parse(contents) as CurrentSessionEntry
}

export async function loadSessionHistory(
  options: Pick<LoadCurrentSessionOptions, "stateDir"> = {}
): Promise<CurrentSessionEntry[]> {
  const paths = statePaths(options.stateDir ?? getStateDir())
  const contents = await readFile(paths.history, "utf8")
  const latestBySession = new Map<string, CurrentSessionEntry>()

  for (const line of contents.split("\n")) {
    if (!line.trim()) continue
    const entry = JSON.parse(line) as CurrentSessionEntry
    if (entry.isSubagent) continue
    latestBySession.set(entry.sessionID, entry)
  }

  return [...latestBySession.values()].sort((left, right) =>
    right.timestamp.localeCompare(left.timestamp)
  )
}

export function selectSession(
  entries: readonly CurrentSessionEntry[],
  options: LoadCurrentSessionOptions
): CurrentSessionEntry | undefined {
  let filtered = entries

  if (options.sessionID) {
    filtered = filtered.filter((entry) => entry.sessionID === options.sessionID)
  }

  if (options.directory) {
    filtered = filtered.filter((entry) => entry.directory.includes(options.directory!))
  }

  if (options.title) {
    const title = options.title.toLowerCase()
    filtered = filtered.filter((entry) => entry.title?.toLowerCase().includes(title))
  }

  return filtered[options.index ?? 0]
}

export function renderCurrentSession(entry: CurrentSessionEntry): string {
  return [
    "OpenCode current session",
    "",
    `Session ID: ${entry.sessionID}`,
    `Updated: ${entry.timestamp}`,
    `Directory: ${entry.directory}`,
    `Worktree: ${entry.worktree}`,
    ...(entry.title ? [`Title: ${entry.title}`] : []),
    "",
  ].join("\n")
}

export function renderSessionList(entries: readonly CurrentSessionEntry[]): string {
  const lines = ["OpenCode recorded sessions", ""]

  if (entries.length === 0) {
    lines.push("No non-subagent sessions found in history.jsonl.")
    return `${lines.join("\n")}\n`
  }

  entries.forEach((entry, index) => {
    const title = entry.title ? ` ${entry.title}` : ""
    lines.push(`[${index}] ${entry.sessionID} ${entry.timestamp}`)
    lines.push(`    ${entry.directory}${title}`)
  })

  return `${lines.join("\n")}\n`
}

export function renderInvestigationPrompt(entry: CurrentSessionEntry): string {
  return [
    "Investigate this OpenCode session:",
    "",
    `Session ID: ${entry.sessionID}`,
    "OpenCode DB: ~/.local/share/opencode/opencode.db",
    `Project directory: ${entry.directory}`,
    `Worktree: ${entry.worktree}`,
    ...(entry.title ? [`Title: ${entry.title}`] : []),
    "",
    "Prompt:",
    `Investigate OpenCode session ${entry.sessionID} in ~/.local/share/opencode/opencode.db.`,
    "Focus on routing behavior, tool use, subagent handoff quality, evidence quality, and where the agent drifted.",
    "",
  ].join("\n")
}

#!/usr/bin/env node
import {
  loadCurrentSession,
  loadSessionHistory,
  renderCurrentSession,
  renderInvestigationPrompt,
  renderSessionList,
} from "./report.js"

type CliOptions = {
  command: "show" | "handoff" | "prompt" | "json" | "list" | "help"
  stateDir?: string
  sessionID?: string
  directory?: string
  title?: string
  index?: number
}

async function main(args: string[]): Promise<void> {
  const options = parseArgs(args)

  if (options.command === "help") {
    process.stdout.write(helpText())
    return
  }

  if (options.command === "list") {
    const entries = await loadSessionHistory(options.stateDir ? { stateDir: options.stateDir } : {})
    process.stdout.write(renderSessionList(entries))
    return
  }

  const entry = await loadCurrentSession({
    ...(options.stateDir ? { stateDir: options.stateDir } : {}),
    ...(options.sessionID ? { sessionID: options.sessionID } : {}),
    ...(options.directory ? { directory: options.directory } : {}),
    ...(options.title ? { title: options.title } : {}),
    ...(options.index !== undefined ? { index: options.index } : {}),
  })

  if (options.command === "json") {
    process.stdout.write(`${JSON.stringify(entry, null, 2)}\n`)
    return
  }

  if (options.command === "handoff" || options.command === "prompt") {
    process.stdout.write(renderInvestigationPrompt(entry))
    return
  }

  process.stdout.write(renderCurrentSession(entry))
}

function parseArgs(args: string[]): CliOptions {
  const command = commandFrom(args[0])
  const options: CliOptions = { command }
  const startIndex = command === "help" && args[0] !== "help" && args[0] !== "--help" ? 0 : 1

  for (let index = startIndex; index < args.length; index += 1) {
    const arg = args[index]
    const next = args[index + 1]

    if (arg === "--state-dir" && next) {
      options.stateDir = next
      index += 1
      continue
    }

    if ((arg === "--session" || arg === "--session-id") && next) {
      options.sessionID = next
      index += 1
      continue
    }

    if (arg === "--directory" && next) {
      options.directory = next
      index += 1
      continue
    }

    if (arg === "--title" && next) {
      options.title = next
      index += 1
      continue
    }

    if (arg === "--index" && next) {
      options.index = Number.parseInt(next, 10)
      if (!Number.isInteger(options.index) || options.index < 0) {
        throw new Error("--index must be a non-negative integer")
      }
      index += 1
      continue
    }

    throw new Error(`Unknown option: ${arg}`)
  }

  return options
}

function commandFrom(value: string | undefined): CliOptions["command"] {
  if (!value) return "show"
  if (value === "--help" || value === "help") return "help"
  if (
    value === "show" ||
    value === "handoff" ||
    value === "prompt" ||
    value === "json" ||
    value === "list"
  ) {
    return value
  }
  throw new Error(`Unknown command: ${value}`)
}

function helpText(): string {
  return `opencode-current-session

Usage:
  opencode-current-session [show] [--state-dir PATH]
  opencode-current-session list [--state-dir PATH]
  opencode-current-session handoff [--state-dir PATH] [--index N]
  opencode-current-session handoff [--session-id SESSION_ID]
  opencode-current-session handoff [--directory TEXT] [--title TEXT]
  opencode-current-session json [--state-dir PATH]

Files:
  current.json   Latest non-subagent session for the OpenCode process.
  history.jsonl  Append-only session update history, including subagents.

Notes:
  prompt is kept as an alias for handoff.
`
}

main(process.argv.slice(2)).catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`opencode-current-session: ${message}\n`)
  process.exitCode = 1
})

import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  entryFromHook,
  entryFromSessionCreated,
  statePaths,
  writeSessionEntry,
} from "../src/index.js"

let stateDir: string

beforeEach(async () => {
  stateDir = await mkdtemp(join(tmpdir(), "opencode-current-session-"))
  process.env.OPENCODE_CURRENT_SESSION_DIR = stateDir
})

afterEach(async () => {
  delete process.env.OPENCODE_CURRENT_SESSION_DIR
  await rm(stateDir, { recursive: true, force: true })
})

describe("entryFromSessionCreated", () => {
  it("captures parent sessions", () => {
    const entry = entryFromSessionCreated(
      { id: "ses_parent", title: "Work on ticket" },
      { directory: "/repo", worktree: "/repo" }
    )

    expect(entry).toMatchObject({
      source: "session.created",
      sessionID: "ses_parent",
      directory: "/repo",
      worktree: "/repo",
      title: "Work on ticket",
      isSubagent: false,
    })
  })

  it("marks subagent sessions", () => {
    const entry = entryFromSessionCreated(
      { id: "ses_child", parentID: "ses_parent", title: "Review (@qa subagent)" },
      { directory: "/repo", worktree: "/repo" }
    )

    expect(entry).toMatchObject({
      sessionID: "ses_child",
      parentID: "ses_parent",
      isSubagent: true,
    })
  })
})

describe("entryFromHook", () => {
  it("marks known subagents", () => {
    const entry = entryFromHook(
      "tool.execute.after",
      "ses_child",
      { directory: "/repo", worktree: "/repo" },
      new Set(["ses_child"])
    )

    expect(entry).toMatchObject({
      source: "tool.execute.after",
      sessionID: "ses_child",
      isSubagent: true,
    })
  })
})

describe("writeSessionEntry", () => {
  it("writes current json and history jsonl with private file permissions", async () => {
    await writeSessionEntry({
      version: 1,
      timestamp: "2026-05-06T00:00:00.000Z",
      source: "chat.message",
      sessionID: "ses_parent",
      directory: "/repo",
      worktree: "/repo",
      isSubagent: false,
    })

    const paths = statePaths()
    const current = JSON.parse(await readFile(paths.current, "utf8"))
    const history = await readFile(paths.history, "utf8")
    const dirMode = (await stat(stateDir)).mode & 0o777
    const fileMode = (await stat(paths.current)).mode & 0o777

    expect(current).toMatchObject({ sessionID: "ses_parent" })
    expect(JSON.parse(history)).toMatchObject({ sessionID: "ses_parent" })
    expect(dirMode).toBe(0o700)
    expect(fileMode).toBe(0o600)
  })

  it("does not replace current json for subagent entries", async () => {
    await writeSessionEntry({
      version: 1,
      timestamp: "2026-05-06T00:00:00.000Z",
      source: "chat.message",
      sessionID: "ses_parent",
      directory: "/repo",
      worktree: "/repo",
      isSubagent: false,
    })
    await writeSessionEntry({
      version: 1,
      timestamp: "2026-05-06T00:01:00.000Z",
      source: "session.created",
      sessionID: "ses_child",
      directory: "/repo",
      worktree: "/repo",
      parentID: "ses_parent",
      isSubagent: true,
    })

    const current = JSON.parse(await readFile(statePaths().current, "utf8"))
    expect(current).toMatchObject({ sessionID: "ses_parent" })
  })

  it("handles concurrent current json writes without shared temp file races", async () => {
    await Promise.all(
      Array.from({ length: 100 }, (_, index) =>
        writeSessionEntry({
          version: 1,
          timestamp: "2026-05-06T00:00:00.000Z",
          source: "tool.execute.after",
          sessionID: `ses_parent_${index}`,
          directory: "/repo",
          worktree: "/repo",
          isSubagent: false,
        })
      )
    )

    const paths = statePaths()
    const current = JSON.parse(await readFile(paths.current, "utf8"))
    const history = await readFile(paths.history, "utf8")
    const files = await readdir(stateDir)

    expect(current.sessionID).toMatch(/^ses_parent_\d+$/)
    expect(history.trim().split("\n")).toHaveLength(100)
    expect(files.sort()).toEqual(["current.json", "history.jsonl"])
  })
})

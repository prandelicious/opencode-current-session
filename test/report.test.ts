import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { statePaths, type CurrentSessionEntry } from "../src/index.js"
import {
  loadCurrentSession,
  loadSessionHistory,
  renderCurrentSession,
  renderInvestigationPrompt,
  renderSessionList,
} from "../src/report.js"

let stateDir: string

beforeEach(async () => {
  stateDir = await mkdtemp(join(tmpdir(), "opencode-current-session-report-"))
})

afterEach(async () => {
  await rm(stateDir, { recursive: true, force: true })
})

describe("loadCurrentSession", () => {
  it("loads current.json from a state directory", async () => {
    const entry = sessionEntry()
    await mkdir(stateDir, { recursive: true })
    await writeFile(statePaths(stateDir).current, JSON.stringify(entry))

    await expect(loadCurrentSession({ stateDir })).resolves.toMatchObject({
      sessionID: "ses_current",
    })
  })

  it("selects older sessions from history by index and filters", async () => {
    await writeFile(
      statePaths(stateDir).history,
      [
        JSON.stringify(sessionEntry({ sessionID: "ses_old", timestamp: "2026-05-06T00:00:00.000Z" })),
        JSON.stringify(sessionEntry({ sessionID: "ses_new", timestamp: "2026-05-06T01:00:00.000Z" })),
        JSON.stringify(
          sessionEntry({
            sessionID: "ses_child",
            timestamp: "2026-05-06T02:00:00.000Z",
            isSubagent: true,
          })
        ),
        "",
      ].join("\n")
    )

    await expect(loadSessionHistory({ stateDir })).resolves.toMatchObject([
      { sessionID: "ses_new" },
      { sessionID: "ses_old" },
    ])
    await expect(loadCurrentSession({ stateDir, index: 1 })).resolves.toMatchObject({
      sessionID: "ses_old",
    })
    await expect(loadCurrentSession({ stateDir, sessionID: "ses_new" })).resolves.toMatchObject({
      sessionID: "ses_new",
    })
  })
})

describe("renderCurrentSession", () => {
  it("renders a concise session summary", () => {
    expect(renderCurrentSession(sessionEntry())).toContain("Session ID: ses_current")
    expect(renderCurrentSession(sessionEntry())).toContain("Directory: /repo")
  })
})

describe("renderInvestigationPrompt", () => {
  it("renders a copyable investigator prompt", () => {
    const rendered = renderInvestigationPrompt(sessionEntry())

    expect(rendered).toContain("Investigate OpenCode session ses_current")
    expect(rendered).toContain("~/.local/share/opencode/opencode.db")
    expect(rendered).toContain("subagent handoff quality")
  })
})

describe("renderSessionList", () => {
  it("renders indexed session choices", () => {
    const rendered = renderSessionList([sessionEntry()])

    expect(rendered).toContain("[0] ses_current")
    expect(rendered).toContain("/repo")
  })
})

function sessionEntry(overrides: Partial<CurrentSessionEntry> = {}): CurrentSessionEntry {
  return {
    version: 1,
    timestamp: "2026-05-06T00:00:00.000Z",
    source: "chat.message",
    sessionID: "ses_current",
    directory: "/repo",
    worktree: "/repo",
    title: "Interactive work",
    isSubagent: false,
    ...overrides,
  }
}

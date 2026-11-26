// Pure rules for the command palette. No runtime imports: everything the
// palette does to the outside world arrives through `CommandSource`.

export type ThemeName = "light" | "dark" | "system"

export type CommandGroup = "Navigation" | "Account" | "Appearance"

export type Command = {
  id: string
  title: string
  group: CommandGroup
  keywords: readonly string[]
  run: () => void
}

export type CommandSource = {
  navItems: readonly { title: string; path: string }[]
  navigate: (path: string) => void
  logout: () => void
  setTheme: (theme: ThemeName) => void
}

const THEMES: readonly { name: ThemeName; label: string }[] = [
  { name: "light", label: "Light" },
  { name: "dark", label: "Dark" },
  { name: "system", label: "System" },
]

export function buildCommands(source: CommandSource): Command[] {
  const navigation: Command[] = source.navItems.map((item) => ({
    id: `nav:${item.path}`,
    title: `Go to ${item.title}`,
    group: "Navigation",
    keywords: [item.path],
    run: () => source.navigate(item.path),
  }))

  const account: Command[] = [
    {
      id: "account:settings",
      title: "Go to User Settings",
      group: "Account",
      keywords: ["profile", "password", "account"],
      run: () => source.navigate("/settings"),
    },
    {
      id: "account:logout",
      title: "Log out",
      group: "Account",
      keywords: ["sign out", "logout", "exit"],
      run: () => source.logout(),
    },
  ]

  const appearance: Command[] = THEMES.map((theme) => ({
    id: `theme:${theme.name}`,
    title: `Theme: ${theme.label}`,
    group: "Appearance",
    keywords: ["theme", "appearance", "mode", theme.name],
    run: () => source.setTheme(theme.name),
  }))

  return [...navigation, ...account, ...appearance]
}

const normalize = (text: string) => text.trim().toLowerCase()

// Score a command against query terms. Every term must match the title or a
// keyword; a term matching the start of a title word ranks highest, then a
// substring of the title, then a keyword-only match.
function scoreCommand(command: Command, terms: readonly string[]): number | null {
  const title = normalize(command.title)
  const titleWords = title.split(/\s+/)
  const keywords = command.keywords.map(normalize)

  let score = 0
  for (const term of terms) {
    if (titleWords.some((word) => word.startsWith(term))) {
      score += 3
    } else if (title.includes(term)) {
      score += 2
    } else if (keywords.some((keyword) => keyword.includes(term))) {
      score += 1
    } else {
      return null
    }
  }
  return score
}

// Rule: an empty query shows everything in its original order; otherwise
// results are ranked by score, with ties kept in original order (sort is stable).
export function filterCommands(
  commands: readonly Command[],
  query: string,
): Command[] {
  const terms = normalize(query).split(/\s+/).filter((term) => term !== "")
  if (terms.length === 0) return [...commands]

  const scored: { command: Command; score: number }[] = []
  for (const command of commands) {
    const score = scoreCommand(command, terms)
    if (score !== null) scored.push({ command, score })
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.command)
}

// Rule: Cmd+K (macOS) or Ctrl+K (elsewhere) toggles the palette.
export function isPaletteShortcut(event: {
  key: string
  metaKey: boolean
  ctrlKey: boolean
}): boolean {
  return (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k"
}

// Rule: arrow navigation wraps around the list.
export function nextIndex(current: number, delta: number, length: number): number {
  if (length === 0) return 0
  return (((current + delta) % length) + length) % length
}

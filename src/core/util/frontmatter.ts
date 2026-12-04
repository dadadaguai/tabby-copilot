export interface Frontmatter {
    [key: string]: string
}

/**
 * Parse YAML-ish frontmatter (`---\nkey: value\n---`) off the top of a markdown file.
 * Only string key:value lines are read — enough for skill name/description fields.
 */
export function parseFrontmatter (raw: string): { frontmatter: Frontmatter, body: string } {
    const match = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(\r?\n|$)([\s\S]*)$/)
    if (!match) {
        return { frontmatter: {}, body: raw }
    }
    const frontmatter: Frontmatter = {}
    for (const line of match[1].split(/\r?\n/)) {
        const m = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
        if (m) {
            frontmatter[m[1]] = m[2].trim()
        }
    }
    return { frontmatter, body: match[3] }
}

import { Inject, Injectable } from '@angular/core'
import { existsSync, readFileSync, readdirSync } from 'fs'
import { homedir } from 'os'
import { basename, dirname, join, resolve } from 'path'
import { CONFIG_ACCESSOR } from './config-token'
import { CopilotConfig } from '../types/config'
import { Skill } from '../types/skill'
import { parseFrontmatter } from './util/frontmatter'

const SKILL_SCAN_TTL_MS = 5000

/**
 * Discovers Agent Skills (SKILL.md directories / standalone .md files) from the
 * configured `skillDirs`, following pi's Agent Skills conventions.
 */
@Injectable()
export class SkillService {
    private skills: Skill[] = []
    private lastScan = 0

    constructor (@Inject(CONFIG_ACCESSOR) private getConfig: () => CopilotConfig) {}

    /** The discovered skills; re-scans at most once per TTL window. */
    list (): Skill[] {
        if (Date.now() - this.lastScan > SKILL_SCAN_TTL_MS) {
            this.rescan()
        }
        return this.skills
    }

    /** Read a skill's SKILL.md by name, or null when unknown/unreadable. */
    load (name: string): string | null {
        const skill = this.skills.find(s => s.name === name)
        if (!skill) {
            return null
        }
        try {
            return readFileSync(skill.filePath, 'utf8')
        } catch {
            return null
        }
    }

    rescan (): void {
        this.lastScan = Date.now()
        const dirs = (this.getConfig().skillDirs ?? []).map(d => this.expand(d)).filter(Boolean)
        const seen = new Set<string>()
        const out: Skill[] = []
        for (const dir of dirs) {
            for (const skill of this.scanDir(dir)) {
                if (seen.has(skill.name)) {
                    continue
                }
                seen.add(skill.name)
                out.push(skill)
            }
        }
        this.skills = out
    }

    /** pi-style XML block listing each skill's name, description and path. */
    formatSkillsForPrompt (skills: Skill[]): string {
        const visible = skills.filter(s => !s.disableModelInvocation)
        if (!visible.length) {
            return ''
        }
        const lines = [
            '\nThe following skills provide specialized instructions for specific tasks.',
            'Use the load_skill tool to load a skill when the task matches its description.',
            '',
            '<available_skills>',
        ]
        for (const s of visible) {
            lines.push('  <skill>')
            lines.push(`    <name>${this.escapeXml(s.name)}</name>`)
            lines.push(`    <description>${this.escapeXml(s.description)}</description>`)
            lines.push(`    <location>${this.escapeXml(s.filePath)}</location>`)
            lines.push('  </skill>')
        }
        lines.push('</available_skills>')
        return lines.join('\n')
    }

    private scanDir (dir: string): Skill[] {
        if (!existsSync(dir)) {
            return []
        }
        const out: Skill[] = []
        const walk = (d: string, isRoot: boolean): void => {
            let entries
            try {
                entries = readdirSync(d, { withFileTypes: true })
            } catch {
                return
            }
            // A directory containing SKILL.md is a skill root: load it and stop descending.
            if (entries.some(e => e.isFile() && e.name === 'SKILL.md')) {
                const skill = this.loadSkillFile(join(d, 'SKILL.md'))
                if (skill) {
                    out.push(skill)
                }
                return
            }
            for (const e of entries) {
                if (e.name.startsWith('.') || e.name === 'node_modules') {
                    continue
                }
                const full = join(d, e.name)
                if (e.isDirectory()) {
                    walk(full, false)
                } else if (isRoot && e.isFile() && e.name.endsWith('.md')) {
                    const skill = this.loadSkillFile(full)
                    if (skill) {
                        out.push(skill)
                    }
                }
            }
        }
        walk(dir, true)
        return out
    }

    private loadSkillFile (filePath: string): Skill | null {
        let raw: string
        try {
            raw = readFileSync(filePath, 'utf8')
        } catch {
            return null
        }
        const { frontmatter } = parseFrontmatter(raw)
        const description = frontmatter.description ?? ''
        if (!description.trim()) {
            return null
        }
        const baseDir = dirname(filePath)
        return {
            name: frontmatter.name ?? basename(baseDir),
            description,
            filePath,
            baseDir,
            disableModelInvocation: frontmatter['disable-model-invocation'] === 'true',
        }
    }

    private expand (p: string): string {
        if (!p) {
            return ''
        }
        const s = p.startsWith('~') ? join(homedir(), p.slice(1)) : p
        return resolve(s)
    }

    private escapeXml (s: string): string {
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;')
    }
}

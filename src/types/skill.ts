/** A discovered Agent Skill (a directory or standalone .md with a `description` in frontmatter). */
export interface Skill {
    name: string
    description: string
    /** Path of the SKILL.md (or standalone .md) file. */
    filePath: string
    /** Parent directory; relative paths in the skill resolve against this. */
    baseDir: string
    /** Hide from automatic model selection; only loadable explicitly. */
    disableModelInvocation: boolean
}

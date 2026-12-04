import { AgentTool } from './types'

/** Load a discovered Agent Skill's full instructions (SKILL.md) by name. */
export const loadSkillTool: AgentTool = {
    spec: {
        name: 'load_skill',
        description: 'Load a skill\'s full instructions (SKILL.md) by name. Use it when the task matches a skill listed in <available_skills> in the system prompt.',
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: 'The skill name from <available_skills>.' },
            },
            required: ['name'],
            additionalProperties: false,
        },
    },
    approval: () => null,
    async execute (args, ctx) {
        const name = String(args?.name ?? '').trim()
        if (!name) {
            throw new Error('name is required')
        }
        const content = ctx.loadSkill(name)
        if (content === null) {
            const available = ctx.listSkills().join(', ')
            return `Unknown skill "${name}". Available: ${available || '(none)'}.`
        }
        return content
    },
}

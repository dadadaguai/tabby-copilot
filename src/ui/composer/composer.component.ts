import { AfterViewChecked, AfterViewInit, Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core'
import { Subscription } from 'rxjs'
import { ConfigService } from 'tabby-core'
import { AgentService, AgentState } from '../../core/agent.service'
import { CONFIG_KEY } from '../../types/config'
import { ApprovalMode } from '../../types/session'
import { CATALOG, findModel, findProvider } from '../../core/model-catalog'
import { PanelHostService } from '../panel-host.service'
import { showToast } from '../toast'

@Component({
    selector: 'copilot-composer',
    templateUrl: './composer.component.html',
    styleUrls: ['./composer.component.scss'],
})
export class ComposerComponent implements OnInit, OnDestroy, AfterViewInit, AfterViewChecked {
    @ViewChild('textarea') textarea?: ElementRef<HTMLTextAreaElement>
    draft = ''
    state!: AgentState
    providers = CATALOG
    private sub = new Subscription()
    private footerMinWidth = 0
    private measureScheduled = false

    constructor (
        public agent: AgentService,
        private config: ConfigService,
        private host: PanelHostService,
    ) {}

    ngOnInit (): void {
        this.sub.add(this.agent.state$.subscribe(s => { this.state = s }))
    }

    ngOnDestroy (): void {
        this.sub.unsubscribe()
    }

    get busy (): boolean {
        return this.state?.phase !== 'idle'
    }

    get canSubmit (): boolean {
        return this.draft.trim().length > 0 && this.agent.configured
    }

    get canSend (): boolean {
        return !this.busy && this.canSubmit
    }

    get provider (): string {
        return this.agent.settings.provider || 'deepseek'
    }

    get providerModels () {
        return findProvider(this.provider)?.models ?? []
    }

    get providerName (): string {
        return findProvider(this.provider)?.name ?? this.provider
    }

    /** Whether the active provider has a key (or is a keyless localhost endpoint). */
    get providerConfigured (): boolean {
        const s = this.agent.settings
        const prov = findProvider(this.provider)
        const apiKey = s.providerApiKeys?.[this.provider]?.trim() || s.apiKey.trim()
        if (apiKey) {
            return true
        }
        const baseUrl = s.providerEndpoints?.[this.provider]?.trim() || s.endpoint.trim() || prov?.baseUrl || ''
        return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?/i.test(baseUrl)
    }

    get model (): string {
        return this.agent.settings.model || ''
    }

    get currentModel () {
        return findModel(this.provider, this.model)
    }

    get reasoning (): boolean {
        return this.currentModel?.reasoning ?? false
    }

    get efforts (): string[] {
        return this.currentModel?.efforts ?? []
    }

    get reasoningEffort (): string {
        return this.agent.settings.reasoningEffort || ''
    }

    effortLabel (e: string): string {
        return ({ low: '低', medium: '中', high: '高', xhigh: '更高', max: '最高' } as Record<string, string>)[e] ?? e
    }

    setProvider (value: string): void {
        const c = this.config.store[CONFIG_KEY] ??= {}
        c.provider = value
        c.model = findProvider(value)?.models[0]?.id ?? ''
        c.reasoningEffort = ''
        this.config.save()
    }

    setModel (value: string): void {
        if (!value) {
            return
        }
        this.config.store[CONFIG_KEY].model = value
        this.config.store[CONFIG_KEY].reasoningEffort = ''
        this.config.save()
    }

    setReasoningEffort (value: string): void {
        this.config.store[CONFIG_KEY] ??= {}
        this.config.store[CONFIG_KEY].reasoningEffort = value
        this.config.save()
    }

    get approvalMode (): string {
        return this.agent.session.approvalMode ?? ''
    }

    setApprovalMode (value: string): void {
        this.agent.setApprovalMode((value === '' ? '' : value) as ApprovalMode | '')
    }

    focus (): void {
        this.textarea?.nativeElement.focus()
    }

    fill (text: string): void {
        this.draft = text ?? ''
        this.onInput()
        this.focus()
    }

    send (): void {
        if (!this.canSend) {
            return
        }
        this.submit()
    }

    sendImmediate (): void {
        if (!this.canSubmit) {
            return
        }
        this.submit('immediate')
    }

    queueSend (): void {
        if (!this.canSubmit) {
            return
        }
        this.submit('queued')
    }

    stop (): void {
        this.agent.stop()
    }

    private submit (mode?: 'immediate' | 'queued'): void {
        const text = this.draft
        this.draft = ''
        void this.agent.send(text, mode)
    }

    onKeydown (event: KeyboardEvent): void {
        if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing) {
            event.preventDefault()
            if (this.busy) {
                return
            }
            this.send()
        }
    }

    onInput (): void {
        const ta = this.textarea?.nativeElement
        if (!ta) {
            return
        }
        ta.style.height = 'auto'
        ta.style.height = ta.scrollHeight ? `${Math.min(ta.scrollHeight, 180)}px` : ''
    }

    /** 终端式选择即复制：在输入框里拖动选中文本后松开即复制。 */
    onSelectCopy (): void {
        const ta = this.textarea?.nativeElement
        if (!ta) {
            return
        }
        const start = ta.selectionStart ?? 0
        const end = ta.selectionEnd ?? start
        if (end <= start) {
            return
        }
        const text = ta.value.substring(start, end)
        if (text && navigator.clipboard) {
            navigator.clipboard.writeText(text).catch(() => {})
            showToast('已复制')
        }
    }

    /** 终端式右键粘贴。 */
    onContextMenu (event: MouseEvent): void {
        event.preventDefault()
        void this.pasteAtCursor()
    }

    private async pasteAtCursor (): Promise<void> {
        let text: string
        try {
            text = await navigator.clipboard.readText()
        } catch {
            return
        }
        if (!text) {
            return
        }
        const ta = this.textarea?.nativeElement
        if (!ta) {
            return
        }
        const start = ta.selectionStart ?? this.draft.length
        const end = ta.selectionEnd ?? start
        const next = ta.value.slice(0, start) + text + ta.value.slice(end)
        this.draft = next
        ta.value = next
        const caret = start + text.length
        ta.setSelectionRange(caret, caret)
        this.onInput()
        ta.focus()
    }

    ngAfterViewInit (): void {
        this.reportFooterMinWidth()
    }

    ngAfterViewChecked (): void {
        if (this.measureScheduled) {
            return
        }
        this.measureScheduled = true
        requestAnimationFrame(() => {
            this.measureScheduled = false
            this.reportFooterMinWidth()
        })
    }

    /** Report the panel's minimum width so the composer footer stays on one line. */
    private reportFooterMinWidth (): void {
        const composer = this.textarea?.nativeElement?.closest('.composer') as HTMLElement | null
        const footer = composer?.querySelector('.footer') as HTMLElement | null
        if (!composer || !footer) {
            return
        }
        const children = Array.from(footer.children) as HTMLElement[]
        if (!children.length) {
            return
        }
        let width = 0
        const gap = parseFloat(getComputedStyle(footer).columnGap) || 0
        for (let i = 0; i < children.length; i++) {
            width += children[i].getBoundingClientRect().width
            if (i > 0) {
                width += gap
            }
        }
        const cs = getComputedStyle(composer)
        width += (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0)
        // a little breathing room so sub-pixel rounding never wraps the last control
        const min = Math.ceil(width + 12)
        if (min !== this.footerMinWidth) {
            this.footerMinWidth = min
            this.host.setFooterMinWidth(min)
        }
    }
}

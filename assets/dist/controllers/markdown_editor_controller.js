import { Controller } from '@hotwired/stimulus';
import { normalizeUrl } from '../utils/html.js';

// The markers of an inline format, and the regular expressions that find one around the caret in a line
const INLINE = {
    bold: { marker: '**', pattern: /\*\*[^*\n]+\*\*/g },
    italic: { marker: '*', pattern: /(?<!\*)\*(?!\*)[^*\n]+(?<!\*)\*(?!\*)/g },
    code: { marker: '`', pattern: /`[^`\n]+`/g },
};
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+/;
const BULLET = /^(\s*)[-*+]\s+/;
const NUMBER = /^(\s*)\d+[.)]\s+/;
const QUOTE = /^(\s*)>\s?/;
const HEADING = /^(#{1,6})\s+/;
// The menu keeps the values of the rich text (h2 to h4: title, subtitle, small title, also the names of its entries and the class
// --style-h2 to --style-h4), here written # to ###: the field shows a # as an h4, ## as an h5 and ### as an h6, under the h1 of the page
const STYLES = { p: '', h2: '# ', h3: '## ', h4: '### ' };
const LINK = /\[((?:\\.|[^\]\\])*)\]\(([^)\s]*)\)/g;

/*
 * Markdown editor (component Form:Markdown, replaces EasyMDE). The <textarea> is the field of the form and it shows the
 * Markdown itself: what it sends is what is typed, and without JavaScript it is a text area, which works. The toolbar
 * and the preview have `hidden` and this controller takes it away.
 *
 * The tools write the syntax around the selection, through document.execCommand('insertText') so that the undo stack of
 * the browser (Ctrl+Z, the menu, the keyboard of the phone) keeps every change. A format (bold, italic, code) wraps the selection, or
 * takes the markers away when it is already wrapped; a collapsed caret gets the two markers and sits between them. A
 * block (quote, lists, the style = heading level) adds or takes away a prefix on every line of the selection. In a list
 * or a quote, Enter goes on with the next item (the number counts up), and ends the list on an empty item. The
 * Indent and outdent move the items of a list by four spaces (nothing on other lines). The
 * toolbar shows the state at the caret (aria-pressed on the tools, the style in the button of the menu).
 *
 * Toolbar (role="toolbar"): as the one of the rich text: one stop of the Tab key, arrows (reversed in right-to-left),
 * Home and End, Escape back to the text; Alt+F10 goes from the text to the toolbar. Shortcuts: Ctrl+B, Ctrl+I, Ctrl+K (link).
 * The style is a menu (disclosure pattern): normal, title (#), subtitle (##), small title (###).
 *
 * Link: a dialog with the address and the text, [text](address). With the caret in a link of the text, the dialog edits
 * it and can take the address away.
 *
 * Preview: a toggle. The Markdown is sent to the server (POST, `markdown` and `_token`), which converts and cleans it
 * as the page does when it shows the field, so that the preview is what will be read: no converter in the browser that could
 * differ. While it is shown the textarea is out of sight (still in the form, with its value) and the other tools are disabled;
 * the focus goes to the preview, Escape or the toggle gives it back to the text. A text that has not changed is not sent again.
 */
export default class extends Controller {
    static targets = ['toolbar', 'tool', 'menu', 'menuItem', 'styleCurrent', 'preview', 'status', 'dialog', 'url', 'text', 'textRow', 'remove', 'error'];
    static values = { previewUrl: String, token: String };

    connect() {
        // The textarea of the form, the one that is a direct child of the root (the widget of the form theme)
        this.field = this.element.querySelector(':scope > textarea');
        this.current = 0;
        this.previewing = false;
        this.cache = null;
        this.controller = null;
        this.link = null;
        this.hintId = `${this.field.id}_hint`;
        this.describedBy = this.field.getAttribute('aria-describedby');
        this.field.setAttribute('aria-describedby', [this.describedBy, this.hintId].filter(Boolean).join(' '));
        this.field.setAttribute('aria-keyshortcuts', 'Alt+F10');
        if (!this.field.hasAttribute('dir')) {
            this.field.setAttribute('dir', 'auto');
        }
        // The height of the textarea (its rows), 8 lines when it has none: the preview has the same
        this.element.style.setProperty('--crudit-ui-rich-text-rows', this.field.hasAttribute('rows') ? Number(this.field.getAttribute('rows')) || 8 : 8);
        this.field.addEventListener('keydown', this.keydown);
        this.field.addEventListener('input', this.refresh);
        this.field.addEventListener('click', this.refresh);
        this.field.addEventListener('keyup', this.refresh);
        this.field.addEventListener('focus', this.refresh);
        this.field.addEventListener('focusin', this.focusSource);
        this.toolbarTarget.hidden = false;
        this.toolTargets.forEach((tool, index) => tool.setAttribute('tabindex', index === this.current ? '0' : '-1'));

        this.onOutside = (event) => {
            if (!event.target.closest?.('.crudit-ui-rich-text__menu')) {
                this.closeMenus();
            }
        };
        document.addEventListener('pointerdown', this.onOutside);
        this.onSelection = () => {
            if (document.activeElement === this.field) {
                this.refresh();
            }
        };
        document.addEventListener('selectionchange', this.onSelection);
        this.form = this.field.form;
        this.onReset = () => setTimeout(() => {
            this.cache = null;
            if (this.previewing) {
                this.startPreview();
            } else {
                this.refresh();
            }
        }, 0);
        this.form?.addEventListener('reset', this.onReset);
        this.onBeforeCache = () => this.release();
        document.addEventListener('turbo:before-cache', this.onBeforeCache);
        // The inputs of the dialog do not count as a change of the form
        this.dialogTarget.addEventListener('input', (event) => event.stopPropagation());
        this.dialogTarget.addEventListener('change', (event) => event.stopPropagation());
        this.refresh();
    }

    disconnect() {
        document.removeEventListener('selectionchange', this.onSelection);
        document.removeEventListener('pointerdown', this.onOutside);
        document.removeEventListener('turbo:before-cache', this.onBeforeCache);
        this.form?.removeEventListener('reset', this.onReset);
        this.controller?.abort();
        this.release();
    }

    // The state without JavaScript: what a snapshot of Turbo must hold
    release() {
        if (!this.field) {
            return;
        }
        // A snapshot of Turbo must not keep the preview (pressed button, textarea out of sight) nor the dialog open
        if (this.previewing) {
            this.controller?.abort();
            this.previewTarget.removeAttribute('aria-busy');
            this.setPreviewing(false);
        }
        if (this.hasDialogTarget && this.dialogTarget.open) {
            this.dialogTarget.close();
        }
        this.element.style.removeProperty('--crudit-ui-rich-text-rows');
        this.field.removeEventListener('keydown', this.keydown);
        this.field.removeEventListener('input', this.refresh);
        this.field.removeEventListener('click', this.refresh);
        this.field.removeEventListener('keyup', this.refresh);
        this.field.removeEventListener('focus', this.refresh);
        this.field.removeEventListener('focusin', this.focusSource);
        if (this.describedBy === null) {
            this.field.removeAttribute('aria-describedby');
        } else {
            this.field.setAttribute('aria-describedby', this.describedBy);
        }
        this.field.removeAttribute('aria-keyshortcuts');
        this.field.classList.remove('crudit-ui-rich-text__source--away');
        this.field.removeAttribute('aria-hidden');
        this.field.removeAttribute('tabindex');
        this.previewTarget.hidden = true;
        this.toolbarTarget.hidden = true;
        this.closeMenus();
        this.previewing = false;
        this.field = null;
    }

    get locked() {
        return this.field.disabled || this.field.readOnly;
    }

    // ---- The text ---------------------------------------------------------------------------------------------

    /**
     * Replaces text[start, end] by `text` through the undo stack of the browser, then selects [from, to] (offsets in the
     * new text).
     */
    edit(start, end, text, from, to = from) {
        this.field.focus({ preventScroll: true });
        const before = this.field.value;
        const expected = before.slice(0, start) + text + before.slice(end);
        this.field.setSelectionRange(start, end);
        // The browser can refuse (no command) or do more than asked (Safari deletes the spaces around a selection it removes: "smart
        // delete"): what is in the field must be what the tool meant, even if the undo stack does not hold this change
        if (!document.execCommand('insertText', false, text) || this.field.value !== expected) {
            this.field.value = expected;
            this.field.dispatchEvent(new Event('input', { bubbles: true }));
        }
        this.field.setSelectionRange(from, to);
        this.refresh();
    }

    // The lines the selection touches: [start of the first, end of the last] (the end is before the line break)
    lineRange() {
        const text = this.field.value;
        const { selectionStart: start, selectionEnd: end } = this.field;
        const first = text.lastIndexOf('\n', start - 1) + 1;
        const last = text.indexOf('\n', end > start && text[end - 1] === '\n' ? end - 1 : end);

        return [first, last === -1 ? text.length : last];
    }

    // The lines of the selection, whole
    lines() {
        const [first, last] = this.lineRange();

        return { first, last, lines: this.field.value.slice(first, last).split('\n') };
    }

    // Bold, italic and code: wraps the selection, or takes the markers away
    format(kind) {
        const { marker } = INLINE[kind];
        const text = this.field.value;
        let { selectionStart: start, selectionEnd: end } = this.field;
        const selected = text.slice(start, end);
        if (kind === 'code' && selected.includes('\n')) {
            const fence = '```';
            if (text.slice(0, start).endsWith(`${fence}\n`) && text.slice(end).startsWith(`\n${fence}`)) {
                // The line breaks that the tool added around the fences go with them (and only those: the text had them otherwise)
                const added = this.fence?.start === start - 4 ? this.fence : { lead: false, trail: false };
                const from = start - 4 - (added.lead ? 1 : 0);
                this.fence = null;
                this.edit(from, end + 4 + (added.trail ? 1 : 0), selected, from, from + selected.length);
            } else {
                // The fences are on lines of their own
                const lead = start === 0 || text[start - 1] === '\n' ? '' : '\n';
                const trail = end === text.length || text[end] === '\n' ? '' : '\n';
                this.edit(start, end, `${lead}${fence}\n${selected}\n${fence}${trail}`, start + lead.length + 4, end + lead.length + 4);
                this.fence = { start: start + lead.length, lead: lead !== '', trail: trail !== '' };
            }

            return;
        }
        if (this.wrapped(kind, start, end)) {
            // The markers around the selection, or the ones inside it
            if (selected.length >= marker.length * 2 && selected.startsWith(marker) && selected.endsWith(marker) && !this.surrounded(kind, start, end)) {
                this.edit(start, end, selected.slice(marker.length, -marker.length), start, end - marker.length * 2);
            } else if (this.surrounded(kind, start, end)) {
                this.edit(start - marker.length, end + marker.length, selected, start - marker.length, end - marker.length);
            } else {
                this.unwrapAtCaret(kind);
            }

            return;
        }
        if (start === end) {
            this.edit(start, end, marker + marker, start + marker.length);

            return;
        }
        // The spaces at the edges stay out of the markers (`** text**` is not bold)
        const lead = selected.length - selected.trimStart().length;
        const trail = selected.length - selected.trimEnd().length;
        start += lead;
        end -= trail;
        this.edit(start, end, marker + text.slice(start, end) + marker, start + marker.length, end + marker.length);
    }

    // The markers are right before and after the selection (and, for the italic, not the ones of a bold)
    surrounded(kind, start, end) {
        const { marker } = INLINE[kind];
        const text = this.field.value;
        if (text.slice(start - marker.length, start) !== marker || text.slice(end, end + marker.length) !== marker) {
            return false;
        }
        if (kind === 'italic') {
            return this.run(text, start - 1, -1) % 2 === 1 && this.run(text, end, 1) % 2 === 1;
        }
        if (kind === 'bold') {
            return this.run(text, start - 1, -1) >= 2 && this.run(text, end, 1) >= 2;
        }

        return true;
    }

    // The number of asterisks in a row from `from`, going `step`
    run(text, from, step) {
        let count = 0;
        for (let index = from; text[index] === '*'; index += step) {
            count++;
        }

        return count;
    }

    // The selection is in the format: wrapped by its markers, or holds them, or the caret is in a span of it
    wrapped(kind, start, end) {
        const { marker } = INLINE[kind];
        const selected = this.field.value.slice(start, end);
        if (this.surrounded(kind, start, end)) {
            return true;
        }
        if (start !== end) {
            return selected.length >= marker.length * 2 && selected.startsWith(marker) && selected.endsWith(marker) && (kind !== 'italic' || !selected.startsWith('**'));
        }

        return this.spanAt(kind, start) !== null;
    }

    // The span of the format (with its markers) around the offset, in the line: [start, end] in the whole text
    spanAt(kind, offset) {
        const text = this.field.value;
        const first = text.lastIndexOf('\n', offset - 1) + 1;
        const last = text.indexOf('\n', offset);
        const whole = text.slice(first, last === -1 ? text.length : last);
        // The mark of a list item or of a quote is not a marker of format: `* one and *two*` is a bullet, then one word in italic
        const skip = (whole.match(/^\s*(?:>\s?)*(?:(?:[-*+]|\d+[.)])\s+)?/) ?? [''])[0].length;
        const line = whole.slice(skip);
        for (const match of line.matchAll(INLINE[kind].pattern)) {
            const from = first + skip + match.index;
            const to = from + match[0].length;
            if (offset >= from && offset <= to) {
                return [from, to];
            }
        }

        return null;
    }

    unwrapAtCaret(kind) {
        const { marker } = INLINE[kind];
        const caret = this.field.selectionStart;
        const span = this.spanAt(kind, caret);
        if (span === null) {
            return;
        }
        const inner = this.field.value.slice(span[0] + marker.length, span[1] - marker.length);
        this.edit(span[0], span[1], inner, Math.max(span[0], caret - marker.length));
    }

    // Quote and lists: the prefix on every line of the selection, or taken away when they all have it
    block(kind) {
        const { first, last, lines } = this.lines();
        const pattern = { quote: QUOTE, 'bulleted-list': BULLET, 'numbered-list': NUMBER }[kind];
        const filled = lines.filter((line) => line.trim() !== '');
        const on = filled.length > 0 && filled.every((line) => pattern.test(line));
        const others = kind === 'quote' ? [] : [BULLET, NUMBER].filter((other) => other !== pattern);
        const counters = {};
        const next = lines.map((line) => {
            if (on) {
                return line.replace(pattern, '$1');
            }
            if (line.trim() === '' && lines.length > 1) {
                return line;
            }
            let body = line;
            others.forEach((other) => {
                body = body.replace(other, '$1');
            });
            if (pattern.test(body)) {
                body = body.replace(pattern, '$1');
            }
            const lead = kind === 'quote' ? '' : body.match(/^\s*/)[0];
            // The numbers count by level of indentation: a deeper item starts again at 1, a return to the level goes on
            Object.keys(counters).filter((level) => Number(level) > lead.length).forEach((level) => delete counters[level]);
            counters[lead.length] = (counters[lead.length] ?? 0) + 1;
            const prefix = { quote: '> ', 'bulleted-list': '- ', 'numbered-list': `${counters[lead.length]}. ` }[kind];

            return kind === 'quote' ? prefix + body : lead + prefix + body.slice(lead.length);
        });
        this.replaceLines(first, last, next);
    }

    // Indent and outdent: one level (four spaces, which nest an item under a bullet or a number) on the items of a list
    indent(outdent) {
        const { first, last, lines } = this.lines();
        this.replaceLines(first, last, lines.map((line) => {
            if (!LIST_ITEM.test(line)) {
                return line;
            }

            return outdent ? line.replace(/^( {1,4}|\t)/, '') : `    ${line}`;
        }));
    }

    // The heading level of the lines of the selection (p: none)
    style(value) {
        const { first, last, lines } = this.lines();
        this.replaceLines(first, last, lines.map((line) => {
            const bare = line.replace(HEADING, '');

            return line.trim() === '' || !STYLES[value] ? bare : STYLES[value] + bare;
        }));
    }

    replaceLines(first, last, lines) {
        const before = this.field.value.slice(first, last);
        const text = lines.join('\n');
        const { selectionStart: start, selectionEnd: end } = this.field;
        if (text === before) {
            this.field.focus({ preventScroll: true });

            return;
        }
        if (start === end) {
            // The caret stays in its text, moved by what the prefix of its line gained or lost
            const old = before.split('\n');
            const index = this.field.value.slice(first, start).split('\n').length - 1;
            const lineStart = first + old.slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);
            const newStart = first + lines.slice(0, index).reduce((sum, line) => sum + line.length + 1, 0);
            const delta = lines[index].length - old[index].length;
            this.edit(first, last, text, Math.max(newStart, start + (newStart - lineStart) + delta));

            return;
        }
        this.edit(first, last, text, first, first + text.length);
    }

    // The text before a line ends inside a fenced block of code: a fence of three or more ` or ~ opens it, and only a fence of the
    // same character, at least as long, closes it (a shorter one, or the other character, is code)
    inFence(before) {
        let open = null;
        for (const row of before.split('\n')) {
            if (open === null) {
                const opening = row.match(/^ {0,3}(`{3,}|~{3,})/);
                open = opening ? { char: opening[1][0], length: opening[1].length } : null;
            } else if (new RegExp(`^ {0,3}\\${open.char}{${open.length},}\\s*$`).test(row)) {
                open = null;
            }
        }

        return open !== null;
    }

    // Enter at the end of a list item or of a quoted line: the next one, or the end of the list on an empty one
    keydown = (event) => {
        if (event.altKey && event.key === 'F10') {
            event.preventDefault();
            this.toolTargets[this.current].focus();

            return;
        }
        const mod = event.ctrlKey || event.metaKey;
        if (mod && !event.altKey && !event.shiftKey && ['b', 'i', 'k'].includes(event.key.toLowerCase())) {
            event.preventDefault();
            if (!this.locked) {
                this.runTool({ b: 'bold', i: 'italic', k: 'link' }[event.key.toLowerCase()]);
            }

            return;
        }
        // Ctrl+] and Ctrl+[ : the keys at the place of the brackets of a US keyboard (as in the rich text)
        if (mod && !event.altKey && !event.shiftKey && (event.code === 'BracketRight' || event.code === 'BracketLeft')) {
            event.preventDefault();
            this.runTool(event.code === 'BracketRight' ? 'indent' : 'outdent');

            return;
        }
        if (event.key !== 'Enter' || mod || event.shiftKey || event.altKey || event.isComposing || this.locked) {
            return;
        }
        const { selectionStart: start, selectionEnd: end, value } = this.field;
        const lineStart = value.lastIndexOf('\n', start - 1) + 1;
        const lineEnd = value.indexOf('\n', start);
        if (start !== end || (lineEnd !== -1 && lineEnd !== start)) {
            return;
        }
        // Inside a fenced block of code Enter is only a line break
        if (this.inFence(value.slice(0, lineStart))) {
            return;
        }
        const line = value.slice(lineStart, start);
        const item = line.match(/^(\s*)([-*+]|(\d+)([.)]))\s+(.*)$/);
        const quote = line.match(/^(\s*>\s?)(.*)$/);
        if (!item && !quote) {
            return;
        }
        event.preventDefault();
        if ((item ? item[5] : quote[2]) === '') {
            this.edit(lineStart, start, '', lineStart);

            return;
        }
        const prefix = item ? `${item[1]}${item[3] ? `${Number(item[3]) + 1}${item[4]}` : item[2]} ` : quote[1];
        this.edit(start, start, `\n${prefix}`, start + 1 + prefix.length);
    };

    // ---- State of the toolbar ---------------------------------------------------------------------------------

    refresh = () => {
        if (!this.field || this.previewing) {
            return;
        }
        const { first, last, lines } = this.lines();
        const filled = lines.filter((line) => line.trim() !== '');
        const all = (pattern) => filled.length > 0 && filled.every((line) => pattern.test(line));
        const { selectionStart: start, selectionEnd: end } = this.field;
        const states = {
            bold: this.wrapped('bold', start, end),
            italic: this.wrapped('italic', start, end),
            code: this.wrapped('code', start, end) || (this.field.value.slice(first, last).startsWith('```') && start !== end),
            quote: all(QUOTE),
            'bulleted-list': all(BULLET),
            'numbered-list': all(NUMBER),
        };
        this.toolTargets.forEach((tool) => {
            const name = tool.dataset.tool;
            if (name in states) {
                tool.setAttribute('aria-pressed', String(states[name]));
            }
            // A locked field (disabled, read-only): the tools say they do nothing; the preview still reads a read-only text
            const useless = (name === 'indent' && !lines.some((line) => LIST_ITEM.test(line))) || (name === 'outdent' && !lines.some((line) => LIST_ITEM.test(line) && /^( |\t)/.test(line)));
            if (useless || (this.locked && !(name === 'preview' && !this.field.disabled))) {
                tool.setAttribute('aria-disabled', 'true');
            } else {
                tool.removeAttribute('aria-disabled');
            }
        });
        const level = (lines[0].match(HEADING)?.[1].length ?? 0);
        const style = { 1: 'h2', 2: 'h3', 3: 'h4' }[level] ?? 'p';
        const names = this.menuItemTargets.find((item) => item.dataset.value === style);
        if (this.hasStyleCurrentTarget && names) {
            this.styleCurrentTarget.textContent = names.textContent.trim();
        }
        this.menuItemTargets.forEach((item) => item.setAttribute('aria-pressed', String(item.dataset.value === style)));
        this.toolbarTarget.toggleAttribute('data-locked', this.locked);
    };

    // The source took the focus (the validation of the form, the summary of the errors) while the preview was shown
    focusSource = () => {
        if (this.previewing) {
            this.stopPreview(false);
        }
    };

    // ---- The toolbar ------------------------------------------------------------------------------------------

    toolbarKeydown(event) {
        const tools = this.toolTargets;
        const index = tools.indexOf(document.activeElement);
        if (index === -1) {
            return;
        }
        const rtl = getComputedStyle(this.toolbarTarget).direction === 'rtl';
        let next = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            next = (index + (event.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1) + tools.length) % tools.length;
        } else if (event.key === 'Home') {
            next = 0;
        } else if (event.key === 'End') {
            next = tools.length - 1;
        } else if (event.key === 'Escape') {
            event.preventDefault();
            this.closeMenus();
            this.previewing ? this.stopPreview(true) : this.field.focus();

            return;
        }
        if (next !== null) {
            this.closeMenus();
            event.preventDefault();
            tools[next].focus();
        }
    }

    toolFocus(event) {
        const index = this.toolTargets.indexOf(event.currentTarget);
        if (index !== -1 && index !== this.current) {
            this.toolTargets[this.current].setAttribute('tabindex', '-1');
            this.current = index;
            event.currentTarget.setAttribute('tabindex', '0');
        }
    }

    // A click with the mouse keeps the selection in the text: the focus does not go to the button
    toolMouseDown(event) {
        event.preventDefault();
    }

    tool(event) {
        this.runTool(event.currentTarget.dataset.tool);
    }

    runTool(name) {
        if (name === 'preview') {
            if (!this.field.disabled) {
                this.previewing ? this.stopPreview(true) : this.startPreview();
            }

            return;
        }
        if (this.locked || this.previewing) {
            return;
        }
        if (name === 'link') {
            this.openLink();

            return;
        }
        if (name === 'style') {
            this.menuTarget.hidden ? this.openMenu(false) : this.closeMenus();

            return;
        }
        this.field.focus({ preventScroll: true });
        if (name === 'undo' || name === 'redo') {
            document.execCommand(name);
            this.refresh();
        } else if (name in INLINE) {
            this.format(name);
        } else if (name === 'indent' || name === 'outdent') {
            this.indent(name === 'outdent');
        } else {
            this.block(name);
        }
    }

    // ---- The style menu ---------------------------------------------------------------------------------------

    menuButton() {
        return this.toolTargets.find((tool) => tool.dataset.tool === 'style');
    }

    openMenu(focusItem) {
        this.menuTarget.hidden = false;
        this.menuTarget.classList.remove('crudit-ui-rich-text__panel--end');
        const frame = this.element.getBoundingClientRect();
        const box = this.menuTarget.getBoundingClientRect();
        if (getComputedStyle(this.menuTarget).direction === 'rtl' ? box.left < frame.left : box.right > frame.right) {
            this.menuTarget.classList.add('crudit-ui-rich-text__panel--end');
        }
        this.menuButton().setAttribute('aria-expanded', 'true');
        if (focusItem) {
            (this.menuItemTargets.find((item) => item.getAttribute('aria-pressed') === 'true') ?? this.menuItemTargets[0]).focus();
        }
    }

    closeMenus() {
        if (this.hasMenuTarget && !this.menuTarget.hidden) {
            this.menuTarget.hidden = true;
            this.menuButton()?.setAttribute('aria-expanded', 'false');
        }
    }

    // On the button: the down arrow opens the list on the current choice (Enter and Space click, as for any button)
    menuButtonKeydown(event) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!this.locked && !this.previewing) {
                this.openMenu(true);
            }
        }
    }

    menuKeydown(event) {
        const items = this.menuItemTargets;
        const index = items.indexOf(document.activeElement);
        const rtl = getComputedStyle(this.menuTarget).direction === 'rtl';
        const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
        if (step !== undefined && index !== -1) {
            event.preventDefault();
            items[(index + step + items.length) % items.length].focus();
        } else if ((event.key === 'Home' || event.key === 'End') && index !== -1) {
            event.preventDefault();
            items[event.key === 'Home' ? 0 : items.length - 1].focus();
        } else if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            this.closeMenus();
            this.menuButton().focus();
        } else if (event.key === 'Tab') {
            this.closeMenus();
        }
    }

    choose(event) {
        this.closeMenus();
        if (this.locked) {
            return;
        }
        this.field.focus({ preventScroll: true });
        this.style(event.currentTarget.dataset.value);
    }

    // ---- Link -------------------------------------------------------------------------------------------------

    // [text](address) around the caret, or around the selection: [start, end, text, address]
    linkAt() {
        const { selectionStart: start, selectionEnd: end, value } = this.field;
        const first = value.lastIndexOf('\n', start - 1) + 1;
        const last = value.indexOf('\n', end);
        const line = value.slice(first, last === -1 ? value.length : last);
        for (const match of line.matchAll(LINK)) {
            const from = first + match.index;
            const to = from + match[0].length;
            if (start >= from && end <= to) {
                return [from, to, match[1].replace(/\\([[\]\\])/g, '$1'), match[2]];
            }
        }

        return null;
    }

    openLink() {
        this.link = this.linkAt();
        const { selectionStart: start, selectionEnd: end, value } = this.field;
        this.selection = [start, end];
        this.urlTarget.value = this.link?.[3] ?? '';
        this.textTarget.value = this.link?.[2] ?? '';
        this.textRowTarget.hidden = !this.link && start !== end;
        this.removeTarget.hidden = !this.link;
        this.hideError();
        this.selectedText = value.slice(start, end);
        this.dialogTarget.showModal();
    }

    linkKeydown(event) {
        if (event.key === 'Enter') {
            event.preventDefault();
            this.applyLink();
        }
    }

    applyLink() {
        const url = normalizeUrl(this.urlTarget.value);
        if (url === null) {
            this.errorTarget.hidden = false;
            this.urlTarget.setAttribute('aria-invalid', 'true');
            this.urlTarget.focus();

            return;
        }
        this.dialogTarget.close();
        const address = url.replace(/\(/g, '%28').replace(/\)/g, '%29');
        const escape = (value) => value.replace(/([[\]\\])/g, '\\$1');
        let [start, end] = this.selection;
        let label;
        if (this.link) {
            [start, end] = this.link;
            label = this.textTarget.value.trim() || this.link[2];
        } else if (this.selectedText !== '') {
            label = this.selectedText.replace(/\s+/g, ' ');
        } else {
            label = this.textTarget.value.trim() || url.replace(/^(mailto|tel):/, '');
        }
        const markdown = `[${escape(label)}](${address})`;
        this.edit(start, end, markdown, start + markdown.length);
    }

    removeLink() {
        this.dialogTarget.close();
        if (this.link) {
            const [start, end, text] = this.link;
            this.edit(start, end, text, start + text.length);
        }
    }

    hideError() {
        this.errorTarget.hidden = true;
        this.urlTarget.removeAttribute('aria-invalid');
    }

    // ---- Preview ----------------------------------------------------------------------------------------------

    previewButton() {
        return this.toolTargets.find((tool) => tool.dataset.tool === 'preview');
    }

    // The other tools: no use while the preview is shown
    setPreviewing(on) {
        this.previewing = on;
        this.previewButton()?.setAttribute('aria-pressed', String(on));
        this.toolTargets.forEach((tool) => {
            if (tool.dataset.tool !== 'preview') {
                if (on) {
                    tool.setAttribute('aria-disabled', 'true');
                } else {
                    tool.removeAttribute('aria-disabled');
                }
            }
        });
        this.toolbarTarget.toggleAttribute('data-previewing', on);
        // The textarea stays in the form and in the page (a required field that is not there cannot show its message), out of sight
        this.field.classList.toggle('crudit-ui-rich-text__source--away', on);
        if (on) {
            this.field.setAttribute('aria-hidden', 'true');
            this.field.setAttribute('tabindex', '-1');
        } else {
            this.field.removeAttribute('aria-hidden');
            this.field.removeAttribute('tabindex');
        }
        this.previewTarget.hidden = !on;
    }

    async startPreview() {
        this.closeMenus();
        this.setPreviewing(true);
        const markdown = this.field.value;
        const preview = this.previewTarget;
        if (markdown.trim() === '') {
            preview.innerHTML = '';
            preview.append(this.message('empty'));
            this.announce('empty');
            preview.focus({ preventScroll: true });

            return;
        }
        if (this.cache?.markdown !== markdown) {
            this.controller?.abort();
            this.controller = new AbortController();
            const { signal } = this.controller;
            preview.setAttribute('aria-busy', 'true');
            preview.innerHTML = '';
            preview.append(this.message('loading'));
            this.announce('loading');
            try {
                const body = new FormData();
                body.set('markdown', markdown);
                body.set('_token', this.tokenValue);
                const response = await fetch(this.previewUrlValue, {
                    method: 'POST',
                    body,
                    signal,
                    credentials: 'same-origin',
                    headers: { Accept: 'text/html', 'X-Requested-With': 'XMLHttpRequest' },
                });
                if (!response.ok) {
                    throw new Error(String(response.status));
                }
                this.cache = { markdown, html: await response.text() };
            } catch (error) {
                if (signal.aborted) {
                    return;
                }
                preview.removeAttribute('aria-busy');
                preview.innerHTML = '';
                preview.append(this.message('error', true));
                this.announce('error');

                return;
            }
            preview.removeAttribute('aria-busy');
        }
        // The HTML comes from the server, which converted and cleaned it as it does for the page
        preview.innerHTML = this.cache.html;
        this.announce('ready');
        preview.focus({ preventScroll: true });
    }

    stopPreview(focusSource) {
        this.controller?.abort();
        this.previewTarget.removeAttribute('aria-busy');
        this.setPreviewing(false);
        this.announce('');
        if (focusSource) {
            this.field.focus({ preventScroll: true });
        }
        this.refresh();
    }

    // Escape in the preview: back to the text
    previewKeydown(event) {
        if (event.key === 'Escape') {
            event.preventDefault();
            this.stopPreview(true);
        } else if (event.altKey && event.key === 'F10') {
            event.preventDefault();
            this.toolTargets[this.current].focus();
        }
    }

    message(name, alert = false) {
        const text = this.messages[name];
        const paragraph = document.createElement('p');
        paragraph.className = `crudit-ui-rich-text__preview-message${alert ? ' crudit-ui-rich-text__preview-message--error' : ''}`;
        paragraph.textContent = text;
        if (alert) {
            paragraph.setAttribute('role', 'alert');
        }

        return paragraph;
    }

    announce(name) {
        this.statusTarget.textContent = name === '' ? '' : this.messages[name];
    }

    get messages() {
        return JSON.parse(this.previewTarget.dataset.messages);
    }
}

import { Controller } from '@hotwired/stimulus';
import { SIZES, SIZE_KEYWORDS, cleanHtml, editableHtml, normalizeColor, normalizeUrl, textToHtml } from '../utils/html.js';

// "No colour" paints with these, which the cleaning drops. They are sentinels: a user who picks exactly #000001 or
// #fffffe in the browser's picker gets "no colour" (nobody can tell them from black and white)
const NO_COLOR = '#000001';
const NO_BACKGROUND = '#fffffe';

/*
 * Rich text editor (component Form:RichText, replaces CKEditor 5). The <textarea> stays the field of the form: it keeps
 * its name, its id, its errors, and what the form sends (the HTML of the editor, cleaned). Without JavaScript it is
 * shown as it is, a text area of HTML: the toolbar and the editing area have `hidden` and this controller takes it away.
 *
 * The editing area is a contenteditable (role="textbox", aria-multiline) named by the label of the field, with the
 * help, the error and the state (aria-invalid, aria-required, disabled, readonly) of the textarea, followed when
 * they change. The textarea is hidden and its focus() sends the focus to the area: the summary of the errors, the label
 * and the validation of the form reach the editor as they reach any field. A required textarea has aria-required
 * instead (as the translated fields): a field with `hidden` cannot show the message of the browser.
 *
 * Engine: document.execCommand, the only way that keeps the undo stack of the browser (Ctrl+Z, the menu, the keyboard
 * of the phone). Every change goes through it, pastes and drops included. The paragraphs are <p>
 * (defaultParagraphSeparator, set while the area has the focus). After each change the HTML of the area is cleaned (utils/html.js: p, h2 to h4, strong,
 * em, u, span, a, blockquote, ul, ol, li, br) and written in the textarea, which gets an `input` event: the tracking of the
 * changes (form-guard, form-actions), the validation and the counters see the editor as a field. The area itself
 * is not rewritten while the user types (the caret would go): only a paste, a reset of the form or a value changed by
 * a script reload it.
 *
 * Toolbar (role="toolbar"): one stop of the Tab key, arrows (reversed in right-to-left) Home and End between the tools,
 * Escape back to the area. Alt+F10 goes from the area to the toolbar. A tool is a toggle (aria-pressed: bold, italic, underline,
 * alignments, quote, lists) or an action (aria-disabled when it cannot run: undo, redo, indent and outdent, which only
 * work in a list). A tool takes the focus back to the area. Shortcuts: Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+K (link), Ctrl+] and Ctrl+[
 * (indent and outdent a list item; the keys at the place of the brackets of a US keyboard, as on AZERTY they need AltGr), Ctrl+Z, Ctrl+Shift+Z (the browser's).
 *
 * Menus: a tool that opens a list (style, size, text colour, background colour) is a button in the toolbar and a
 * list under it (disclosure pattern, as the Dropdown). Style: normal, title (<h2>: the page has its <h1>), subtitle (<h3>),
 * small title (<h4>); its button shows the style at the caret. Size: six sizes and normal, from very small to very large (a span with a
 * font-size in em; normal has none). Alignment: four toggle tools (align-left, -center, -right, -justify; text-align on the block, one of them pressed). Colours: a palette of buttons, "no
 * colour" and any colour of the browser's picker (a span with color and background-color). The command is the browser's
 * (execCommand: foreColor, hiliteColor, fontSize, justify…): the undo stack stays; what it writes is cleaned (utils/html.js).
 * "No colour" paints with a colour the cleaning drops. A click opens the list; the down arrow opens it and puts the focus on the
 * current choice, the arrows go through it, Escape or a click outside close it and give the focus back to the button, a choice closes it and goes
 * back to the area.
 *
 * Link: a dialog with the address (http, https, mailto, tel, or an address of the site; "example.org" becomes https://,
 * an e-mail address mailto:) and the text when nothing is selected. The inputs of the dialog have no form (form
 * attribute to nothing): they are not sent and do not count as changes of the form.
 *
 * Paste and drop: only the cleaned HTML, or the plain text, is inserted (nothing of the styles of Word or of a web
 * page). A drop of files is refused.
 */
export default class extends Controller {
    static targets = ['toolbar', 'tool', 'menu', 'menuItem', 'styleCurrent', 'swatch', 'area', 'dialog', 'url', 'text', 'textRow', 'remove', 'error'];
    connect() {
        // The textarea of the form, the one that is a direct child of the root (the widget of the form theme)
        this.field = this.element.querySelector(':scope > textarea');
        this.current = 0;
        this.range = null;
        this.writing = false;
        this.dragging = false;
        document.execCommand('styleWithCSS', false, false);

        const area = this.areaTarget;
        // The paragraphs are <p> while the area has the focus; the setting is the document's, the other editable areas of the
        // page get back the value it had at the focus
        this.onAreaFocus = () => {
            this.separator = document.queryCommandValue('defaultParagraphSeparator') || 'div';
            document.execCommand('defaultParagraphSeparator', false, 'p');
        };
        this.onAreaBlur = () => document.execCommand('defaultParagraphSeparator', false, this.separator ?? 'div');
        area.addEventListener('focus', this.onAreaFocus);
        area.addEventListener('blur', this.onAreaBlur);
        const id = this.field.id;
        area.id = `${id}_editor`;
        area.setAttribute('role', 'textbox');
        area.setAttribute('aria-multiline', 'true');
        area.setAttribute('dir', 'auto');
        // The height of the textarea (its rows), 8 lines when it has none
        area.style.setProperty('--crudit-ui-rich-text-rows', this.field.hasAttribute('rows') ? Number(this.field.getAttribute('rows')) || 8 : 8);
        const label = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        if (label) {
            label.id = label.id || `${id}_label`;
            area.setAttribute('aria-labelledby', label.id);
            this.label = label;
            this.onLabel = () => area.focus();
            label.addEventListener('click', this.onLabel);
        }
        if (this.field.placeholder) {
            area.dataset.placeholder = this.field.placeholder;
            area.setAttribute('aria-placeholder', this.field.placeholder);
        }
        // A required field hidden would stop the form in the browser with no message it can show: aria-required
        if (this.field.required) {
            this.field.required = false;
            this.requiredByField = true;
            this.field.setAttribute('aria-required', 'true');
        }
        this.mirror();
        this.observer = new MutationObserver(() => this.mirror());
        this.observer.observe(this.field, { attributes: true, attributeFilter: ['aria-invalid', 'aria-describedby', 'aria-required', 'disabled', 'readonly'] });

        this.load();
        this.field.hidden = true;
        this.field.setAttribute('tabindex', '-1');
        this.field.focus = (options) => area.focus(options);
        this.toolbarTarget.hidden = false;
        area.hidden = false;
        this.toolTargets.forEach((tool, index) => tool.setAttribute('tabindex', index === this.current ? '0' : '-1'));

        this.onOutside = (event) => {
            if (!event.target.closest?.('.crudit-ui-rich-text__menu')) {
                this.closeMenus();
            }
        };
        document.addEventListener('pointerdown', this.onOutside);
        this.onSelection = () => {
            this.saveRange();
            this.refresh();
        };
        document.addEventListener('selectionchange', this.onSelection);
        this.onFieldInput = () => {
            if (!this.writing) {
                this.load();
            }
        };
        this.field.addEventListener('input', this.onFieldInput);
        this.form = this.field.form;
        this.onReset = () => setTimeout(() => this.load(), 0);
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
        this.field?.removeEventListener('input', this.onFieldInput);
        this.form?.removeEventListener('reset', this.onReset);
        this.label?.removeEventListener('click', this.onLabel);
        this.areaTarget.removeEventListener('focus', this.onAreaFocus);
        this.areaTarget.removeEventListener('blur', this.onAreaBlur);
        this.observer?.disconnect();
        this.release();
    }

    // The state without JavaScript: what a snapshot of Turbo must hold
    release() {
        if (!this.field) {
            return;
        }
        delete this.field.focus;
        // connect() moved `required` to aria-required: the field is a plain textarea again
        if (this.field.getAttribute('aria-required') === 'true' && this.requiredByField) {
            this.field.required = true;
            this.field.removeAttribute('aria-required');
        }
        this.field.hidden = false;
        this.field.removeAttribute('tabindex');
        this.toolbarTarget.hidden = true;
        this.areaTarget.hidden = true;
    }

    // The value of the textarea in the area. Never written back: what the user did not change stays as it was.
    load() {
        this.areaTarget.innerHTML = editableHtml(this.field.value) || '<p><br></p>';
        this.markEmpty();
    }

    markEmpty() {
        this.areaTarget.toggleAttribute('data-empty', this.areaTarget.textContent.replace(/[\s ]/g, '') === '' && !this.areaTarget.querySelector('li'));
    }

    // The state of the textarea on the area and the toolbar
    mirror() {
        const area = this.areaTarget;
        const disabled = this.field.disabled;
        const readonly = this.field.readOnly;
        ['aria-invalid', 'aria-describedby', 'aria-required'].forEach((name) => {
            let value = this.field.getAttribute(name);
            if (name === 'aria-describedby') {
                value = [value, `${this.field.id}_hint`].filter(Boolean).join(' ');
            }
            if (value === null) {
                area.removeAttribute(name);
            } else {
                area.setAttribute(name, value);
            }
        });
        area.setAttribute('contenteditable', disabled || readonly ? 'false' : 'true');
        area.toggleAttribute('aria-disabled', disabled);
        area.toggleAttribute('aria-readonly', readonly);
        this.locked = disabled || readonly;
        this.toolbarTarget.toggleAttribute('data-locked', this.locked);
        if (this.locked) {
            this.closeMenus();
        }
        this.refresh();
    }

    // ---- The value --------------------------------------------------------------------------------------------

    // The cleaned HTML in the textarea, and the event the form tracks
    sync() {
        this.markEmpty();
        if (this.areaTarget.children.length === 0 && this.areaTarget.textContent === '') {
            this.areaTarget.innerHTML = '<p><br></p>';
            this.placeCaret(this.areaTarget.firstChild, 0);
        }
        const html = cleanHtml(this.areaTarget.innerHTML);
        if (html === this.field.value) {
            return;
        }
        this.writing = true;
        this.field.value = html;
        this.field.dispatchEvent(new Event('input', { bubbles: true }));
        this.writing = false;
    }

    // Leaving the editor (the area and the toolbar): the change is complete
    leave(event) {
        if (event.relatedTarget && this.element.contains(event.relatedTarget)) {
            return;
        }
        // Outside the editor no tool is pressed (the state of the caret is not shown while one is elsewhere)
        this.focused = false;
        this.refresh();
        if (this.field.value !== this.committed && this.committed !== undefined) {
            this.field.dispatchEvent(new Event('change', { bubbles: true }));
        }
        this.committed = this.field.value;
    }

    enter() {
        this.committed ??= this.field.value;
        if (!this.focused) {
            this.focused = true;
            this.refresh();
        }
    }

    // ---- The area ---------------------------------------------------------------------------------------------

    input(event) {
        // Undo and redo give the browser's own mark-up back (font-size keywords, the "no colour" colours)
        if (event?.inputType?.startsWith('history')) {
            const offsets = this.offsets();
            this.dropNoColor();
            this.normalizeSizes();
            this.restructure(offsets);
        }
        this.sync();
        this.refresh();
    }

    keydown(event) {
        if (event.altKey && event.key === 'F10') {
            event.preventDefault();
            this.toolTargets[this.current]?.focus();

            return;
        }
        if (!(event.ctrlKey || event.metaKey) || event.altKey) {
            return;
        }
        // The brackets by the key (event.code): on an AZERTY keyboard "[" and "]" need AltGr, which is Ctrl+Alt
        const commands = { b: 'bold', i: 'italic', u: 'underline', k: 'link' };
        const command = event.code === 'BracketRight' ? 'indent' : event.code === 'BracketLeft' ? 'outdent' : commands[event.key.toLowerCase()];
        if (command && !event.shiftKey) {
            event.preventDefault();
            this.run(command);
        }
    }

    paste(event) {
        event.preventDefault();
        this.insert(event.clipboardData);
    }

    dragstart() {
        this.dragging = true;
    }

    dragend() {
        this.dragging = false;
    }

    // A drag inside the area is the browser's; what comes from outside is inserted as a paste is
    drop(event) {
        if (this.dragging) {
            this.dragging = false;

            return;
        }
        event.preventDefault();
        if (this.locked || event.dataTransfer.files.length > 0) {
            return;
        }
        const range = document.caretRangeFromPoint?.(event.clientX, event.clientY);
        if (range && this.areaTarget.contains(range.startContainer)) {
            this.areaTarget.focus();
            const selection = getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
        }
        this.insert(event.dataTransfer);
    }

    insert(data) {
        if (this.locked) {
            return;
        }
        const html = data.getData('text/html');
        let content = html ? cleanHtml(html, { styles: false }) : textToHtml(data.getData('text/plain'));
        if (content === '') {
            return;
        }
        // One paragraph is the text of the line it is pasted in
        const single = /^<p>((?:(?!<\/?p>)[\s\S])*)<\/p>$/.exec(content);
        if (single) {
            content = single[1];
        }
        document.execCommand('insertHTML', false, content);
        this.sync();
        this.refresh();
    }

    // ---- The selection ----------------------------------------------------------------------------------------

    saveRange() {
        const selection = getSelection();
        if (selection.rangeCount && this.areaTarget.contains(selection.anchorNode) && this.areaTarget.contains(selection.focusNode)) {
            this.range = selection.getRangeAt(0).cloneRange();
        }
    }

    // The focus back in the area, on the selection it had
    focusArea(restore = false) {
        // The area already has the focus (a shortcut, a click with the mouse): its selection is the live one, the saved
        // one may be a selectionchange behind. After a dialog the saved one is the one to put back.
        if (document.activeElement === this.areaTarget && !restore) {
            return;
        }
        this.areaTarget.focus({ preventScroll: true });
        const selection = getSelection();
        if (this.range && this.areaTarget.contains(this.range.startContainer)) {
            selection.removeAllRanges();
            selection.addRange(this.range);
        } else if (!selection.rangeCount || !this.areaTarget.contains(selection.anchorNode)) {
            const range = document.createRange();
            range.selectNodeContents(this.areaTarget);
            range.collapse(false);
            selection.removeAllRanges();
            selection.addRange(range);
        }
    }

    // The selection as offsets in the text of the area: they do not change when a command moves the text into a list or a
    // heading, which Chrome does with the caret at the start of the block
    offsets() {
        const selection = getSelection();
        if (!selection.rangeCount || !this.areaTarget.contains(selection.anchorNode)) {
            return null;
        }
        const range = selection.getRangeAt(0);
        const before = (container, offset) => {
            const measure = document.createRange();
            measure.selectNodeContents(this.areaTarget);
            measure.setEnd(container, offset);

            return measure.toString().length;
        };

        return [before(range.startContainer, range.startOffset), before(range.endContainer, range.endOffset)];
    }

    // After a command: a paragraph that Chrome left around a list or a quote (<p><ul>…) is unwrapped, then the selection
    // put back
    restructure(offsets) {
        this.areaTarget.querySelectorAll('p > ul, p > ol, p > blockquote').forEach((block) => {
            const paragraph = block.parentElement;
            if (paragraph && paragraph.parentElement === this.areaTarget) {
                paragraph.replaceWith(...paragraph.childNodes);
            }
        });
        if (offsets) {
            this.selectOffsets(...offsets);
        }
    }

    selectOffsets(start, end) {
        const walker = document.createTreeWalker(this.areaTarget, NodeFilter.SHOW_TEXT);
        const point = (target) => {
            let remaining = target;
            let last = null;
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                last = node;
                if (remaining <= node.length) {
                    return [node, remaining];
                }
                remaining -= node.length;
            }

            return last ? [last, last.length] : [this.areaTarget, 0];
        };
        walker.currentNode = this.areaTarget;
        const from = point(start);
        walker.currentNode = this.areaTarget;
        const to = point(end);
        const range = document.createRange();
        range.setStart(...from);
        range.setEnd(...to);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    }

    placeCaret(node, offset) {
        const range = document.createRange();
        range.setStart(node, offset);
        range.collapse(true);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    }

    // The nearest element of one of these tags around the selection, inside the area
    closest(tags) {
        const selection = getSelection();
        let node = this.areaTarget.contains(selection.anchorNode) ? selection.anchorNode : this.range?.startContainer;
        while (node && node !== this.areaTarget) {
            if (node.nodeType === Node.ELEMENT_NODE && tags.includes(node.tagName.toLowerCase())) {
                return node;
            }
            node = node.parentNode;
        }

        return null;
    }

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
            this.focusArea();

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

    // A click with the mouse keeps the selection in the area: the focus does not go to the button
    toolMouseDown(event) {
        event.preventDefault();
    }

    tool(event) {
        this.run(event.currentTarget.dataset.tool);
    }

    run(name) {
        const tool = this.toolTargets.find((candidate) => candidate.dataset.tool === name);
        if (this.locked || tool?.getAttribute('aria-disabled') === 'true') {
            return;
        }
        if (name === 'link') {
            this.openLink();

            return;
        }
        const panel = this.panel(name);
        if (panel) {
            panel.hidden ? this.openMenu(panel, false) : this.closeMenus();

            return;
        }
        this.focusArea();
        const offsets = this.offsets();
        const commands = {
            undo: 'undo',
            redo: 'redo',
            bold: 'bold',
            italic: 'italic',
            underline: 'underline',
            'align-left': 'justifyLeft',
            'align-center': 'justifyCenter',
            'align-right': 'justifyRight',
            'align-justify': 'justifyFull',
            'bulleted-list': 'insertUnorderedList',
            'numbered-list': 'insertOrderedList',
            indent: 'indent',
            outdent: 'outdent',
        };
        if (name === 'quote') {
            document.execCommand('formatBlock', false, this.closest(['blockquote']) ? 'p' : '<blockquote>');
        } else if (name in commands) {
            document.execCommand(commands[name]);
            if (name.startsWith('align-')) {
                this.dropDefaultAlign();
            }
        }
        this.restructure(offsets);
        this.sync();
        this.saveRange();
        this.refresh();
    }

    // ---- The menus: style, size, alignment, colours -----------------------------------------------------------

    panel(name) {
        return this.menuTargets.find((candidate) => candidate.dataset.menu === name) ?? null;
    }

    menuButton(panel) {
        return this.toolTargets.find((tool) => tool.getAttribute('aria-controls') === panel.id);
    }

    openMenu(panel, focusItem) {
        this.closeMenus();
        panel.hidden = false;
        // A list that goes out of the frame on the side of the end of the line (the last tools) lines up with the end of its button
        panel.classList.remove('crudit-ui-rich-text__panel--end');
        const frame = this.element.getBoundingClientRect();
        const box = panel.getBoundingClientRect();
        if (getComputedStyle(panel).direction === 'rtl' ? box.left < frame.left : box.right > frame.right) {
            panel.classList.add('crudit-ui-rich-text__panel--end');
        }
        this.menuButton(panel).setAttribute('aria-expanded', 'true');
        if (focusItem) {
            const items = this.itemsOf(panel);
            (items.find((item) => item.getAttribute('aria-pressed') === 'true') ?? items[0]).focus();
        }
    }

    closeMenus() {
        if (!this.hasMenuTarget) {
            return;
        }
        this.menuTargets.forEach((panel) => {
            if (!panel.hidden) {
                panel.hidden = true;
                this.menuButton(panel)?.setAttribute('aria-expanded', 'false');
            }
        });
    }

    itemsOf(panel) {
        return this.menuItemTargets.filter((item) => panel.contains(item));
    }

    // On the button: the down arrow opens the list on the current choice (Enter and Space click, as for any button)
    menuButtonKeydown(event) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (this.locked || event.currentTarget.getAttribute('aria-disabled') === 'true') {
                return;
            }
            this.openMenu(this.panel(event.currentTarget.dataset.tool), true);
        }
    }

    // In a list: the arrows go through it (in the reading direction for left and right), Home and End, Escape back to the
    // button, Tab closes it and goes on
    menuKeydown(event) {
        const panel = event.currentTarget;
        const items = this.itemsOf(panel);
        const index = items.indexOf(document.activeElement);
        const rtl = getComputedStyle(panel).direction === 'rtl';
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
            this.menuButton(panel).focus();
        } else if (event.key === 'Tab') {
            this.closeMenus();
        }
    }

    // A choice in a list: the command of its menu, then the focus goes back to the area
    choose(event) {
        const item = event.currentTarget;
        this.apply(item.closest('[data-menu]').dataset.menu, item.dataset.value);
    }

    // The colour of the picker of the browser (any colour), once it is closed
    pick(event) {
        this.apply(event.currentTarget.closest('[data-menu]').dataset.menu, event.currentTarget.value);
    }

    apply(menu, value) {
        this.closeMenus();
        if (this.locked) {
            return;
        }
        this.focusArea(true);
        const offsets = this.offsets();
        // fontSize takes 1 to 7: 3 is the normal size, the others are the six sizes of SIZES in order
        const sizes = { 'x-small': '1', small: '2', normal: '3', large: '4', 'x-large': '5', 'xx-large': '6', 'xxx-large': '7' };
        if (menu === 'style') {
            document.execCommand('formatBlock', false, `<${value}>`);
        } else {
            // As spans with a style, which the cleaning reads
            document.execCommand('styleWithCSS', false, true);
            if (menu === 'size') {
                document.execCommand('fontSize', false, sizes[value]);
            } else if (menu === 'color') {
                document.execCommand('foreColor', false, value === '' ? NO_COLOR : value);
            } else if (menu === 'background') {
                document.execCommand('hiliteColor', false, value === '' ? NO_BACKGROUND : value);
            }
            document.execCommand('styleWithCSS', false, false);
            this.dropNoColor();
            this.normalizeSizes();
        }
        this.restructure(offsets);
        this.sync();
        this.saveRange();
        this.refresh();
    }

    // The alignment that is the one of the text anyway (left in a left-to-right block, right in a right-to-left one) is no style
    dropDefaultAlign() {
        this.areaTarget.querySelectorAll('[style]').forEach((element) => {
            const align = element.style.textAlign;
            const direction = getComputedStyle(element).direction;
            if ((align === 'left' && direction === 'ltr') || (align === 'right' && direction === 'rtl')) {
                element.style.removeProperty('text-align');
                if (!element.getAttribute('style')?.trim()) {
                    element.removeAttribute('style');
                }
            }
        });
    }

    // "No colour" was painted with a colour that the cleaning drops: it goes from the area too, which then shows what is sent
    dropNoColor() {
        this.areaTarget.querySelectorAll('[style]').forEach((element) => {
            const style = element.style;
            if (normalizeColor(style.color) === NO_COLOR) {
                style.removeProperty('color');
            }
            if (normalizeColor(style.backgroundColor) === NO_BACKGROUND) {
                style.removeProperty('background-color');
            }
            if (!element.getAttribute('style')?.trim()) {
                element.removeAttribute('style');
                if (element.tagName === 'SPAN') {
                    element.replaceWith(...element.childNodes);
                }
            }
        });
    }

    // fontSize writes the keywords of CSS (large, x-small…), absolute: the area shows another size than the one sent (1.25em,
    // relative to the block, so smaller than large in a title). They are rewritten in em, as the value has them; the normal
    // size (medium) is no style
    normalizeSizes() {
        this.areaTarget.querySelectorAll('[style]').forEach((element) => {
            const size = element.style.fontSize.replace('-webkit-', '');
            if (!size) {
                return;
            }
            if (size === 'medium') {
                element.style.removeProperty('font-size');
            } else if (size in SIZE_KEYWORDS) {
                element.style.fontSize = SIZES[SIZE_KEYWORDS[size]];
            } else {
                return;
            }
            if (!element.getAttribute('style')?.trim()) {
                element.removeAttribute('style');
                if (element.tagName === 'SPAN') {
                    element.replaceWith(...element.childNodes);
                }
            }
        });
    }

    // The nearest element, from the caret, that has an inline value for a property of its style
    inlineStyle(property) {
        const selection = getSelection();
        let node = this.areaTarget.contains(selection.anchorNode) ? selection.anchorNode : this.range?.startContainer;
        while (node && node !== this.areaTarget) {
            if (node.nodeType === Node.ELEMENT_NODE && node.style?.[property]) {
                return node.style[property];
            }
            node = node.parentNode;
        }

        return '';
    }

    // The choice of each menu at the caret: aria-pressed on the item, the name of the style on its button, the colour on the
    // button of a colour
    refreshMenus(heading) {
        const state = {
            style: heading?.tagName.toLowerCase() ?? 'p',
            size: this.currentSize(),
            color: normalizeColor(this.inlineStyle('color')) ?? '',
            background: normalizeColor(this.inlineStyle('backgroundColor')) ?? '',
        };
        this.menuItemTargets.forEach((item) => {
            const menu = item.closest('[data-menu]').dataset.menu;
            const on = item.dataset.value === state[menu];
            item.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (on && menu === 'style') {
                this.styleCurrentTarget.textContent = item.textContent;
            }
        });
        this.swatchTargets.forEach((swatch) => {
            const colour = state[swatch.dataset.swatch];
            swatch.style.setProperty('--crudit-ui-swatch', colour || 'transparent');
        });
    }

    currentSize() {
        const size = this.inlineStyle('fontSize');
        const index = SIZES.indexOf(size);

        return index === -1 ? 'normal' : ['x-small', 'small', 'large', 'x-large', 'xx-large', 'xxx-large'][index];
    }

    currentAlign() {
        const block = this.closest(['p', 'h2', 'h3', 'h4', 'li', 'blockquote']);
        if (!block) {
            return '';
        }
        const align = getComputedStyle(block).textAlign;
        if (align === 'start' || align === 'end') {
            const rtl = getComputedStyle(block).direction === 'rtl';

            return (align === 'start') !== rtl ? 'left' : 'right';
        }

        return align;
    }

    // The state of the tools from the selection
    refresh() {
        if (!this.hasToolbarTarget) {
            return;
        }
        const list = this.closest(['ul', 'ol']);
        const heading = this.closest(['h2', 'h3', 'h4']);
        const align = this.currentAlign();
        const states = {
            bold: () => this.closest(['strong', 'b']) !== null,
            italic: () => this.closest(['em', 'i']) !== null,
            underline: () => this.closest(['u']) !== null,
            'align-left': () => align === 'left',
            'align-center': () => align === 'center',
            'align-right': () => align === 'right',
            'align-justify': () => align === 'justify',
            quote: () => this.closest(['blockquote']) !== null,
            'bulleted-list': () => list?.tagName === 'UL',
            'numbered-list': () => list?.tagName === 'OL',
        };
        if (this.hasMenuTarget) {
            this.refreshMenus(heading);
        }
        this.toolTargets.forEach((tool) => {
            const name = tool.dataset.tool;
            if (name in states) {
                tool.setAttribute('aria-pressed', this.focused && states[name]() ? 'true' : 'false');
            }
            let disabled = this.locked;
            if (!disabled && (name === 'indent' || name === 'outdent')) {
                disabled = list === null;
            } else if (!disabled && (name === 'undo' || name === 'redo')) {
                disabled = !document.queryCommandEnabled(name);
            }
            tool.setAttribute('aria-disabled', disabled ? 'true' : 'false');
        });
    }

    // ---- The link ---------------------------------------------------------------------------------------------

    openLink() {
        this.saveRange();
        this.linkAnchor = this.closest(['a']);
        const collapsed = !this.range || this.range.collapsed;
        this.urlTarget.value = this.linkAnchor?.getAttribute('href') ?? '';
        this.textTarget.value = '';
        this.textRowTarget.hidden = !(collapsed && !this.linkAnchor);
        this.removeTarget.hidden = !this.linkAnchor;
        this.hideError();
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
        this.focusArea(true);
        if (this.linkAnchor) {
            this.selectContents(this.linkAnchor);
            document.execCommand('createLink', false, url);
        } else if (!this.textRowTarget.hidden) {
            const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
            const text = this.textTarget.value.trim() || url.replace(/^(mailto|tel):/, '');
            document.execCommand('insertHTML', false, `<a href="${escape(url)}">${escape(text)}</a>`);
        } else {
            document.execCommand('createLink', false, url);
        }
        this.sync();
        this.saveRange();
        this.refresh();
    }

    removeLink() {
        this.dialogTarget.close();
        this.focusArea(true);
        if (this.linkAnchor) {
            this.selectContents(this.linkAnchor);
            document.execCommand('unlink');
            this.sync();
            this.saveRange();
            this.refresh();
        }
    }

    selectContents(element) {
        const range = document.createRange();
        range.selectNodeContents(element);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
    }

    hideError() {
        this.errorTarget.hidden = true;
        this.urlTarget.removeAttribute('aria-invalid');
    }
}

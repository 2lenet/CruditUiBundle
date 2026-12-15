import { Controller } from '@hotwired/stimulus';

// The key of the "Changes discarded" to say once the record is loaded again (sessionStorage, by form).
const DISCARDED = 'crudit-ui-form-discarded:';

/*
 * Form:Actions (component Form:Actions): says whether the form has unsaved changes. It listens to the event
 * "crudit-ui:form-dirty" (detail: {form: <id of the form>, dirty: <bool>}) that the controller form-guard fires on its
 * form, and writes the state in the status (a polite live region), with a dot that is not the only sign (the text
 * changes too). Without a form-guard, or without JavaScript, the status stays hidden: nothing is said that is not known.
 * The state is also on the root (data-dirty) for the styles.
 *
 * The bar of a record that is its own form (lot 3.3.g), each value false by default:
 * - reset: "Discard changes" tells the guard of the form that the changes are dropped (event "crudit-ui:form-discard",
 *   detail {form}: no dialog to leave), then loads the page again (Turbo, else the browser); the page loaded says
 *   "Changes discarded" (target announce). Without the script, the link loads the page (the browser may warn).
 * - disableWhenClean: without changes, Discard and Save are aria-disabled and only say "Nothing to save" when pressed
 *   (the focus stays on them). The state is the one of the guard; before it is known, the one of the server.
 * - shortcut: Ctrl+S or ⌘+S saves the form from anywhere in the page (requestSubmit with the button Save, so its name
 *   and the checks of the browser apply), instead of saving the page in the browser.
 */
export default class extends Controller {
    static targets = ['status', 'text', 'reset', 'save', 'announce'];
    static values = {
        form: String,
        dirtyText: String,
        cleanText: String,
        reset: Boolean,
        disableWhenClean: Boolean,
        shortcut: Boolean,
        nothingText: String,
        discardedText: String,
    };

    connect() {
        // The state of the server until the guard says it: a form sent back with its errors is dirty.
        this.dirty = this.element.dataset.dirty === 'true';
        this.listener = (event) => this.update(event);
        document.addEventListener('crudit-ui:form-dirty', this.listener);
        if (this.shortcutValue) {
            this.keydown = (event) => this.key(event);
            document.addEventListener('keydown', this.keydown);
        }
        if (this.disableWhenCleanValue) {
            // In the capture phase on the bar: before the guard of the button (controller button), which stops the click of
            // an aria-disabled button.
            this.pressed = (event) => this.pressedClean(event);
            this.element.addEventListener('click', this.pressed, true);
        }
        if (this.resetValue) {
            this.sayDiscarded();
        }
    }

    disconnect() {
        document.removeEventListener('crudit-ui:form-dirty', this.listener);
        if (this.pressed) {
            this.element.removeEventListener('click', this.pressed, true);
        }
        if (this.keydown) {
            document.removeEventListener('keydown', this.keydown);
        }
        window.clearTimeout(this.saying);
    }

    get form() {
        return document.getElementById(this.formValue);
    }

    update(event) {
        const detail = event.detail || {};
        if (detail.form !== this.formValue) {
            return;
        }
        this.dirty = Boolean(detail.dirty);
        this.element.dataset.dirty = this.dirty ? 'true' : 'false';
        if (this.hasStatusTarget) {
            this.textTarget.textContent = this.dirty ? this.dirtyTextValue : this.cleanTextValue;
            this.statusTarget.hidden = false;
        }
        if (this.disableWhenCleanValue) {
            [...this.resetTargets, ...this.saveTargets].forEach((button) => {
                if (this.dirty) {
                    button.removeAttribute('aria-disabled');
                } else {
                    button.setAttribute('aria-disabled', 'true');
                }
            });
        }
    }

    get clean() {
        return this.disableWhenCleanValue && !this.dirty;
    }

    // Discard or Save, pressed without changes (a click, Enter in a field): nothing is sent, nothing is loaded.
    pressedClean(event) {
        if (!this.clean || !event.target.closest?.(`[data-${this.identifier}-target~="save"], [data-${this.identifier}-target~="reset"]`)) {
            return;
        }
        event.preventDefault();
        this.say(this.nothingTextValue);
    }

    // "Discard changes": the record again, as it is saved.
    discard(event) {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }
        event.preventDefault();
        if (this.clean) {
            return;
        }
        // The guard steps aside: dropping the changes is what the user asked.
        this.form?.dispatchEvent(new CustomEvent('crudit-ui:form-discard', { bubbles: true, detail: { form: this.formValue } }));
        try {
            sessionStorage.setItem(DISCARDED + this.formValue, '1');
        } catch {
            // No storage (private browsing): nothing is said after the reload, the values say it.
        }
        // Without its anchor: an anchor of the same page would only scroll (the browser and Turbo alike). A navigation,
        // not location.reload(): a reload may put back what was typed (the restoring of forms of the browser).
        const url = new URL(event.currentTarget.href);
        url.hash = '';
        if (window.Turbo?.visit) {
            window.Turbo.visit(url.href, { action: 'replace' });
        } else {
            location.replace(url.href);
        }
    }

    key(event) {
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key?.toLowerCase() !== 's') {
            return;
        }
        const form = this.form;
        if (!form) {
            return;
        }
        // The page is never saved by the browser here, even with nothing to send.
        event.preventDefault();
        if (this.clean) {
            this.say(this.nothingTextValue);
            return;
        }
        form.requestSubmit(this.hasSaveTarget ? this.saveTarget : null);
    }

    sayDiscarded() {
        let discarded = false;
        try {
            discarded = sessionStorage.getItem(DISCARDED + this.formValue) === '1';
            sessionStorage.removeItem(DISCARDED + this.formValue);
        } catch {
            return;
        }
        if (discarded) {
            this.say(this.discardedTextValue);
        }
    }

    // A message read once: emptied first, written a moment later, so that the same text is read again.
    say(text) {
        if (!this.hasAnnounceTarget || !text) {
            return;
        }
        this.announceTarget.textContent = '';
        window.clearTimeout(this.saying);
        this.saying = window.setTimeout(() => {
            this.announceTarget.textContent = text;
        }, 100);
    }
}

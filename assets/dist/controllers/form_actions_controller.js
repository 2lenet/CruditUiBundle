import { Controller } from '@hotwired/stimulus';

// The key of the "Changes discarded" to say once the record is loaded again (sessionStorage, by form): the page and
// the time of the discard, said only by that page and soon after (a visit that failed leaves it behind).
const DISCARDED = 'crudit-ui-form-discarded:';
const DISCARDED_FOR = 30000;
const GUARD = '2lenet--crudit-ui-bundle--form-guard';

/*
 * Form:Actions (component Form:Actions): says whether the form has unsaved changes. It listens to the event
 * "crudit-ui:form-dirty" (detail: {form: <id of the form>, dirty: <bool>}) that the controller form-guard fires on its
 * form, and writes the state in the status (a polite live region), with a dot that is not the only sign (the text
 * changes too). Without a form-guard, or without JavaScript, the status stays hidden: nothing is said that is not known.
 * The state is also on the root (data-dirty) for the styles.
 *
 * The bar of a record that is its own form (lot 3.3.g), each value false by default:
 * - reset: "Discard changes" tells the guard of the form that the changes are dropped (event "crudit-ui:form-discard",
 *   detail {form}: no dialog to leave), then loads the page again (Turbo, else the browser; the browser when the page
 *   asks Turbo to morph its refreshes: a morph keeps the controllers and the field that has the focus); the page
 *   loaded says "Changes discarded" (target announce), only if there were changes. Without the script, the link loads
 *   the page (the browser may warn).
 * - disableWhenClean: without changes, Discard and Save are aria-disabled and only say "Nothing to save" when pressed
 *   (the focus stays on them). The state is the one of the guard; before it is known, the one of the server. Put by
 *   this controller, not by the server: without the script the buttons work and look so. Only with a guard on the
 *   form (ui_form_attr()): without it, nothing would say the changes, the buttons stay usable. Save and Discard only:
 *   "Save and create another" (offered when an element is created) and the buttons of the block `after` are left as
 *   they are.
 * - shortcut: Ctrl+S or ⌘+S saves the form from anywhere in the page (requestSubmit with the button Save, so its name
 *   and the checks of the browser apply), instead of saving the page in the browser. Not while Save refuses a click
 *   (nothing to save, already sending), nor without Save (saveHidden: nothing is sent), nor a key held down, nor under a modal dialog, nor a key already handled
 *   (an editor, another bar). The S of a non-Latin keyboard (ы, σ, س) is its physical key.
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
        // The state the guard wrote on the form (at once, before its event): a bar connected later (replaced on its own,
        // a controller loaded lazily) does not hear that event again. Else the state of the server until the guard says
        // it: a form sent back with its errors is dirty.
        const known = this.form?.dataset.formDirty;
        this.dirty = (known ?? this.element.dataset.dirty) === 'true';
        // Without a guard, nothing says the changes: the buttons are never disabled.
        this.guarded = this.form?.matches(`[data-controller~="${GUARD}"]`) ?? false;
        this.disables = this.disableWhenCleanValue && this.guarded;
        if (known === undefined) {
            this.disable();
        } else {
            this.state(this.dirty);
        }
        this.listener = (event) => this.update(event);
        document.addEventListener('crudit-ui:form-dirty', this.listener);
        if (this.shortcutValue) {
            this.keydown = (event) => this.key(event);
            document.addEventListener('keydown', this.keydown);
        }
        if (this.disables) {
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
        this.state(Boolean(detail.dirty));
    }

    // The state of the guard: the root, the status and the buttons follow.
    state(dirty) {
        this.dirty = dirty;
        this.element.dataset.dirty = this.dirty ? 'true' : 'false';
        if (this.hasStatusTarget) {
            this.textTarget.textContent = this.dirty ? this.dirtyTextValue : this.cleanTextValue;
            this.statusTarget.hidden = false;
        }
        this.disable();
    }

    // Discard and Save disabled without changes (disableWhenClean, with a guard)
    disable() {
        if (!this.disables) {
            return;
        }
        [...this.resetTargets, ...this.saveTargets].forEach((button) => {
            // A button that sends the form: its aria-disabled is the one of the controller button, which stops a second send.
            if (button.getAttribute('aria-busy') === 'true') {
                return;
            }
            if (this.dirty) {
                button.removeAttribute('aria-disabled');
            } else {
                button.setAttribute('aria-disabled', 'true');
            }
        });
    }

    get clean() {
        return this.disables && !this.dirty;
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
        // Without its anchor: an anchor of the same page would only scroll (the browser and Turbo alike). A navigation,
        // not location.reload(): a reload may put back what was typed (the restoring of forms of the browser).
        const url = new URL(event.currentTarget.href);
        url.hash = '';
        // Said by the page loaded, only if something was discarded
        if (this.dirty) {
            try {
                const flag = { path: url.pathname + url.search, time: Date.now() };
                sessionStorage.setItem(DISCARDED + this.formValue, JSON.stringify(flag));
            } catch {
                // No storage (private browsing): nothing is said after the reload, the values say it.
            }
        }
        // A refresh morphed by Turbo 8 (turbo-refresh-method morph) would keep the controllers, their state and the
        // field that has the focus: the browser loads it.
        const morph = document.querySelector('meta[name="turbo-refresh-method"][content="morph"]') !== null;
        if (window.Turbo?.visit && !morph) {
            window.Turbo.visit(url.href, { action: 'replace' });
        } else {
            location.replace(url.href);
        }
    }

    key(event) {
        // Handled already: an editor that saves on its own, another bar of the page
        const modifiers = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
        if (event.defaultPrevented || !modifiers || !isS(event)) {
            return;
        }
        const form = this.form;
        if (!form) {
            return;
        }
        // The page is never saved by the browser here, even with nothing to send.
        event.preventDefault();
        // A key held down sends once; under a modal dialog (to leave, a form of its own), the form behind is not sent.
        if (event.repeat || document.querySelector('dialog:modal') !== null) {
            return;
        }
        // Without Save (saveHidden), there is nothing to save: the shortcut sends nothing.
        if (!this.hasSaveTarget) {
            return;
        }
        if (this.clean) {
            this.say(this.nothingTextValue);
            return;
        }
        // Save refuses a click while it sends the form (controller button): the shortcut too.
        if (this.hasSaveTarget && this.saveTarget.getAttribute('aria-disabled') === 'true') {
            return;
        }
        form.requestSubmit(this.saveTarget);
    }

    sayDiscarded() {
        // A preview of Turbo (its cache, before the page) leaves it to the page.
        if (document.documentElement.hasAttribute('data-turbo-preview')) {
            return;
        }
        let discarded = null;
        try {
            discarded = JSON.parse(sessionStorage.getItem(DISCARDED + this.formValue) ?? 'null');
            sessionStorage.removeItem(DISCARDED + this.formValue);
        } catch {
            return;
        }
        // This page, soon after the discard: else a visit that failed left it, it is dropped without a word.
        if (discarded?.path === location.pathname + location.search && Date.now() - discarded.time < DISCARDED_FOR) {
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

// The S of the shortcut: the letter typed, or, on a keyboard that types no Latin letter there (ы, σ, س), the physical
// key.
// Not the physical key alone: on Dvorak or Bépo, the key of the S of a QWERTY keyboard types another letter.
function isS(event) {
    const key = event.key?.toLowerCase() ?? '';

    return key === 's' || (!/^[a-z]$/.test(key) && event.code === 'KeyS');
}

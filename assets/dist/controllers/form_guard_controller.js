import { Controller } from '@hotwired/stimulus';

/*
 * Form guard (lot 3.2.d), on the <form> (attributes: `ui_form_attr()`): warns before the changes of a form are lost.
 *
 * - **What a change is.** The values of the form (FormData: names, values, the name and size of a file) are compared with
 *   those of the load. A change put back is not a change. Until the user has touched the form (a key, a pointer, a paste,
 *   a drop), what the other controllers write at their connection (a format, a combobox) is taken as the starting point,
 *   so a form never starts "modified". A form sent back by the server with its errors (the value `dirty`) is modified
 *   from the start: what the user typed is not saved.
 * - **What it says.** The attribute `data-form-dirty` on the form and the event `crudit-ui:form-dirty` (bubbles; detail:
 *   {form, dirty}), which the bar of the actions (Form:Actions) shows as a text. Nothing is said before the first state.
 * - **Leaving the page** (closing the tab, reload, Back, a link that is not a visit of Turbo): the native warning of the
 *   browser (`beforeunload`). A page cannot do better there, and it may not.
 * - **Leaving by a link or a visit of Turbo**: the dialog of the bar (`<id of the form>-leave`) asks to stay on the form
 *   (the focus starts there) or to leave. A click on a link of the application, the Cancel link included, a visit of
 *   Turbo (`turbo:before-visit`: a redirect, `Turbo.visit()`). The click is heard once the links' own controllers have
 *   run (bubbling phase, on <html> where Turbo listens too: a link that opens a modal, or that Turbo sends as a form with
 *   `data-turbo-method`, is held before anything is sent). A link with a target,
 *   a download, a modifier key, an anchor of the same page, mailto: or tel:, or that only navigates a Turbo Frame, is not a
 *   leaving. "Leave" clicks the link again, so its own behaviour stays (`data-turbo-method`, `data-turbo="false"`…). A
 *   form of another kind (a search, a logout sent by POST) is not held: the browser warns natively when the page goes.
 *   Without the dialog (no bar, or `guard: false` on it), a click on a link is not intercepted (the native warning of the
 *   browser stands); a visit of Turbo, which never raises it, is confirmed with `confirm()` (value `message`).
 * - **Back with Turbo**: a form left with unsaved changes (confirmed) is stored as modified in the snapshot of Turbo, which
 *   restores what was typed: the draft is still unsaved, so still guarded.
 * - **Sending** is never a leaving: the warning is lifted when the form is sent (not if a listener cancels the sending, nor
 *   if Turbo gets an answer that keeps the page: an invalid form sent back).
 * - **Discarding** the changes ("Discard changes" of the bar, event `crudit-ui:form-discard`, detail {form}) is not a
 *   leaving either: the page is loaded again without the dialog nor the warning of the browser.
 *
 * A page restored from the cache of the browser starts from the values it shows (they become the starting point). A page
 * restored by Turbo does too, unless the snapshot says the form was modified (see above).
 */
export default class extends Controller {
    static values = { dirty: Boolean, message: String };

    connect() {
        this.form = this.element;
        this.touched = false;
        this.sending = false;
        this.confirmed = false;
        this.pending = null;
        this.forced = this.dirtyValue;
        this.last = null;

        this.snapshot = this.serialize();
        this.listen(this.form, 'input', () => this.changed());
        this.listen(this.form, 'change', () => this.changed());
        this.listen(this.form, 'reset', () => setTimeout(() => this.changed(), 0));
        // The user touches the form: from now on a change is the user's.
        ['pointerdown', 'keydown', 'paste', 'drop'].forEach((type) => this.listen(this.form, type, (event) => {
            // Moving through the fields (Tab, a modifier alone) is not touching them.
            if (!(event.type === 'keydown' && ['Tab', 'Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Escape'].includes(event.key))) {
                this.touched = true;
                // The user is back on the form: a leaving that was confirmed but did not happen (a download, an answer
                // 204) no longer counts.
                this.confirmed = false;
            }
        }, true));
        this.listen(document, 'submit', (event) => this.submitted(event));
        this.listen(document, 'turbo:submit-end', (event) => this.submitEnded(event));
        // On <html>, not on document: Turbo listens there too (links with data-turbo-method) and always comes last, so a link
        // that Turbo has handled is cancelled by it only after this controller has seen the click.
        this.listen(document.documentElement, 'click', (event) => this.click(event));
        // Any pointer press on the page puts the guard back after a leaving that was confirmed but did not happen (a download,
        // an answer 204): a link of the menu is held again. The button "Leave" presses before it clicks, so it still works.
        this.listen(document, 'pointerdown', () => { this.confirmed = false; }, true);
        this.listen(document, 'turbo:before-cache', () => this.cache());
        this.listen(document, 'turbo:before-visit', (event) => this.visit(event));
        // "Discard changes" of the bar (Form:Actions, reset): the changes are dropped on purpose, the page is loaded again
        // without asking.
        this.listen(document, 'crudit-ui:form-discard', (event) => {
            if (event.detail?.form === this.form.id) {
                this.confirmed = true;
            }
        });
        this.listen(window, 'beforeunload', (event) => this.unload(event));
        this.listen(window, 'pageshow', (event) => { if (event.persisted) { this.rebase(); } });
        this.listen(window, 'load', () => { if (!this.touched) { this.rebase(); } });
        // Lines added or removed from a collection, a file chosen: no field "changes" for the form.
        this.observer = new MutationObserver(() => this.changed());
        this.observer.observe(this.form, { childList: true, subtree: true });

        this.publish(true);
    }

    disconnect() {
        this.listeners?.forEach(([target, type, handler, capture]) => target.removeEventListener(type, handler, capture));
        this.listeners = [];
        this.observer?.disconnect();
        cancelAnimationFrame(this.frame);
    }

    listen(target, type, handler, capture = false) {
        target.addEventListener(type, handler, capture);
        (this.listeners ||= []).push([target, type, handler, capture]);
    }

    get dialog() {
        return document.getElementById(`${this.form.id}-leave`);
    }

    // The values as a string. A file counts by its name and size, never its content.
    serialize() {
        return [...new FormData(this.form)]
            .map(([name, value]) => `${name}=${value instanceof File ? `${value.name}:${value.size}` : value}`)
            .join('&');
    }

    get dirty() {
        return this.forced || this.serialize() !== this.snapshot;
    }

    // The values shown become the starting point (a restored page, a form no one touched). A form sent back by the server
    // with its errors stays modified: its values are not saved, whatever the page shows once loaded.
    rebase() {
        this.snapshot = this.serialize();
        this.publish();
    }

    changed() {
        if (!this.touched) {
            // Before the user: what a controller writes is the starting point, not a change.
            this.snapshot = this.serialize();
        }
        cancelAnimationFrame(this.frame);
        this.frame = requestAnimationFrame(() => this.publish());
    }

    publish(force = false) {
        const dirty = this.dirty;
        if (!force && dirty === this.last) {
            return;
        }
        this.last = dirty;
        this.form.dataset.formDirty = dirty ? 'true' : 'false';
        // After the controller of the bar has connected (it is after the form in the page, or later).
        queueMicrotask(() => this.form.dispatchEvent(new CustomEvent('crudit-ui:form-dirty', { bubbles: true, detail: { form: this.form.id, dirty } })));
    }

    get holds() {
        return this.dirty && !this.sending && !this.confirmed;
    }

    unload(event) {
        if (this.holds) {
            event.preventDefault();
            event.returnValue = '';
        }
    }

    // The sending of the form: lifted at the end of the event, when no listener has cancelled it (this one is on the document).
    submitted(event) {
        if (event.target === this.form && !event.defaultPrevented) {
            this.sending = true;
        }
    }

    // Turbo got an answer that keeps the page (an invalid form, an error): the form is held again.
    submitEnded(event) {
        if (event.target === this.form && !event.detail?.success) {
            this.sending = false;
        }
    }

    // A link of the application while the form has changes. Heard in the bubbling phase: the controllers of the link have
    // run (a modal opened, a menu closed) and have said so by cancelling the click. Turbo listens on window, later.
    click(event) {
        if (!this.holds || !this.dialog || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }
        const link = event.target.closest?.('a[href]');
        if (!link || link.closest('dialog') || !this.leaves(link)) {
            return;
        }
        event.preventDefault();
        this.ask(link.href, link);
    }

    leaves(link) {
        if (link.target && link.target !== '_self' || link.hasAttribute('download') || !/^https?:$/.test(link.protocol)) {
            return false;
        }
        // A link that only navigates a Turbo Frame (its own attribute or the frame that contains it) leaves nothing.
        const frame = link.getAttribute('data-turbo-frame') ?? link.closest('turbo-frame')?.id;
        if (frame && frame !== '_top') {
            return false;
        }
        const here = new URL(location.href);
        const there = new URL(link.href);

        return there.origin !== here.origin || there.pathname + there.search !== here.pathname + here.search;
    }

    // A visit of Turbo that no click started (a redirect, Turbo.visit()).
    visit(event) {
        if (!this.holds) {
            return;
        }
        event.preventDefault();
        this.ask(event.detail.url, null);
    }

    // Turbo stores the page before leaving it: a form with unsaved changes is said modified in its snapshot, so Back
    // (which restores what was typed) finds a draft that is still unsaved. Not a form that is being sent.
    cache() {
        if (this.dirty && !this.sending) {
            this.form.setAttribute(`data-${this.identifier}-dirty-value`, 'true');
        }
    }

    // `link` is the link that was clicked (clicked again to leave: its own attributes stay), or null (a visit of Turbo).
    ask(url, link) {
        const dialog = this.dialog;
        if (!dialog) {
            // A visit of Turbo never raises beforeunload: the last resort is the confirmation of the browser.
            if (!this.messageValue || window.confirm(this.messageValue)) {
                this.go(url, link);
            }
            return;
        }
        this.pending = { url, link };
        this.answer ||= (event) => {
            const button = event.target.closest?.('[data-crudit-ui-leave]');
            if (button) {
                this.leave(button.dataset.cruditUiLeave === 'leave');
            }
        };
        dialog.addEventListener('click', this.answer);
        // Escape, the close button and the backdrop close the dialog: the user stays.
        dialog.addEventListener('close', () => { this.pending = null; }, { once: true });
        if (!dialog.open) {
            dialog.showModal();
        }
    }

    leave(really) {
        const pending = this.pending;
        this.pending = null;
        this.dialog?.removeEventListener('click', this.answer);
        this.dialog?.close();
        if (really && pending) {
            this.go(pending.url, pending.link);
        }
    }

    // The leaving was confirmed: the warning of the browser and the guard step aside, until the user acts again (a
    // key in the form, a pointer press anywhere): the navigation may take several steps (a link `data-turbo-method` sends a form, then the redirect is
    // a visit that the guard would hold a second time), and a download or an answer 204 keeps the page.
    go(url, link) {
        this.confirmed = true;
        if (link?.isConnected) {
            link.click();
        } else if (window.Turbo?.visit) {
            window.Turbo.visit(url);
        } else {
            location.assign(url);
        }
    }
}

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
 *   Turbo (`turbo:before-visit`: a redirect, `Turbo.visit()`). A link with a target, a download, a modifier key, an anchor
 *   of the same page, mailto: or tel: is not a leaving. A form of another kind (a search, a logout sent by POST) is not
 *   held: the browser warns natively when the page goes.
 * - **Sending** is never a leaving: the warning is lifted when the form is sent (not if a listener cancels the sending, nor
 *   if Turbo gets an answer that keeps the page: an invalid form sent back).
 *
 * A page restored from the cache of the browser or of Turbo starts from the values it shows (they become the starting point).
 */
export default class extends Controller {
    static values = { dirty: Boolean };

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
        ['pointerdown', 'keydown', 'paste', 'drop'].forEach((type) => this.listen(this.form, type, () => { this.touched = true; }, true));
        this.listen(document, 'submit', (event) => this.submitted(event));
        this.listen(document, 'turbo:submit-end', (event) => this.submitEnded(event));
        this.listen(document, 'click', (event) => this.click(event), true);
        this.listen(document, 'turbo:before-visit', (event) => this.visit(event));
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

    // A link of the application while the form has changes.
    click(event) {
        if (!this.holds || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return;
        }
        const link = event.target.closest?.('a[href]');
        if (!link || link.closest('dialog') || !this.leaves(link)) {
            return;
        }
        event.preventDefault();
        this.ask(link.href);
    }

    leaves(link) {
        if (link.target && link.target !== '_self' || link.hasAttribute('download') || !/^https?:$/.test(link.protocol)) {
            return false;
        }
        const here = new URL(location.href);
        const there = new URL(link.href);

        return there.origin !== here.origin || there.pathname + there.search !== here.pathname + here.search;
    }

    // A visit of Turbo that no click started (a redirect, Turbo.visit()), or a link another controller handled.
    visit(event) {
        if (!this.holds) {
            return;
        }
        event.preventDefault();
        this.ask(event.detail.url);
    }

    ask(url) {
        const dialog = this.dialog;
        if (!dialog) {
            // No dialog (a bar without the guard): the native warning of the browser does the work.
            this.confirmed = true;
            this.go(url);
            return;
        }
        this.pending = url;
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
        const url = this.pending;
        this.pending = null;
        this.dialog?.removeEventListener('click', this.answer);
        this.dialog?.close();
        if (really && url) {
            this.confirmed = true;
            this.go(url);
        }
    }

    go(url) {
        if (window.Turbo?.visit) {
            window.Turbo.visit(url);
        } else {
            location.assign(url);
        }
    }
}

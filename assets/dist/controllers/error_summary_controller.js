import { Controller } from '@hotwired/stimulus';

/*
 * Form:ErrorSummary (component Form:ErrorSummary): takes the focus when it is shown, so the title is read first (a
 * `role="alert"` present at the load is not always read), and sends the focus of a link to its field. A field hidden in
 * a tab (translated field) or a closed section is shown first: the event "crudit-ui:reveal" is fired on the field,
 * which the controllers of those components listen to; without a listener the field simply takes the focus.
 *
 * The list follows the form: `resolve(target)` (called by form-validate) removes the entry of a field that is valid
 * again, and says how many are left in a polite live region; the title follows; when none is left the summary goes away.
 */
export default class extends Controller {
    static targets = ['title', 'titleText', 'list', 'status'];
    static values = { focus: { type: Boolean, default: true }, one: String, many: String, none: String, remainingOne: String, remainingMany: String };

    connect() {
        if (!this.focusValue) {
            return;
        }
        // After the page is shown: the focus at connect time can be taken back by the autofocus of a field.
        this.frame = requestAnimationFrame(() => {
            this.element.scrollIntoView({ block: 'start' });
            this.element.focus({ preventScroll: true });
        });
    }

    disconnect() {
        cancelAnimationFrame(this.frame);
    }

    // click on a link: the focus goes to the field, not only the scroll to its anchor
    go(event) {
        const field = document.getElementById(event.currentTarget.getAttribute('href').slice(1));
        if (!field) {
            return;
        }
        event.preventDefault();
        field.dispatchEvent(new CustomEvent('crudit-ui:reveal', { bubbles: true }));
        field.scrollIntoView({ block: 'center' });
        field.focus({ preventScroll: true });
    }

    resolve(target) {
        const item = this.listTarget.querySelector(`li[data-target="${CSS.escape(target)}"]`);
        if (!item) {
            return;
        }
        item.remove();
        const left = this.listTarget.children.length;
        if (left === 0) {
            this.statusTarget.textContent = this.noneValue;
            this.element.hidden = true;
            return;
        }
        this.titleTextTarget.textContent = (left === 1 ? this.oneValue : this.manyValue).replace('%count%', String(left));
        this.statusTarget.textContent = (left === 1 ? this.remainingOneValue : this.remainingManyValue).replace('%count%', String(left));
    }
}

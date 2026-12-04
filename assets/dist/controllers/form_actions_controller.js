import { Controller } from '@hotwired/stimulus';

/*
 * Form:Actions (component Form:Actions): says whether the form has unsaved changes. It listens to the event
 * "crudit-ui:form-dirty" (detail: {form: <id of the form>, dirty: <bool>}) that the controller form-guard fires on its
 * form, and writes the state in the status (a polite live region), with a dot that is not the only sign (the text
 * changes too). Without a form-guard, or without JavaScript, the status stays hidden: nothing is said that is not known.
 * The state is also on the root (data-dirty) for the styles.
 */
export default class extends Controller {
    static targets = ['status', 'text'];
    static values = { form: String, dirtyText: String, cleanText: String };

    connect() {
        this.listener = (event) => this.update(event);
        document.addEventListener('crudit-ui:form-dirty', this.listener);
    }

    disconnect() {
        document.removeEventListener('crudit-ui:form-dirty', this.listener);
    }

    update(event) {
        const detail = event.detail || {};
        if (detail.form !== this.formValue || !this.hasStatusTarget) {
            return;
        }
        this.element.dataset.dirty = detail.dirty ? 'true' : 'false';
        this.textTarget.textContent = detail.dirty ? this.dirtyTextValue : this.cleanTextValue;
        this.statusTarget.hidden = false;
    }
}

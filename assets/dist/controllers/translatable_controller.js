import { Controller } from '@hotwired/stimulus';

/*
 * Translated field (templates/form/_translatable.html.twig), next to the controller tabs on the same element: while
 * typing, the tab of the language says if its input is empty (" · empty", part of the name of the tab). A tab in error
 * keeps " · error" until the form is sent again: it has no target. A required input in a hidden panel would stop the
 * form in the browser, with no message it can show (it cannot focus it): the inputs lose required (aria-required
 * instead), the server refuses an empty value (the controller form-validate refuses it too: aria-required).
 *
 * The event "crudit-ui:reveal", fired on a field by a link of the summary of the errors, shows the tab of its language.
 */
export default class extends Controller {
    static targets = ['empty'];

    connect() {
        this.element.querySelectorAll('[role="tabpanel"] [required]').forEach((input) => {
            input.required = false;
            input.setAttribute('aria-required', 'true');
        });
        this.onReveal = (event) => this.reveal(event);
        this.element.addEventListener('crudit-ui:reveal', this.onReveal);
    }

    disconnect() {
        this.element.removeEventListener('crudit-ui:reveal', this.onReveal);
    }

    reveal(event) {
        const panel = event.target.closest('[role="tabpanel"]');
        if (panel?.hidden) {
            this.element.querySelector(`[role="tab"][aria-controls="${CSS.escape(panel.id)}"]`)?.click();
        }
    }

    update(event) {
        const panel = event.target.closest('[role="tabpanel"]');
        if (!panel || !this.element.contains(panel)) {
            return;
        }

        const state = this.emptyTargets.find(target => target.dataset.language === panel.dataset.language);
        if (state) {
            state.hidden = String(event.target.value ?? '').trim() !== '';
        }
    }
}

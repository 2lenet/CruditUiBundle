import { Controller } from '@hotwired/stimulus';

/*
 * Timeline: its filter (target "filter") shows the entries (target "item") whose data-value is the one chosen, all of
 * them for the empty value, and announces how many are shown (target "status", texts in data-one and data-other, the
 * plural by the lang of the page). The choice is not remembered (autocomplete="off" on the select); a value the
 * browser puts back anyway (Back, the cache of the page) is applied when the controller connects.
 */
export default class extends Controller {
    static targets = ['filter', 'item', 'status'];

    // Intl only knows BCP 47 tags: fr_FR, written by many applications from their locale, is read as fr-FR. A lang it
    // still refuses, or an empty one, gives the rules of the browser instead of an error that would stop the
    // announcement (as char_count).
    pluralRules() {
        const lang = document.documentElement.lang;
        if (lang) {
            try {
                return new Intl.PluralRules(lang.replace(/_/g, '-'));
            } catch {
                // The rules of the browser
            }
        }

        return new Intl.PluralRules();
    }

    connect() {
        this.plural = this.pluralRules();
        if (this.hasFilterTarget && this.filterTarget.value !== '') {
            this.filter();
        }
    }

    filter() {
        const value = this.filterTarget.value;
        let shown = 0;
        this.itemTargets.forEach((item) => {
            const visible = value === '' || item.dataset.value === value;
            item.hidden = !visible;
            shown += visible ? 1 : 0;
        });
        if (this.hasStatusTarget) {
            const one = this.plural.select(shown) === 'one';
            const text = one ? this.statusTarget.dataset.one : this.statusTarget.dataset.other;
            this.statusTarget.textContent = text.replace('%count%', String(shown));
        }
    }
}

import { Controller } from '@hotwired/stimulus';

/*
 * Timeline: its filter (target "filter") shows the entries (target "item") whose data-value is the one chosen, all of
 * them for the empty value, and announces how many are shown (target "status", texts in data-one and data-other, the
 * plural by the lang of the page). The choice is not remembered (autocomplete="off" on the select); a value the
 * browser puts back anyway (Back, the cache of the page) is applied when the controller connects.
 */
export default class extends Controller {
    static targets = ['filter', 'item', 'status'];

    connect() {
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
            const one = new Intl.PluralRules(document.documentElement.lang || undefined).select(shown) === 'one';
            const text = one ? this.statusTarget.dataset.one : this.statusTarget.dataset.other;
            this.statusTarget.textContent = text.replace('%count%', String(shown));
        }
    }
}

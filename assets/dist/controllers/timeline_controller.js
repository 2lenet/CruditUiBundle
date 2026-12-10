import { Controller } from '@hotwired/stimulus';

/*
 * Timeline: its filter (target "filter") shows the entries (target "item") whose data-value is the one chosen, all of
 * them for the empty value, and announces how many are shown (target "status", texts in data-one and data-other).
 * The choice is not remembered.
 */
export default class extends Controller {
    static targets = ['filter', 'item', 'status'];

    filter() {
        const value = this.filterTarget.value;
        let shown = 0;
        this.itemTargets.forEach((item) => {
            const visible = value === '' || item.dataset.value === value;
            item.hidden = !visible;
            shown += visible ? 1 : 0;
        });
        if (this.hasStatusTarget) {
            const text = shown === 1 ? this.statusTarget.dataset.one : this.statusTarget.dataset.other;
            this.statusTarget.textContent = text.replace('%count%', String(shown));
        }
    }
}

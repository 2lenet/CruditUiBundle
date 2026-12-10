import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('../dist/ui.css', import.meta.url), 'utf8');

test('the value before is struck through, the value after in bold: not the colour alone', () => {
    assert.match(css, /\.crudit-ui-diff del\{[^}]*text-decoration-thickness:1px/);
    assert.doesNotMatch(css, /\.crudit-ui-diff del\{[^}]*text-decoration:none/);
    assert.match(css, /\.crudit-ui-diff ins\{[^}]*font-weight:var\(--font-weight-semibold\)/);
});

test('the diff never scrolls on a phone: fixed layout, long words broken', () => {
    assert.match(css, /\.crudit-ui-diff\{[^}]*table-layout:fixed/);
    assert.match(css, /\.crudit-ui-diff th,\.crudit-ui-diff td\{[^}]*overflow-wrap:anywhere/);
});

test('the chevron of an entry turns by 180° when open, in both directions of reading, and is not printed', () => {
    assert.ok(css.includes('.crudit-ui-timeline__toggle[aria-expanded=true] .crudit-ui-timeline__chevron{transform:rotate(180deg)}'));
    assert.doesNotMatch(css, /crudit-ui-timeline[^{]*\{[^}]*--dir/);
    assert.match(css, /@media print\{[^@]*\.crudit-ui-timeline__toggle \.crudit-ui-timeline__chevron\{display:none\}/);
});

test('the timeline uses logical properties only (right to left)', () => {
    const rules = css.match(/\.crudit-ui-(timeline|diff)[^{]*\{[^}]*\}/g) ?? [];
    assert.ok(rules.length > 5);
    for (const rule of rules) {
        assert.doesNotMatch(rule, /[{;](margin|padding|border)-(left|right)|[{;](left|right):|text-align:(left|right)/, rule);
    }
});

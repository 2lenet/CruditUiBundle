// Smoke test of the components under Turbo Drive (test application tests/apps/turbo): node smoke-turbo.mjs <url> [chromium|webkit|iphone|pixel]
// Real Turbo visits, not simulated events: the cache and Back, the controllers disconnected and connected again
// without leaving listeners behind, forms answered by a redirect (303), by their errors (422) or by a Turbo Stream, a
// Turbo Frame, a page refreshed by a morph, the language and the theme across visits, accessibility of the pages.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {launch} from './browser.mjs';

const url = process.argv[2];
const project = process.argv[3] ?? process.env.PROJECT ?? 'chromium';
assert.ok(url, 'Usage: node smoke-turbo.mjs <url> [chromium|webkit|iphone|pixel]');

const browser = await launch(project);
const errors = [];
const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

try {
    const page = await browser.newPage();
    await page.setViewport({width: 1280, height: 800});
    page.on('pageerror', (error) => errors.push(`page error: ${error.message} (${page.url()})${error.stack ? `\n${String(error.stack).split('\n').slice(0, 4).join('\n')}` : ''}`));
    // 422: a form sent back with its errors, on purpose.
    page.on('console', (message) => message.type() === 'error' && !message.location().url?.endsWith('/favicon.ico') && !message.text().includes('status of 422') && errors.push(`console: ${message.text()}`));
    page.on('response', (response) => response.status() >= 400 && response.status() !== 422 && !response.url().endsWith('/favicon.ico') && errors.push(`${response.status()}: ${response.url()}`));
    const posts = [];
    page.on('request', (request) => request.method() === 'POST' && posts.push(new URL(request.url()).pathname));

    // Waits for a Turbo event on the document after an action: turbo:load (a visit, Back), turbo:render (a form sent
    // back with its errors), turbo:frame-load (a frame). Then a frame, for Stimulus to connect the controllers.
    const after = async (event, action) => {
        await page.evaluate((name) => {
            window.turboEvent = new Promise((resolve) => document.addEventListener(name, () => resolve(), {once: true}));
        }, event);
        await action();
        await page.waitForFunction(() => window.turboEvent.then(() => true), {timeout: 10000});
        await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    };
    const visit = (selector) => after('turbo:load', () => page.click(selector));
    const back = () => after('turbo:load', () => page.evaluate(() => history.back()));
    const path = () => page.evaluate(() => location.pathname + location.search);

    await page.addInitScript(() => {
        const registry = new Map();
        const ids = new WeakMap();
        let last = 0;
        const id = (listener) => ids.get(listener) ?? (ids.set(listener, ++last), last);
        const key = (type, listener, options) => `${type}|${typeof options === 'object' ? options?.capture === true : options === true}|${id(listener)}`;
        window.__listeners = registry;
        for (const [target, name] of [[Document.prototype, 'document'], [Window.prototype, 'window']]) {
            const {addEventListener, removeEventListener} = target;
            target.addEventListener = function (type, listener, options) {
                if (listener && (this === document || this === window)) {
                    registry.set(this, (registry.get(this) ?? new Map()).set(key(type, listener, options), true));
                    // A listener "once" is removed when it has run.
                    options?.once && addEventListener.call(this, type, () => registry.get(this)?.delete(key(type, listener, options)), {once: true});
                }

                return addEventListener.call(this, type, listener, options);
            };
            target.removeEventListener = function (type, listener, options) {
                listener && registry.get(this)?.delete(key(type, listener, options));

                return removeEventListener.call(this, type, listener, options);
            };
        }
    });

    // A page loaded once: the visits that follow keep this window (no full load).
    await page.goto(new URL('turbo', url).href, {waitUntil: 'networkidle0'});
    assert.equal(await page.evaluate(() => typeof window.Turbo?.visit), 'function', 'Turbo is not loaded');
    await page.evaluate(() => {
        window.marker = true;
    });
    const sameWindow = async (message) => assert.equal(await page.evaluate(() => window.marker), true, `${message}: the page was fully loaded, not visited by Turbo`);

    // State of the components of a page.
    const dropdown = (id) => page.evaluate((menuId) => ({
        expanded: document.querySelector(`#${menuId} > button`).getAttribute('aria-expanded'),
        hidden: document.getElementById(`${menuId}-panel`).hidden,
    }), id);
    const dialog = (id) => page.evaluate((dialogId) => {
        const element = document.getElementById(dialogId);

        return {open: element.open, modal: element.matches(':modal'), focusIn: element.contains(document.activeElement)};
    }, id);
    const locked = () => page.evaluate(() => getComputedStyle(document.documentElement).overflow === 'hidden');
    const toasts = () => page.$$eval('#crudit-ui-toasts .crudit-ui-toast', (elements) => elements.map((toast) => toast.querySelector('.crudit-ui-toast__message').textContent.trim()));
    const announced = (text) => page.waitForFunction((expected) => document.querySelector('#crudit-ui-toasts [aria-live="polite"]').textContent.includes(expected), {timeout: 3000}, text)
        .then(() => true, () => false);

    // Listeners on the document and the window, by type: counted by the wrappers of add / removeEventListener below
    // (installed before the page loads), as the DevTools protocol only exists in Chromium.
    const listeners = async () => page.evaluate(() => {
        const counts = {};
        for (const [name, target] of [['document', document], ['window', window]]) {
            for (const key of window.__listeners.get(target)?.keys() ?? []) {
                const type = key.split('|')[0];
                counts[`${name} ${type}`] = (counts[`${name} ${type}`] ?? 0) + 1;
            }
        }

        return counts;
    });

    // Visits back and forth: the controllers of each page connect, those of the page left disconnect and remove
    // their listeners. Counted on the home page after a first round trip (Turbo adds its own listener of the clicks
    // on the first one), and after five more.
    await visit('#turbo-link-second');
    await visit('#turbo-link-home');
    const before = await listeners();
    for (let i = 0; i < 5; i++) {
        await visit('#turbo-link-second');
        assert.equal(await path(), '/turbo/second');
        await visit('#turbo-link-home');
    }
    await sameWindow('visits');
    assert.deepEqual(await listeners(), before, 'listeners left on the document or the window after Turbo visits');

    // One controller per element: a toast of the JavaScript is shown once, a dropdown opens with one click, a dialog
    // dispatches "open" once.
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('crudit-ui:toast', {detail: {message: 'Only once.'}})));
    assert.deepEqual(await toasts(), ['Information: Only once.'], 'a toast of the JavaScript is shown several times after Turbo visits');
    await page.click('#turbo-menu > button');
    assert.deepEqual(await dropdown('turbo-menu'), {expanded: 'true', hidden: false}, 'the dropdown does not open after Turbo visits');
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
        window.opened = 0;
        document.getElementById('turbo-dialog').addEventListener('2lenet--crudit-ui-bundle--dialog:open', () => window.opened++);
    });
    await page.click('#turbo-dialog-open');
    assert.deepEqual([await dialog('turbo-dialog'), await page.evaluate(() => window.opened)], [{open: true, modal: true, focusIn: true}, 1], 'the dialog does not open once after Turbo visits');
    await page.keyboard.press('Escape');
    await page.click('#crudit-ui-toasts .crudit-ui-toast__close');

    // Left with a dropdown open and a toast: the snapshot of Turbo has neither. Back shows the page as it was before,
    // and its components work.
    await page.click('#turbo-menu > button');
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('crudit-ui:toast', {detail: {message: 'Saved.', tone: 'danger'}})));
    assert.equal((await toasts()).length, 1);
    await after('turbo:load', () => page.evaluate(() => window.Turbo.visit('/turbo/second')));
    await back();
    assert.equal(await path(), '/turbo');
    assert.deepEqual(await dropdown('turbo-menu'), {expanded: 'false', hidden: true}, 'a dropdown open when the page was left is restored open by Back');
    assert.deepEqual(await toasts(), [], 'the toasts of the page left are shown again by Back');
    await page.click('#turbo-menu > button');
    assert.deepEqual(await dropdown('turbo-menu'), {expanded: 'true', hidden: false}, 'the dropdown does not open after Back');
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('crudit-ui:toast', {detail: {message: 'After Back.'}})));
    assert.deepEqual(await toasts(), ['Information: After Back.'], 'a toast is not shown after Back');
    await page.click('#crudit-ui-toasts .crudit-ui-toast__close');

    // A link of an open dialog: the next page is not locked (no scroll, inert), and Back does not show the dialog open.
    await page.click('#turbo-dialog-open');
    assert.equal(await locked(), true, 'the page scrolls under the dialog');
    await visit('#turbo-dialog-link');
    assert.equal(await path(), '/turbo/second');
    assert.deepEqual([await locked(), await page.evaluate(() => document.querySelector(':modal'))], [false, null], 'the page reached from a dialog is still locked');
    await page.click('#turbo-second-menu > button');
    assert.equal((await dropdown('turbo-second-menu')).expanded, 'true', 'the page reached from a dialog is inert');
    await page.keyboard.press('Escape');
    await back();
    assert.deepEqual([await dialog('turbo-dialog'), await locked()], [{open: false, modal: false, focusIn: false}, false], 'Back shows the dialog open, or the page locked');
    await page.click('#turbo-dialog-open');
    assert.deepEqual(await dialog('turbo-dialog'), {open: true, modal: true, focusIn: true}, 'the dialog does not open after Back');
    await page.keyboard.press('Escape');
    assert.deepEqual([(await dialog('turbo-dialog')).open, await page.evaluate(() => document.activeElement.id)], [false, 'turbo-dialog-open'], 'Escape does not close the dialog after Back, or the focus is lost');
    await sameWindow('Back');

    // The theme: <html> stays across the visits, the switch of each page shows the choice, even a page restored by
    // Back from a snapshot taken with another choice.
    const theme = () => page.evaluate(() => ({
        html: document.documentElement.dataset.theme ?? 'system',
        pressed: document.querySelector('.turbo-header__theme [aria-pressed="true"]')?.value,
    }));
    await page.click('.turbo-header__theme button[value="dark"]');
    await visit('#turbo-link-second');
    assert.deepEqual(await theme(), {html: 'dark', pressed: 'dark'}, 'the theme is lost by a Turbo visit');
    await page.click('.turbo-header__theme button[value="light"]');
    await back();
    assert.deepEqual(await theme(), {html: 'light', pressed: 'light'}, 'the theme switch restored by Back does not show the choice');
    await page.click('.turbo-header__theme button[value="system"]');

    // Tabs that follow the address: the state of Turbo in the history is kept, so Back after a visit restores the
    // page, on its tab, without a full load.
    await page.click('#turbo-tabs-tab-parts');
    assert.equal(await path(), '/turbo?tab=parts');
    assert.ok(await page.evaluate(() => history.state?.turbo), 'the tabs remove the state of Turbo from the history');
    await visit('#turbo-link-second');
    await back();
    assert.deepEqual([await path(), await page.$eval('#turbo-tabs [aria-selected="true"]', (tab) => tab.id)], ['/turbo?tab=parts', 'turbo-tabs-tab-parts'], 'Back does not come back on the tab');
    await sameWindow('tabs');
    await page.focus('#turbo-tabs-tab-parts');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.$eval('#turbo-tabs [aria-selected="true"]', (tab) => tab.id), 'turbo-tabs-tab-history', 'the tabs do not work after Back');

    // A form answered by a redirect (303): the next page shows the flash message as a toast, and announces it. Back:
    // the button of the form is not left in loading in the snapshot.
    await visit('#turbo-save');
    assert.equal(await path(), '/turbo/second');
    assert.deepEqual(await toasts(), ['Success: The visit V-0412 is saved.'], 'the flash message is not shown after a redirect of Turbo');
    assert.ok(await announced('The visit V-0412 is saved.'), 'the flash message is not announced after a redirect of Turbo');
    await back();
    assert.deepEqual(await page.$eval('#turbo-save', (button) => [button.getAttribute('aria-busy'), button.getAttribute('aria-disabled')]), [null, null], 'the button of a form sent by Turbo stays in loading in the snapshot');
    await sameWindow('redirect');

    // Turbo Stream: the toast appended to the region is shown and announced; the fragment replaced works; the page
    // stays.
    await page.click('#turbo-stream');
    await page.waitForFunction(() => document.getElementById('turbo-streams').textContent === '1', {timeout: 5000});
    assert.deepEqual(await toasts(), ['Success: Stream 1 received.'], 'the toast of a Turbo Stream is not shown');
    assert.ok(await announced('Stream 1 received.'), 'the toast of a Turbo Stream is not announced');
    assert.equal(await page.$eval('#turbo-stream', (button) => button.getAttribute('aria-busy')), null, 'the button stays in loading after a Turbo Stream');
    await page.click('#turbo-fragment-menu > button');
    assert.deepEqual(await dropdown('turbo-fragment-menu'), {expanded: 'true', hidden: false}, 'the dropdown of a fragment replaced by a Turbo Stream does not open');
    await page.keyboard.press('Escape');
    assert.equal(await path(), '/turbo?tab=history', 'a Turbo Stream changes the page');

    // A slow answer: the button is in loading while Turbo sends the form, a second click sends nothing, the button goes
    // back to normal with the answer.
    posts.length = 0;
    await page.click('#turbo-slow');
    await page.click('#turbo-slow');
    assert.equal(await page.$eval('#turbo-slow', (button) => button.getAttribute('aria-busy')), 'true', 'the button is not in loading while Turbo sends the form');
    await page.waitForFunction(() => document.getElementById('turbo-streams').textContent === '2', {timeout: 5000});
    await sleep(50);
    assert.deepEqual([posts, await page.$eval('#turbo-slow', (button) => button.getAttribute('aria-busy'))], [['/turbo/stream'], null], 'a second click sends the form again, or the button stays in loading');
    await page.$$eval('#crudit-ui-toasts .crudit-ui-toast__close', (buttons) => buttons.forEach((button) => button.click()));

    // A form in a dialog sent back with its errors (422): the page rendered again by Turbo opens the dialog (value
    // "open"), with the error, the focus in it. Sent again right: redirect, the toast, the page free.
    await page.click('#turbo-visit-open');
    await after('turbo:render', () => page.click('#turbo-visit-submit'));
    assert.deepEqual(await dialog('turbo-visit-dialog'), {open: true, modal: true, focusIn: true}, 'the dialog of a form sent back with its errors (422) is not open');
    assert.ok(await page.$('#turbo-visit-error'), 'the error of the form is not shown');
    await page.type('#turbo-visit-reason', 'Customer away');
    await visit('#turbo-visit-submit');
    assert.deepEqual([await path(), await toasts(), await locked(), (await dialog('turbo-visit-dialog')).open], ['/turbo', ['Success: The visit V-0412 is postponed.'], false, false], 'the form sent again does not lead to the home page, free');
    await page.click('#crudit-ui-toasts .crudit-ui-toast__close');

    // A page refreshed by a morph. A form in a dialog sent back with its errors (422): the dialog stays (the same
    // element), open and modal, without closing in between, the focus where it was, with the error. Sent again right:
    // the redirect to the same page morphs it, the dialog is closed and the page free (the morph removes the attribute
    // "open": without the controller, the dialog would be hidden but still modal), the flash message shown and
    // announced.
    await visit('#turbo-link-morph');
    await page.evaluate(() => {
        window.morphDialog = document.getElementById('turbo-morph-dialog');
        window.morphCloses = 0;
        window.morphDialog.addEventListener('close', () => window.morphCloses++);
    });
    await page.click('#turbo-morph-open');
    await page.focus('#turbo-morph-reason');
    await after('turbo:render', () => page.keyboard.press('Enter'));
    await sleep(50);
    assert.equal(await page.evaluate(() => window.morphDialog === document.getElementById('turbo-morph-dialog')), true, 'the page is not morphed (turbo-refresh-method)');
    assert.deepEqual(await dialog('turbo-morph-dialog'), {open: true, modal: true, focusIn: true}, 'the dialog of a form sent back with its errors is not modal after a morph');
    assert.deepEqual(await page.evaluate(() => [window.morphCloses, document.activeElement.id]), [0, 'turbo-morph-reason'], 'the dialog of a form sent back with its errors closes during the morph, or the focus moves');
    assert.ok(await page.$('#turbo-morph-error'), 'the error of the form is not shown after a morph');
    await page.type('#turbo-morph-reason', 'Customer away');
    await after('turbo:morph', () => page.click('#turbo-morph-submit'));
    await page.waitForFunction(() => document.getElementById('turbo-refreshes').textContent === '1', {timeout: 5000});
    assert.equal(await page.evaluate(() => window.morphDialog === document.getElementById('turbo-morph-dialog')), true, 'the redirect to the same page does not morph it');
    assert.deepEqual([await dialog('turbo-morph-dialog'), await locked(), await page.evaluate(() => document.querySelector(':modal'))], [{open: false, modal: false, focusIn: false}, false, null], 'the dialog stays open, or the page locked, after a morph');
    assert.deepEqual(await toasts(), ['Success: The visit V-0412 is postponed.'], 'the flash message is not shown after a morph');
    assert.ok(await announced('The visit V-0412 is postponed.'), 'the flash message is not announced after a morph');
    await page.click('#crudit-ui-toasts .crudit-ui-toast__close');

    // A dropdown open during a refresh by a morph: its state stays consistent, and it works.
    await page.click('#turbo-morph-menu > button');
    await after('turbo:morph', () => page.evaluate(() => window.Turbo.visit(location.href, {action: 'replace'})));
    const morphed = await dropdown('turbo-morph-menu');
    assert.equal(morphed.expanded === 'true', !morphed.hidden, 'the state of the dropdown is not consistent after a morph');
    await page.click('#turbo-morph-menu > button');
    assert.deepEqual(await dropdown('turbo-morph-menu'), morphed.hidden ? {expanded: 'true', hidden: false} : {expanded: 'false', hidden: true}, 'the dropdown does not work after a morph');
    await page.evaluate(() => document.activeElement.blur());
    await page.mouse.click(5, 790);
    await sameWindow('morph');

    // A Turbo Frame: loaded lazily, then navigated by its link. Its components work each time; the page stays.
    await visit('#turbo-link-frame');
    await page.waitForSelector('#turbo-frame-title');
    const frame = async (step) => {
        assert.equal(await page.$eval('#turbo-frame-title', (title) => title.textContent), `Step ${step}`);
        await page.click('#turbo-frame-menu > button');
        assert.deepEqual(await dropdown('turbo-frame-menu'), {expanded: 'true', hidden: false}, `the dropdown of the frame does not open (step ${step})`);
        await page.keyboard.press('Escape');
        await page.click('#turbo-frame-dialog-open');
        assert.deepEqual(await dialog('turbo-frame-dialog'), {open: true, modal: true, focusIn: true}, `the dialog of the frame does not open (step ${step})`);
        await page.keyboard.press('Escape');
        assert.equal((await dialog('turbo-frame-dialog')).open, false);
        await page.focus('#turbo-frame-tabs-tab-general');
        await page.keyboard.press('ArrowRight');
        assert.equal(await page.$eval('#turbo-frame-tabs [aria-selected="true"]', (tab) => tab.id), 'turbo-frame-tabs-tab-parts', `the tabs of the frame do not work (step ${step})`);
    };
    await frame(1);
    await after('turbo:frame-load', () => page.click('#turbo-frame-next'));
    // The event of the first load of the frame can come after the one of the click on a slow machine: the new content is waited for.
    await page.waitForFunction(() => document.querySelector('#turbo-frame-title')?.textContent === 'Step 2', {timeout: 5000});
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
    await frame(2);
    assert.equal(await path(), '/turbo/frame', 'the link of the frame changes the page');
    await sameWindow('frame');

    // A form with the bar, the summary and the guard (lot 3.2.d), by Turbo visits.
    await visit('#turbo-link-form');
    const bar = '.crudit-ui-form-actions';
    const submit = `${bar} button[type="submit"]`;
    assert.equal(await page.$eval(bar, (element) => element.dataset.dirty), 'false', 'a form that was not changed is said to be');
    // The browser refuses the empty form (HTML attributes): nothing is sent, the summary has the focus
    const formPosts = [];
    const count = (request) => request.method() === 'POST' && formPosts.push(request.url());
    page.on('request', count);
    await page.click(submit);
    await page.waitForSelector('.crudit-ui-error-summary:not([hidden])', {timeout: 3000});
    assert.deepEqual(formPosts, [], 'the form that the browser refuses is sent');
    // The focus comes with the next frame
    await page.waitForFunction(() => document.activeElement.classList.contains('crudit-ui-error-summary'), {timeout: 3000}).catch(() => {});
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('crudit-ui-error-summary')), true, 'the summary of the client has not the focus');
    // The rule of the server (422): the page rendered by Turbo, its summary with the focus, the form still "changed"
    await page.type('#turbo-form-name', 'bad');
    await after('turbo:render', () => page.click(submit));
    page.off('request', count);
    assert.deepEqual(formPosts, ['/turbo/form'].map((route) => new URL(route, page.url()).href), 'the form is not sent once to the server');
    assert.equal(await path(), '/turbo/form');
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('crudit-ui-error-summary')), true, 'the summary of a 422 has not the focus');
    assert.equal(await page.$eval(bar, (element) => element.dataset.dirty), 'true', 'a form sent back by a 422 has no changes to save');
    assert.equal(await page.$eval('#turbo-form-name', (input) => input.value), 'bad', 'what was typed is lost');
    await page.click('.crudit-ui-error-summary a');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'turbo-form-name', 'the link of the summary does not focus the field');
    await sameWindow('form with errors');
    // Corrected: a redirect (303) with its toast, and the page left without the dialog (a saved form is not "changed")
    await page.type('#turbo-form-name', ' no more', {delay: 0});
    await page.$eval('#turbo-form-name', (input) => { input.value = 'Fine'; input.dispatchEvent(new Event('input', {bubbles: true})); });
    await visit(submit);
    assert.equal(await path(), '/turbo/second', 'the form sent does not lead to the second page');
    assert.ok(await announced('The form is saved.'), 'the flash message of the form is not announced');
    // Unsaved changes: the link of the bar is held, Stay keeps the form, Leave replays the visit; Back finds a form not changed
    await visit('#turbo-link-form');
    await page.type('#turbo-form-name', 'Draft');
    await page.click(`${bar} a.crudit-ui-form-actions__cancel`);
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    assert.equal(await path(), '/turbo/form', 'the visit is not held by the guard');
    await page.click('[data-crudit-ui-leave="stay"]');
    assert.equal(await page.$eval('#turbo-form-name', (input) => input.value), 'Draft', 'staying loses the changes');
    await page.click(`${bar} a.crudit-ui-form-actions__cancel`);
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await after('turbo:load', () => page.click('[data-crudit-ui-leave="leave"]'));
    assert.equal(await path(), '/turbo', 'Leave does not replay the visit that was held');
    await back();
    assert.equal(await path(), '/turbo/form');
    // A page restored by Turbo shows what was typed before leaving (Turbo keeps the values in its snapshot). That draft was
    // never saved: the snapshot says the form was modified, so the bar says it and the guard still holds a visit.
    assert.equal(await page.$eval('#turbo-form-name', (input) => input.value), 'Draft', 'Turbo no longer restores what was typed: the assumption of the guard has changed');
    assert.equal(await page.$eval('#turbo-form', (form) => form.dataset.formDirty), 'true', 'a draft restored by Back is not guarded');
    assert.equal(await page.$eval(bar, (element) => element.dataset.dirty), 'true', 'the bar does not say the draft restored by Back is unsaved');
    await page.click('#turbo-link-second');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await page.click('[data-crudit-ui-leave="stay"]');
    assert.equal(await path(), '/turbo/form', 'the visit is not held for the draft restored by Back');
    // A link of the menu (not of the bar) is held too, then the form is left
    await page.type('#turbo-form-name', 'Again');
    await page.click('#turbo-link-second');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await after('turbo:load', () => page.click('[data-crudit-ui-leave="leave"]'));
    assert.equal(await path(), '/turbo/second', 'a link of the menu is not held, or not replayed');
    await sameWindow('form guard');

    // "Leave" clicks the link again: a link that Turbo must not handle (data-turbo="false") is a full page load, not a visit.
    await visit('#turbo-link-form');
    await page.evaluate(() => {
        window.sameWindowMarker = true;
        document.querySelector('main').insertAdjacentHTML('beforeend', '<a id="turbo-plain" href="/turbo/second" data-turbo="false">Plain</a>');
    });
    await page.type('#turbo-form-name', 'Plain');
    await page.click('#turbo-plain');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await Promise.all([page.waitForNavigation({waitUntil: 'load'}), page.click('[data-crudit-ui-leave="leave"]')]);
    assert.equal(await path(), '/turbo/second', 'leaving by a link with data-turbo="false" does not follow it');
    assert.equal(await page.evaluate(() => window.sameWindowMarker === true), false, 'leaving by a link with data-turbo="false" is a Turbo visit, not a page load');
    // The window is a new one: the marker of the visits that follow
    await page.evaluate(() => { window.marker = true; });
    // A link `data-turbo-method` is held before Turbo sends anything (the guard listens on <html>, where Turbo does). Stay:
    // nothing was sent. Leave: the link is clicked again, Turbo sends its form once, and the redirect that follows is not
    // held a second time.
    await visit('#turbo-link-form');
    await page.evaluate(() => {
        document.querySelector('main').insertAdjacentHTML('beforeend', '<a id="turbo-post" href="/turbo/form?method=1" data-turbo-method="post">Send</a>');
    });
    await page.type('#turbo-form-name', 'Method');
    const sentBefore = posts.length;
    await page.click('#turbo-post');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await sleep(300);
    assert.equal(posts.length, sentBefore, 'a link data-turbo-method sends its request before the guard has asked');
    await page.click('[data-crudit-ui-leave="stay"]');
    await sleep(300);
    assert.equal(posts.length, sentBefore, 'staying sends the request of a link data-turbo-method');
    await page.click('#turbo-post');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await after('turbo:load', () => page.click('[data-crudit-ui-leave="leave"]'));
    assert.equal(posts.length, sentBefore + 1, 'leaving does not send the request of the link data-turbo-method once');
    assert.equal(await path(), '/turbo/second', 'the redirect of a link data-turbo-method does not lead to the second page');
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('dialog[id$="-leave"]')].some((dialog) => dialog.open)), false, 'the dialog opens a second time on the redirect');
    // "Leave" for a link that does not leave the page (an answer 204, as a download): the guard is back at the next press,
    // so a link of the menu is held
    await visit('#turbo-link-form');
    await page.evaluate(() => {
        document.querySelector('main').insertAdjacentHTML('beforeend', '<a id="turbo-empty" href="/turbo/empty" data-turbo="false">Empty</a>');
    });
    await page.type('#turbo-form-name', 'Stays');
    await page.click('#turbo-empty');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await page.click('[data-crudit-ui-leave="leave"]');
    await sleep(500);
    assert.equal(await path(), '/turbo/form', 'an answer 204 leaves the page');
    assert.equal(await page.$eval('#turbo-form-name', (input) => input.value), 'Stays', 'an answer 204 loses what was typed');
    await page.click('#turbo-link-second');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    assert.equal(await path(), '/turbo/form', 'a link of the menu leaves the form with no question after a leaving that did not happen');
    await after('turbo:load', () => page.click('[data-crudit-ui-leave="leave"]'));
    assert.equal(await path(), '/turbo/second', 'leaving by the link of the menu does not follow it');
    // A link that another controller handled (it cancels the click) is not held
    await visit('#turbo-link-form');
    await page.evaluate(() => {
        document.querySelector('main').insertAdjacentHTML('beforeend', '<a id="turbo-handled" href="/turbo/second">Handled</a>');
        document.getElementById('turbo-handled').addEventListener('click', (event) => event.preventDefault());
    });
    await page.type('#turbo-form-name', 'Handled');
    await page.click('#turbo-handled');
    await sleep(100);
    assert.equal(await page.evaluate(() => document.querySelector('dialog[id$="-leave"]').open), false, 'a link that another controller handled is held by the guard');
    // Moving through the fields (Tab) is not touching them: a value that another controller writes is not a change
    await page.click('#turbo-link-second');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await after('turbo:load', () => page.click('[data-crudit-ui-leave="leave"]'));
    await visit('#turbo-link-form');
    await page.waitForFunction(() => document.getElementById('turbo-form').dataset.formDirty === 'false');
    await page.keyboard.press('Tab');
    await page.$eval('#turbo-form-name', (input) => { input.value = 'Written'; input.dispatchEvent(new Event('input', {bubbles: true})); });
    await sleep(100);
    assert.equal(await page.$eval('#turbo-form', (form) => form.dataset.formDirty), 'false', 'Tab counts as the user touching the form');
    // Without the dialog (a bar without the guard): a click on a link is the browser's (its warning stands); a visit of
    // Turbo, which never raises it, is confirmed
    await page.evaluate(() => document.getElementById('turbo-form-leave').remove());
    await page.type('#turbo-form-name', 'More');
    const confirms = [];
    page.on('dialog', (dialog) => { confirms.push(dialog.type()); dialog.type() === 'confirm' ? dialog.dismiss() : dialog.accept(); });
    await page.evaluate(() => window.Turbo.visit('/turbo/second'));
    await sleep(200);
    assert.deepEqual(confirms, ['confirm'], 'a visit of Turbo from a guarded form without dialog is not confirmed');
    assert.equal(await path(), '/turbo/form', 'the visit stays held when the confirmation is refused');
    page.removeAllListeners('dialog');
    page.on('dialog', (dialog) => dialog.accept());
    await after('turbo:load', () => page.evaluate(() => window.Turbo.visit('/turbo/second')));
    assert.equal(await path(), '/turbo/second', 'the visit does not go once the confirmation is accepted');
    page.removeAllListeners('dialog');
    await sameWindow('form guard without dialog');

    // A form on a page refreshed by a morph: the form stays, what was typed stays. The server refuses it (422): the
    // summary appears with the focus, the form is "changed", the guard holds the visit; corrected, the redirect leaves.
    await visit('#turbo-link-form-morph');
    await page.evaluate(() => { window.morphForm = document.getElementById('turbo-form'); });
    await page.type('#turbo-form-name', 'bad');
    await after('turbo:render', () => page.click(submit));
    assert.equal(await page.evaluate(() => window.morphForm === document.getElementById('turbo-form')), true, 'the form is not morphed (turbo-refresh-method)');
    assert.equal(await page.$eval('#turbo-form-name', (input) => input.value), 'bad', 'what was typed is lost by the morph');
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('crudit-ui-error-summary')), true, 'the summary of a 422 has not the focus after a morph');
    assert.equal(await page.$$eval('.crudit-ui-error-summary a', (links) => links.length), 1, 'the summary shows the error once after a morph');
    assert.equal(await page.$eval(bar, (element) => element.dataset.dirty), 'true', 'a form morphed with its errors has no changes to save');
    await page.click('.crudit-ui-error-summary a');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'turbo-form-name', 'the link of the summary does not focus the field after a morph');
    await page.click('#turbo-link-second');
    await page.waitForFunction(() => document.querySelector('dialog[id$="-leave"]')?.open, {timeout: 3000});
    await page.click('[data-crudit-ui-leave="stay"]');
    assert.equal(await path(), '/turbo/form-morph', 'the visit is not held by the guard after a morph');
    await page.$eval('#turbo-form-name', (input) => { input.value = 'Fine'; input.dispatchEvent(new Event('input', {bubbles: true})); });
    await visit(submit);
    assert.equal(await path(), '/turbo/second', 'the form morphed and corrected does not lead to the second page');
    await sameWindow('form morph');

    // The language by a Turbo visit: lang and dir of <html> follow, and the components read the direction.
    await visit('#turbo-link-home');
    await visit('#turbo-locale-ar');
    assert.deepEqual(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]), ['ar', 'rtl'], 'lang and dir do not follow a Turbo visit');
    await page.focus('#turbo-tabs-tab-general');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.$eval('#turbo-tabs [aria-selected="true"]', (tab) => tab.id), 'turbo-tabs-tab-history', 'tabs right to left after a Turbo visit: → must go to the previous tab');
    await visit('#turbo-locale-fr');
    assert.deepEqual(await page.evaluate(() => [document.documentElement.lang, document.documentElement.dir]), ['fr', 'ltr'], 'lang and dir do not follow a Turbo visit back to French');
    await sameWindow('language');

    // Accessibility of the pages reached by Turbo (WCAG 2.1 A and AA, axe-core), and of a dialog sent back with its
    // errors.
    await page.addScriptTag({content: axeSource});
    const audit = async (name) => {
        // The contrasts are measured once the opening of a dialog is over.
        await page.evaluate(() => Promise.allSettled(document.getAnimations().map((animation) => animation.finished)));
        const violations = await page.evaluate(async () => (await window.axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})).violations
            .map((violation) => `${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(', ')}): ${violation.help}`));
        assert.deepEqual(violations, [], `accessibility of ${name}`);
    };
    await audit('the home page');
    await visit('#turbo-link-second');
    await audit('the second page');
    await visit('#turbo-link-frame');
    await page.waitForSelector('#turbo-frame-title');
    await audit('the frame page');
    await visit('#turbo-link-morph');
    await page.click('#turbo-morph-open');
    await after('turbo:render', () => page.click('#turbo-morph-submit'));
    await audit('the dialog sent back with its errors');
    await page.keyboard.press('Escape');
    await after('turbo:load', () => page.evaluate(() => window.Turbo.visit('/turbo/form')));
    await page.type('#turbo-form-name', 'bad');
    await after('turbo:render', () => page.click('.crudit-ui-form-actions button[type="submit"]'));
    await audit('the form sent back with its summary');

    assert.deepEqual(errors, [], 'errors in the page');
    console.log(`OK ${url} (Turbo)`);
} finally {
    await browser.close();
}

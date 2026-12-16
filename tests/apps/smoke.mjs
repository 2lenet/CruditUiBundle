// Smoke test of a test application: node smoke.mjs <url> [chromium|webkit|iphone|pixel]
// The page must show the dropdown controller of the bundle and load its stylesheet; the design kit page must have no
// accessibility violation (axe-core), and its components work in a real browser (buttons, alerts, menus, tooltips,
// dialogs, toasts, collapsibles, tabs).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {launch} from './browser.mjs';

const url = process.argv[2];
const project = process.argv[3] ?? process.env.PROJECT ?? 'chromium';
assert.ok(url, 'Usage: node smoke.mjs <url> [chromium|webkit|iphone|pixel]');

const browser = await launch(project);
console.log(`Browser: ${browser.version()}`);
const errors = [];

try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => errors.push(`page error: ${error.message} (${page.url()})${error.stack ? `\n${String(error.stack).split('\n').slice(0, 4).join('\n')}` : ''}`));
    page.on('console', (message) => message.type() === 'error' && !message.location().url?.endsWith('/favicon.ico') && !message.location().url?.includes('/crudit-ui/kit-table-sort') && errors.push(`console: ${message.text()}`));
    // A navigation answered with 204 (the demos of the kit that send a form) is aborted by Chrome: the page stays. A
    // search of the command palette, or of a list with search, is cancelled by the next one.
    page.on('requestfailed', (request) => !request.url().includes('/crudit-ui/kit-sent') && !request.url().includes('/crudit-ui/kit-search') && !request.url().includes('/crudit-ui/kit-choices') && !request.url().includes('/crudit-ui/kit-table-sort') && errors.push(`request failed: ${request.url()}`));
    page.on('response', (response) => response.status() >= 400 && !response.url().endsWith('/favicon.ico') && !response.url().includes('/crudit-ui/kit-table-sort') && errors.push(`${response.status()}: ${response.url()}`));

    await page.goto(url, {waitUntil: 'networkidle0'});

    // The stylesheet of the bundle is loaded, and the breakpoints are exposed to the JavaScript.
    const md = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--breakpoint-md').trim());
    assert.equal(md, '768px', 'the stylesheet of the bundle is not loaded');

    // The project stylesheet wins over the layer of the bundle.
    const primary = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brand').trim());
    assert.equal(primary, '#b3261e', 'the project must override the variables of the bundle');

    // The Stimulus controller of the bundle works.
    const button = await page.waitForSelector('.crudit-ui-dropdown .crudit-ui-btn');
    const expanded = () => page.evaluate((b) => b.getAttribute('aria-expanded'), button);
    assert.equal(await expanded(), 'false');
    await button.click();
    assert.equal(await expanded(), 'true', 'the dropdown does not open: is the controller registered?');
    await page.keyboard.press('Escape');
    assert.equal(await expanded(), 'false', 'Escape does not close the dropdown');

    // Bootstrap, in its layer between the two layers of the bundle (assets/styles/layers.css): the components of the
    // bundle win over its reboot, its classes win over the reset of the bundle.
    const style = (selector, property) => page.evaluate((s, p) => getComputedStyle(document.querySelector(s))[p], selector, property);
    assert.equal(await style('.crudit-ui-dropdown .crudit-ui-btn', 'paddingLeft'), '12px', 'the reboot of Bootstrap must not win over a component of the bundle');
    assert.equal(await style('a.btn', 'color'), 'rgb(255, 255, 255)', 'the reset of the bundle wins over a class of Bootstrap');

    // The theme switch: the choice goes on <html> and in a cookie, which the server puts back on the next page.
    const theme = () => page.evaluate(() => document.documentElement.dataset.theme ?? 'system');
    const background = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c-bg').trim());
    await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'light'}]);
    assert.equal(await theme(), 'system');
    await page.click('button[value="dark"]');
    assert.equal(await theme(), 'dark');
    assert.equal(await background(), '#0e131a', 'the dark colours are not applied');
    assert.equal(await page.evaluate(() => document.querySelector('button[value="dark"]').getAttribute('aria-pressed')), 'true');
    await page.reload({waitUntil: 'networkidle0'});
    assert.equal(await page.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark', 'ui_theme() does not read the cookie');
    await page.click('button[value="system"]');
    assert.equal(await theme(), 'system');
    assert.equal(await page.evaluate(() => document.cookie.includes('crudit_ui_theme')), false, 'the cookie is not removed');
    await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'dark'}]);
    assert.equal(await background(), '#0e131a', 'without a choice, the colours do not follow the system');

    // An icon of the catalogue, imported by the lock (the Finder of the bundle): Iconify is not called in production.
    assert.ok(await page.$('#locked svg'), 'the icon "delete" is missing: run bin/console ux:icons:lock');

    // Languages: lang and dir of <html>, translations of the bundle, numbers and dates in Latin digits, with the
    // separators of the country, and the directional icons mirrored in right-to-left.
    const locale = async (path) => {
        await page.goto(new URL(path, url).href, {waitUntil: 'networkidle0'});

        return page.evaluate(() => ({
            lang: document.documentElement.lang,
            dir: document.documentElement.dir,
            dark: document.querySelector('button[value="dark"]').textContent.trim(),
            number: document.getElementById('number').textContent.trim(),
            date: document.getElementById('date').textContent.trim(),
            scale: getComputedStyle(document.querySelector('#mirrored svg')).scale,
        }));
    };
    // The spaces and separators of the dates depend on the version of ICU: only their digits are checked.
    const latinDate = (text, numbers) => {
        assert.doesNotMatch(text, /[\u0660-\u0669\u06F0-\u06F9]/, `the date is not in Latin digits: ${text}`);
        assert.deepEqual(text.match(/\d+/g), numbers, `wrong date: ${text}`);
    };
    const fr = await locale('fr');
    assert.deepEqual([fr.lang, fr.dir, fr.dark, fr.number, fr.date], ['fr', 'ltr', 'Sombre', '1 234,5', '13/10/2026']);
    assert.equal(fr.scale, 'none', 'an icon is mirrored in a left-to-right page');
    const arSa = await locale('ar_SA');
    assert.deepEqual([arSa.lang, arSa.dir, arSa.dark, arSa.number], ['ar-SA', 'rtl', 'داكن', '1,234.5'], 'ar_SA');
    latinDate(arSa.date, ['13', '10', '2026']);
    assert.equal(arSa.scale, '-1 1', 'a directional icon is not mirrored in a right-to-left page');
    const arMa = await locale('ar_MA');
    assert.equal(arMa.number, '1.234,5', 'ar_MA does not follow the separators of Morocco');
    const fa = await locale('fa');
    assert.deepEqual([fa.dir, fa.number], ['rtl', '1,234.5'], 'fa: Latin digits');
    latinDate(fa.date, ['2026', '10', '13']);

    // Accessibility of the design kit page (WCAG 2.1 A and AA, axe-core), in light, in dark and right to left.
    const axeSource = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
    const audit = async (path, scheme, viewport = null) => {
        if (viewport) {
            await page.setViewport(viewport);
        }
        await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: scheme}]);
        await page.goto(new URL(path, url).href, {waitUntil: 'networkidle0'});
        assert.ok(await page.$('div.crudit-ui-kit'), `the design kit page is missing: ${path}`);
        await page.addScriptTag({content: axeSource});
        const violations = await page.evaluate(async () => (await window.axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})).violations
            .map((violation) => `${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(', ')}): ${violation.help}`));
        assert.deepEqual(violations, [], `accessibility of ${path} in ${scheme}`);
    };
    await audit('crudit-ui/kit', 'light');
    await audit('crudit-ui/kit', 'dark');
    await audit('crudit-ui/kit/ar', 'light');

    // Counters: the status first, in the colour of its tone, then the number; the link is named by both.
    const counter = await page.$eval('#kit-counters a .crudit-ui-status.crudit-ui-tone--info', (status) => ({
        color: getComputedStyle(status).color,
        neutral: getComputedStyle(document.querySelector('#kit-counters div .crudit-ui-status')).color,
        text: status.closest('a').textContent,
    }));
    assert.equal(counter.text, 'In progress 12');
    assert.notEqual(counter.color, counter.neutral, 'the status of the counter has no colour of its tone');

    // Form inputs: the switch writes its state, the toggletip opens its help (a popover), Escape closes it.
    await page.setViewport({width: 1440, height: 900});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    const switchState = () => page.$eval('#kit-forms .crudit-ui-switch', (label) => [...label.querySelectorAll('.crudit-ui-switch__state')]
        .filter((state) => getComputedStyle(state).display !== 'none').map((state) => state.textContent));
    assert.deepEqual(await switchState(), ['Yes'], 'the switch does not write its state');
    await page.click('#kit-form-active');
    assert.deepEqual(await switchState(), ['No'], 'the state of the switch does not follow it');
    // Counter of characters: it follows the typing, and tells the characters left near the limit, once the typing pauses
    const charCount = () => page.$eval('#kit-form-notes_count [data-crudit-ui-count]', (span) => span.textContent);
    const countLive = () => page.$eval('#kit-form-notes_count_live', (span) => span.textContent);
    // An absence of message cannot be awaited: the pause of char-count (600 ms), and a margin
    const announcePause = () => new Promise((resolve) => setTimeout(resolve, 600 + 200));
    assert.equal(await page.$eval('#kit-form-notes_count', (counter) => counter.textContent.trim()), '9 / 80 characters', 'the message told is in the description of the input');
    assert.equal(await charCount(), '9 / 80 characters');
    await page.focus('#kit-form-notes');
    await page.keyboard.press('End');
    await page.keyboard.type(' 2');
    assert.equal(await charCount(), '11 / 80 characters', 'the counter does not follow the typing');
    await announcePause();
    assert.equal(await countLive(), '', 'the characters left are told far from the limit');
    await page.$eval('#kit-form-notes', (area) => {
        area.value = 'x'.repeat(77);
        area.dispatchEvent(new Event('input', {bubbles: true}));
    });
    assert.equal(await charCount(), '77 / 80 characters');
    assert.equal(await countLive(), '', 'the characters left are told before the typing pauses');
    await page.waitForFunction(() => document.getElementById('kit-form-notes_count_live').textContent === '3 characters left', {timeout: 2000}).catch(() => null);
    assert.equal(await countLive(), '3 characters left', 'the characters left are not told near the limit');
    // Segmented control: the arrows of the keyboard move the choice (native radios)
    await page.focus('#kit-form-size input:checked');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.$eval('#kit-form-size input:checked', (radio) => radio.value), 'l', 'the arrows do not move the segmented control');
    // Colour: its code follows the colour chosen
    await page.$eval('#kit-form-tint', (input) => {
        input.value = '#ff0000';
        input.dispatchEvent(new Event('input', {bubbles: true}));
    });
    assert.equal(await page.$eval('#kit-forms [data-color-code]', (code) => code.textContent), '#ff0000', 'the code of the colour does not follow it');
    // A value already near the limit when the page is loaded: shown, not told (nothing typed yet)
    assert.equal(await page.$eval('#kit-form-memo_count [data-crudit-ui-count]', (span) => span.textContent), '78 / 80 characters');
    await announcePause();
    assert.equal(await page.$eval('#kit-form-memo_count_live', (span) => span.textContent), '', 'the characters left are told when the page is loaded');
    // A reset of the form: the counter and the code of the colour show the values put back
    await page.$eval('#kit-form-notes', (area) => area.form.reset());
    await page.waitForFunction(() => document.querySelector('#kit-form-notes_count [data-crudit-ui-count]').textContent === '9 / 80 characters', {timeout: 3000}).catch(() => null);
    assert.equal(await charCount(), '9 / 80 characters', 'the counter keeps the value before the reset');
    assert.equal(await countLive(), '', 'the characters left before the reset are still told');
    assert.equal(await page.$eval('#kit-forms [data-color-code]', (code) => code.textContent), '#1e40af', 'the code of the colour keeps the colour before the reset');
    // A date in inputs (widget text): the day, the month and the year on one line, narrow
    const dateParts = await page.$$eval('#kit-form-delivery > .crudit-ui-input', (inputs) => inputs.map((input) => {
        const box = input.getBoundingClientRect();

        return {top: Math.round(box.top), width: box.width, room: input.parentElement.getBoundingClientRect().width};
    }));
    assert.equal(new Set(dateParts.map((part) => part.top)).size, 1, 'the inputs of a date take one line each');
    assert.ok(dateParts[0].width < dateParts[2].width && dateParts[2].width < dateParts[0].room / 3, 'the inputs of a date are wider than their digits');
    // In the middle of the screen: near an edge, the panel turns over (position-try-fallbacks)
    await page.$eval('#kit-forms .crudit-ui-toggletip', (button) => button.scrollIntoView({block: 'center'}));
    await page.click('#kit-forms .crudit-ui-toggletip');
    assert.ok(await page.$eval('#kit-form-name-tip', (panel) => panel.matches(':popover-open')), 'the toggletip does not open its help');
    // Against its button (anchor positioning), not in the middle of the screen; a popover hint (it does not close the
    // other popovers open)
    const tipPlace = await page.evaluate(() => {
        const button = document.querySelector('#kit-forms .crudit-ui-toggletip').getBoundingClientRect();
        const panel = document.getElementById('kit-form-name-tip');
        const rect = panel.getBoundingClientRect();

        return {
            gap: Math.round(Math.max(rect.top - button.bottom, button.top - rect.bottom)),
            shift: Math.round(Math.min(Math.abs(rect.left - button.left), Math.abs(rect.right - button.right))),
            popover: panel.popover,
        };
    });
    assert.ok(tipPlace.gap >= 0 && tipPlace.gap < 16, `the panel of the toggletip is not against its button (${tipPlace.gap}px)`);
    assert.ok(tipPlace.shift < 2, `the panel of the toggletip is not aligned on its button (${tipPlace.shift}px)`);
    assert.equal(tipPlace.popover, 'hint', 'the panel of the toggletip is not a popover hint');
    await page.keyboard.press('Escape');
    assert.ok(!(await page.$eval('#kit-form-name-tip', (panel) => panel.matches(':popover-open'))), 'Escape does not close the toggletip');
    // The hover opens it for a look, leaving closes it; a click keeps it open; the keyboard focus opens it too.
    const tipOpen = () => page.$eval('#kit-form-name-tip', (panel) => panel.matches(':popover-open'));
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // What a failure of the keyboard focus needs to be understood from the CI log
    const tipFocusState = () => page.$eval('#kit-forms .crudit-ui-toggletip', (button) => JSON.stringify({
        focused: document.activeElement === button,
        focusVisible: button.matches(':focus-visible'),
        popover: document.getElementById('kit-form-name-tip').popover,
    }));
    // (after Escape the button still has the focus, shown since a key was pressed: it would keep the panel open)
    await page.$eval('#kit-forms .crudit-ui-toggletip', (button) => button.blur());
    await page.mouse.move(5, 5);
    await page.hover('#kit-forms .crudit-ui-toggletip');
    await pause(250);
    assert.ok(await tipOpen(), 'the hover does not open the toggletip');
    await page.mouse.move(5, 5);
    await pause(400);
    assert.ok(!(await tipOpen()), 'leaving the toggletip does not close it');
    await page.hover('#kit-forms .crudit-ui-toggletip');
    await pause(250);
    await page.click('#kit-forms .crudit-ui-toggletip');
    await page.mouse.move(5, 5);
    await pause(400);
    assert.ok(await tipOpen(), 'a click on a toggletip opened by the hover does not keep it open');
    await page.keyboard.press('Escape');
    assert.ok(!(await tipOpen()), 'Escape does not close a toggletip kept open');
    await page.$eval('#kit-forms .crudit-ui-toggletip', (button) => button.blur());
    await page.$eval('#kit-forms .crudit-ui-toggletip', (button) => button.focus({focusVisible: true}));
    assert.ok(await tipOpen(), `the keyboard focus does not open the toggletip ${await tipFocusState()}`);
    await page.$eval('#kit-forms .crudit-ui-toggletip', (button) => button.blur());
    assert.ok(!(await tipOpen()), 'leaving the toggletip with the keyboard does not close it');
    // With the keyboard into the panel (a link in the help), then out of it: the panel closes. Its button stays active
    // while it is open (popovertarget sets no aria-expanded in the DOM).
    const tipButtonColor = () => page.$eval('#kit-forms .crudit-ui-toggletip', (button) => getComputedStyle(button).backgroundColor);
    const closedColor = await tipButtonColor();
    await page.$eval('#kit-form-name-tip', (panel) => panel.insertAdjacentHTML('beforeend', ' <a href="#kit-forms" id="kit-form-name-tip-link">More</a>'));
    await page.$eval('#kit-forms .crudit-ui-toggletip', (button) => button.focus({focusVisible: true}));
    assert.ok(await tipOpen(), `the keyboard focus does not open the toggletip ${await tipFocusState()}`);
    assert.notEqual(await tipButtonColor(), closedColor, 'the button of an open toggletip is not active');
    await page.$eval('#kit-form-name-tip-link', (link) => link.focus({focusVisible: true}));
    assert.ok(await tipOpen(), 'going into the panel with the keyboard closes the toggletip');
    await page.$eval('#kit-form-amount', (input) => input.focus({focusVisible: true}));
    assert.ok(!(await tipOpen()), 'leaving the panel with the keyboard does not close the toggletip');
    // Escape in the panel: the browser gives the focus back to the button, which does not open it again
    await page.$eval('#kit-form-amount', (input) => input.blur());
    await page.$eval('#kit-forms .crudit-ui-toggletip', (button) => button.focus({focusVisible: true}));
    assert.ok(await tipOpen(), `the keyboard focus does not open the toggletip ${await tipFocusState()}`);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'kit-form-name-tip-link', 'Tab does not go into the panel of the toggletip');
    await page.keyboard.press('Escape');
    await pause(50);
    assert.ok(!(await tipOpen()), 'Escape in the panel opens the toggletip again');
    assert.ok(await page.evaluate(() => document.activeElement.matches('#kit-forms .crudit-ui-toggletip')), 'Escape in the panel does not give the focus back to the button');
    await page.$eval('#kit-forms .crudit-ui-toggletip', (button) => button.blur());
    await page.$eval('#kit-form-name-tip-link', (link) => link.remove());
    const unitFocus = await page.$eval('#kit-form-amount', (input) => {
        input.focus({focusVisible: true});
        return getComputedStyle(input.closest('.crudit-ui-input-group')).outlineStyle;
    });
    assert.equal(unitFocus, 'solid', 'the focus does not surround the input and its unit');

    // Translated field: the tab in error shown first, the arrows go from a language to the other, " · empty" follows
    // what is typed (the controllers tabs and translatable on the same element).
    const titleTabs = () => page.$$eval('#kit-form-title [role="tab"]', (tabs) => tabs.map((tab) => ({
        id: tab.id,
        selected: tab.getAttribute('aria-selected'),
        name: tab.innerText.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(),
    })));
    let title = await titleTabs();
    assert.deepEqual(title.map((tab) => tab.selected), ['false', 'false', 'true'], 'translated field: the tab in error is not shown first');
    assert.deepEqual(title.map((tab) => tab.name), ['Français *', 'English · empty', 'Deutsch · error'], 'translated field: the state of the languages is not written');
    await page.focus('#kit-form-title-tab-de');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'kit-form-title-tab-fr', 'translated field: the arrows do not go from a language to the other');
    await page.keyboard.press('ArrowRight');
    assert.deepEqual(await page.$$eval('#kit-form-title [role="tabpanel"]:not([hidden])', (panels) => panels.map((panel) => panel.id)), ['kit-form-title-panel-en']);
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'kit-form-title_en', 'translated field: Tab from the tab does not go to the input of its language');
    await page.keyboard.type('Annual service');
    await page.waitForFunction(() => document.querySelector('#kit-form-title-tab-en .crudit-ui-translatable__state').hidden, {timeout: 2000}).catch(() => null);
    title = await titleTabs();
    assert.equal(title[1].name, 'English', 'translated field: " · empty" stays once the language is typed');
    await page.$eval('#kit-form-title_en', (input) => {
        input.value = '  ';
        input.dispatchEvent(new Event('input', {bubbles: true}));
    });
    assert.equal((await titleTabs())[1].name, 'English · empty', 'translated field: " · empty" does not come back when the language is emptied');
    await page.$eval('#kit-form-title_en', (input) => input.blur());
    // A required input in a hidden panel would stop the form in the browser: required taken away, aria-required kept
    assert.deepEqual(await page.$eval('#kit-form-title_fr', (input) => [input.required, input.getAttribute('aria-required')]), [false, 'true'], 'translated field: a required input keeps required, hidden in a panel');

    // Cron expression: the widget shown by the controller, the sentence and the expression of the value; a day added
    // writes the expression in the text input; a week without a day or an empty time is told and sends an expression
    // refused by the server; Custom shows the text input with the expression kept, leaving it reads the expression.
    const cron = (id) => page.$eval(`.crudit-ui-cron:has(#${id}_value)`, (root) => ({
        widget: !root.querySelector('.crudit-ui-cron__frequency').hidden,
        custom: !root.querySelector('.crudit-ui-cron__custom').hidden,
        details: !root.querySelector('.crudit-ui-cron__details').hidden,
        // Intl puts a narrow no-break space before AM/PM
        sentence: root.querySelector('.crudit-ui-cron__summary span').textContent.replace(/[\u202f\u00a0]/g, ' '),
        code: root.querySelector('.crudit-ui-cron__code').textContent,
        live: [root.querySelector('.crudit-ui-cron__summary span').getAttribute('aria-live'), root.querySelector('.crudit-ui-cron__summary').getAttribute('aria-live')],
        value: root.querySelector('.crudit-ui-cron__custom input').value,
        invalidDays: [...root.querySelectorAll('.crudit-ui-cron__day-input[aria-invalid="true"]')].length,
    }));
    const weeklyRoot = '.crudit-ui-cron:has(#kit-form-cron-weekly_value)';
    const clickDay = (day) => page.click(`${weeklyRoot} .crudit-ui-cron__day:has(input[value="${day}"])`);
    const setTime = (value) => page.$eval(`${weeklyRoot} input[type="time"]`, (input, time) => {
        input.value = time;
        input.dispatchEvent(new Event('input', {bubbles: true}));
    }, value);
    let weekly = await cron('kit-form-cron-weekly');
    assert.deepEqual(weekly, {widget: true, custom: false, details: true, sentence: 'Every Monday and Thursday at 8:30 AM', code: '30 8 * * 1,4', live: ['polite', null], value: '30 8 * * 1,4', invalidDays: 0}, `cron: the widget is not shown in the state of the server (${JSON.stringify(weekly)})`);
    await clickDay('0');
    weekly = await cron('kit-form-cron-weekly');
    assert.equal(weekly.value, '30 8 * * 0,1,4', 'cron: a day added is not written in the text input');
    assert.equal(weekly.code, '30 8 * * 0,1,4');
    assert.equal(weekly.sentence, 'Every Monday, Thursday, and Sunday at 8:30 AM');
    for (const day of ['0', '1', '4']) {
        await clickDay(day);
    }
    weekly = await cron('kit-form-cron-weekly');
    assert.equal(weekly.sentence, 'Choose at least one day.', 'cron: a week without a day is not told');
    assert.equal(weekly.value, '30 8 * *', 'cron: a week without a day must send an expression refused by the server');
    assert.equal(weekly.invalidDays, 7, 'cron: the days are not invalid while none is checked');
    await clickDay('2');
    weekly = await cron('kit-form-cron-weekly');
    assert.equal(weekly.invalidDays, 0, 'cron: the days stay invalid once one is checked');
    await setTime('');
    weekly = await cron('kit-form-cron-weekly');
    assert.deepEqual([weekly.sentence, weekly.value], ['Choose a time.', '* * * 2'], 'cron: an empty time must be told and send an expression refused by the server');
    await setTime('14:05');
    assert.equal((await cron('kit-form-cron-weekly')).value, '5 14 * * 2');
    await page.click(`${weeklyRoot} .crudit-ui-segmented__option:has(input[value="custom"])`);
    weekly = await cron('kit-form-cron-weekly');
    assert.deepEqual([weekly.custom, weekly.details, weekly.value, weekly.code], [true, false, '5 14 * * 2', '5 14 * * 2'], 'cron: Custom does not show the text input with the expression kept (and as code)');
    // An expression typed in Custom, of a form of the widget: read when Custom is left
    await page.$eval('#kit-form-cron-weekly_value', (input) => {
        input.value = '0 7 * * 3,5';
    });
    await page.click(`${weeklyRoot} .crudit-ui-segmented__option:has(input[value="weekly"])`);
    weekly = await cron('kit-form-cron-weekly');
    assert.deepEqual([weekly.value, weekly.sentence], ['0 7 * * 3,5', 'Every Wednesday and Friday at 7:00 AM'], 'cron: leaving Custom does not read the expression typed');
    // With zeros before: "00 08 * * *" read as every day at 08:00
    await page.click(`${weeklyRoot} .crudit-ui-segmented__option:has(input[value="custom"])`);
    await page.$eval('#kit-form-cron-weekly_value', (input) => {
        input.value = '00 08 * * *';
    });
    await page.click(`${weeklyRoot} .crudit-ui-segmented__option:has(input[value="daily"])`);
    weekly = await cron('kit-form-cron-weekly');
    assert.deepEqual([weekly.value, weekly.sentence], ['0 8 * * *', 'Every day at 8:00 AM'], 'cron: leaving Custom does not read an expression with zeros before');
    // Day 7 is Sunday; the seven days are every day in the sentence
    const typeCustom = async (expression) => {
        await page.click(`${weeklyRoot} .crudit-ui-segmented__option:has(input[value="custom"])`);
        await page.$eval('#kit-form-cron-weekly_value', (input, value) => {
            input.value = value;
        }, expression);
        await page.click(`${weeklyRoot} .crudit-ui-segmented__option:has(input[value="weekly"])`);
        return cron('kit-form-cron-weekly');
    };
    weekly = await typeCustom('0 8 * * 7');
    assert.deepEqual([weekly.value, weekly.sentence], ['0 8 * * 0', 'Every Sunday at 8:00 AM'], 'cron: day 7 is not read as Sunday');
    weekly = await typeCustom('0 8 * * 0,1,2,3,4,5,6');
    assert.deepEqual([weekly.value, weekly.sentence], ['0 8 * * 0,1,2,3,4,5,6', 'Every day at 8:00 AM'], 'cron: the seven days are not told as every day');
    await page.click(`${weeklyRoot} .crudit-ui-segmented__option:has(input[value="none"])`);
    weekly = await cron('kit-form-cron-weekly');
    assert.deepEqual([weekly.custom, weekly.details, weekly.value], [false, false, ''], 'cron: None must empty the value');
    const monthly = await cron('kit-form-cron-monthly');
    assert.deepEqual([monthly.sentence, monthly.code], ['Every month, on day 15 at 6:00 PM', '0 18 15 * *']);
    assert.equal(await page.$$eval('.crudit-ui-cron:has(#kit-form-cron-monthly_value) .crudit-ui-cron__frequency input', (radios) => radios.some((radio) => radio.value === 'none')), false, 'cron: a required field offers None');
    // A required text input hidden would stop the form in the browser: required only in Custom, when shown
    const monthlyRoot = '.crudit-ui-cron:has(#kit-form-cron-monthly_value)';
    const monthlyRequired = () => page.$eval('#kit-form-cron-monthly_value', (input) => [input.required, input.getAttribute('aria-required')]);
    assert.deepEqual(await monthlyRequired(), [false, 'true'], 'cron: the text input hidden keeps required');
    await page.click(`${monthlyRoot} .crudit-ui-segmented__option:has(input[value="custom"])`);
    assert.deepEqual(await monthlyRequired(), [true, 'true'], 'cron: the text input shown in Custom is not required');
    await page.click(`${monthlyRoot} .crudit-ui-segmented__option:has(input[value="monthly"])`);
    assert.deepEqual(await monthlyRequired(), [false, 'true'], 'cron: the text input hidden again keeps required');
    // The controller connected again (Turbo cache, element moved) while the input is not required: Custom still makes it so
    await page.$eval(monthlyRoot, (root) => {
        const parent = root.parentNode;
        const next = root.nextSibling;
        root.remove();
        return new Promise((resolve) => requestAnimationFrame(() => {
            parent.insertBefore(root, next);
            requestAnimationFrame(() => resolve());
        }));
    });
    await page.click(`${monthlyRoot} .crudit-ui-segmented__option:has(input[value="custom"])`);
    assert.deepEqual(await monthlyRequired(), [true, 'true'], 'cron: the controller connected again loses required');
    await page.click(`${monthlyRoot} .crudit-ui-segmented__option:has(input[value="monthly"])`);
    const custom = await cron('kit-form-cron-custom');
    assert.deepEqual([custom.custom, custom.details, custom.value, custom.code], [true, false, '*/15 6-20 * * 1-5', '*/15 6-20 * * 1-5'], 'cron: an expression the widget cannot show is not opened in Custom, with its value shown');
    // Trying another frequency does not lose the expression typed in Custom
    const customRoot = '.crudit-ui-cron:has(#kit-form-cron-custom_value)';
    await page.click(`${customRoot} .crudit-ui-segmented__option:has(input[value="daily"])`);
    assert.equal((await cron('kit-form-cron-custom')).value, '0 8 * * *');
    await page.click(`${customRoot} .crudit-ui-segmented__option:has(input[value="custom"])`);
    assert.equal((await cron('kit-form-cron-custom')).value, '*/15 6-20 * * 1-5', 'cron: the expression typed in Custom is lost after trying another frequency');
    // An expression the widget can show is not put back: the day added in Every week is kept
    await page.fill('#kit-form-cron-custom_value', '0 7 * * 3,5');
    await page.click(`${customRoot} .crudit-ui-segmented__option:has(input[value="weekly"])`);
    await page.click(`${customRoot} .crudit-ui-cron__day:has(input[value="1"])`);
    await page.click(`${customRoot} .crudit-ui-segmented__option:has(input[value="custom"])`);
    assert.equal((await cron('kit-form-cron-custom')).value, '0 7 * * 1,3,5', 'cron: the change made in Every week is lost in Custom');

    // List with search (combobox): the choices of the page filtered, Enter chooses (the form is not sent), Backspace
    // removes the last choice, Escape closes the list; the hidden <select> follows.
    const zonesValues = () => page.$eval('#kit-forms select[name="zones[]"]', (select) => [...select.selectedOptions].map((option) => option.value));
    const zonesTokens = () => page.$$eval('#kit-forms .crudit-ui-combobox:has(#kit-form-zones) .crudit-ui-combobox__token-label', (labels) => labels.map((label) => label.textContent));
    const zonesState = () => page.$eval('#kit-form-zones', (input) => ({
        expanded: input.getAttribute('aria-expanded'),
        active: document.getElementById(input.getAttribute('aria-activedescendant') ?? '')?.textContent ?? null,
        options: [...document.querySelectorAll('#kit-form-zones_listbox [role="option"]')].map((option) => option.textContent),
        hidden: document.getElementById('kit-form-zones_listbox').hidden,
    }));
    assert.deepEqual(await zonesValues(), ['s']);
    assert.deepEqual(await zonesTokens(), ['South']);
    await page.focus('#kit-form-zones');
    await page.waitForFunction(() => document.getElementById('kit-form-zones').getAttribute('aria-expanded') === 'true', {timeout: 5000}).catch(() => null);
    let zones = await zonesState();
    assert.equal(zones.expanded, 'true', 'the focus does not open the list with search');
    assert.ok(!zones.hidden);
    assert.equal(zones.options.length, 7);
    assert.equal(zones.active, 'North', 'the first choice is not active');
    await page.keyboard.type('cote');
    zones = await zonesState();
    assert.deepEqual(zones.options, ['Côte d’Azur'], 'the typing does not filter the choices, accents left aside');
    await page.evaluate(() => {
        let submitted = false;
        document.getElementById('kit-form-zones').form.addEventListener('submit', (event) => {
            submitted = true;
            event.preventDefault();
        }, {once: true});
        window.kitZonesSubmitted = () => submitted;
    });
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => window.kitZonesSubmitted()), false, 'Enter in the list sends the form');
    assert.deepEqual(await zonesValues(), ['s', 'cst'], 'Enter does not choose the active option');
    assert.deepEqual(await zonesTokens(), ['South', 'Côte d’Azur']);
    assert.equal((await zonesState()).expanded, 'true', 'a list with several answers closes after a choice');
    await page.waitForFunction(() => document.querySelector('.crudit-ui-combobox:has(#kit-form-zones) [role="status"]').textContent === 'Côte d’Azur added.', {timeout: 2000}).catch(() => null);
    assert.equal(await page.$eval('.crudit-ui-combobox:has(#kit-form-zones) [role="status"]', (status) => status.textContent), 'Côte d’Azur added.', 'the choice is not told');
    await page.$eval('#kit-form-zones', (input) => {
        input.value = '';
        input.dispatchEvent(new Event('input', {bubbles: true}));
    });
    await page.keyboard.press('Backspace');
    assert.deepEqual(await zonesValues(), ['s'], 'Backspace in an empty input does not remove the last choice');
    await page.keyboard.press('ArrowDown');
    assert.equal((await zonesState()).active, 'South', 'the arrow down does not move the active option');
    await page.keyboard.press('Escape');
    zones = await zonesState();
    assert.equal(zones.expanded, 'false', 'Escape does not close the list');
    assert.ok(zones.hidden);
    // The button of a token removes it, and gives the focus back to the input
    await page.click('.crudit-ui-combobox:has(#kit-form-zones) .crudit-ui-combobox__remove');
    assert.deepEqual(await zonesValues(), [], 'the button of a token does not remove it');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'kit-form-zones', 'the focus is lost when a choice is removed');
    // The reset of the form gives back the first choices
    await page.$eval('#kit-form-zones', (input) => input.form.reset());
    await page.waitForFunction(() => document.querySelectorAll('.crudit-ui-combobox:has(#kit-form-zones) .crudit-ui-combobox__token').length === 1, {timeout: 2000}).catch(() => null);
    assert.deepEqual(await zonesTokens(), ['South'], 'the reset does not give back the first choices');
    assert.deepEqual(await zonesValues(), ['s']);
    await page.$eval('#kit-form-zones', (input) => input.blur());

    // A disabled choice already made keeps its token, without a button, and is sent with the form (a browser never
    // sends an <option disabled>); a disabled choice that is not made cannot be chosen.
    const sites = await page.$eval('#kit-form-sites', (input) => ({
        sent: new FormData(input.form).getAll('sites[]'),
        buttons: [...input.closest('.crudit-ui-combobox').querySelectorAll('.crudit-ui-combobox__token')].map((token) => token.querySelector('button') !== null),
    }));
    assert.deepEqual(sites, {sent: ['epi', 'mul'], buttons: [false, true]}, 'a disabled choice already made is not sent, or can be removed');
    await page.focus('#kit-form-sites');
    await page.keyboard.type('colmar');
    await page.waitForFunction(() => document.querySelectorAll('#kit-form-sites_listbox [role="option"]').length === 1, {timeout: 2000}).catch(() => null);
    await page.keyboard.press('Enter');
    assert.deepEqual(
        await page.$eval('#kit-form-sites', (input) => new FormData(input.form).getAll('sites[]')),
        ['epi', 'mul'],
        'a disabled choice can be chosen',
    );
    await page.keyboard.press('Escape');
    await page.$eval('#kit-form-sites', (input) => input.blur());

    // The virtual keyboard of a phone, simulated (no browser of the tests shows one): visualViewport ends 40 px under
    // the field. The list stays above the keyboard, and goes back under the field when the keyboard closes.
    const keyboard = await page.evaluate(async () => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const input = document.getElementById('kit-form-zones');
        const field = input.closest('.crudit-ui-combobox__field');
        // In the middle of the screen: room under it once the keyboard is closed, whatever the engine and its layout
        input.scrollIntoView({block: 'center', behavior: 'instant'});
        const real = Object.getOwnPropertyDescriptor(window, 'visualViewport');
        const fake = Object.assign(new EventTarget(), {offsetTop: 0, offsetLeft: 0, width: window.innerWidth, height: Math.min(field.getBoundingClientRect().bottom + 40, window.innerHeight)});
        Object.defineProperty(window, 'visualViewport', {configurable: true, get: () => fake});
        input.focus();
        await frame();
        const list = document.getElementById('kit-form-zones_listbox');
        const open = {list: list.getBoundingClientRect().toJSON(), field: field.getBoundingClientRect().toJSON(), seen: fake.height};
        fake.height = window.innerHeight;
        fake.dispatchEvent(new Event('resize'));
        await frame();
        const closed = {list: list.getBoundingClientRect().toJSON(), field: field.getBoundingClientRect().toJSON()};
        input.blur();
        delete window.visualViewport;
        if (real) {
            Object.defineProperty(window, 'visualViewport', real);
        }

        return {open, closed};
    });
    assert.ok(keyboard.open.list.bottom <= keyboard.open.seen + 1 && keyboard.open.list.bottom <= keyboard.open.field.top + 1, `the list goes under the virtual keyboard (${JSON.stringify(keyboard.open)})`);
    assert.ok(keyboard.closed.list.top >= keyboard.closed.field.bottom - 1, `the list does not go back under the field when the keyboard closes (${JSON.stringify(keyboard.closed)})`);

    // From the server: the first choices when it opens, the ones of the text after a pause, the next page at the end of
    // the list; a choice replaces the other one and closes the list.
    const clientState = () => page.$eval('#kit-form-client', (input) => ({
        expanded: input.getAttribute('aria-expanded'),
        options: [...document.querySelectorAll('#kit-form-client_listbox [role="option"]')].map((option) => option.textContent),
        message: document.querySelector('#kit-form-client_listbox [data-message]')?.textContent ?? null,
        value: input.closest('.crudit-ui-combobox').querySelector('input[type="hidden"]').value,
    }));
    await page.focus('#kit-form-client');
    await page.waitForFunction(() => document.querySelectorAll('#kit-form-client_listbox [role="option"]').length === 20, {timeout: 5000}).catch(() => null);
    let client = await clientState();
    assert.equal(client.options.length, 20, `the first page of choices is not shown (${JSON.stringify(client)})`);
    await page.$eval('#kit-form-client_listbox', (list) => {
        list.scrollTop = list.scrollHeight;
    });
    await page.waitForFunction(() => document.querySelectorAll('#kit-form-client_listbox [role="option"]').length === 40, {timeout: 5000}).catch(() => null);
    assert.equal((await clientState()).options.length, 40, 'the end of the list does not ask the next choices');
    await page.keyboard.type('mulhouse');
    await page.waitForFunction(() => [...document.querySelectorAll('#kit-form-client_listbox [role="option"]')].every((option) => option.textContent.includes('Mulhouse')), {timeout: 5000}).catch(() => null);
    client = await clientState();
    assert.ok(client.options.length > 0 && client.options.every((option) => option.includes('Mulhouse')), `the typing does not ask the choices of the text (${JSON.stringify(client.options)})`);
    assert.ok(await page.$('#kit-form-client_listbox [role="option"] mark'), 'the text typed is not marked in the choices');
    await page.keyboard.press('Enter');
    client = await clientState();
    assert.equal(client.expanded, 'false', 'a choice does not close a list with one answer');
    assert.equal(client.value, '3', 'the choice does not replace the other one');
    assert.equal(await page.$eval('#kit-form-client', (input) => input.value), '', 'the text typed stays after a choice');
    await page.keyboard.type('none');
    await page.waitForFunction(() => document.querySelector('#kit-form-client_listbox [data-message]')?.textContent === 'No result.', {timeout: 5000}).catch(() => null);
    assert.equal((await clientState()).message, 'No result.', 'no choice is not told');
    // The text erased: the first choices, kept, without a request
    const emptyTextRequests = [];
    const countEmptyText = (request) => {
        if (request.url().includes('/crudit-ui/kit-choices') && /[?&]q=(&|$)/.test(request.url())) {
            emptyTextRequests.push(request.url());
        }
    };
    page.on('request', countEmptyText);
    await page.$eval('#kit-form-client', (input) => {
        input.value = '';
        input.dispatchEvent(new Event('input', {bubbles: true}));
    });
    await pause(500);
    page.off('request', countEmptyText);
    assert.deepEqual(
        {requests: emptyTextRequests.length, options: (await clientState()).options.length},
        {requests: 0, options: 20},
        'the text erased asks the first choices again, or does not show them',
    );
    await page.keyboard.press('Escape');

    // A slow server: Enter while the choices of the text are asked chooses nothing (the ones shown are of an older
    // text); back to the text whose choices are shown, the request of the other text is cancelled.
    const clientToken = () => page.$eval('.crudit-ui-combobox:has(#kit-form-client) .crudit-ui-combobox__token-label', (label) => label.textContent);
    // The answer of "g" arrives once "ga" is typed, before its request is sent (200 ms after the key): the choices
    // shown are still those of an older text, Enter chooses nothing.
    let heldChoices = null;
    const holdChoices = (route) => {
        if (!heldChoices && route.request().url().includes('q=g&')) {
            heldChoices = route;
        } else {
            route.continue().catch(() => null);
        }
    };
    await page.route('**/crudit-ui/kit-choices**', holdChoices);
    await page.$eval('#kit-form-client', (input) => {
        input.value = '';
    });
    await page.keyboard.type('g');
    for (let wait = 0; !heldChoices && wait < 50; wait++) {
        await pause(100);
    }
    await page.keyboard.type('a');
    const answerOfG = page.waitForResponse((response) => response.url().includes('q=g&'));
    await heldChoices.continue();
    await answerOfG;
    await pause(30);
    await page.keyboard.press('Enter');
    client = await clientState();
    assert.deepEqual({value: client.value, expanded: client.expanded}, {value: '3', expanded: 'true'}, 'Enter chooses a choice of an older text, after its answer arrived while the next text waits');
    await page.unroute('**/crudit-ui/kit-choices**', holdChoices);
    await page.keyboard.press('Escape');

    const slowChoices = (route) => setTimeout(() => route.continue().catch(() => null), 800);
    await page.route('**/crudit-ui/kit-choices**', slowChoices);
    await page.$eval('#kit-form-client', (input) => {
        input.value = '';
    });
    await page.keyboard.type('colmar');
    await new Promise((resolve) => setTimeout(resolve, 300));
    await page.keyboard.press('Enter');
    assert.equal(await page.$eval('.crudit-ui-combobox:has(#kit-form-client) [role="status"]', (status) => new Promise((resolve) => setTimeout(() => resolve(status.textContent), 150))), 'Loading…', 'Enter while the choices are asked is not answered');
    client = await clientState();
    assert.equal(client.value, '3', `Enter while the choices are asked chooses one of an older text (${JSON.stringify(client)})`);
    assert.equal(client.expanded, 'true', 'Enter while the choices are asked closes the list');
    await page.waitForFunction(() => {
        const options = [...document.querySelectorAll('#kit-form-client_listbox [role="option"]')];
        return options.length > 0 && options.every((option) => option.textContent.includes('Colmar'));
    }, {timeout: 5000}).catch(() => null);
    await page.keyboard.press('Enter');
    assert.equal(await clientToken(), 'Garage de Colmar 9', 'once the choices of the text are there, Enter does not choose the first one');

    // The list still shows the choices of the last search: the answer of "colmar" is waited for.
    const answerOfColmar = page.waitForResponse((response) => response.url().includes('q=colmar&'));
    await page.keyboard.type('colmar');
    await answerOfColmar;
    await pause(30);
    await page.keyboard.type('x');
    await new Promise((resolve) => setTimeout(resolve, 300));
    await page.keyboard.press('Backspace');
    await new Promise((resolve) => setTimeout(resolve, 1200));
    client = await clientState();
    assert.ok(client.message === null && client.options.length > 0 && client.options.every((option) => option.includes('Colmar')), `the answer of a text left is shown (${JSON.stringify(client)})`);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await clientToken(), 'Mairie de Colmar 18', 'back to the text whose choices are shown, Enter chooses nothing');
    await page.unroute('**/crudit-ui/kit-choices**', slowChoices);
    await page.$eval('#kit-form-client', (input) => input.blur());

    // The first choices of the empty text are asked once: the field takes the focus again without a request.
    await page.$eval('#kit-form-client', (input) => {
        input.value = '';
    });
    let emptyRequests = 0;
    const countEmpty = (request) => {
        if (request.url().includes('kit-choices') && request.url().includes('q=&')) {
            emptyRequests++;
        }
    };
    page.on('request', countEmpty);
    await page.focus('#kit-form-client');
    await page.waitForFunction(() => document.querySelectorAll('#kit-form-client_listbox [role="option"]').length > 0, {timeout: 5000}).catch(() => null);
    await page.$eval('#kit-form-client', (input) => input.blur());
    await page.focus('#kit-form-client');
    await pause(300);
    page.off('request', countEmpty);
    assert.ok((await clientState()).options.length > 0, 'the first choices are not shown again');
    assert.ok(emptyRequests <= 1, `the first choices are asked at each focus (${emptyRequests} requests)`);

    // A click in the list but not on an option (its message): the list stays open, the input keeps the focus.
    await page.keyboard.type('none');
    await page.waitForFunction(() => document.querySelector('#kit-form-client_listbox [data-message]')?.textContent === 'No result.', {timeout: 5000}).catch(() => null);
    await page.click('#kit-form-client_listbox [data-message]');
    await pause(50);
    assert.deepEqual(
        await page.evaluate(() => ({expanded: document.querySelector('#kit-form-client').getAttribute('aria-expanded'), focus: document.activeElement?.id})),
        {expanded: 'true', focus: 'kit-form-client'},
        'a click on the message of the list closes it',
    );
    await page.keyboard.press('Escape');
    await page.$eval('#kit-form-client', (input) => {
        input.value = '';
        input.blur();
    });

    // Collection with an order (controller collection): a line added from the prototype takes the next index, the focus
    // and a name; a line moved keeps the focus on its button (on the other one at the end), the positions are written
    // again; a line removed gives the focus to the line that takes its place, the last one to the button Add.
    const parts = () => page.$$eval('#kit-form-parts > ol > li', (rows) => rows.map((row) => [
        row.getAttribute('aria-label'),
        row.querySelector('input[name$="[part]"]').value,
        row.querySelector('[data-crudit-ui-collection-position]').value,
    ]));
    const partsStatus = async (text) => {
        await page.waitForFunction((expected) => document.querySelector('#kit-form-parts [role="status"]').textContent === expected, {timeout: 2000}, text).catch(() => null);

        return page.$eval('#kit-form-parts [role="status"]', (status) => status.textContent);
    };
    const focused = () => page.evaluate(() => {
        const element = document.activeElement;
        const button = ['up', 'down', 'remove'].find((name) => element?.hasAttribute(`data-crudit-ui-collection-${name}`));

        return `${element?.closest('li')?.getAttribute('aria-label') ?? element?.className} ${button ?? element?.name}`;
    });
    await page.$eval('#kit-form-parts', (root) => root.scrollIntoView({block: 'center'}));
    // Wide screen: the labels are shown on the first line only, read on every line
    assert.deepEqual(
        await page.$$eval('#kit-form-parts label', (labels) => labels.slice(0, 4).map((label) => label.getBoundingClientRect().width > 1)),
        [true, true, false, false],
        'the labels of the lines after the first one are shown',
    );
    await page.click('#kit-form-parts .crudit-ui-collection__add');
    assert.equal(await partsStatus('Line 4 added.'), 'Line 4 added.');
    assert.equal(await focused(), 'Line 4 parts[3][part]', 'the focus is not on the first field of the line added');
    await page.keyboard.type('Filter');
    assert.deepEqual(await parts(), [['Line 1', 'Pump', '1'], ['Line 2', 'Valve', '2'], ['Line 3', 'Seal', '3'], ['Line 4', 'Filter', '4']]);
    assert.equal(await page.$eval('label[for="kit-form-parts_3_quantity"]', (label) => label.textContent), 'Quantity, Line 4');
    assert.equal(await page.$eval('#kit-form-parts > ol > li:nth-child(3) [data-crudit-ui-collection-down]', (button) => button.disabled), false, 'the line before the one added cannot go down');
    await page.focus('#kit-form-parts > ol > li:last-child [data-crudit-ui-collection-up]');
    await page.keyboard.press('Enter');
    assert.deepEqual(await parts(), [['Line 1', 'Pump', '1'], ['Line 2', 'Valve', '2'], ['Line 3', 'Filter', '3'], ['Line 4', 'Seal', '4']]);
    assert.equal(await partsStatus('Moved to position 3 of 4.'), 'Moved to position 3 of 4.');
    assert.equal(await focused(), 'Line 3 up', 'the focus does not follow the line moved');
    assert.equal(await page.$eval('#kit-form-parts > ol > li:nth-child(3) [data-crudit-ui-collection-text="moveUp"]', (text) => text.textContent), 'Move up: Line 3');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    assert.deepEqual((await parts()).map((line) => line[1]), ['Filter', 'Pump', 'Valve', 'Seal']);
    assert.equal(await focused(), 'Line 1 down', 'at the top, the focus goes to Move down');
    await page.click('#kit-form-parts > ol > li:nth-child(2) [data-crudit-ui-collection-remove]');
    assert.deepEqual(await parts(), [['Line 1', 'Filter', '1'], ['Line 2', 'Valve', '2'], ['Line 3', 'Seal', '3']]);
    assert.equal(await partsStatus('Line 2 removed.'), 'Line 2 removed.');
    assert.equal(await focused(), 'Line 2 parts[1][part]', 'the focus does not go to the line that takes the place of the one removed');
    // A reset of the form gives back the values (the line added is empty again), not the lines: order and positions stay
    await page.$eval('#kit-form-parts', (root) => root.closest('form').reset());
    assert.deepEqual(
        await page.$$eval('#kit-form-parts > ol > li', (rows) => rows.map((row) => [row.getAttribute('aria-label'), row.querySelector('input[name$="[part]"]').name, row.querySelector('[data-crudit-ui-collection-position]').value])),
        [['Line 1', 'parts[3][part]', '1'], ['Line 2', 'parts[1][part]', '2'], ['Line 3', 'parts[2][part]', '3']],
        'a reset of the form changes the lines or their positions',
    );
    for (let left = 3; left > 0; left--) {
        await page.click(`#kit-form-parts > ol > li:nth-child(${left}) [data-crudit-ui-collection-remove]`);
    }
    assert.equal(await page.$eval('#kit-form-parts .crudit-ui-collection__empty', (empty) => empty.hidden), false, 'an empty collection does not say it');
    assert.equal(await page.evaluate(() => document.activeElement?.matches('#kit-form-parts .crudit-ui-collection__add')), true, 'the last line removed: the focus is not on Add');

    // File (controller file-drop): a file dragged over the zone marks it; a file chosen is listed with its size and a
    // preview, Remove empties the input and gives it the focus back; Delete asks the deletion of the file already sent
    // (a hidden checkbox), the line says it, Cancel puts it back.
    await page.$eval('#kit-form-file', (input) => input.dispatchEvent(new DragEvent('dragenter', {bubbles: true})));
    assert.equal(await page.$eval('#kit-form-file', (input) => input.closest('.crudit-ui-file').classList.contains('crudit-ui-file--dragging')), true, 'a file dragged over the zone does not mark it');
    await page.$eval('#kit-form-file', (input) => input.dispatchEvent(new DragEvent('dragleave', {bubbles: true})));
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    await page.setInputFiles('#kit-form-file', {name: 'shop.png', mimeType: 'image/png', buffer: png});
    const files = () => page.$$eval('#kit-forms .crudit-ui-file__list > li', (lines) => lines.map((line) => [
        line.querySelector('.crudit-ui-file__label').textContent,
        line.querySelector('.crudit-ui-file__size').textContent,
        line.querySelector('img')?.alt ?? null,
    ]));
    const fileStatus = async (text) => {
        await page.waitForFunction((expected) => document.querySelector('#kit-forms .crudit-ui-file [role="status"]').textContent === expected, {timeout: 2000}, text).catch(() => null);

        return page.$eval('#kit-forms .crudit-ui-file [role="status"]', (status) => status.textContent);
    };
    assert.deepEqual(await files(), [['front-of-the-shop.svg', '2 KB · current file', 'Preview of front-of-the-shop.svg'], ['shop.png', '1 KB', 'Preview of shop.png']]);
    // One file per field: the file chosen replaces the file already sent when saved, its line says it
    const replacement = () => page.$eval('#kit-forms .crudit-ui-file__list > li:first-child', (line) => ({
        note: !line.querySelector('[data-2lenet--crudit-ui-bundle--file-drop-target="replaceNote"]').hidden,
        struck: line.classList.contains('crudit-ui-file__file--replaced'),
    }));
    assert.deepEqual(await replacement(), {note: true, struck: true}, 'the file already sent does not say it will be replaced');
    assert.equal(await fileStatus('shop.png added. front-of-the-shop.svg will be replaced when saved.'), 'shop.png added. front-of-the-shop.svg will be replaced when saved.');
    await page.click('#kit-forms .crudit-ui-file__list > li[data-chosen] button');
    assert.equal(await page.$eval('#kit-form-file', (input) => input.files.length), 0, 'Remove does not empty the input');
    assert.deepEqual(await replacement(), {note: false, struck: false}, 'the file chosen removed: the file already sent is no longer replaced');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'kit-form-file');
    assert.equal(await fileStatus('shop.png removed.'), 'shop.png removed.');
    assert.equal((await files()).length, 1);
    await page.setInputFiles('#kit-form-file', {name: 'plan.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(1572864)});
    assert.deepEqual((await files())[1], ['plan.pdf', '1.5 MB', null], 'the size of a big file, no preview for a PDF');
    await page.click('#kit-forms .crudit-ui-file__list > li:first-child [data-2lenet--crudit-ui-bundle--file-drop-target="delete"]');
    const deletion = () => page.$eval('#kit-forms .crudit-ui-file__list > li:first-child', (line) => ({
        asked: line.querySelector('input[type="checkbox"]').checked,
        note: !line.querySelector('.crudit-ui-file__note').hidden,
        focus: document.activeElement?.dataset['2lenet-CruditUiBundle-FileDropTarget'] ?? document.activeElement?.getAttribute('data-2lenet--crudit-ui-bundle--file-drop-target'),
    }));
    assert.deepEqual(await deletion(), {asked: true, note: true, focus: 'keep'});
    // The two actions exclude each other (VichUploaderBundle sends a file chosen even when the deletion is asked)
    assert.equal(await page.$eval('#kit-form-file', (input) => input.files.length), 0, 'Delete keeps the file chosen, which would replace the file already sent');
    assert.equal((await files()).length, 1);
    assert.equal((await replacement()).note, false, 'its deletion asked: the file already sent is not said replaced');
    assert.equal(await fileStatus('plan.pdf removed. front-of-the-shop.svg will be deleted when saved.'), 'plan.pdf removed. front-of-the-shop.svg will be deleted when saved.');
    await page.keyboard.press('Enter');
    assert.deepEqual(await deletion(), {asked: false, note: false, focus: 'delete'});
    assert.equal(await fileStatus('front-of-the-shop.svg is kept.'), 'front-of-the-shop.svg is kept.');
    await page.click('#kit-forms .crudit-ui-file__list > li:first-child [data-2lenet--crudit-ui-bundle--file-drop-target="delete"]');
    await page.setInputFiles('#kit-form-file', {name: 'shop.png', mimeType: 'image/png', buffer: png});
    assert.deepEqual({asked: (await deletion()).asked, note: (await deletion()).note}, {asked: false, note: false}, 'a file chosen does not cancel the deletion asked');
    assert.deepEqual(await replacement(), {note: true, struck: true}, 'a file chosen after the deletion asked does not say the file already sent replaced');
    assert.equal(await fileStatus('shop.png added. front-of-the-shop.svg will be replaced when saved.'), 'shop.png added. front-of-the-shop.svg will be replaced when saved.');
    await page.$eval('#kit-forms form, form:has(#kit-form-file)', (form) => form.reset());
    await page.waitForFunction(() => document.querySelectorAll('#kit-forms .crudit-ui-file__list > li').length === 1, {timeout: 2000}).catch(() => null);
    assert.equal((await files()).length, 1, 'the reset of the form keeps a file chosen in the list');
    assert.equal((await replacement()).note, false, 'the reset of the form keeps the file already sent said replaced');

    // On a phone: without <meta name="viewport"> in base.html.twig, the page would be laid out on 980 px and shrunk.
    await audit('crudit-ui/kit', 'light', {width: 360, height: 740, isMobile: true, hasTouch: true});
    const widths = await page.evaluate(() => ({client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth}));
    assert.equal(widths.client, 360, 'the page is not laid out on the width of the phone: <meta name="viewport"> missing?');
    assert.ok(widths.scroll <= widths.client, `the page scrolls horizontally on a phone (${widths.scroll} px)`);
    const rows = await page.$$eval('#kit-many-tabs [role="tab"]', (tabs) => new Set(tabs.map((tab) => tab.offsetTop)).size);
    assert.ok(rows > 1, 'the tabs do not wrap on a phone');

    // The button controller ignores the click of a loading button (aria-disabled): no second sending.
    const clicked = await page.evaluate(() => {
        const reached = (button) => {
            let hit = false;
            button.addEventListener('click', () => { hit = true; });
            button.click();

            return hit;
        };

        return {
            loading: reached(document.querySelector('#kit-buttons button[aria-busy="true"]')),
            enabled: reached(document.querySelector('#kit-buttons table button:not([disabled]):not([aria-disabled])')),
        };
    });
    assert.deepEqual(clicked, {loading: false, enabled: true}, 'the click of a loading button is not ignored: is the button controller registered?');

    // The close button of an alert removes it, and the focus does not fall back to the top of the page.
    await page.focus('#kit-dismissible-alert .crudit-ui-alert__close');
    await page.keyboard.press('Enter');
    const closed = await page.evaluate(() => ({
        removed: !document.getElementById('kit-dismissible-alert'),
        focus: document.activeElement?.className,
    }));
    assert.deepEqual(closed, {removed: true, focus: 'crudit-ui-kit'}, 'the alert is not closed, or the focus is lost: is the alert controller registered?');

    // An alert closed while the user types in a field does not steal the focus.
    await page.reload({waitUntil: 'networkidle0'});
    const kept = await page.evaluate(() => {
        const field = document.body.appendChild(Object.assign(document.createElement('input'), {'aria-label': 'Field'}));
        field.focus();
        document.querySelector('#kit-dismissible-alert .crudit-ui-alert__close').click();

        return {removed: !document.getElementById('kit-dismissible-alert'), focus: document.activeElement === field};
    });
    assert.deepEqual(kept, {removed: true, focus: true}, 'closing an alert from elsewhere moves the focus');

    // A double click on a submit button sends its form once: the first sending puts it in loading.
    // The test cancels the sending to stay on the page: the button is in loading at once, before the second click,
    // and only goes back to normal once the event has gone through its listeners.
    const sent = await page.evaluate(() => {
        const form = document.getElementById('kit-submit-form');
        let count = 0;
        form.addEventListener('submit', (event) => { count++; event.preventDefault(); });
        const button = form.querySelector('button[type="submit"]');
        button.click();
        button.click();

        return {count, busy: button.getAttribute('aria-busy'), spinner: button.querySelector(':scope > svg')?.classList.contains('crudit-ui-icon--spin')};
    });
    assert.deepEqual(sent, {count: 1, busy: 'true', spinner: true}, 'a double click sends the form twice: busyOnSubmit');

    // The button goes back to normal when the sending is cancelled by a listener added later on the document, when
    // Turbo has sent the form, and it does not go in loading for a form sent to another window.
    await page.reload({waitUntil: 'networkidle0'});
    const states = await page.evaluate(async () => {
        const form = document.getElementById('kit-submit-form');
        const button = form.querySelector('button[type="submit"]');
        const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
        const state = () => button.getAttribute('aria-busy');

        const cancel = (event) => event.preventDefault();
        document.addEventListener('submit', cancel);
        button.click();
        await tick();
        const cancelled = state();
        document.removeEventListener('submit', cancel);

        form.target = '_blank';
        form.addEventListener('submit', cancel);
        button.click();
        await tick();
        const blank = state();
        form.removeEventListener('submit', cancel);
        form.removeAttribute('target');

        const submission = {formSubmission: {submitter: button}};
        document.dispatchEvent(new CustomEvent('turbo:submit-start', {detail: submission}));
        const turboStart = state();
        document.dispatchEvent(new CustomEvent('turbo:submit-end', {detail: submission}));

        return {cancelled, blank, turboStart, turboEnd: state()};
    });
    assert.deepEqual(states, {cancelled: null, blank: null, turboStart: 'true', turboEnd: null}, 'busyOnSubmit: cancelled sending, other window or Turbo');

    // A disclosure opens on a click and keeps the focus on its button; the one inside a sub-menu does not close its
    // parent. Each change dispatches "toggle".
    await page.setViewport({width: 1280, height: 800});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    await page.evaluate(() => {
        window.toggles = [];
        document.addEventListener('2lenet--crudit-ui-bundle--disclosure:toggle', (event) => window.toggles.push([event.target.id, event.detail.open]));
    });
    await page.click('#kit-contacts .crudit-ui-disclosure__toggle');
    await page.click('#kit-planning > .crudit-ui-disclosure__toggle');
    await page.click('#kit-planning-settings .crudit-ui-disclosure__toggle');
    const disclosures = await page.evaluate(() => {
        const state = (id) => {
            const toggle = document.querySelector(`#${id} > .crudit-ui-disclosure__toggle, #${id} > .crudit-ui-disclosure__heading > .crudit-ui-disclosure__toggle`);
            const panel = document.getElementById(toggle.getAttribute('aria-controls'));

            return [toggle.getAttribute('aria-expanded'), getComputedStyle(panel).display !== 'none'];
        };

        return {
            contacts: state('kit-contacts'),
            menu: state('kit-planning'),
            submenu: state('kit-planning-settings'),
            focus: document.activeElement?.closest('.crudit-ui-disclosure')?.id,
            toggles: window.toggles,
        };
    });
    assert.deepEqual(disclosures, {
        contacts: ['true', true],
        menu: ['true', true],
        submenu: ['true', true],
        focus: 'kit-planning-settings',
        toggles: [['kit-contacts', true], ['kit-planning', true], ['kit-planning-settings', true]],
    }, 'disclosure: is the disclosure controller registered?');
    await page.click('#kit-planning-settings .crudit-ui-disclosure__toggle');
    assert.equal(await page.$eval('#kit-planning > .crudit-ui-disclosure__toggle', (toggle) => toggle.getAttribute('aria-expanded')), 'true', 'closing a sub-menu closes its parent');

    // Printed: every panel open, no chevron.
    await page.emulateMediaType('print');
    const printed = await page.evaluate(() => ({
        closed: [...document.querySelectorAll('.crudit-ui-disclosure__panel')].filter((panel) => getComputedStyle(panel).display === 'none').length,
        chevrons: [...document.querySelectorAll('.crudit-ui-disclosure__chevron')].filter((chevron) => getComputedStyle(chevron).display !== 'none').length,
    }));
    await page.emulateMediaType(null);
    assert.deepEqual(printed, {closed: 0, chevrons: 0}, 'printed: a panel stays closed, or a chevron is printed');

    // History: the most recent entry open, the others closed; a click and Enter open one, the focus stays on its
    // button. The filter by author hides the other entries and announces how many are shown. Printed open.
    const historyState = () => page.evaluate(() => ({
        entries: [...document.querySelectorAll('#kit-history-timeline .crudit-ui-timeline__item')].map((item) => {
            const toggle = item.querySelector('.crudit-ui-timeline__toggle');
            const panel = document.getElementById(toggle.getAttribute('aria-controls'));

            return [item.id, item.checkVisibility(), toggle.getAttribute('aria-expanded'), getComputedStyle(panel).display !== 'none'];
        }),
        status: document.querySelector('#kit-history-timeline [aria-live]')?.textContent ?? null,
        focus: document.activeElement?.closest('.crudit-ui-timeline__item')?.id ?? null,
    }));
    assert.deepEqual((await historyState()).entries, [
        ['kit-history-3', true, 'true', true],
        ['kit-history-2', true, 'false', false],
        ['kit-history-1', true, 'false', false],
    ], 'history: the most recent entry open, the others closed');
    await page.click('#kit-history-2 .crudit-ui-timeline__toggle');
    await page.focus('#kit-history-1 .crudit-ui-timeline__toggle');
    await page.keyboard.press('Enter');
    let historyNow = await historyState();
    assert.deepEqual([historyNow.entries.map((entry) => entry[2]), historyNow.focus], [['true', 'true', 'true'], 'kit-history-1'], `history: a click and Enter open an entry, the focus on its button (${JSON.stringify(historyNow)})`);
    await page.selectOption('#kit-history-timeline-filter', 'Claire Martin');
    historyNow = await historyState();
    assert.deepEqual([historyNow.entries.map((entry) => entry[1]), historyNow.status], [[true, false, true], '2 entries shown.'], `history: the filter by author (${JSON.stringify(historyNow)})`);
    await page.selectOption('#kit-history-timeline-filter', '');
    assert.deepEqual((await historyState()).entries.map((entry) => entry[1]), [true, true, true], 'history: "All" shows every entry');
    // A value the browser puts back (Firefox on a reload, Back) without a change event: applied when the controller
    // connects again (the timeline moved out of the page and back, as a restored page connects its controllers). The
    // lang of the page is fr_FR, as an application writes it from its locale: refused by Intl, the count is announced all
    // the same (an error in the console fails the test)
    assert.equal(await page.$eval('#kit-history-timeline-filter', (select) => select.getAttribute('autocomplete')), 'off');
    const lang = await page.evaluate(() => document.documentElement.lang);
    await page.evaluate(() => {
        document.documentElement.lang = 'fr_FR';
        const timeline = document.getElementById('kit-history-timeline');
        document.getElementById('kit-history-timeline-filter').value = 'Karim Benali';
        const parent = timeline.parentNode;
        const next = timeline.nextSibling;
        timeline.remove();
        parent.insertBefore(timeline, next);
    });
    await page.waitForFunction(() => document.getElementById('kit-history-3').hidden, {timeout: 2000}).catch(() => null);
    historyNow = await historyState();
    assert.deepEqual([historyNow.entries.map((entry) => entry[1]), historyNow.status], [[false, true, false], '1 entry shown.'], `history: a value put back by the browser filters the entries (${JSON.stringify(historyNow)})`);
    // The first entry shown has no space above it (a gap, not a margin after a hidden entry)
    assert.equal(await page.$eval('#kit-history-2', (item) => item.offsetTop), 0, 'history: no space above the first entry shown');
    // fr_FR is read as fr-FR, not replaced by the language of the browser: 0 takes the singular, as in French (in
    // English, the plural)
    await page.evaluate(() => document.getElementById('kit-history-timeline-filter').insertAdjacentHTML('beforeend', '<option value="Nobody">Nobody</option>'));
    await page.selectOption('#kit-history-timeline-filter', 'Nobody');
    historyNow = await historyState();
    assert.deepEqual([historyNow.entries.map((entry) => entry[1]), historyNow.status], [[false, false, false], '0 entry shown.'], `history: the plural follows the lang fr_FR of the page (${JSON.stringify(historyNow)})`);
    await page.evaluate(() => document.querySelector('#kit-history-timeline-filter option[value="Nobody"]').remove());
    await page.evaluate((value) => { document.documentElement.lang = value; }, lang);
    await page.selectOption('#kit-history-timeline-filter', '');
    await page.click('#kit-history-2 .crudit-ui-timeline__toggle');
    await page.emulateMediaType('print');
    const historyPrinted = await page.evaluate(() => ({
        closed: [...document.querySelectorAll('.crudit-ui-timeline__panel')].filter((panel) => getComputedStyle(panel).display === 'none').length,
        chevrons: [...document.querySelectorAll('.crudit-ui-timeline__chevron')].filter((chevron) => getComputedStyle(chevron).display !== 'none').length,
    }));
    await page.emulateMediaType(null);
    assert.deepEqual(historyPrinted, {closed: 0, chevrons: 0}, 'history: printed open, without chevron');

    // Tabs on the keyboard: Tab reaches the selected tab only, the arrows select at once and loop, Home and End.
    // The address follows the tab without a new entry in the history, and a reload opens the same tab.
    await page.evaluate(() => {
        window.changes = [];
        document.addEventListener('2lenet--crudit-ui-bundle--tabs:change', (event) => window.changes.push(event.detail.id));
    });
    const history = await page.evaluate(() => window.history.length);
    await page.focus('#kit-tabs-tab-general');
    const selected = async () => page.evaluate(() => ({
        tab: document.querySelector('#kit-tabs [aria-selected="true"]').id,
        focus: document.activeElement.id,
        panels: [...document.querySelectorAll('#kit-tabs [role="tabpanel"]:not([hidden])')].map((panel) => panel.id),
    }));
    const path = [];
    for (const key of ['ArrowRight', 'End', 'ArrowRight', 'ArrowLeft', 'Home']) {
        await page.keyboard.press(key);
        path.push((await selected()).tab);
    }
    assert.deepEqual(path, ['kit-tabs-tab-parts', 'kit-tabs-tab-history', 'kit-tabs-tab-general', 'kit-tabs-tab-history', 'kit-tabs-tab-general'], 'tabs on the keyboard: is the tabs controller registered?');
    await page.click('#kit-tabs-tab-parts');
    assert.deepEqual(await selected(), {tab: 'kit-tabs-tab-parts', focus: 'kit-tabs-tab-parts', panels: ['kit-tabs-panel-parts']});
    assert.deepEqual(await page.evaluate(() => window.changes), ['parts', 'history', 'general', 'history', 'general', 'parts'], 'tabs: "change" is dispatched once per change');
    assert.deepEqual(await page.evaluate(() => [new URL(window.location.href).searchParams.get('kit-tab'), window.history.length]), ['parts', history], 'tabs: the address does not follow the tab, or the history grows');
    await page.reload({waitUntil: 'networkidle0'});
    assert.equal((await selected()).tab, 'kit-tabs-tab-parts', 'tabs: a reload does not open the tab of the address');

    // Tabs from a loop (content): the ids "1" and "01" are two tabs, one selected and one panel shown, by the address
    // and by a click.
    const areas = async () => page.evaluate(() => ({
        tabs: [...document.querySelectorAll('#kit-area [aria-selected="true"]')].map((tab) => tab.id),
        panels: [...document.querySelectorAll('#kit-area [role="tabpanel"]:not([hidden])')].map((panel) => panel.id),
    }));
    await page.goto(new URL('crudit-ui/kit?kit-area=01', url).href, {waitUntil: 'networkidle0'});
    assert.deepEqual(await areas(), {tabs: ['kit-area-tab-01'], panels: ['kit-area-panel-01']}, 'tabs from a loop: "01" of the address selects another tab too');
    await page.click('#kit-area-tab-1');
    assert.deepEqual(await areas(), {tabs: ['kit-area-tab-1'], panels: ['kit-area-panel-1']}, 'tabs from a loop: a click on "1" shows another panel too');

    // Right to left, → goes to the previous tab, as on the screen.
    await page.goto(new URL('crudit-ui/kit/ar', url).href, {waitUntil: 'networkidle0'});
    await page.focus('#kit-tabs-tab-general');
    await page.keyboard.press('ArrowRight');
    assert.equal((await selected()).tab, 'kit-tabs-tab-history', 'tabs right to left: → must go to the previous tab');

    // Dropdowns of the design kit (controller dropdown): Escape, the choice of an item, a disabled item, a click
    // outside and the focus leaving close it or not, and give the focus back to the button.
    await page.setViewport({width: 1280, height: 800});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    const menu = (id) => page.evaluate((menuId) => ({
        expanded: document.querySelector(`#${menuId} > button`).getAttribute('aria-expanded'),
        hidden: document.getElementById(`${menuId}-panel`).hidden,
        focus: document.activeElement?.closest('.crudit-ui-dropdown__panel') ? 'panel' : document.activeElement === document.querySelector(`#${menuId} > button`) ? 'button' : document.activeElement?.tagName,
    }), id);
    await page.click('#kit-menu > button');
    assert.deepEqual(await menu('kit-menu'), {expanded: 'true', hidden: false, focus: 'button'}, 'the dropdown does not open');
    await page.keyboard.press('Tab');
    assert.equal((await menu('kit-menu')).focus, 'panel', 'Tab does not go into the panel');
    await page.keyboard.press('Escape');
    assert.deepEqual(await menu('kit-menu'), {expanded: 'false', hidden: true, focus: 'button'}, 'Escape does not close the dropdown, or does not give the focus back');

    await page.click('#kit-menu > button');
    await page.click('#kit-menu-panel [aria-disabled="true"]');
    assert.equal((await menu('kit-menu')).hidden, false, 'a disabled item closes the dropdown');
    await page.click('#kit-menu-panel button.crudit-ui-menu__item:not([aria-disabled])');
    assert.deepEqual(await menu('kit-menu'), {expanded: 'false', hidden: true, focus: 'button'}, 'the choice of an item does not close the dropdown');

    // A link item is followed (with Turbo, the address changes a little after the click).
    await page.click('#kit-menu > button');
    await page.click('#kit-menu-panel a.crudit-ui-menu__item');
    await page.waitForFunction(() => location.hash === '#kit-menus', {timeout: 2000}).catch(() => null);
    assert.deepEqual([await page.evaluate(() => location.hash), (await menu('kit-menu')).hidden], ['#kit-menus', true], 'a link of a menu is not followed');

    // The focus given by the action of an item (a dialog it opens) is not taken back by the dropdown.
    await page.click('#kit-menu > button');
    const focusKept = await page.evaluate(() => {
        const field = document.body.appendChild(Object.assign(document.createElement('input'), {id: 'kit-menu-field', 'aria-label': 'Field'}));
        document.querySelectorAll('#kit-menu-panel button.crudit-ui-menu__item:not([aria-disabled])')[0].addEventListener('click', () => field.focus(), {once: true});
        document.querySelectorAll('#kit-menu-panel button.crudit-ui-menu__item:not([aria-disabled])')[0].click();
        const focus = document.activeElement === field;
        field.remove();

        return focus;
    });
    assert.equal(focusKept, true, 'the dropdown takes back the focus given by the action of an item');

    // Escape closes the dropdown, not the native dialog around it; the next one closes the dialog.
    const inDialog = await page.evaluate(async () => {
        const dialog = document.body.appendChild(Object.assign(document.createElement('dialog'), {id: 'kit-menu-dialog'}));
        dialog.setAttribute('aria-label', 'Dialog');
        dialog.append(document.getElementById('kit-menu-more'));
        await new Promise((resolve) => setTimeout(resolve));
        dialog.showModal();
        document.querySelector('#kit-menu-more > button').click();

        return document.getElementById('kit-menu-more-panel').hidden;
    });
    assert.equal(inDialog, false, 'the dropdown does not open in a dialog');
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => [document.getElementById('kit-menu-dialog').open, document.getElementById('kit-menu-more-panel').hidden]), [true, true], 'Escape in a dropdown closes the dialog around it');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.getElementById('kit-menu-dialog').open), false, 'Escape does not close the dialog');
    await page.reload({waitUntil: 'networkidle0'});

    // A dropdown in the panel of another one: the choice of one of its items closes it only, not the outer one.
    const nested = await page.evaluate(() => {
        document.getElementById('kit-menu-panel').append(document.getElementById('kit-menu-more'));

        return new Promise((resolve) => setTimeout(() => {
            document.querySelector('#kit-menu > button').click();
            document.querySelector('#kit-menu-more > button').click();
            document.querySelector('#kit-menu-more-panel .crudit-ui-menu__item').click();
            resolve({
                inner: document.getElementById('kit-menu-more-panel').hidden,
                outer: document.getElementById('kit-menu-panel').hidden,
                focus: document.activeElement === document.querySelector('#kit-menu-more > button'),
            });
        }));
    });
    assert.deepEqual(nested, {inner: true, outer: false, focus: true}, 'the choice in a dropdown inside another one closes the outer one');
    await page.reload({waitUntil: 'networkidle0'});

    // The markup of a project, without the class crudit-ui-dropdown: the choice of an item closes it all the same.
    const bare = await page.evaluate(() => {
        const root = document.getElementById('kit-menu-more');
        root.classList.remove('crudit-ui-dropdown');
        root.querySelector(':scope > button').click();
        root.querySelector('.crudit-ui-menu__item').click();

        return {closed: document.getElementById('kit-menu-more-panel').hidden, focus: document.activeElement === root.querySelector(':scope > button')};
    });
    assert.deepEqual(bare, {closed: true, focus: true}, 'the choice of an item does not close a dropdown without its class');
    await page.reload({waitUntil: 'networkidle0'});

    // An item that sends a form puts the button of the dropdown in loading, and back if the sending is cancelled.
    const submitted = await page.evaluate(async () => {
        const form = document.getElementById('kit-menu-form');
        const button = document.querySelector('#kit-menu-submit > button');
        form.addEventListener('submit', (event) => event.preventDefault(), {once: true});
        button.click();
        document.querySelector('#kit-menu-submit-panel button[type="submit"]').click();
        const busy = button.getAttribute('aria-busy');
        await new Promise((resolve) => setTimeout(resolve, 20));

        return {busy, after: button.getAttribute('aria-busy'), closed: document.getElementById('kit-menu-submit-panel').hidden};
    });
    assert.deepEqual(submitted, {busy: 'true', after: null, closed: true}, 'the button of the dropdown is not in loading while its item sends the form');

    // The demo of the kit: the form is sent to a route that answers 204, the button stays in loading; Reset reloads
    // the page. With Turbo, which sends the form, the button goes back to normal once the answer has come.
    const sendBusy = () => page.evaluate(() => document.querySelector('#kit-menu-submit > button').getAttribute('aria-busy'));
    const turbo = await page.evaluate(() => 'Turbo' in window);
    await page.evaluate(() => {
        window.demoStates = [];
        const button = document.querySelector('#kit-menu-submit > button');
        ['busy', 'idle'].forEach((state) => button.addEventListener(`2lenet--crudit-ui-bundle--button:${state}`, () => window.demoStates.push(state)));
    });
    await page.click('#kit-menu-submit > button');
    await page.click('#kit-menu-submit-panel button[type="submit"]');
    if (turbo) {
        await page.waitForFunction(() => window.demoStates.length === 2, {timeout: 5000}).catch(() => null);
        assert.deepEqual([await page.evaluate(() => window.demoStates), await sendBusy()], [['busy', 'idle'], null], 'the demo of the kit does not go back to normal once Turbo has sent the form');
    } else {
        assert.equal(await sendBusy(), 'true', 'the demo of the kit is not in loading');
    }
    await Promise.all([page.waitForNavigation({waitUntil: 'networkidle0'}), page.click('button[form="kit-menu-reset"]')]);
    assert.equal(await sendBusy(), null, 'Reset does not play the demo of the kit again');

    await page.click('#kit-menu > button');
    await page.mouse.click(5, 5);
    assert.equal((await menu('kit-menu')).hidden, true, 'a click outside does not close the dropdown');

    // The focus leaving the panel closes it: Tab from its last item. Opened with the keyboard, as a user who tabs.
    await page.focus('#kit-menu-more > button');
    await page.keyboard.press('Enter');
    assert.equal((await menu('kit-menu-more')).hidden, false, 'Enter does not open the dropdown');
    await page.focus('#kit-menu-more-panel li:last-child .crudit-ui-menu__item');
    await page.keyboard.press('Tab');
    assert.equal((await menu('kit-menu-more')).hidden, true, 'the focus leaving the dropdown does not close it');

    // Floating, in a container that scrolls: in position fixed, whole on the screen, not cut by its container.
    // Its button is brought on the screen first, as a user scrolls before clicking: page.click() scrolls and clicks
    // in the same frame, and the event "scroll", which closes a floating dropdown, would come after the opening (with
    // Turbo, Reset does not keep the anchor: the page is back at the top).
    await page.$eval('#kit-menu-floating-1 > button', (button) => button.scrollIntoView({block: 'center'}));
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.click('#kit-menu-floating-1 > button');
    const floating = await page.evaluate(() => {
        const panel = document.getElementById('kit-menu-floating-1-panel');
        const rect = panel.getBoundingClientRect();
        const scroller = panel.closest('.crudit-ui-kit__scroller').getBoundingClientRect();

        return {position: getComputedStyle(panel).position, inside: rect.left >= 0 && rect.right <= innerWidth, outOfScroller: rect.bottom > scroller.bottom || rect.right > scroller.right || rect.left < scroller.left};
    });
    assert.deepEqual(floating, {position: 'fixed', inside: true, outOfScroller: true}, 'the floating dropdown is not placed');
    // A resize of the window (the virtual keyboard of a phone) keeps it open, next to its button. Its height only: a
    // new width reflows the page, which scrolls (on a phone, the scroll closes the panel).
    await page.setViewport({width: await page.evaluate(() => innerWidth), height: 700});
    await new Promise((resolve) => setTimeout(resolve, 100));
    const followed = await page.evaluate(() => {
        const button = document.querySelector('#kit-menu-floating-1 > button').getBoundingClientRect();
        const panel = document.getElementById('kit-menu-floating-1-panel');

        const rect = panel.getBoundingClientRect();

        // Below its button, or above when there is more room there.
        return {open: !panel.hidden, near: Math.abs(rect.top - button.bottom) < 10 || Math.abs(rect.bottom - button.top) < 10};
    });
    assert.deepEqual(followed, {open: true, near: true}, 'a resize of the window closes the floating dropdown, or leaves it away from its button');
    await page.keyboard.press('Escape');
    await page.setViewport({width: 1280, height: 800});

    // Followed while the focus is in it, the floating panel closes when its button leaves the screen, unless a field
    // of the panel has the focus (the virtual keyboard).
    const scrolledAway = (withField) => page.evaluate(async (field) => {
        const frame = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
        const root = document.getElementById('kit-menu-floating-1');
        root.scrollIntoView({block: 'center'});
        await frame();
        root.querySelector(':scope > button').click();
        const panel = document.getElementById('kit-menu-floating-1-panel');
        const input = field ? panel.appendChild(Object.assign(document.createElement('input'), {'aria-label': 'Search'})) : null;
        (input ?? panel.querySelector('.crudit-ui-menu__item')).focus();
        // Up: the button is near the end of the page.
        window.scrollBy(0, -window.innerHeight);
        await frame();
        await frame();
        const open = !panel.hidden;
        input?.remove();
        root.querySelector(':scope > button').focus();
        if (open) {
            root.querySelector(':scope > button').click();
        }

        return open;
    }, withField);
    assert.equal(await scrolledAway(false), false, 'a followed panel stays open when its button leaves the screen');
    assert.equal(await scrolledAway(true), true, 'a followed panel closes while a field of the panel has the focus');

    // Tooltip: shown on hover, hidden by Escape until the pointer moves (controller tooltip).
    const tooltip = () => page.evaluate(() => getComputedStyle(document.querySelector('.crudit-ui-kit__tooltips .crudit-ui-tooltip')).visibility);
    // visibility follows the transition of the opacity: waited for.
    const settled = (visibility) => page.waitForFunction((v) => getComputedStyle(document.querySelector('.crudit-ui-kit__tooltips .crudit-ui-tooltip')).visibility === v, {timeout: 3000}, visibility).then(() => visibility, () => tooltip());
    // The hover only exists with a mouse: a phone shows a tooltip by the focus only (tested below).
    if (await page.evaluate(() => matchMedia('(hover: hover)').matches)) {
        assert.equal(await tooltip(), 'hidden');
        await page.hover('.crudit-ui-kit__tooltips .crudit-ui-tooltip-host button');
        assert.equal(await settled('visible'), 'visible', 'the tooltip is not shown on hover');
        await page.keyboard.press('Escape');
        assert.equal(await settled('hidden'), 'hidden', 'Escape does not hide the tooltip');
        const box = await (await page.$('.crudit-ui-kit__tooltips .crudit-ui-tooltip-host button')).boundingBox();
        await page.mouse.move(box.x + 2, box.y + 2);
        assert.equal(await settled('visible'), 'visible', 'the tooltip does not come back when the pointer moves');
    }

    // A floating tooltip follows its host when the page scrolls. Shown by the focus: the pointer, which does not move,
    // would leave the host as the page scrolls.
    await page.focus('.crudit-ui-kit__tooltips .crudit-ui-tooltip-host:has(.crudit-ui-tooltip--floating) button');
    const gap = () => page.evaluate(() => {
        const host = document.querySelector('.crudit-ui-kit__tooltips .crudit-ui-tooltip-host:has(.crudit-ui-tooltip--floating)');

        return Math.round(host.querySelector('.crudit-ui-tooltip').getBoundingClientRect().top - host.getBoundingClientRect().top);
    });
    // Placed once shown (it is not before: the transition of the opacity).
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.crudit-ui-kit__tooltips .crudit-ui-tooltip-host:has(.crudit-ui-tooltip--floating) .crudit-ui-tooltip')).visibility === 'visible', {timeout: 2000});
    // The focus may scroll the page to the host, and WebKit on a phone tells it late: the tooltip is placed again (the
    // event of a scroll, then two frames) before its gap is measured, or the gap measured is the one before that scroll.
    await page.evaluate(() => new Promise((resolve) => {
        window.dispatchEvent(new Event('scroll'));
        requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    const before = await gap();
    const scrolled = await page.evaluate(() => {
        const top = window.scrollY;
        window.scrollBy(0, 40);

        return window.scrollY - top;
    });
    assert.equal(scrolled, 40, 'the page does not scroll: the test of the floating tooltip checks nothing');
    // Placed once per frame; WebKit on a phone sends the event of the scroll about a second late: waited for.
    for (let wait = 0; (await gap()) !== before && wait < 80; wait++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
    assert.equal(await gap(), before, 'a floating tooltip does not follow its host when the page scrolls');

    // Dialogs of the design kit (controller dialog): opened modal by a button (commandfor), the focus on the element
    // with autofocus, kept in the dialog, given back to the button by Escape, the close button and the backdrop.
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    const dialog = (id) => page.evaluate((dialogId) => {
        const element = document.getElementById(dialogId);

        return {
            open: element.open,
            modal: element.matches(':modal'),
            focus: element.contains(document.activeElement) ? document.activeElement.textContent.trim() || document.activeElement.id : document.activeElement?.id,
            locked: getComputedStyle(document.documentElement).overflow === 'hidden',
        };
    }, id);
    const openDialog = async (opener, id) => {
        await page.click(`#${opener}`);
        await page.waitForFunction((dialogId) => document.getElementById(dialogId).open, {timeout: 3000}, id);
    };
    await openDialog('kit-dialog-confirm-open', 'kit-dialog-confirm');
    assert.deepEqual(await dialog('kit-dialog-confirm'), {open: true, modal: true, focus: 'Cancel', locked: true}, 'the confirmation is not opened modal, with the focus on Cancel');
    // Tab never reaches the page under the dialog (the browser may give the focus to its own interface on the way).
    const tabbed = [];
    for (let index = 0; index < 5; index++) {
        await page.keyboard.press('Tab');
        tabbed.push(await page.evaluate(() => document.getElementById('kit-dialog-confirm').contains(document.activeElement) || document.activeElement === document.body));
    }
    assert.deepEqual(tabbed, [true, true, true, true, true], 'the focus leaves the dialog');
    await page.keyboard.press('Escape');
    assert.deepEqual(await dialog('kit-dialog-confirm'), {open: false, modal: false, focus: 'kit-dialog-confirm-open', locked: false}, 'Escape does not close the dialog, or does not give the focus back');

    // The buttons of the footer close it (command="close"), with their value; the close button and the backdrop too.
    await openDialog('kit-dialog-confirm-open', 'kit-dialog-confirm');
    await page.click('#kit-dialog-confirm .crudit-ui-dialog__footer .crudit-ui-btn--danger');
    assert.deepEqual([await page.evaluate(() => document.getElementById('kit-dialog-confirm').returnValue), (await dialog('kit-dialog-confirm')).focus], ['delete', 'kit-dialog-confirm-open'], 'a button of the footer does not close the dialog');
    await openDialog('kit-dialog-confirm-open', 'kit-dialog-confirm');
    await page.click('#kit-dialog-confirm .crudit-ui-dialog__close');
    assert.deepEqual(await dialog('kit-dialog-confirm'), {open: false, modal: false, focus: 'kit-dialog-confirm-open', locked: false}, 'the close button does not close the dialog');
    await openDialog('kit-dialog-confirm-open', 'kit-dialog-confirm');
    await page.mouse.click(5, 5);
    assert.equal((await dialog('kit-dialog-confirm')).open, false, 'a click on the backdrop does not close the dialog');
    // A click in the dialog, or a press in it released on the backdrop (a selection of text), keeps it open.
    await openDialog('kit-dialog-confirm-open', 'kit-dialog-confirm');
    const titleBox = await (await page.$('#kit-dialog-confirm .crudit-ui-dialog__title')).boundingBox();
    await page.mouse.click(titleBox.x + 2, titleBox.y + 2);
    await page.mouse.move(titleBox.x + 2, titleBox.y + 2);
    await page.mouse.down();
    await page.mouse.move(5, 5);
    await page.mouse.up();
    assert.equal((await dialog('kit-dialog-confirm')).open, true, 'a click in the dialog, or a selection that ends on the backdrop, closes it');

    // A project keeps it open by cancelling "cancel" (a form with changes): close button and backdrop. Real clicks:
    // Chrome makes "cancel" of requestClose() cancelable only after an action of the user.
    await page.evaluate(() => {
        window.kitKeep = (event) => event.preventDefault();
        document.getElementById('kit-dialog-confirm').addEventListener('cancel', window.kitKeep);
    });
    await page.click('#kit-dialog-confirm .crudit-ui-dialog__close');
    const keptByButton = (await dialog('kit-dialog-confirm')).open;
    await page.mouse.click(5, 5);
    const keptByBackdrop = (await dialog('kit-dialog-confirm')).open;
    await page.evaluate(() => document.getElementById('kit-dialog-confirm').removeEventListener('cancel', window.kitKeep));
    await page.click('#kit-dialog-confirm .crudit-ui-dialog__close');
    assert.deepEqual([keptByButton, keptByBackdrop, (await dialog('kit-dialog-confirm')).open], [true, true, false], 'the close button or the backdrop does not fire a cancelable "cancel"');

    // Events of the controller, and the focus put on <main> when the button that opened the dialog is gone.
    const lost = await page.evaluate(async () => {
        const events = [];
        const element = document.getElementById('kit-dialog-confirm');
        element.addEventListener('2lenet--crudit-ui-bundle--dialog:open', () => events.push('open'));
        element.addEventListener('2lenet--crudit-ui-bundle--dialog:close', () => events.push('close'));
        const main = document.body.appendChild(document.createElement('main'));
        const opener = main.appendChild(Object.assign(document.createElement('button'), {type: 'button', textContent: 'Delete'}));
        opener.focus();
        element.showModal();
        opener.remove();
        element.close();
        await new Promise((resolve) => setTimeout(resolve, 20));
        const focus = document.activeElement === main;
        const outline = getComputedStyle(main).outlineStyle;
        main.remove();

        return {events, focus, outline};
    });
    assert.deepEqual(lost, {events: ['open', 'close'], focus: true, outline: 'none'}, 'the events of the dialog, or the focus put on <main> (without a ring) when its button is gone');

    // A form method="dialog" closes it; its submit button does not stay in loading (nothing is sent).
    await openDialog('kit-dialog-form-open', 'kit-dialog-form');
    assert.equal((await dialog('kit-dialog-form')).focus, 'Close', 'without autofocus, the focus does not go to the first focusable element');
    await page.click('#kit-dialog-form .crudit-ui-btn--primary');
    assert.equal((await dialog('kit-dialog-form')).open, true, 'the dialog closes with a required field empty');
    // A list with search at the bottom of the dialog: its list is whole on the screen, not cut by the body that
    // scrolls; of 300 choices of the page, the first 50 are shown, then a line that tells how many there are.
    await page.focus('#kit-dialog-technician');
    await page.waitForFunction(() => !document.getElementById('kit-dialog-technician_listbox').hidden, {timeout: 2000}).catch(() => null);
    const technicians = await page.evaluate(() => {
        const list = document.getElementById('kit-dialog-technician_listbox');
        const rect = list.getBoundingClientRect();
        const field = document.getElementById('kit-dialog-technician').closest('.crudit-ui-combobox__field').getBoundingClientRect();
        const middle = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(rect.height, 40) / 2);

        return {
            options: list.querySelectorAll('[role="option"]').length,
            message: list.querySelector('[data-message]')?.textContent ?? null,
            onScreen: rect.top >= 0 && rect.bottom <= window.innerHeight && rect.height > 40,
            onTop: list.contains(middle),
            width: Math.round(rect.width) === Math.round(field.width),
        };
    });
    assert.deepEqual(
        {options: technicians.options, message: technicians.message, onScreen: technicians.onScreen, onTop: technicians.onTop, width: technicians.width},
        {options: 50, message: 'First 50 results of 300: refine the search.', onScreen: true, onTop: true, width: true},
        'the list of a dialog is cut, or a long list of the page is not limited to 50 choices',
    );
    await page.keyboard.type('299');
    await page.waitForFunction(() => document.querySelectorAll('#kit-dialog-technician_listbox [role="option"]').length === 1, {timeout: 2000}).catch(() => null);
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.evaluate(() => ({
        message: document.querySelector('#kit-dialog-technician_listbox [data-message]')?.textContent ?? null,
        value: document.querySelector('.crudit-ui-combobox:has(#kit-dialog-technician) select').value,
        open: document.getElementById('kit-dialog-form').open,
    })), {message: null, value: 't299', open: true}, 'the search does not narrow a long list, or Enter closes the dialog');
    // fill() takes the ISO format of a date field in every engine (typing the digits depends on the browser).
    await page.fill('#kit-dialog-date', '2026-12-12');
    await page.click('#kit-dialog-form .crudit-ui-btn--primary');
    const submittedForm = await page.evaluate(() => ({
        open: document.getElementById('kit-dialog-form').open,
        busy: document.querySelector('#kit-dialog-form .crudit-ui-btn--primary').getAttribute('aria-busy'),
        focus: document.activeElement.id,
    }));
    assert.deepEqual(submittedForm, {open: false, busy: null, focus: 'kit-dialog-form-open'}, 'the form method="dialog" does not close the dialog, or leaves its button in loading');

    // The drawer: on the inline end side, the whole height; Escape closes its dropdown first, then the drawer.
    const drawer = async () => {
        await openDialog('kit-drawer-open', 'kit-drawer');
        await page.waitForFunction(() => getComputedStyle(document.getElementById('kit-drawer')).translate === 'none', {timeout: 3000});

        return page.evaluate(() => {
            const rect = document.getElementById('kit-drawer').getBoundingClientRect();

            return {end: document.dir === 'rtl' ? Math.round(rect.left) === 0 : Math.round(rect.right) === document.documentElement.clientWidth, height: Math.round(rect.height) === innerHeight};
        });
    };
    assert.deepEqual(await drawer(), {end: true, height: true}, 'the drawer is not on the inline end side, on the whole height');
    await page.click('#kit-drawer-saved > button');
    await page.keyboard.press('Escape');
    assert.deepEqual([(await dialog('kit-drawer')).open, await page.evaluate(() => document.getElementById('kit-drawer-saved-panel').hidden)], [true, true], 'Escape in a dropdown closes the drawer around it');
    await page.keyboard.press('Escape');
    assert.equal((await dialog('kit-drawer')).open, false, 'Escape does not close the drawer');
    // A list with search that opens while the drawer slides in (a transform, the reference of position: fixed during
    // the animation only): once the drawer is in place, the list is under its field again.
    await page.evaluate(() => {
        document.getElementById('kit-drawer-open').click();
        document.getElementById('kit-drawer-status').focus();
    });
    await page.waitForFunction(() => getComputedStyle(document.getElementById('kit-drawer')).translate === 'none' && !document.getElementById('kit-drawer-status_listbox').hidden, {timeout: 3000});
    const drawerList = await page.evaluate(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const list = document.getElementById('kit-drawer-status_listbox').getBoundingClientRect();
        const field = document.getElementById('kit-drawer-status').closest('.crudit-ui-combobox__field').getBoundingClientRect();

        return {
            focus: document.activeElement.id,
            left: Math.round(list.left) === Math.round(field.left),
            nextToField: Math.abs(list.top - field.bottom - 4) < 2 || Math.abs(field.top - list.bottom - 4) < 2,
        };
    });
    assert.deepEqual(drawerList, {focus: 'kit-drawer-status', left: true, nextToField: true}, `the list opened while the drawer slides in stays shifted (${JSON.stringify(drawerList)})`);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    assert.equal((await dialog('kit-drawer')).open, false, 'Escape does not close the list, then the drawer');

    // The value "open": shown modal when the dialog connects (a form sent back with its errors).
    const atLoad = await page.evaluate(async () => {
        const element = document.getElementById('kit-dialog-preview').cloneNode(true);
        element.id = 'kit-dialog-at-load';
        element.classList.remove('crudit-ui-kit__dialog');
        element.setAttribute('data-2lenet--crudit-ui-bundle--dialog-open-value', 'true');
        document.body.append(element);
        await new Promise((resolve) => setTimeout(resolve, 20));
        const state = {modal: element.matches(':modal'), value: element.hasAttribute('data-2lenet--crudit-ui-bundle--dialog-open-value')};
        // Set again on the element, connected (a morph of Turbo).
        element.close();
        element.setAttribute('data-2lenet--crudit-ui-bundle--dialog-open-value', 'true');
        await new Promise((resolve) => setTimeout(resolve, 20));
        state.morphed = element.matches(':modal');
        element.remove();

        return state;
    });
    assert.deepEqual(atLoad, {modal: true, value: false, morphed: true}, 'the value "open" does not show the dialog when it connects, or when it is set again');

    // Accessibility of the open dialogs, and the drawer in right to left.
    const auditOpen = async (path, opener, id) => {
        await page.goto(new URL(path, url).href, {waitUntil: 'networkidle0'});
        await openDialog(opener, id);
        // Once opened: during its animation, the colours are blended with the backdrop.
        await page.waitForFunction((dialogId) => document.getElementById(dialogId).getAnimations().length === 0, {timeout: 3000}, id);
        await page.addScriptTag({content: axeSource});
        const violations = await page.evaluate(async () => (await window.axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})).violations
            .map((violation) => `${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(', ')}): ${violation.help}`));
        assert.deepEqual(violations, [], `accessibility of the dialog ${id} open`);
    };
    await auditOpen('crudit-ui/kit', 'kit-dialog-confirm-open', 'kit-dialog-confirm');
    await auditOpen('crudit-ui/kit', 'kit-drawer-open', 'kit-drawer');
    await page.goto(new URL('crudit-ui/kit/ar', url).href, {waitUntil: 'networkidle0'});
    assert.deepEqual(await drawer(), {end: true, height: true}, 'the drawer is not on the inline end side in right to left');

    // Toasts of the design kit (controller toasts). Those of the page (?toast=, as flash messages after a redirect),
    // announced a little after the load, by the polite or the assertive live region.
    await page.setViewport({width: 1280, height: 800});
    const toasts = () => page.evaluate(() => Array.from(document.querySelectorAll('#kit-toasts-region > .crudit-ui-toast'))
        .map((toast) => toast.querySelector('.crudit-ui-toast__message').textContent));
    const announced = (live) => page.evaluate((target) => document.querySelector(`#kit-toasts-region [data-2lenet--crudit-ui-bundle--toasts-target="${target}"]`).textContent, live);
    await page.goto(new URL('crudit-ui/kit?toast=success', url).href, {waitUntil: 'networkidle0'});
    assert.deepEqual(await toasts(), ['Success: The visit V-0412 is saved.']);
    await page.waitForFunction(() => document.querySelector('#kit-toasts-region [aria-live="polite"]').textContent !== '', {timeout: 2000});
    assert.deepEqual([await announced('polite'), await announced('assertive')], ['Success: The visit V-0412 is saved.', ''], 'a toast of the page is not announced');
    // On the top inline end side.
    const place = () => page.evaluate(() => {
        const rect = document.getElementById('kit-toasts-region').getBoundingClientRect();
        const width = document.documentElement.clientWidth;

        return {top: rect.top > 0 && rect.top < 120, end: document.dir === 'rtl' ? rect.left < 40 : width - rect.right < 40, width: Math.round(rect.width)};
    });
    assert.deepEqual(await place(), {top: true, end: true, width: 448}, 'the toasts are not on the top inline end side');

    // Five toasts: four kept, the oldest that is not an error goes; an error is announced at once (assertive).
    await page.goto(new URL('crudit-ui/kit?toast=all', url).href, {waitUntil: 'networkidle0'});
    assert.deepEqual(await toasts(), [
        'Error: The server refused the record. Try again later.',
        'Information: The export has started: you will be told when it is ready.',
        'Warning: The visit is saved, but its planned date is 5 days late.',
        'Success: The visit V-0412 is saved.',
    ], 'beyond four toasts, the oldest that is not an error does not go');
    await page.waitForFunction(() => document.querySelector('#kit-toasts-region [aria-live="assertive"]').textContent !== '', {timeout: 2000});
    assert.equal(await announced('assertive'), 'Error: The server refused the record. Try again later.', 'an error is not announced at once');
    await page.addScriptTag({content: axeSource});
    const toastViolations = await page.evaluate(async () => (await window.axe.run(document.getElementById('kit-toasts-region'), {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})).violations.map((violation) => violation.id));
    assert.deepEqual(toastViolations, [], 'accessibility of the toasts');

    // The JavaScript of the page: the event crudit-ui:toast, a text never read as HTML. With a short duration: removed
    // after it, except an error, and not while the pointer is on the region.
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    const show = (detail) => page.evaluate((toast) => document.dispatchEvent(new CustomEvent('crudit-ui:toast', {detail: toast})), detail);
    await page.evaluate(() => document.getElementById('kit-toasts-region').setAttribute('data-2lenet--crudit-ui-bundle--toasts-duration-value', '1500'));
    await show({message: '<b>Saved</b>', tone: 'success'});
    await show({message: 'Refused.', tone: 'danger'});
    assert.deepEqual(await toasts(), ['Success: <b>Saved</b>', 'Error: Refused.'], 'the event crudit-ui:toast does not show a toast');
    assert.equal(await page.$('#kit-toasts-region b'), null, 'the message of a toast is read as HTML');
    // Once they have slid in: the pointer on the middle of a toast, not in the gap between two.
    await page.waitForFunction(() => document.getElementById('kit-toasts-region').getAnimations({subtree: true}).length === 0, {timeout: 3000});
    const errorBox = await (await page.$('#kit-toasts-region .crudit-ui-toast--danger')).boundingBox();
    await page.mouse.move(errorBox.x + errorBox.width / 2, errorBox.y + errorBox.height / 2);
    await new Promise((resolve) => setTimeout(resolve, 2000));
    assert.equal((await toasts()).length, 2, 'a toast is removed while the pointer is on the region');
    await page.mouse.move(5, 5);
    await page.waitForFunction(() => document.querySelectorAll('#kit-toasts-region > .crudit-ui-toast').length === 1, {timeout: 3000});
    assert.deepEqual(await toasts(), ['Error: Refused.'], 'a toast is not removed after its duration, or an error is');

    // Sent while no region is connected (a region loaded later): it waits, and the region shows it when it connects.
    await page.evaluate(async () => {
        const region = document.getElementById('kit-toasts-region');
        const place = document.createComment(' kit-toasts-region ');
        region.replaceWith(place);
        // Stimulus disconnects the region on the next mutation records
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        document.dispatchEvent(new CustomEvent('crudit-ui:toast', {detail: {message: 'Sent early.', tone: 'success'}}));
        place.replaceWith(region);
    });
    await page.waitForFunction(() => Array.from(document.querySelectorAll('#kit-toasts-region > .crudit-ui-toast')).some((toast) => toast.textContent.includes('Sent early.')), {timeout: 3000});
    await page.evaluate(() => Array.from(document.querySelectorAll('#kit-toasts-region > .crudit-ui-toast')).filter((toast) => toast.textContent.includes('Sent early.')).forEach((toast) => toast.remove()));
    assert.deepEqual(await toasts(), ['Error: Refused.'], 'the region keeps its other toasts');
    // Forgotten when Turbo starts a visit: it was for the page left.
    await page.evaluate(async () => {
        const region = document.getElementById('kit-toasts-region');
        const place = document.createComment(' kit-toasts-region ');
        region.replaceWith(place);
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        document.dispatchEvent(new CustomEvent('crudit-ui:toast', {detail: {message: 'Sent before the visit.', tone: 'success'}}));
        document.dispatchEvent(new CustomEvent('turbo:visit', {detail: {url: location.href, action: 'advance'}}));
        place.replaceWith(region);
    });
    // Time for the region to connect again and show what waited (nothing here)
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.deepEqual(await toasts(), ['Error: Refused.'], 'a message sent before a visit of Turbo is shown after it');

    // Closed by its button, from the keyboard: the focus goes to the next toast, then to the container.
    await show({message: 'Started.', tone: 'info', persistent: true});
    await page.focus('#kit-toasts-region .crudit-ui-toast--danger .crudit-ui-toast__close');
    await page.keyboard.press('Enter');
    const afterClose = await page.evaluate(() => [document.activeElement.closest('.crudit-ui-toast')?.querySelector('.crudit-ui-toast__message').textContent, document.querySelectorAll('#kit-toasts-region > .crudit-ui-toast').length]);
    assert.deepEqual(afterClose, ['Information: Started.', 1], 'the close button does not remove the toast, or the focus is lost');
    await page.keyboard.press('Enter');
    assert.deepEqual(await page.evaluate(() => [document.activeElement.className, document.querySelectorAll('#kit-toasts-region > .crudit-ui-toast').length]), ['crudit-ui-kit', 0], 'the focus is lost when the last toast is closed');

    // A toast added while a modal dialog is open is shown in it (the page under it is inert): seen, read and closed;
    // the region goes back to its place when the dialog closes. Sent during the opening of the dialog: moved once it
    // is over, not placed and cut by the dialog. The live regions are emptied when the region moves (read again).
    await show({message: 'Kept.', tone: 'info', persistent: true});
    await page.waitForFunction(() => document.querySelector('#kit-toasts-region [aria-live="polite"]').textContent.includes('Kept.'), {timeout: 2000});
    await openDialog('kit-dialog-confirm-open', 'kit-dialog-confirm');
    await show({message: 'Not deleted.', tone: 'danger'});
    await page.waitForFunction(() => document.querySelector('#kit-toasts-region [aria-live="assertive"]').textContent.includes('Not deleted.'), {timeout: 2000});
    assert.deepEqual([await announced('polite'), await announced('assertive')], ['', 'Error: Not deleted.'], 'the live regions are not emptied when the region moves');
    assert.deepEqual(await place(), {top: true, end: true, width: 448}, 'a toast sent during the opening of a dialog is not in its place');
    await page.evaluate(() => document.querySelector('#kit-toasts-region .crudit-ui-toast--info').remove());
    const toastInDialog = await page.evaluate(() => {
        const toast = document.querySelector('#kit-toasts-region .crudit-ui-toast');
        const rect = toast.getBoundingClientRect();

        return {
            moved: document.getElementById('kit-dialog-confirm').contains(toast),
            shown: toast.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)),
        };
    });
    assert.deepEqual(toastInDialog, {moved: true, shown: true}, 'a toast added while a dialog is open is not shown in it');
    const tree = JSON.stringify(await page.accessibility.snapshot());
    assert.ok(tree.includes('Error: Not deleted.'), 'a toast in a dialog is not in the accessibility tree');
    await page.click('#kit-toasts-region .crudit-ui-toast__close');
    assert.equal((await dialog('kit-dialog-confirm')).open, true, 'closing a toast closes the dialog');
    await show({message: 'Saved.', tone: 'success', persistent: true});
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('kit-toasts-region').parentElement.closest('#kit-toasts'), {timeout: 3000});
    assert.deepEqual(await toasts(), ['Success: Saved.'], 'the region does not go back to its place with its toasts');

    // Removed with the dialog it is in (a row deleted with its dialog): back in its place. Emptied before Turbo
    // caches the page.
    await openDialog('kit-dialog-form-open', 'kit-dialog-form');
    await show({message: 'Postponed.', tone: 'success', persistent: true});
    await page.waitForFunction(() => document.getElementById('kit-dialog-form').contains(document.getElementById('kit-toasts-region')), {timeout: 3000});
    await page.evaluate(() => document.getElementById('kit-dialog-form').remove());
    await page.waitForFunction(() => document.getElementById('kit-toasts-region')?.parentElement.closest('#kit-toasts'), {timeout: 3000});
    assert.deepEqual(await toasts(), ['Success: Saved.', 'Success: Postponed.'], 'the region is lost with the dialog it was in');
    await page.evaluate(() => document.dispatchEvent(new Event('turbo:before-cache')));
    assert.deepEqual(await toasts(), [], 'the toasts are not removed before Turbo caches the page');

    // Two regions (a page that adds its own to a layout that has one): the first one of the page takes the event,
    // the one in the open dialog while it is open, whatever the order of their listeners.
    await page.evaluate(() => {
        const first = document.getElementById('kit-toasts-region').cloneNode(true);
        first.id = 'kit-toasts-first';
        document.body.prepend(first);
    });
    const regionOf = async (detail) => {
        await show(detail);

        return page.evaluate(() => Array.from(document.querySelectorAll('.crudit-ui-toasts > .crudit-ui-toast')).map((toast) => `${toast.parentElement.id}: ${toast.querySelector(".crudit-ui-toast__message").textContent.trim()}`));
    };
    assert.deepEqual(await regionOf({message: null, persistent: true}), ['kit-toasts-first: Information:'], 'the first region of the page does not take the event, or a message null is shown');
    await openDialog('kit-dialog-confirm-open', 'kit-dialog-confirm');
    assert.deepEqual(await regionOf({message: 'In the dialog.', persistent: true}), ['kit-toasts-first: Information:', 'kit-toasts-first: Information: In the dialog.'], 'the region of the page does not take the event while a dialog is open');
    await page.waitForFunction(() => document.getElementById('kit-dialog-confirm').contains(document.getElementById('kit-toasts-first')), {timeout: 3000});
    // A toast at once after the dialog closes (the success of a confirmation): the event "close" of the dialog, which
    // puts the region back, comes later. The region still takes it, and goes back to be shown.
    await page.evaluate(() => document.querySelectorAll('.crudit-ui-toasts > .crudit-ui-toast').forEach((toast) => toast.remove()));
    const atClose = await page.evaluate(() => {
        document.getElementById('kit-dialog-confirm').close();
        document.dispatchEvent(new CustomEvent('crudit-ui:toast', {detail: {message: 'Again.', persistent: true}}));

        return Array.from(document.querySelectorAll('.crudit-ui-toasts > .crudit-ui-toast')).map((toast) => toast.parentElement.id);
    });
    assert.deepEqual(atClose, ['kit-toasts-first'], 'the region that takes the event changes once a dialog has opened, or when it closes');
    await page.waitForFunction(() => !document.getElementById('kit-toasts-first').closest('dialog'), {timeout: 3000});
    assert.deepEqual(await page.evaluate(() => document.body.firstElementChild.id), 'kit-toasts-first', 'the region does not go back to its place');
    await page.evaluate(() => document.getElementById('kit-toasts-first').remove());

    // Right to left: on the top left; on a phone: the whole width, less the margins.
    await page.goto(new URL('crudit-ui/kit/ar?toast=success', url).href, {waitUntil: 'networkidle0'});
    assert.deepEqual(await place(), {top: true, end: true, width: 448}, 'the toasts are not on the inline end side in right to left');
    await page.setViewport({width: 360, height: 740, isMobile: true, hasTouch: true});
    await page.goto(new URL('crudit-ui/kit?toast=success', url).href, {waitUntil: 'networkidle0'});
    assert.deepEqual(await place(), {top: true, end: true, width: 328}, 'the toasts do not take the width of a phone');

    // Command palette (controller command-palette): opened by Ctrl K or by its button, results by groups from the server,
    // opened only once chosen.
    await page.setViewport({width: 1280, height: 800});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    const palette = () => page.evaluate(() => {
        const dialog = document.getElementById('kit-search-dialog');
        const input = dialog.querySelector('input');

        return {
            open: dialog.open,
            focus: document.activeElement === input,
            value: input.value,
            expanded: input.getAttribute('aria-expanded'),
            active: input.getAttribute('aria-activedescendant'),
            groups: Array.from(dialog.querySelectorAll('[role="group"]')).map((group) => group.querySelector('p').textContent),
            options: Array.from(dialog.querySelectorAll('[role="option"]')).map((option) => `${option.querySelector('.crudit-ui-palette__title').textContent}${option.getAttribute('aria-selected') === 'true' ? '*' : ''}`),
            marked: Array.from(dialog.querySelectorAll('mark')).map((mark) => mark.textContent),
            help: !dialog.querySelector('.crudit-ui-palette__help').hidden,
            message: dialog.querySelector('.crudit-ui-palette__message').hidden ? null : dialog.querySelector('.crudit-ui-palette__message').textContent,
            status: dialog.querySelector('[role="status"]').textContent,
        };
    });
    const typed = async (text) => {
        await page.keyboard.type(text);
        await page.waitForFunction(() => document.querySelector('#kit-search-dialog [role="option"], #kit-search-dialog .crudit-ui-palette__message:not([hidden])'), {timeout: 3000});
    };
    assert.equal((await palette()).open, false);
    await page.keyboard.down('Control');
    await page.keyboard.press('k');
    await page.keyboard.up('Control');
    assert.deepEqual(
        (({open, focus, help}) => ({open, focus, help}))(await palette()),
        {open: true, focus: true, help: true},
        'Ctrl K does not open the palette, or the focus is not in the field',
    );
    // Under the minimum, nothing is asked.
    let asked = 0;
    const count = (request) => request.url().includes('/crudit-ui/kit-search') && asked++;
    page.on('request', count);
    await page.keyboard.type('m');
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(asked, 0, 'a request is sent under the minimum of characters');
    await typed('ar');
    assert.deepEqual(
        (({groups, options, marked, expanded, help}) => ({groups, options, marked, expanded, help}))(await palette()),
        {groups: ['Clients'], options: ['Boulangerie Martin*'], marked: ['Mar'], expanded: 'true', help: false},
        'the results are not shown by groups, with the first one active and the words marked',
    );
    assert.equal(asked, 1, 'one request for the whole word');
    page.off('request', count);
    await page.waitForFunction(() => document.querySelector('#kit-search-dialog [role="status"]').textContent !== '', {timeout: 2000});
    assert.equal((await palette()).status, '1 result available. Up and down arrows to browse.', 'the count is not announced');

    // Several results, the arrows go round, nothing opens before Enter.
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.press('Backspace');
    await typed('ar');
    await page.waitForFunction(() => document.querySelectorAll('#kit-search-dialog [role="option"]').length > 1, {timeout: 3000});
    const names = (await palette()).options.map((name) => name.replace('*', ''));
    assert.ok(names.length > 2, 'the results of "ar"');
    assert.equal((await palette()).options[0].endsWith('*'), true);
    await page.keyboard.press('ArrowUp');
    assert.equal((await palette()).options.at(-1).endsWith('*'), true, 'the up arrow does not go from the first option to the last');
    assert.equal((await palette()).active, await page.evaluate(() => document.querySelector('#kit-search-dialog [aria-selected="true"]').id));
    await page.keyboard.press('ArrowDown');
    assert.equal((await palette()).options[0].endsWith('*'), true, 'the down arrow does not go from the last option to the first');
    await page.keyboard.press('ArrowDown');
    assert.equal(page.url().endsWith('crudit-ui/kit'), true, 'a result is opened before it is chosen');
    // Enter opens the active option, and the dialog is closed.
    const second = (await palette()).options[1].replace('*', '');
    await Promise.all([page.waitForNavigation({waitUntil: 'networkidle0'}), page.keyboard.press('Enter')]);
    assert.match(page.url(), /crudit-ui\/kit\?opened=/, `Enter does not open ${second}`);
    assert.equal((await palette()).open, false);

    // The button opens it too; the field is empty when it opens again. A click on a result opens it.
    await page.click('[commandfor="kit-search-dialog"]');
    assert.deepEqual((({open, focus, value, help, options}) => ({open, focus, value, help, options}))(await palette()), {open: true, focus: true, value: '', help: true, options: []}, 'the palette does not open empty');
    await typed('v-04');
    assert.deepEqual((await palette()).groups, ['Visits']);
    await Promise.all([page.waitForNavigation({waitUntil: 'networkidle0'}), page.click('#kit-search-dialog [role="option"]:nth-of-type(2)')]);
    assert.match(page.url(), /opened=v-0?2/, 'a click on a result does not open it');

    // No result, then an error of the server: shown and announced, the field keeps the focus.
    await page.click('[commandfor="kit-search-dialog"]');
    await typed('none');
    assert.deepEqual(
        (({options, message, expanded}) => ({options, message, expanded}))(await palette()),
        {options: [], message: 'No result for “none”.', expanded: 'false'},
        'no result is not said',
    );
    await page.waitForFunction(() => document.querySelector('#kit-search-dialog [role="status"]').textContent.startsWith('No result'), {timeout: 2000});
    await page.setRequestInterception(true);
    const failing = (request) => request.url().includes('/crudit-ui/kit-search') ? request.respond({status: 500, body: 'x'}) : request.continue();
    page.on('request', failing);
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.type('mar');
    await page.waitForFunction(() => document.querySelector('#kit-search-dialog .crudit-ui-palette__message[role="alert"]'), {timeout: 3000});
    assert.equal((await palette()).message, 'The search failed. Try again.');
    assert.equal((await palette()).focus, true);
    page.off('request', failing);
    await page.setRequestInterception(false);
    // The error of the server was wanted.
    errors.splice(0, errors.length, ...errors.filter((error) => !error.includes('/crudit-ui/kit-search') && !error.includes('status of 500')));

    // A slow answer to an old text never replaces the one of the new text.
    await page.setRequestInterception(true);
    const slow = async (request) => {
        if (request.url().includes('/crudit-ui/kit-search') && request.url().includes('q=gar')) {
            await new Promise((resolve) => setTimeout(resolve, 1200));
        }
        request.continue();
    };
    page.on('request', slow);
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.type('gar');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    await page.keyboard.type('v-04');
    await new Promise((resolve) => setTimeout(resolve, 2000));
    assert.deepEqual((await palette()).groups, ['Visits'], 'the answer of an old text replaces the one of the new text');
    page.off('request', slow);

    // "mar", then "mart" (slow), then back to "mar" before the answer: the answer of "mart" never replaces the list, and
    // Enter does nothing while the results are not those of the field.
    await page.keyboard.down('Control');
    await page.keyboard.press('a');
    await page.keyboard.up('Control');
    const slowMart = async (request) => {
        if (request.url().includes('/crudit-ui/kit-search') && request.url().includes('q=mart')) {
            await new Promise((resolve) => setTimeout(resolve, 1200));
        }
        request.continue();
    };
    page.on('request', slowMart);
    await typed('mar');
    // The list must be the answer to "mar" (not the previous one) before "t" is typed: only then is it the last text.
    await page.waitForFunction(() => {
        const dialog = document.getElementById('kit-search-dialog');
        return !dialog.hasAttribute('aria-busy') && dialog.querySelector('[role="option"] mark')?.textContent === 'Mar';
    }, {timeout: 3000});
    await page.keyboard.type('t');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.keyboard.press('Backspace');
    await new Promise((resolve) => setTimeout(resolve, 2000));
    assert.equal((await palette()).value, 'mar');
    // "mar" and "mart" find the same client: the marked text tells the two lists apart.
    assert.equal(await page.evaluate(() => document.querySelector('#kit-search-dialog [role="option"] mark')?.textContent), 'Mar', 'the answer of "mart" replaces the list of "mar"');
    // Enter before the debounce is over: nothing opens.
    await page.keyboard.type('x');
    await page.keyboard.press('Enter');
    // choose() closes the dialog at once; the navigation itself would come later.
    assert.equal((await palette()).open, true, 'Enter opens the result of an older text');
    page.off('request', slowMart);
    await page.setRequestInterception(false);

    // Escape closes it, the focus goes back to the button. Ctrl K does nothing over another dialog.
    await page.keyboard.press('Escape');
    assert.deepEqual(await page.evaluate(() => [document.getElementById('kit-search-dialog').open, document.activeElement.getAttribute('commandfor')]), [false, 'kit-search-dialog'], 'Escape does not close the palette, or the focus is not given back');
    await openDialog('kit-dialog-confirm-open', 'kit-dialog-confirm');
    await page.keyboard.down('Control');
    await page.keyboard.press('k');
    await page.keyboard.up('Control');
    assert.equal((await palette()).open, false, 'Ctrl K opens the palette over another dialog');
    await page.keyboard.press('Escape');

    // Not read as HTML: a title with tags is shown as it is.
    await page.setRequestInterception(true);
    const tagged = (request) => request.url().includes('/crudit-ui/kit-search')
        ? request.respond({status: 200, contentType: 'application/json', body: JSON.stringify({groups: [{id: 'x', label: '<i>Group</i>', results: [{id: 'x-1', title: '<b>Bold</b> zz', subtitle: '<u>Under</u>', url: '/crudit-ui/kit?opened=x-1'}, {id: 'x-2', title: 'zz script', url: 'javascript:alert(1)'}, {id: 'x-3', title: 'zz no address'}]}]})})
        : request.continue();
    page.on('request', tagged);
    await page.click('[commandfor="kit-search-dialog"]');
    await typed('zz');
    assert.deepEqual(
        await page.evaluate(() => [document.querySelectorAll('#kit-search-dialog b, #kit-search-dialog i, #kit-search-dialog u').length, document.querySelector('#kit-search-dialog [role="option"]').textContent.trim()]),
        [0, '<b>Bold</b> zzUnder'.replace('Under', '<u>Under</u>')],
        'the text of a result is read as HTML',
    );
    assert.equal(await page.evaluate(() => document.querySelectorAll('#kit-search-dialog [role="option"]').length), 1, 'a result without address, or with a javascript: one, is shown');
    page.off('request', tagged);
    await page.setRequestInterception(false);
    await page.keyboard.press('Escape');

    // Accessibility with the results shown, in light and dark; right to left; on a phone (the whole screen).
    await page.click('[commandfor="kit-search-dialog"]');
    await typed('ar');
    await page.waitForFunction(() => document.querySelectorAll('#kit-search-dialog [role="option"]').length > 1, {timeout: 3000});
    await page.addScriptTag({content: axeSource});
    const paletteViolations = () => page.evaluate(async () => (await window.axe.run(document.getElementById('kit-search-dialog'), {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})).violations.map((violation) => `${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(', ')})`));
    assert.deepEqual(await paletteViolations(), [], 'accessibility of the palette');
    await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'dark'}]);
    assert.deepEqual(await paletteViolations(), [], 'accessibility of the palette, dark');
    await page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'light'}]);
    await page.keyboard.press('Escape');
    await page.goto(new URL('crudit-ui/kit/ar', url).href, {waitUntil: 'networkidle0'});
    await page.click('[commandfor="kit-search-dialog"]');
    assert.equal((await palette()).open, true, 'the palette does not open in right to left');
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('#kit-search-dialog .crudit-ui-palette__field')).direction), 'rtl');
    await page.keyboard.press('Escape');
    await page.setViewport({width: 360, height: 740, isMobile: true, hasTouch: true});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    await page.click('[commandfor="kit-search-dialog"]');
    assert.deepEqual(await page.evaluate(() => {
        const rect = document.getElementById('kit-search-dialog').getBoundingClientRect();

        return [Math.round(rect.width), Math.round(rect.height), getComputedStyle(document.querySelector('#kit-search-dialog .crudit-ui-palette__footer')).display];
    }), [360, 740, 'none'], 'the palette is not the whole screen on a phone, or the keys are shown');
    await page.keyboard.press('Escape');

    // Filter:Bar with `saved`: the field "Name of the filters" must not get in the way of the filters. The form is not really
    // sent: the test records what each send carries (a GET of the filters, or the POST of "Save" with its formaction).
    // `kit-saved-bar` has its three sets out of three (its "Save" is refused: aria-disabled); `kit-saved-empty` has none.
    const savedSent = () => page.evaluate(() => window.__savedSent);
    const openSavedBar = async (id) => {
        await page.setViewport({width: 1280, height: 900});
        await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await page.evaluate((selector) => {
            window.__savedSent = [];
            const form = document.querySelector(selector);
            form.addEventListener('submit', (event) => {
                event.preventDefault();
                window.__savedSent.push({
                    method: event.submitter?.getAttribute('formmethod') ?? form.method,
                    action: event.submitter?.getAttribute('formaction') ?? form.getAttribute('action'),
                    entries: [...new FormData(form, event.submitter)].map(([key, value]) => `${key}=${value}`),
                });
            });
            form.scrollIntoView({block: 'start'});
        }, `form:has(#${id}-panel)`);
        await page.click(`form:has(#${id}-panel) [data-2lenet--crudit-ui-bundle--filters-target="toggle"]`);
    };
    const savedState = (id) => page.evaluate((selector) => {
        const name = document.querySelector(selector);

        return [name.required, name.hasAttribute('name')];
    }, `#${id}-save-name`);

    // The filters are sent, by "Apply" and by the search, while the name is empty.
    await openSavedBar('kit-saved-bar');
    assert.deepEqual(await savedState('kit-saved-bar'), [false, false], 'saved filters: the name has no `required` and no `name`');
    await page.click('#kit-saved-bar-panel [data-2lenet--crudit-ui-bundle--filters-target="apply"]');
    let calls = await savedSent();
    assert.equal(calls.length, 1, 'saved filters: "Apply" sends the form with the name empty');
    assert.ok(calls[0].entries.some((entry) => entry.startsWith('filter_visit_title_value=')), 'saved filters: "Apply" sends the filters');
    assert.deepEqual(calls[0].entries.filter((entry) => /^(name|_token|redirect)=/.test(entry)), [], 'saved filters: a send of the filters carries nothing of the save');
    await page.evaluate(() => { window.__savedSent = []; });
    await page.fill('form:has(#kit-saved-bar-panel) input[type="search"]', 'ab');
    await page.waitForFunction(() => window.__savedSent.length === 1, {timeout: 3000});
    assert.ok((await savedSent())[0].entries.includes('visit_search=ab'), 'saved filters: the search is sent (requestSubmit stops silently at an invalid field)');
    // The maximum is reached: "Save" is refused, whatever the name.
    await page.click('[aria-controls="kit-saved-bar-save"]');
    await page.fill('#kit-saved-bar-save-name', 'One more');
    await page.evaluate(() => { window.__savedSent = []; });
    await page.click('#kit-saved-bar-save button[type="submit"]');
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.deepEqual(await savedSent(), [], 'saved filters: "Save" at the maximum sends nothing');

    // Save without a name: refused by the browser, nothing is sent, and the filters can be sent again afterwards.
    await openSavedBar('kit-saved-empty');
    await page.click('[aria-controls="kit-saved-empty-save"]');
    await page.click('#kit-saved-empty-save button[type="submit"]');
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.deepEqual(await savedSent(), [], 'saved filters: "Save" without a name sends nothing');
    assert.deepEqual(await savedState('kit-saved-empty'), [false, false], 'saved filters: the name is out of the validation again after a refused "Save"');
    await page.click('#kit-saved-empty-panel [data-2lenet--crudit-ui-bundle--filters-target="apply"]');
    assert.equal((await savedSent()).length, 1, 'saved filters: "Apply" works after a refused "Save"');
    // Save with a name, by the button then by Enter: the POST carries the cleaned name, the token and the address to come back to.
    for (const how of ['button', 'enter']) {
        await page.evaluate(() => { window.__savedSent = []; });
        await page.fill('#kit-saved-empty-save-name', '  My   week  ');
        if (how === 'button') {
            await page.click('#kit-saved-empty-save button[type="submit"]');
        } else {
            await page.focus('#kit-saved-empty-save-name');
            await page.keyboard.press('Enter');
        }
        calls = await savedSent();
        assert.equal(calls.length, 1, `saved filters: "Save" sends the form (${how})`);
        assert.equal(calls[0].method, 'post', `saved filters: "Save" is a POST (${how})`);
        assert.ok(calls[0].action.endsWith('/kit-saved'), `saved filters: "Save" goes to saveUrl (${how}): ${calls[0].action}`);
        assert.ok(['name=My week', '_token=kit-token', 'redirect=/crudit-ui/kit'].every((entry) => calls[0].entries.includes(entry)), `saved filters: the POST carries the cleaned name, the token and the address (${how}): ${calls[0].entries}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(await savedState('kit-saved-empty'), [false, false], 'saved filters: after "Save" the name is left out of the form again');
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('#kit-saved-empty-save input[type="hidden"]')].every((field) => field.disabled)), true, 'saved filters: and so are the hidden fields');

    // Table: selection, groups, manual order (saved, refused by the server, disabled), sticky header, cards on a phone.
    await page.setViewport({width: 1280, height: 800});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    assert.deepEqual(await page.evaluate(() => {
        document.querySelector('#kit-table-default tbody tr[data-id="412"] input').click();
        const all = document.querySelector('#kit-table-default thead input');
        const card = document.querySelector('#kit-table-default .crudit-ui-table__cards input[data-id="412"]');

        return [all.indeterminate, all.checked, card.checked, document.querySelector('#kit-table-default tr[data-id="412"]').classList.contains('crudit-ui-table__row--selected')];
    }), [true, false, true, true], 'table: selecting a row does not update the box of the page and the card');
    assert.deepEqual(await page.evaluate(() => {
        document.querySelector('#kit-table-default thead input').click();
        const boxes = [...document.querySelectorAll('#kit-table-default tbody input')];
        const all = document.querySelector('#kit-table-default thead input');

        return [boxes.every((box) => box.checked), all.indeterminate];
    }), [true, false], 'table: the box of the page does not select every row');

    const toggle = await page.$('#kit-table-groups tbody[data-group="aug"] button');
    await toggle.click();
    assert.deepEqual(await page.$eval('#kit-table-groups tbody[data-group="aug"]', (body) => [body.querySelector('button').getAttribute('aria-expanded'), [...body.querySelectorAll('[data-group-body]')].every((row) => row.hidden)]), ['false', true], 'table: a group does not fold');
    await toggle.click();

    const order = (id) => page.$$eval(`#${id} tbody tr[data-id]`, (rows) => rows.map((row) => row.dataset.id));
    await page.focus('#kit-table-sort tbody tr[data-id="412"] .crudit-ui-table__handle');
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent !== '', {timeout: 3000});
    assert.deepEqual(await order('kit-table-sort'), ['413', '412', '414', '415'], 'table: ↓ on the handle does not move the row');
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('#kit-table-sort tr[data-id="412"] .crudit-ui-table__handle')), true, 'table: the handle loses the focus when its row moves');
    assert.equal(await page.$eval('#kit-table-sort [role="status"]', (status) => status.textContent), 'Moved to position 2 of 4');
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent.includes('position 1'), {timeout: 3000});
    assert.deepEqual(await order('kit-table-sort'), ['412', '413', '414', '415']);

    // Inside a group: the row moves in its group only (the heading and the subtotals stay), the order sent is the whole one.
    await page.focus('#kit-table-groups tbody[data-group="aug"] tr[data-id="412"] .crudit-ui-table__handle');
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => document.querySelector('#kit-table-groups [role="status"]').textContent !== '', {timeout: 3000});
    assert.deepEqual(await page.$$eval('#kit-table-groups tbody[data-group="aug"] > tr', (rows) => rows.map((row) => row.dataset.id ?? row.className.replace('crudit-ui-table__', ''))), ['group-row', '413', '412', 'total crudit-ui-table__total--sub'], 'table: a row of a group does not move inside its group');
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await page.$$eval('#kit-table-groups tbody[data-group="aug"] tr[data-id]', (rows) => rows.map((row) => row.dataset.id)), ['413', '412'], 'table: a row leaves its group');

    // A drag (events sent by the test: Puppeteer starts no native drag). The whole table takes the drop, so a row that
    // ends under the pointer, or a heading, does not cancel it; only a dragend with the effect "none" does (Esc, a
    // release outside the table).
    const drag = (effect) => page.evaluate((dropEffect) => {
        const table = document.getElementById('kit-table-sort');
        const row = (id) => table.querySelector(`tbody tr[data-id="${id}"]`);
        const dataTransfer = new DataTransfer();
        const fire = (target, type) => {
            const event = new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer});
            target.dispatchEvent(event);
            return event.defaultPrevented;
        };
        fire(row('412'), 'dragstart');
        fire(row('414'), 'dragover');
        const accepted = [fire(row('412'), 'dragover'), fire(table.querySelector('thead th'), 'dragover')];
        Object.defineProperty(dataTransfer, 'dropEffect', {value: dropEffect}); // a DataTransfer made by a script ignores the setter
        fire(row('412'), 'dragend');
        return accepted;
    }, effect);
    assert.deepEqual(await drag('none'), [true, true], 'table: the table does not take the drop on the row itself or a heading');
    assert.deepEqual(await order('kit-table-sort'), ['412', '413', '414', '415'], 'table: a cancelled drag changes the order');
    assert.deepEqual(await drag('move'), [true, true]);
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent.includes('position 3'), {timeout: 3000});
    assert.deepEqual(await order('kit-table-sort'), ['413', '414', '412', '415'], 'table: a dropped row goes back to its place');
    await page.focus('#kit-table-sort tbody tr[data-id="412"] .crudit-ui-table__handle');
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent.includes('position 2'), {timeout: 3000});
    await page.focus('#kit-table-sort tbody tr[data-id="412"] .crudit-ui-table__handle');
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent.includes('position 1'), {timeout: 3000});
    assert.deepEqual(await order('kit-table-sort'), ['412', '413', '414', '415'], 'table: the order is not back to the start');

    // The server refuses: the rows go back to their place, and the error is announced.
    await page.setRequestInterception(true);
    const refuse = (request) => request.url().includes('/crudit-ui/kit-table-sort') ? request.respond({status: 500, body: ''}) : request.continue();
    page.on('request', refuse);
    await page.focus('#kit-table-sort tbody tr[data-id="412"] .crudit-ui-table__handle');
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent.includes('could not be saved'), {timeout: 3000});
    assert.deepEqual(await order('kit-table-sort'), ['412', '413', '414', '415'], 'table: a refused order is not undone');
    page.off('request', refuse);

    // A refusal that comes after the user left the table does not take the focus back.
    let late;
    const held = (request) => request.url().includes('/crudit-ui/kit-table-sort') ? (late = request) : request.continue();
    page.on('request', held);
    await page.$eval('#kit-table-sort [role="status"]', (status) => { status.textContent = ''; });
    await page.focus('#kit-table-sort tbody tr[data-id="412"] .crudit-ui-table__handle');
    await page.keyboard.press('ArrowDown');
    for (let wait = 0; !late && wait < 150; wait++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(late, 'table: the order is not sent');
    await page.focus('#kit-table-groups tbody tr[data-id] .crudit-ui-table__handle');
    late.respond({status: 500, body: ''});
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent.includes('could not be saved'), {timeout: 3000});
    assert.equal(await page.evaluate(() => document.activeElement.closest('#kit-table-groups') !== null), true, 'table: a late refusal takes the focus back');
    page.off('request', held);

    // Moves made while a request is on its way are posts together afterwards, and a refusal puts the rows back to the
    // last order the server accepted.
    const posts = [];
    const queued = (request) => request.url().includes('/crudit-ui/kit-table-sort') ? posts.push(request) : request.continue();
    page.on('request', queued);
    await page.focus('#kit-table-sort tbody tr[data-id="412"] .crudit-ui-table__handle');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    for (let wait = 0; posts.length < 1 && wait < 150; wait++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.equal(posts.length, 1, 'table: a second request leaves before the first one is answered');
    posts[0].respond({status: 200, body: ''});
    for (let wait = 0; posts.length < 2 && wait < 150; wait++) {
        await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(posts.length, 2, 'table: the moves made during a request are not posts afterwards');
    assert.equal(posts[1].headers()['x-csrf-token'], 'kit-token', 'table: the token is not sent in the header');
    assert.deepEqual(JSON.parse(posts[1].postData()), ['413', '414', '412', '415'], 'table: the last order is not the one posts');
    page.off('request', queued);
    // The message of the refusal above is still there: cleared, or the wait below would end before this refusal.
    await page.$eval('#kit-table-sort [role="status"]', (status) => { status.textContent = ''; });
    posts[1].respond({status: 500, body: ''});
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent.includes('could not be saved'), {timeout: 3000});
    assert.deepEqual(await order('kit-table-sort'), ['413', '412', '414', '415'], 'table: a refusal does not go back to the last accepted order');
    await page.setRequestInterception(false);

    // Disabled by a filter: nothing moves, the reason is announced.
    await page.focus('#kit-table-sort-off tbody tr[data-id="412"] .crudit-ui-table__handle');
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await order('kit-table-sort-off'), ['412', '413'], 'table: the order changes while a filter is active');
    assert.equal(await page.$eval('#kit-table-sort-off [role="status"]', (status) => status.textContent), 'The order cannot change while a filter is active.');

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // Pager: links that change the page, no dead link on the first page, "2 / 5" on a phone, the rows per page reload the
    // list at once and go back to the first page, the arrows are mirrored in right to left.
    {
        const pager = await browser.newPage();
        await pager.setViewport({width: 1280, height: 800});
        await pager.goto(new URL('crudit-ui/kit?middle=6&middle_limit=30', url).href, {waitUntil: 'networkidle0'});
        const root = '#kit-pager-middle';
        assert.equal(await pager.$eval(`${root} .crudit-ui-pager__summary`, (e) => e.textContent.trim()), '151 to 180 of 360 visits', 'pager: summary');
        assert.deepEqual(await pager.$$eval(`${root} .crudit-ui-pager__number`, (items) => items.map((item) => item.textContent.replace(/\s+/g, ' ').trim())),
            ['Page 1', '…', 'Page 5', 'Page 6', 'Page 7', '…', 'Page 12'], 'pager: numbers');
        assert.equal(await pager.$eval(`${root} [aria-current="page"]`, (e) => e.tagName), 'SPAN', 'pager: the current page is a link');
        assert.equal(await pager.$$eval('#kit-pager-first [aria-disabled="true"]', (items) => items.filter((item) => item.tagName === 'A').length), 0, 'pager: a dead link on the first page');
        assert.equal(await pager.$$eval('#kit-pager-first [aria-disabled="true"]', (items) => items.length), 2, 'pager: first and previous are not disabled on the first page');
        assert.equal(await pager.$eval('#kit-pager-first .crudit-ui-pager__status', (e) => getComputedStyle(e).display), 'none', 'pager: "1 / 5" shows on a wide screen');
        // the focus ring and the size of a target (24 px at least)
        const link = await pager.$(`${root} a[href*="middle=7"]`);
        const box = await link.boundingBox();
        assert.ok(box.width >= 24 && box.height >= 24, `pager: a target of ${box.width}x${box.height}`);
        // the rows per page: the list reloads at once, back to the first page, the other parameters stay
        await Promise.all([pager.waitForNavigation({waitUntil: 'networkidle0'}), pager.$eval(`${root} select`, (select) => { select.value = '50'; select.dispatchEvent(new Event('change', {bubbles: true})); })]);
        const query = new URL(pager.url()).searchParams;
        assert.equal(query.get('middle_limit'), '50', 'pager: the rows per page are not sent');
        assert.equal(query.get('middle'), '1', 'pager: the form does not send the first page');
        assert.equal(await pager.$eval(`${root} .crudit-ui-pager__summary`, (e) => e.textContent.trim()), '1 to 50 of 360 visits');
        assert.equal(await pager.$eval(`${root} select`, (e) => e.value), '50', 'pager: the selector forgets the choice');
        // the keyboard: an arrow changes the choice without reloading the list, Enter sends it
        await pager.goto(new URL('crudit-ui/kit?middle=6&middle_limit=30', url).href, {waitUntil: 'networkidle0'});
        await pager.focus(`${root} select`);
        await pager.keyboard.press('ArrowDown');
        await pager.keyboard.press('ArrowDown');
        await new Promise((resolve) => setTimeout(resolve, 400));
        assert.equal(new URL(pager.url()).searchParams.get('middle_limit'), '30', 'pager: an arrow key reloaded the list');
        assert.equal(await pager.$eval(`${root} select`, (e) => e.value), '100', 'pager: the arrows did not change the choice');
        await Promise.all([pager.waitForNavigation({waitUntil: 'networkidle0'}), pager.keyboard.press('Enter')]);
        assert.equal(new URL(pager.url()).searchParams.get('middle_limit'), '100', 'pager: Enter did not send the choice');
        // a choice taken back by the keys sends nothing, at the end of the focus (blur() on the select, not Tab: Tab leads
        // to a link of the pager, which drops the choice) nor with Enter
        const reopen = async () => {
            await pager.goto(new URL('crudit-ui/kit?middle=6&middle_limit=30', url).href, {waitUntil: 'networkidle0'});
            await pager.focus(`${root} select`);
        };
        const quiet = () => new Promise((resolve) => setTimeout(resolve, 400));
        await reopen();
        await pager.keyboard.press('ArrowDown');
        await pager.keyboard.press('ArrowUp');
        await pager.$eval(`${root} select`, (e) => e.blur());
        await quiet();
        assert.equal(new URL(pager.url()).searchParams.get('middle'), '6', 'pager: a choice taken back reloaded the list (blur)');
        await reopen();
        await pager.keyboard.press('ArrowDown');
        await pager.keyboard.press('ArrowUp');
        await pager.keyboard.press('Enter');
        await quiet();
        assert.equal(new URL(pager.url()).searchParams.get('middle'), '6', 'pager: a choice taken back reloaded the list (Enter)');
        // a choice made by a key and the end of the focus: sent
        await reopen();
        await pager.keyboard.press('ArrowDown');
        await Promise.all([pager.waitForNavigation({waitUntil: 'networkidle0'}), pager.$eval(`${root} select`, (e) => e.blur())]);
        assert.equal(new URL(pager.url()).searchParams.get('middle_limit'), '50', 'pager: the end of the focus did not send the choice');
        // a digit typed waits
        await reopen();
        await pager.keyboard.type('1');
        await quiet();
        assert.equal(new URL(pager.url()).searchParams.get('middle_limit'), '30', 'pager: a digit typed reloaded the list');
        assert.equal(await pager.$eval(`${root} select`, (e) => e.value), '100', 'pager: the digit did not choose 100');
        // a choice waiting, then Shift+Tab to the last link of the pager: leaving the field sends the choice
        await reopen();
        await pager.keyboard.press('ArrowDown');
        await Promise.all([pager.waitForNavigation({waitUntil: 'networkidle0'}), pager.keyboard.press('Shift+Tab')]);
        assert.equal(new URL(pager.url()).searchParams.get('middle_limit'), '50', 'pager: Shift+Tab dropped the choice');
        // a choice waiting, then a press on a page link that is cancelled (slid off the link): the field shows the list again
        await reopen();
        await pager.keyboard.press('ArrowDown');
        const slide = await pager.$(`${root} a[href*="middle=7"]`);
        const where = await slide.boundingBox();
        await pager.mouse.move(where.x + where.width / 2, where.y + where.height / 2);
        await pager.mouse.down();
        await pager.mouse.move(where.x + where.width / 2, where.y - 80);
        await pager.mouse.up();
        await quiet();
        assert.equal(await pager.$eval(`${root} select`, (e) => e.value), '30', 'pager: the field keeps a choice that was dropped');
        // a choice waiting, then a click on a page: the link wins, the choice is dropped (no second visit later)
        await reopen();
        await pager.keyboard.press('ArrowDown');
        await Promise.all([pager.waitForNavigation({waitUntil: 'networkidle0'}), pager.click(`${root} a[href*="middle=7"]`)]);
        const landed = new URL(pager.url()).searchParams;
        assert.equal(landed.get('middle'), '7', 'pager: the link was not followed');
        assert.equal(landed.get('middle_limit'), '30', 'pager: the choice waiting went with the link');
        await quiet();
        assert.equal(new URL(pager.url()).searchParams.get('middle'), '7', 'pager: a second visit came after the link');
        // a phone: previous, "2 / 5", next
        await pager.setViewport({width: 360, height: 800});
        assert.equal(await pager.$eval('#kit-pager-last .crudit-ui-pager__status', (e) => getComputedStyle(e).display !== 'none'), true, 'pager: no "5 / 5" on a phone');
        assert.equal(await pager.$eval('#kit-pager-last .crudit-ui-pager__number', (e) => getComputedStyle(e).display), 'none', 'pager: the numbers show on a phone');
        assert.equal(await pager.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'pager: the page scrolls sideways on a phone');
        await pager.close();
    }

    // SelectionBar: the rows checked by the server count, the pager carries the selection (and "all the results"), a sort
    // or a reload do not, the links carry the ids, the focus is not lost.
    {
        const bar = await browser.newPage();
        await bar.setViewport({width: 1280, height: 800});
        const open = async (query = '') => {
            await bar.goto(new URL('crudit-ui/kit' + query, url).href, {waitUntil: 'networkidle0'});
            await bar.waitForFunction(() => document.querySelector('[data-controller~="2lenet--crudit-ui-bundle--selection-bar"] [data-2lenet--crudit-ui-bundle--selection-bar-target=count]') !== null);
            await sleep(50);
        };
        const text = () => bar.$eval('[data-2lenet--crudit-ui-bundle--selection-bar-target=count]', (e) => e.textContent.trim());
        const live = () => bar.$eval('[data-controller~="2lenet--crudit-ui-bundle--selection-bar"] [role=status]', (e) => e.textContent.trim());
        const boxes = () => bar.$$eval('#kit-table-default tbody tr[data-id] input[type=checkbox]', (inputs) => inputs.map((input) => input.checked));
        const go = async (selector) => {
            await Promise.all([bar.waitForNavigation({waitUntil: 'networkidle0'}), bar.$eval(selector, (link) => link.click())]);
            // Turbo shows the cached copy of a page first (a preview): wait for the real page
            await bar.waitForFunction(() => !document.documentElement.hasAttribute('data-turbo-preview'));
            await sleep(100);
        };
        await open();
        assert.match(await text(), /^1 row selected/, 'selection bar: the row checked by the server does not count');
        assert.deepEqual(await boxes(), [false, false, true, false], 'selection bar: the row checked by the server is unchecked');
        assert.equal(await bar.$eval('#kit-selection-export', (a) => new URL(a.href).searchParams.get('ids')), '414', 'selection bar: the link does not carry the ids');
        // the whole page, then all the results
        await bar.click('#kit-table-default thead input');
        assert.match(await text(), /^4 rows selected/);
        await bar.click('[data-2lenet--crudit-ui-bundle--selection-bar-target=selectAll]');
        assert.match(await text(), /^All 137 results are selected/, 'selection bar: all the results are not offered');
        assert.equal(await bar.$eval('#kit-selection-export', (a) => new URL(a.href).searchParams.get('all_page')), '1');
        // another page of the pager (other rows): the mode and the rows checked follow, the rows of the page are all checked
        await go('#kit-table-pager a[href$="page=2"]');
        assert.match(await text(), /^All 137 results are selected/, 'selection bar: "all the results" does not follow the pager');
        assert.deepEqual(await boxes(), [true, true, true, true], 'selection bar: the rows of the next page are not checked in the mode "all"');
        // unchecking a row leaves the mode, and says so: the 4 rows of the page 1 and 3 of the page 2 are left
        await bar.click('#kit-table-default tbody tr[data-id="422"] input');
        assert.match(await text(), /^7 rows selected/, 'selection bar: unchecking a row does not leave the mode "all", or the rows of the page 1 are lost');
        assert.match(await live(), /ended: 7 rows still selected/, 'selection bar: the end of the mode "all" is not announced');
        // back to the page 1 (already seen: under Turbo, shown from its cache first), then to the page 2 again
        await go('#kit-table-pager a[href$="page=1"]');
        assert.deepEqual(await boxes(), [true, true, true, true], 'selection bar: the rows do not follow the pager');
        await go('#kit-table-pager a[href$="page=2"]');
        assert.deepEqual(await boxes(), [false, true, true, true], 'selection bar: the rows do not follow the pager when the page was seen already (cache of Turbo)');
        assert.match(await text(), /^7 rows selected/);
        // a sort starts again from the rows the server checked
        await go('#kit-pager-sort');
        assert.match(await text(), /^1 row selected/, 'selection bar: a sort keeps the selection');
        // a reload too
        await bar.click('#kit-table-default thead input');
        await bar.reload({waitUntil: 'networkidle0'});
        await sleep(100);
        assert.match(await text(), /^1 row selected/, 'selection bar: a reload keeps the selection');
        // a stale entry (a navigation that did not end) is ignored
        await bar.evaluate(() => sessionStorage.setItem('crudit-ui:selection:kit-table-default', JSON.stringify({scope: location.pathname + '?', ids: ['412', '413'], all: false, ts: Date.now() - 60000})));
        await bar.reload({waitUntil: 'networkidle0'});
        await sleep(100);
        assert.match(await text(), /^1 row selected/, 'selection bar: an old entry is read');
        // Clear: the focus goes to the box of the page, the bar is hidden
        await bar.click('[data-2lenet--crudit-ui-bundle--selection-bar-target=clearButton]');
        assert.equal(await bar.evaluate(() => document.activeElement === document.querySelector('#kit-table-default thead input')), true, 'selection bar: the focus is lost when the selection is cleared');
        assert.equal(await bar.$eval('.crudit-ui-selection-bar', (e) => e.hidden), true);
        // The bar sticks to the bottom of the screen while the table is in view (a low screen: in the flow, it would be below)
        await bar.click('#kit-table-default tbody tr[data-id="412"] input');
        await bar.setViewport({width: 1280, height: 260});
        const place = await bar.evaluate(() => {
            document.querySelector('#kit-table-default').scrollIntoView({block: 'start'});
            const rect = document.querySelector('.crudit-ui-selection-bar').getBoundingClientRect();

            // the table goes below the screen: only a sticky bar is in view
            return [document.querySelector('#kit-table-default').getBoundingClientRect().bottom > window.innerHeight, rect.bottom <= window.innerHeight, rect.top >= 0, getComputedStyle(document.querySelector('.crudit-ui-selection-bar')).position === 'sticky'];
        });
        assert.deepEqual(place, [true, true, true, true], 'selection bar: the bar does not stay at the bottom of the screen while the table is in view');
        await bar.close();
    }

    // A click on a row goes to its address, not a click on its link, its box or its menu.
    await page.click('#kit-table-default tbody tr[data-id="413"] td:nth-child(5)');
    await page.waitForFunction(() => location.hash === '#kit-table', {timeout: 10000});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    await page.click('#kit-table-default tbody tr[data-id="412"] .crudit-ui-dropdown > button');
    assert.equal(await page.evaluate(() => location.hash), '', 'table: a click on the menu of a row opens the row');

    // Sticky header: the heading row follows the page under the header of the application (none in the kit: at the top).
    await page.evaluate(() => window.scrollTo(0, document.querySelector('#kit-table-groups .crudit-ui-table__wrap').getBoundingClientRect().top + window.scrollY + 80));
    // WebKit on a phone lays out a sticky element after the end of the scroll: waited for.
    await page.waitForFunction(() => Math.abs(document.querySelector('#kit-table-groups thead').getBoundingClientRect().top) <= 2, {timeout: 3000}).catch(() => null);
    assert.ok(await page.evaluate(() => Math.abs(document.querySelector('#kit-table-groups thead').getBoundingClientRect().top) <= 2), 'table: the heading does not follow the page');

    // On a phone: the cards, not the table, and no horizontal scroll of the page.
    await page.setViewport({width: 360, height: 740, isMobile: true, hasTouch: true});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    assert.deepEqual(await page.evaluate(() => [
        getComputedStyle(document.querySelector('#kit-table-default .crudit-ui-table__wrap')).display,
        getComputedStyle(document.querySelector('#kit-table-default .crudit-ui-table__cards')).display,
        document.documentElement.scrollWidth <= window.innerWidth,
    ]), ['none', 'block', true], 'table: cards on a phone');
    // The buttons of a card move its row, the cards follow, and the focus stays on a button of the card (moving a node blurs it).
    await page.click('#kit-table-sort .crudit-ui-table__card-order button[data-action$="#down"]');
    await page.waitForFunction(() => document.querySelector('#kit-table-sort [role="status"]').textContent !== '', {timeout: 3000});
    assert.deepEqual(await page.evaluate(() => [
        [...document.querySelectorAll('#kit-table-sort .crudit-ui-table__card-list > li')].map((card) => card.dataset.id),
        document.activeElement?.closest('.crudit-ui-table__card-order') !== null,
    ]), [['413', '412', '414', '415'], true], 'table: a card does not move, or loses the focus');

    // Filter:Field: "is empty" replaces the input by its label and leaves its value out of the form; the button of the condition
    // is renamed; the old condition brings the input back. Without a condition button, no script is needed (radios).
    await page.setViewport({width: 1280, height: 900});
    await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
    const filterState = () => page.evaluate(() => {
        const field = document.querySelector('#kit-filter-text-value').closest('.crudit-ui-filter-field');
        return [
            field.querySelector('button .crudit-ui-visually-hidden').textContent,
            field.querySelector('.crudit-ui-filter-field__input').hidden,
            [...new FormData(field.closest('form')).keys()].filter((key) => key.startsWith('filter_visit_title')),
        ];
    });
    assert.deepEqual(await filterState(), ['Condition for Title: Contains', false, ['filter_visit_title_op', 'filter_visit_title_value']], 'filter: initial state');
    // The panel is floating: it closes when the page scrolls, so bring the field into view before opening it.
    await page.evaluate(() => document.querySelector('#kit-filter-text-operator').scrollIntoView({block: 'center'}));
    await new Promise((resolve) => setTimeout(resolve, 200));
    const openOperator = () => page.click('#kit-filter-text-operator button[aria-expanded]');
    const chooseOperator = (value) => page.click(`#kit-filter-text-operator label:has(input[value="${value}"])`);
    await openOperator();
    await chooseOperator('isnull');
    assert.deepEqual(await filterState(), ['Condition for Title: Is empty', true, ['filter_visit_title_op']], 'filter: "is empty" sends no value');
    if (await page.evaluate(() => document.querySelector('#kit-filter-text-operator button[aria-expanded]').getAttribute('aria-expanded') !== 'true')) {
        await openOperator();
    }
    await chooseOperator('eq');
    assert.deepEqual(await filterState(), ['Condition for Title: Is', false, ['filter_visit_title_op', 'filter_visit_title_value']], 'filter: the input is back');

    // Filter:Period: a ready-made period fills the two dates and the summary follows; Filter choice sends the checked boxes.
    const period = '.crudit-ui-period:has(#kit-filter-period-period-value)';
    await page.$eval(`${period} button[aria-expanded]`, (button) => button.scrollIntoView({block: 'center'}));
    await new Promise((resolve) => setTimeout(resolve, 200));
    await page.click(`${period} button[aria-expanded]`);
    await page.click(`${period} .crudit-ui-period__period[data-from]`);
    // The first ready-made period is today: both dates are the same day, not the ones of the page.
    const periodState = await page.evaluate((selector) => {
        const start = document.querySelector('#kit-filter-period-period-value').value;
        const end = document.querySelector('#kit-filter-period-period-to').value;
        return [
            start === end && start !== '2026-10-01',
            document.querySelector(`${selector} .crudit-ui-period__summary`).textContent.includes('→'),
            [...new FormData(document.querySelector('#kit-filter-period-period-value').closest('form')).keys()].filter((key) => key.startsWith('filter_visit_period')),
        ];
    }, period);
    assert.deepEqual(periodState, [true, true, ['filter_visit_period_op', 'filter_visit_period_value', 'filter_visit_period_to', 'filter_visit_period_preset']], 'filter: period');
    assert.deepEqual(await page.evaluate(() => [...new FormData(document.querySelector('#kit-filter-text-value').closest('form')).getAll('filter_visit_status_value[]')]), ['planned', 'done'], 'filter: choice');
    // A choice is a list with search: the chosen ones in tokens, a choice typed and taken with Enter is sent too.
    const choiceValues = () => page.evaluate(() => [...new FormData(document.querySelector('#kit-filter-choice-value').closest('form')).getAll('filter_visit_status_value[]')]);
    assert.deepEqual(await page.$$eval('.crudit-ui-filter-field__combobox:has(#kit-filter-choice-value) .crudit-ui-combobox__token-label', (tokens) => tokens.map((token) => token.textContent.trim())), ['Planned', 'Done'], 'filter: the chosen ones are tokens');
    await page.$eval('#kit-filter-choice-value', (input) => input.scrollIntoView({block: 'center'}));
    await page.click('#kit-filter-choice-value');
    await page.keyboard.type('progr');
    await page.waitForFunction(() => document.querySelectorAll('#kit-filter-choice-value_listbox [role="option"]').length === 1, {timeout: 3000});
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.deepEqual(await choiceValues(), ['planned', 'in_progress', 'done'], 'filter: a choice taken in the list with search is sent');
    await page.keyboard.press('Escape');
    // Shown with "is empty", then "in": the list with search is usable again, and looks it (not the look of a disabled
    // field), with the choice of the page given back, which can be removed again.
    const emptyChoice = '.crudit-ui-filter-field:has(#kit-filter-choice-empty-value)';
    const emptyChoiceState = () => page.$eval(emptyChoice, (field) => {
        const root = field.querySelector('.crudit-ui-combobox');
        return [
            root.classList.contains('crudit-ui-combobox--disabled'),
            getComputedStyle(root.querySelector('.crudit-ui-combobox__field')).cursor,
            field.querySelector('.crudit-ui-combobox__input').disabled,
            [...field.querySelectorAll('.crudit-ui-combobox__token')].map((token) => [token.dataset.value, token.querySelector('.crudit-ui-combobox__remove') !== null]),
            [...new FormData(field.closest('form')).getAll('filter_visit_priority_value[]')],
        ];
    });
    assert.deepEqual(await emptyChoiceState(), [true, 'not-allowed', true, [['high', false]], []], 'filter: a choice shown with "is empty" is disabled, its choice kept');
    await page.$eval('#kit-filter-choice-empty-operator', (operator) => operator.scrollIntoView({block: 'center'}));
    await page.click('#kit-filter-choice-empty-operator button[aria-expanded]');
    await page.click('#kit-filter-choice-empty-operator label:has(input[value="in"])');
    assert.deepEqual(await emptyChoiceState(), [false, 'text', false, [['high', true]], ['high']], 'filter: "is empty" then "in": the list with search is back, its choice too');

    // Filter:Bar: the panel opens in the page from md (not modal), the search and the main filters send at once, a chip
    // empties its filter, the panel is a modal side panel on a phone where the main filters moved into it. The form is
    // not really sent: the test records what it would send.
    const barForm = 'form.crudit-ui-filter-bar';
    const barToggle = `${barForm} [data-2lenet--crudit-ui-bundle--filters-target="toggle"]`;
    const openBarPage = async (width, height) => {
        await page.setViewport({width, height});
        await page.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await page.evaluate((selector) => {
            window.__sent = [];
            const form = document.querySelector(selector);
            form.addEventListener('submit', (event) => {
                event.preventDefault();
                window.__sent.push([...new FormData(form)].map(([key, value]) => `${key}=${value}`));
            });
            form.scrollIntoView({block: 'start'});
        }, barForm);
    };
    const barSent = () => page.evaluate(() => window.__sent);
    await openBarPage(1280, 900);
    await page.click(barToggle);
    assert.deepEqual(await page.evaluate((selector) => {
        const panel = document.querySelector('#kit-bar-panel');
        return [panel.open, panel.matches(':modal'), document.querySelector(selector).getAttribute('aria-expanded'), [...panel.querySelectorAll('[data-filter-id]')].map((field) => field.dataset.filterId).includes('status')];
    }, barToggle), [true, false, 'true', false], 'filter bar: the panel opens in the page, without the main filters');
    await new Promise((resolve) => setTimeout(resolve, 400));
    await page.addScriptTag({content: axeSource});
    const barViolations = await page.evaluate(async (selector) => (await window.axe.run(document.querySelector(selector), {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']})).violations.map((violation) => `${violation.id} (${violation.nodes.map((node) => node.target.join(' ')).join(', ')})`), barForm);
    assert.deepEqual(barViolations, [], 'filter bar: accessibility, panel open');
    // One input event: typing key by key is slower than the delay on a phone emulated by WebKit.
    await page.fill(`${barForm} input[type="search"]`, 'ab');
    assert.deepEqual(await barSent(), [], 'filter bar: nothing is sent before the delay');
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.ok((await barSent())[0].includes('visit_search=ab') && (await barSent())[0].includes('visit_filter=filter'), 'filter bar: the search is sent with the others');
    await page.evaluate(() => { window.__sent = []; });
    await page.click(`${barForm} ul.crudit-ui-chips button.crudit-ui-chip__remove`);
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.deepEqual((await barSent())[0]?.filter((entry) => entry.startsWith('filter_visit_title')), ['filter_visit_title_op=contains', 'filter_visit_title_value='], 'filter bar: a chip empties its filter and keeps its condition');
    await page.evaluate(() => { window.__sent = []; });
    await page.click(`${barForm} .crudit-ui-filter-bar__quick-button`);
    // The text of its list with search only filters the choices: not sent, Enter included when it takes a choice.
    await page.click(`${barForm} .crudit-ui-filter-bar__quick-panel .crudit-ui-combobox__input`);
    await page.keyboard.type('dra');
    await new Promise((resolve) => setTimeout(resolve, 700));
    assert.deepEqual(await barSent(), [], 'filter bar: the text of a list with search is not sent');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.deepEqual((await barSent())[0].filter((entry) => entry.startsWith('filter_visit_status')), ['filter_visit_status_op=in', 'filter_visit_status_value[]=draft', 'filter_visit_status_value[]=planned', 'filter_visit_status_value[]=done'], 'filter bar: a choice of a main filter is sent at once');
    // The panel stays open (remembered), as the steps below expect.
    await openBarPage(1280, 900);
    await page.click(`${barForm} .crudit-ui-filter-bar__quick-button`);
    await page.click(`${barForm} .crudit-ui-filter-bar__quick-panel .crudit-ui-combobox__token[data-value="done"] .crudit-ui-combobox__remove`);
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.deepEqual((await barSent())[0].filter((entry) => entry.startsWith('filter_visit_status')), ['filter_visit_status_op=in', 'filter_visit_status_value[]=planned'], 'filter bar: a main filter is sent at once');
    // Open on its own after a reload, as the user left it.
    await page.reload({waitUntil: 'networkidle0'});
    assert.equal(await page.evaluate(() => document.querySelector('#kit-bar-panel').open), true, 'filter bar: the panel is remembered');
    await page.click(barToggle);
    assert.equal(await page.evaluate(() => document.querySelector('#kit-bar-panel').open), false, 'filter bar: the button closes the panel');
    await page.reload({waitUntil: 'networkidle0'});
    assert.equal(await page.evaluate(() => document.querySelector('#kit-bar-panel').open), false, 'filter bar: closed stays closed');

    // Closed with the button of the dialog (not the one of the bar): remembered too.
    await page.click(barToggle);
    await page.evaluate(() => document.querySelector('#kit-bar-panel .crudit-ui-dialog__close').click());
    await page.reload({waitUntil: 'networkidle0'});
    assert.equal(await page.evaluate(() => document.querySelector('#kit-bar-panel').open), false, 'filter bar: closed with its own button stays closed');

    // The panel is a draft: a send from the bar leaves out what changed in the panel, and the change is put back.
    const setField = (selector, value) => page.evaluate((selector, value) => {
        const input = document.querySelector(selector);
        input.value = value;
        input.dispatchEvent(new Event('input', {bubbles: true}));
        input.dispatchEvent(new Event('change', {bubbles: true}));
    }, selector, value);
    const titleInput = '#kit-bar-panel input[name="filter_visit_title_value"]';
    await openBarPage(1280, 900);
    await page.click(barToggle);
    await setField(titleInput, 'zz');
    await page.type(`${barForm} input[type="search"]`, 'x');
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.deepEqual((await barSent())[0].filter((entry) => entry.startsWith('filter_visit_title')), [], 'filter bar: a send from the search leaves out the draft of the panel');
    assert.ok((await barSent())[0].some((entry) => entry.startsWith('visit_search=')), 'filter bar: and sends the search');
    await openBarPage(1280, 900);
    assert.equal(await page.$eval(titleInput, (input) => input.value), 'zz', 'filter bar: the draft is put back in the next page');
    await page.click('#kit-bar-panel [data-2lenet--crudit-ui-bundle--filters-target="apply"]');
    assert.ok((await barSent())[0].includes('filter_visit_title_value=zz'), 'filter bar: "Apply" sends the draft');
    await openBarPage(1280, 900);
    assert.equal(await page.$eval(titleInput, (input) => input.value), 'boiler', 'filter bar: the draft is put back once only');

    // The dates of a main period wait for the dropdown to close; a ready-made period sends at once.
    const periodQuick = `${barForm} [data-filter-quick="period"]`;
    await page.click(`${periodQuick} .crudit-ui-filter-bar__quick-button`);
    assert.equal(await page.$(`${periodQuick} .crudit-ui-period .crudit-ui-dropdown`), null, 'filter bar: a main period has no dropdown in the dropdown');
    await setField(`${periodQuick} input[name="filter_visit_period_value"]`, '2026-10-01');
    await new Promise((resolve) => setTimeout(resolve, 700));
    assert.deepEqual(await barSent(), [], 'filter bar: a date typed in a main period is not sent yet');
    await page.click(`${periodQuick} .crudit-ui-filter-bar__quick-button`);
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.ok((await barSent())[0].includes('filter_visit_period_value=2026-10-01'), 'filter bar: the period is sent when its dropdown closes');
    await page.evaluate(() => { window.__sent = []; });
    await page.click(`${periodQuick} .crudit-ui-filter-bar__quick-button`);
    await page.click(`${periodQuick} .crudit-ui-period__period`);
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    const readyMade = (await barSent())[0].filter((entry) => entry.startsWith('filter_visit_period_'));
    assert.ok(readyMade.length === 4 && readyMade.every((entry) => !entry.endsWith('=')) && readyMade[3] === 'filter_visit_period_preset=today' && readyMade[1].split('=')[1] === readyMade[2].split('=')[1] && /^\d{4}-\d{2}-\d{2}$/.test(readyMade[1].split('=')[1]), `filter bar: the first ready-made period (today) fills both dates and sends its name: ${readyMade}`);

    // A chip of an "is empty" filter takes the condition back to one that has a value.
    await openBarPage(1280, 900);
    await page.evaluate(() => {
        const radio = document.querySelector('#kit-bar-panel input[name="filter_visit_title_op"][value="isnull"]');
        radio.checked = true;
        radio.dispatchEvent(new Event('input', {bubbles: true}));
    });
    await page.click(`${barForm} ul.crudit-ui-chips button.crudit-ui-chip__remove`);
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.deepEqual((await barSent())[0]?.filter((entry) => entry.startsWith('filter_visit_title')), ['filter_visit_title_op=contains', 'filter_visit_title_value='], 'filter bar: the chip of an "is empty" filter gives back a condition with a value');

    // What depends on a restored value follows: "is empty" hides the input, a period tells its dates.
    await openBarPage(1280, 900);
    await page.click(barToggle);
    await page.evaluate(() => {
        const radio = document.querySelector('#kit-bar-panel input[name="filter_visit_title_op"][value="isnull"]');
        radio.checked = true;
        radio.dispatchEvent(new Event('input', {bubbles: true}));
    });
    await page.type(`${barForm} input[type="search"]`, 'y');
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    await openBarPage(1280, 900);
    await page.waitForFunction(() => document.querySelector('#kit-bar-panel [data-filter-id="title"]').dataset.noValue === 'true', {timeout: 3000});
    assert.equal(await page.$eval('#kit-bar-panel [data-filter-id="title"] .crudit-ui-filter-field__input', (element) => element.hidden), true, 'filter bar: a restored "is empty" hides the input');
    await openBarPage(360, 800);
    await page.click(barToggle);
    await setField('#kit-bar-panel input[name="filter_visit_period_value"]', '2026-10-01');
    await page.keyboard.press('Escape');
    await page.type(`${barForm} input[type="search"]`, 'x');
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.deepEqual((await barSent())[0].filter((entry) => entry.startsWith('filter_visit_period')), [], 'filter bar: the period of the panel, on a phone, is a draft too');
    await openBarPage(360, 800);
    await page.waitForFunction(() => document.querySelector('#kit-bar-panel [data-filter-id="period"] .crudit-ui-period__summary').textContent.includes('2026'), {timeout: 3000});
    // A choice of the panel (the main Status, on a phone) is a draft: its tokens follow the choices put back.
    await openBarPage(360, 800);
    await page.click(barToggle);
    // The side panel slides in: the button of the token is clicked once it is in the open panel and still.
    const doneRemove = '#kit-bar-panel [data-filter-id="status"] .crudit-ui-combobox__token[data-value="done"] .crudit-ui-combobox__remove';
    await page.waitForFunction((selector) => {
        const panel = document.querySelector('#kit-bar-panel');
        const button = document.querySelector(selector);
        if (!panel.open || !button || panel.getAnimations({subtree: true}).some((animation) => animation.playState === 'running')) {
            return false;
        }
        const box = button.getBoundingClientRect();
        return box.width > 0 && box.height > 0;
    }, {timeout: 3000}, doneRemove);
    await page.click(doneRemove);
    // The focus is back in the list with search, open: Escape closes the list, then the panel.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.querySelector('#kit-bar-panel').open), false, 'filter bar: Escape closes the list with search, then the panel');
    await page.type(`${barForm} input[type="search"]`, 'x');
    await page.waitForFunction(() => window.__sent.length === 1, {timeout: 3000});
    assert.deepEqual((await barSent())[0].filter((entry) => entry.startsWith('filter_visit_status')), [], 'filter bar: a choice of the panel, on a phone, is a draft');
    await openBarPage(360, 800);
    // The draft is put back once the controllers of the fields are connected, which may come after the load (WebKit).
    const statusTokens = () => page.$$eval('#kit-bar-panel [data-filter-id="status"] .crudit-ui-combobox__token', (tokens) => tokens.map((token) => token.dataset.value));
    await page.waitForFunction(() => document.querySelectorAll('#kit-bar-panel [data-filter-id="status"] .crudit-ui-combobox__token').length === 1, {timeout: 3000}).catch(() => {});
    assert.deepEqual(await statusTokens(), ['planned'], 'filter bar: the tokens of a choice put back follow the draft');
    // "Is empty" leaves the list out of the form.
    await page.evaluate(() => {
        const radio = document.querySelector('#kit-bar-panel input[name="filter_visit_status_op"][value="isnull"]');
        radio.checked = true;
        radio.dispatchEvent(new Event('input', {bubbles: true}));
    });
    assert.deepEqual(await page.evaluate(() => [...new FormData(document.querySelector('form.crudit-ui-filter-bar')).keys()].filter((key) => key.startsWith('filter_visit_status'))), ['filter_visit_status_op'], 'filter bar: "is empty" sends no choice');

    await openBarPage(360, 800);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#kit-bar-panel [data-filter-id]')].map((field) => field.dataset.filterId).slice(0, 2)), ['status', 'period'], 'filter bar: on a phone the main filters are in the panel');
    await page.click(barToggle);
    await new Promise((resolve) => setTimeout(resolve, 400));
    assert.equal(await page.evaluate(() => document.querySelector('#kit-bar-panel').matches(':modal')), true, 'filter bar: a modal side panel on a phone');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'filter bar: no horizontal scroll on a phone');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.querySelector('#kit-bar-panel').open), false, 'filter bar: Escape closes the side panel');
    // Back to a wide window: the fields go back to the bar.
    await page.setViewport({width: 1280, height: 900});
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(await page.evaluate(() => document.querySelectorAll('#kit-bar-panel [data-filter-id="status"]').length), 0, 'filter bar: the main filters go back to the bar');

    // Form behaviours (3.2.d): the browser checks the attributes HTML and builds the summary of the errors, which takes the
    // focus; a field read again clears its error and its entry; the bar says the changes; a link asks to stay or leave.
    {
        const form = await browser.newPage();
        await form.setViewport({width: 1280, height: 900});
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        const status = () => form.$eval('#kit-fa-form-actions-status, .crudit-ui-form-actions[data-controller] .crudit-ui-form-actions__status', (e) => e.hidden ? 'hidden' : e.textContent.replace(/\s+/g, ' ').trim());
        const bar = '.crudit-ui-form-actions--sticky';
        const summary = '#kit-fa-form .crudit-ui-error-summary';
        await form.waitForFunction(() => document.querySelector('#kit-fa-form').dataset.formDirty === 'false', {timeout: 3000});
        assert.equal(await form.$eval(`${bar} .crudit-ui-form-actions__text`, (e) => e.textContent.trim()), 'No changes', 'form: no change at the load');
        assert.equal(await form.$eval(`${bar} .crudit-ui-form-actions__status`, (e) => e.hidden), false, 'form: the state is said once it is known');

        // A change, then the value put back: not a change.
        await form.type('#kit-fa-customer', 'X');
        await form.waitForFunction(() => document.querySelector('#kit-fa-form').dataset.formDirty === 'true', {timeout: 3000});
        assert.equal(await form.$eval(`${bar} .crudit-ui-form-actions__text`, (e) => e.textContent.trim()), 'Unsaved changes', 'form: the bar says the changes');
        assert.equal(await form.$eval(bar, (e) => e.dataset.dirty), 'true', 'form: the bar has the state for its styles');
        await form.keyboard.press('Backspace');
        await form.waitForFunction(() => document.querySelector('#kit-fa-form').dataset.formDirty === 'false', {timeout: 3000});
        // beforeunload only while there are changes
        const holds = () => form.evaluate(() => { const event = new Event('beforeunload', {cancelable: true}); window.dispatchEvent(event); return event.defaultPrevented; });
        assert.equal(await holds(), false, 'form: the browser warns with nothing to lose');
        await form.type('#kit-fa-more', 'a');
        await form.waitForFunction(() => document.querySelector('#kit-fa-form').dataset.formDirty === 'true', {timeout: 3000});
        assert.equal(await holds(), true, 'form: the browser does not warn with changes');
        await form.keyboard.press('Backspace');
        await form.waitForFunction(() => document.querySelector('#kit-fa-form').dataset.formDirty === 'false', {timeout: 3000});

        // Errors: nothing is sent, one entry per error, the summary has the focus, each field says its error.
        await form.fill('#kit-fa-customer', '');
        await form.fill('#kit-fa-phone', '12');
        await form.fill('#kit-fa-email', 'a@');
        await form.fill('#kit-fa-quantity', '25');
        const before = form.url();
        await form.click(`${bar} button[type="submit"]:not([name])`);
        await form.waitForSelector(summary, {timeout: 3000});
        assert.equal(form.url(), before, 'form: a refused form is sent');
        assert.equal(await form.$eval(`${summary} h2`, (e) => e.textContent.trim()), '4 errors prevent saving', 'form: title of the summary');
        assert.deepEqual(await form.$$eval(`${summary} a`, (links) => links.map((link) => link.getAttribute('href'))), ['#kit-fa-customer', '#kit-fa-phone', '#kit-fa-email', '#kit-fa-quantity'], 'form: a link per error, in the order of the form');
        // The focus comes with the next frame (WebKit: after the assertion otherwise)
        await form.waitForFunction(() => document.activeElement.classList.contains('crudit-ui-error-summary'), {timeout: 3000}).catch(() => {});
        assert.equal(await form.evaluate(() => document.activeElement.classList.contains('crudit-ui-error-summary')), true, 'form: the summary takes the focus');
        assert.equal(await form.$eval('#kit-fa-customer_error', (e) => e.textContent.trim()), 'The field “Customer” is required.', 'form: message of a field, in the language of the page, with its name');
        assert.equal(await form.$eval('#kit-fa-phone_error', (e) => e.textContent.trim()), '“Phone of the contact”: the format is not valid. Enter 10 digits, for example 06 12 34 56 78.', 'form: the title of a pattern follows its message');
        assert.equal(await form.$eval('#kit-fa-email_error', (e) => e.textContent.trim()).then((text) => text.startsWith('“E-mail”: enter a valid e-mail address')), true, 'form: message of an e-mail');
        assert.equal(await form.$eval('#kit-fa-quantity_error', (e) => e.textContent.trim()), '“Quantity”: enter a value less than or equal to 20.', 'form: message of a limit');
        assert.equal(await form.$eval('#kit-fa-customer', (e) => [e.getAttribute('aria-invalid'), e.getAttribute('aria-describedby'), e.closest('.crudit-ui-field').classList.contains('crudit-ui-field--invalid')].join()), 'true,kit-fa-customer_error,true', 'form: the field in error is invalid and described by its error');
        assert.equal(await form.evaluate(() => document.querySelectorAll('#kit-fa-form [id$="_error"]').length), 4, 'form: one message per field in error');

        // A link goes to its field; a field read again clears its error and its entry.
        await form.click(`${summary} a[href="#kit-fa-customer"]`);
        assert.equal(await form.evaluate(() => document.activeElement.id), 'kit-fa-customer', 'form: a link of the summary focuses its field');
        await form.keyboard.type('Z');
        await form.waitForFunction(() => !document.getElementById('kit-fa-customer_error'), {timeout: 3000});
        assert.equal(await form.$eval('#kit-fa-customer', (e) => e.hasAttribute('aria-invalid') || e.hasAttribute('aria-describedby')), false, 'form: the field is clean once corrected');
        assert.equal(await form.$eval(`${summary} h2`, (e) => e.textContent.trim()), '3 errors prevent saving', 'form: the title follows');
        assert.equal(await form.$eval(`${summary} [role="status"]`, (e) => e.textContent.trim()), '3 errors left', 'form: what is left is announced');
        // Still wrong: the message follows the new state
        await form.fill('#kit-fa-quantity', '0');
        assert.equal(await form.$eval('#kit-fa-quantity_error', (e) => e.textContent.trim()), '“Quantity”: enter a value greater than or equal to 1.', 'form: the message follows the new state');
        assert.equal(await form.$eval(`${summary} a[href="#kit-fa-quantity"]`, (e) => e.textContent.trim()), '“Quantity”: enter a value greater than or equal to 1.', 'form: the entry follows too');
        await form.fill('#kit-fa-quantity', '3');
        await form.fill('#kit-fa-phone', '06 12 34 56 78');
        await form.fill('#kit-fa-email', 'a@b.fr');
        await form.waitForFunction(() => !document.querySelector('#kit-fa-form .crudit-ui-error-summary') || document.querySelector('#kit-fa-form .crudit-ui-error-summary').hidden, {timeout: 3000});
        assert.equal(await form.evaluate(() => document.querySelectorAll('#kit-fa-form [id$="_error"], #kit-fa-form [aria-invalid]').length), 0, 'form: nothing left in error');

        // A field that becomes wrong after a first try is marked when its value is committed (not at each key).
        await form.fill('#kit-fa-quantity', '99');
        await form.press('#kit-fa-quantity', 'Tab');
        await form.waitForSelector('#kit-fa-quantity_error', {timeout: 3000});
        await form.fill('#kit-fa-quantity', '3');

        // The leaving: a link of the page asks to stay or leave. Escape stays, the focus starts on Stay.
        const dialog = '#kit-fa-form-leave';
        assert.equal(await form.$eval(dialog, (e) => e.open), false, 'form: the dialog of the guard is closed');
        await form.click(`${bar} a.crudit-ui-form-actions__cancel`);
        await form.waitForFunction(() => document.querySelector('#kit-fa-form-leave').open, {timeout: 3000});
        assert.equal(await form.evaluate(() => document.activeElement.dataset.cruditUiLeave), 'stay', 'form: the focus starts on Stay');
        assert.equal(new URL(form.url()).searchParams.has('cancelled'), false, 'form: the link was followed');
        await form.keyboard.press('Escape');
        assert.equal(await form.$eval(dialog, (e) => e.open), false, 'form: Escape stays on the form');
        assert.equal(await form.$eval('#kit-fa-form', (e) => e.dataset.formDirty), 'true', 'form: staying keeps the changes');
        await form.click(`${bar} a.crudit-ui-form-actions__cancel`);
        await form.waitForFunction(() => document.querySelector('#kit-fa-form-leave').open, {timeout: 3000});
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.click(`${dialog} [data-crudit-ui-leave="leave"]`)]);
        assert.equal(new URL(form.url()).searchParams.get('cancelled'), '1', 'form: leaving follows the link');

        // Sending is not a leaving: a valid form goes, with no question.
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await form.type('#kit-fa-customer', 'Y');
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.click(`${bar} button[type="submit"]:not([name])`)]);
        assert.equal(new URL(form.url()).searchParams.get('customer'), 'YMartin SA', 'form: a valid form is sent');
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.click(`${bar} button[name="crudit_save_and_new"]`)]);
        assert.equal(new URL(form.url()).searchParams.get('crudit_save_and_new'), '1', 'form: the button "create another" is sent with its name');

        // The link of the summary shows a field that is hidden: a closed disclosure opens, a hidden tab is selected
        // (event crudit-ui:reveal, which the controllers of those components listen to).
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        const revealed = await form.evaluate(() => {
            const result = {};
            const closed = document.querySelector('.crudit-ui-disclosure__panel--closed');
            if (closed) {
                const toggle = closed.closest('[data-controller~="2lenet--crudit-ui-bundle--disclosure"]').querySelector('[aria-expanded]');
                (closed.firstElementChild ?? closed).dispatchEvent(new CustomEvent('crudit-ui:reveal', {bubbles: true}));
                result.disclosure = [toggle.getAttribute('aria-expanded'), closed.classList.contains('crudit-ui-disclosure__panel--closed')];
            }
            const hidden = [...document.querySelectorAll('[role="tabpanel"][hidden]')].find((panel) => panel.closest('[data-controller~="2lenet--crudit-ui-bundle--tabs"]'));
            if (hidden) {
                (hidden.firstElementChild ?? hidden).dispatchEvent(new CustomEvent('crudit-ui:reveal', {bubbles: true}));
                result.tab = [document.querySelector(`[role="tab"][aria-controls="${hidden.id}"]`).getAttribute('aria-selected'), hidden.hidden];
            }
            return result;
        });
        assert.deepEqual(revealed.disclosure, ['true', false], 'form: a closed disclosure is not opened by the link of the summary');
        assert.deepEqual(revealed.tab, ['true', false], 'form: a hidden tab is not shown by the link of the summary');

        // The lang of the page is fr_FR, as an application writes it from its locale: refused by Intl, the messages that
        // count characters or write a date are shown all the same (the browser language), with no error.
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        const formErrors = [];
        form.on('pageerror', (error) => formErrors.push(error.message));
        await form.evaluate(() => {
            document.documentElement.lang = 'fr_FR';
            const element = document.querySelector('#kit-fa-form');
            element.querySelector('#kit-fa-customer').minLength = 3;
            element.insertAdjacentHTML('beforeend', '<input type="date" id="kit-fa-day" name="day" aria-label="Day" min="2026-01-01" value="2025-06-01">');
            // The controller reads the lang when it connects: the form moves out of the page and back
            const parent = element.parentNode;
            const next = element.nextSibling;
            element.remove();
            parent.insertBefore(element, next);
        });
        await form.fill('#kit-fa-customer', '');
        await form.type('#kit-fa-customer', 'a');
        await form.click(`${bar} button[type="submit"]:not([name])`);
        await form.waitForSelector('#kit-fa-day_error', {timeout: 3000});
        assert.equal(await form.$eval('#kit-fa-customer_error', (e) => e.textContent.trim()), '“Customer”: enter at least 3 characters.', 'form: a lang refused by Intl stops the message of a length');
        // fr_FR is read as fr-FR, not replaced by the language of the browser: the date is written in French
        const frenchDate = await form.evaluate(() => new Intl.DateTimeFormat('fr-FR', {dateStyle: 'medium', timeZone: 'UTC'}).format(new Date('2026-01-01T00:00:00Z')));
        assert.equal(await form.$eval('#kit-fa-day_error', (e) => e.textContent.trim()), `“Day”: enter a value greater than or equal to ${frenchDate}.`, 'form: the date of a message does not follow the lang fr_FR of the page');
        assert.deepEqual(formErrors, [], 'form: a lang refused by Intl throws an error');

        // A field that cannot be validated (a disabled fieldset, read-only) is not checked: the form goes.
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await form.evaluate(() => document.querySelector('#kit-fa-form').insertAdjacentHTML('beforeend',
            '<fieldset disabled><input id="kit-fa-off" name="off" aria-required="true"></fieldset><input id="kit-fa-ro" name="ro" aria-required="true" readonly>'));
        await form.type('#kit-fa-customer', 'Y');
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.click(`${bar} button[type="submit"]:not([name])`)]);
        assert.equal(new URL(form.url()).searchParams.get('customer'), 'YMartin SA', 'form: a disabled or read-only required field blocks the form');

        // A phone: the bar and the summary fit.
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await form.setViewport({width: 360, height: 800});
        await form.fill('#kit-fa-customer', '');
        await form.click(`${bar} button[type="submit"]:not([name])`);
        await form.waitForSelector(summary, {timeout: 3000});
        assert.equal(await form.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'form: the page scrolls sideways on a phone');

        // The bar of a record that is its own form (3.3.g): without changes, Discard and Save are aria-disabled and only say
        // that there is nothing to save (Ctrl S too); Ctrl S saves; « Discard changes » loads the page without the dialog.
        await form.setViewport({width: 1280, height: 900});
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        const record = '[data-2lenet--crudit-ui-bundle--form-actions-form-value="kit-fa-record"]';
        const announced = (text, bar = record) => form.waitForFunction(({text, bar}) => document.querySelector(`${bar} [aria-live][class*="visually-hidden"]`).textContent === text, {timeout: 3000}, {text, bar});
        const disabled = () => form.evaluate((record) => [...document.querySelectorAll(`${record} .crudit-ui-form-actions__cancel, ${record} .crudit-ui-form-actions__save`)].map((button) => button.getAttribute('aria-disabled')), record);
        await form.waitForFunction(() => document.querySelector('#kit-fa-record').dataset.formDirty === 'false', {timeout: 3000});
        assert.deepEqual(await disabled(), ['true', 'true'], 'record: without changes, Discard and Save are aria-disabled');
        await form.click(`${record} .crudit-ui-form-actions__save`);
        await announced('Nothing to save: no changes');
        assert.equal(new URL(form.url()).searchParams.get('saved'), null, 'record: Save without changes sends nothing');
        assert.equal(await form.evaluate(() => document.activeElement?.classList.contains('crudit-ui-form-actions__save')), true, 'record: the focus stays on Save');
        await form.focus('#kit-fa-record-subject');
        await form.keyboard.down('Control');
        await form.keyboard.press('s');
        await form.keyboard.up('Control');
        await new Promise((resolve) => setTimeout(resolve, 300));
        assert.equal(new URL(form.url()).searchParams.get('saved'), null, 'record: Ctrl S without changes sends nothing');

        await form.fill('#kit-fa-record-subject', 'Yearly check of the boiler and the tank');
        await form.waitForFunction(() => document.querySelector('#kit-fa-record').dataset.formDirty === 'true', {timeout: 3000});
        assert.deepEqual(await disabled(), [null, null], 'record: with changes, Discard and Save are usable');
        await form.keyboard.down('Control');
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.keyboard.press('s')]);
        await form.keyboard.up('Control');
        assert.equal(new URL(form.url()).searchParams.get('subject'), 'Yearly check of the boiler and the tank', 'record: Ctrl S saves the form');

        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await form.click('#kit-fa-record-subject');
        await form.fill('#kit-fa-record-subject', 'Yearly check of the boiler and the tank');
        await form.waitForFunction(() => document.querySelector('#kit-fa-record').dataset.formDirty === 'true', {timeout: 3000});
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.click(`${record} .crudit-ui-form-actions__cancel`)]);
        assert.equal(await form.evaluate(() => document.querySelector('#kit-fa-record-leave').open), false, 'record: Discard changes does not ask to leave');
        assert.equal(await form.$eval('#kit-fa-record-subject', (input) => input.value), 'Yearly check of the boiler', 'record: Discard changes gives back the values saved');
        await announced('Changes discarded');

        // Review of 3.3.g. Enter in a field without changes: the implicit submission clicks Save, which sends nothing.
        await form.focus('#kit-fa-record-subject');
        await form.keyboard.press('Enter');
        await announced('Nothing to save: no changes');
        assert.equal(new URL(form.url()).searchParams.get('saved'), null, 'record: Enter without changes sends nothing');

        // The shortcut, by keys dispatched as a browser does (counted by the submit event of the form, which is sent
        // nowhere): a key held down, a key handled already (an editor), a modal dialog open, the keyboards.
        const sends = (keys, before = '') => form.evaluate(async ({keys, before}) => {
            const formElement = document.querySelector('#kit-fa-record');
            let sent = 0;
            const count = (event) => { sent++; event.preventDefault(); };
            formElement.addEventListener('submit', count);
            const handled = (event) => event.preventDefault();
            if (before === 'handled') {
                document.addEventListener('keydown', handled, {capture: true});
            }
            const results = [];
            for (const init of keys) {
                const event = new KeyboardEvent('keydown', {ctrlKey: true, bubbles: true, cancelable: true, ...init});
                document.querySelector('#kit-fa-record-subject').dispatchEvent(event);
                results.push(event.defaultPrevented);
                // A key held down repeats at once; the others wait for Save to come back from a send cancelled here
                if (!init.repeat) {
                    await new Promise((resolve) => setTimeout(resolve, 50));
                }
            }
            formElement.removeEventListener('submit', count);
            document.removeEventListener('keydown', handled, {capture: true});
            return {sent, prevented: results};
        }, {keys, before});
        await form.fill('#kit-fa-record-subject', 'Yearly check of the boiler and the tank');
        await form.waitForFunction(() => document.querySelector('#kit-fa-record').dataset.formDirty === 'true', {timeout: 3000});
        assert.deepEqual(await sends([{key: 's', code: 'KeyS'}, {key: 's', code: 'KeyS', repeat: true}, {key: 's', code: 'KeyS', repeat: true}]), {sent: 1, prevented: [true, true, true]}, 'record: Ctrl S held down sends once, the page is never saved by the browser');
        assert.deepEqual(await sends([{key: 'ы', code: 'KeyS'}, {key: 'σ', code: 'KeyS'}]), {sent: 2, prevented: [true, true]}, 'record: the S of a Russian or Greek keyboard is its physical key');
        assert.deepEqual(await sends([{key: 'o', code: 'KeyS'}]), {sent: 0, prevented: [false]}, 'record: on Dvorak the key of the QWERTY S types o: not the shortcut');
        assert.deepEqual((await sends([{key: 's', code: 'KeyS'}], 'handled')).sent, 0, 'record: a key handled already (an editor) is left to it');
        await form.evaluate(() => document.querySelector('#kit-fa-record-leave').showModal());
        assert.deepEqual(await sends([{key: 's', code: 'KeyS'}]), {sent: 0, prevented: [true]}, 'record: under a modal dialog the form behind is not sent');
        await form.evaluate(() => document.querySelector('#kit-fa-record-leave').close());

        // Ctrl S while the form is sent (Save in loading): sent once. From a page loaded again (none of the sends
        // cancelled above); the two keys in a row, before the page leaves, the sends counted by the submit event.
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await form.click('#kit-fa-record-subject');
        await form.fill('#kit-fa-record-subject', 'Yearly check of the boiler and the tank');
        await form.waitForFunction(() => document.querySelector('#kit-fa-record').dataset.formDirty === 'true', {timeout: 3000});
        const [sending] = await Promise.all([
            form.evaluate((record) => {
                let sent = 0;
                document.querySelector('#kit-fa-record').addEventListener('submit', () => sent++);
                const press = () => document.querySelector('#kit-fa-record-subject').dispatchEvent(new KeyboardEvent('keydown', {key: 's', code: 'KeyS', ctrlKey: true, bubbles: true, cancelable: true}));
                press();
                const busy = document.querySelector(`${record} .crudit-ui-form-actions__save`).getAttribute('aria-busy');
                press();
                return {sent, busy};
            }, record),
            form.waitForNavigation({waitUntil: 'networkidle0'}),
        ]);
        assert.deepEqual(sending, {sent: 1, busy: 'true'}, 'record: Ctrl S while the form is sent sends nothing more');

        // A bar connected after the guard (replaced on its own, a controller loaded lazily): it takes the state the guard
        // wrote on the form, not the one of the server. A new bar as the server draws it: clean, buttons usable.
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await form.click('#kit-fa-record-subject');
        await form.fill('#kit-fa-record-subject', 'Yearly check of the boiler and the tank');
        await form.waitForFunction(() => document.querySelector('#kit-fa-record').dataset.formDirty === 'true', {timeout: 3000});
        await form.evaluate((record) => {
            const bar = document.querySelector(record);
            const fresh = bar.cloneNode(true);
            fresh.dataset.dirty = 'false';
            fresh.querySelectorAll('[aria-disabled]').forEach((button) => button.removeAttribute('aria-disabled'));
            bar.replaceWith(fresh);
        }, record);
        await new Promise((resolve) => setTimeout(resolve, 300));
        assert.deepEqual(await form.evaluate((record) => {
            const bar = document.querySelector(record);
            return [bar.dataset.dirty, bar.querySelector('.crudit-ui-form-actions__save').getAttribute('aria-disabled')];
        }, record), ['true', null], 'record: a bar connected after a change takes the state of the guard (Save usable)');
        const [replaced] = await Promise.all([
            form.evaluate(() => {
                let sent = 0;
                document.querySelector('#kit-fa-record').addEventListener('submit', () => sent++);
                document.querySelector('#kit-fa-record-subject').dispatchEvent(new KeyboardEvent('keydown', {key: 's', code: 'KeyS', ctrlKey: true, bubbles: true, cancelable: true}));
                return sent;
            }),
            form.waitForNavigation({waitUntil: 'networkidle0'}),
        ]);
        assert.equal(replaced, 1, 'record: Ctrl S sends the form from a bar connected after a change');

        // Without Save (saveHidden: nothing to save), Ctrl S sends nothing, and the page is not saved by the browser.
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        await form.click('#kit-fa-record-subject');
        await form.fill('#kit-fa-record-subject', 'Yearly check of the boiler and the tank');
        await form.waitForFunction(() => document.querySelector('#kit-fa-record').dataset.formDirty === 'true', {timeout: 3000});
        assert.deepEqual(await form.evaluate((record) => new Promise((resolve) => {
            document.querySelector(`${record} .crudit-ui-form-actions__save`).remove();
            requestAnimationFrame(() => {
                let sent = 0;
                document.querySelector('#kit-fa-record').addEventListener('submit', (event) => {
                    sent++;
                    event.preventDefault();
                });
                const key = new KeyboardEvent('keydown', {key: 's', code: 'KeyS', ctrlKey: true, bubbles: true, cancelable: true});
                document.querySelector('#kit-fa-record-subject').dispatchEvent(key);
                resolve({sent, prevented: key.defaultPrevented});
            });
        }), record), {sent: 0, prevented: true}, 'record: without Save, Ctrl S sends nothing');

        // The flag of "Changes discarded": said only by its page and soon after; a Turbo preview leaves it to the page.
        await form.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        const flag = (data) => form.evaluate((data) => sessionStorage.setItem('crudit-ui-form-discarded:kit-fa-record', JSON.stringify(data)), data);
        // The controller connected again: the bar taken out of the page and put back
        const reconnect = () => form.evaluate((record) => {
            const bar = document.querySelector(record);
            const place = bar.nextSibling;
            bar.remove();
            place.parentNode.insertBefore(bar, place);
        }, record);
        const said = () => new Promise((resolve) => setTimeout(resolve, 300)).then(() => form.$eval(`${record} [aria-live][class*="visually-hidden"]`, (e) => e.textContent));
        await flag({path: '/crudit-ui/kit', time: Date.now() - 60000});
        await reconnect();
        assert.equal(await said(), '', 'record: an old flag (a visit that failed) is not said');
        await flag({path: '/crudit-ui/other', time: Date.now()});
        await reconnect();
        assert.equal(await said(), '', 'record: the flag of another page is not said');
        await flag({path: '/crudit-ui/kit', time: Date.now()});
        await form.evaluate(() => document.documentElement.setAttribute('data-turbo-preview', ''));
        await reconnect();
        assert.equal(await said(), '', 'record: a Turbo preview says nothing');
        await form.evaluate(() => document.documentElement.removeAttribute('data-turbo-preview'));
        await reconnect();
        assert.equal(await said(), 'Changes discarded', 'record: the page itself says it');

        // A page that morphs its refreshes (Turbo 8): "Discard changes" loads it by the browser, not by Turbo.visit
        await form.evaluate(() => {
            document.head.insertAdjacentHTML('beforeend', '<meta name="turbo-refresh-method" content="morph">');
            window.Turbo ??= {};
            window.Turbo.visit = () => sessionStorage.setItem('kit-turbo-visit', '1');
        });
        await form.click('#kit-fa-record-subject');
        await form.fill('#kit-fa-record-subject', 'Yearly check of the boiler and the tank');
        await form.waitForFunction(() => document.querySelector('#kit-fa-record').dataset.formDirty === 'true', {timeout: 3000});
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.click(`${record} .crudit-ui-form-actions__cancel`)]);
        assert.equal(await form.evaluate(() => sessionStorage.getItem('kit-turbo-visit')), null, 'record: a morphed refresh is not asked to Turbo');
        assert.equal(await form.$eval('#kit-fa-record-subject', (input) => input.value), 'Yearly check of the boiler', 'record: loaded again by the browser');

        // Without a guard on the form: nothing says the changes, the buttons stay usable; Discard without changes
        // loads the page and says nothing.
        const noGuard = '[data-2lenet--crudit-ui-bundle--form-actions-form-value="kit-fa-noguard"]';
        assert.deepEqual(await form.$$eval(`${noGuard} .crudit-ui-form-actions__cancel, ${noGuard} .crudit-ui-form-actions__save`, (buttons) => buttons.map((button) => button.getAttribute('aria-disabled'))), [null, null], 'no guard: Discard and Save are usable');
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.click(`${noGuard} .crudit-ui-form-actions__cancel`)]);
        assert.equal(await said().then(() => form.$eval(`${noGuard} [aria-live][class*="visually-hidden"]`, (e) => e.textContent)), '', 'no guard: nothing discarded, nothing said');
        await Promise.all([form.waitForNavigation({waitUntil: 'networkidle0'}), form.click(`${noGuard} .crudit-ui-form-actions__save`)]);
        assert.equal(new URL(form.url()).searchParams.get('saved'), 'noguard', 'no guard: Save sends the form');

        // A phone: the short label, the full one stays the name.
        await form.setViewport({width: 360, height: 800});
        assert.deepEqual(await form.$eval(`${record} .crudit-ui-form-actions__cancel`, (link) => [link.innerText.trim(), link.getAttribute('aria-label')]), ['Discard', 'Discard changes'], 'record: the short label on a phone');
        assert.equal(await form.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'record: the page scrolls sideways on a phone');
        await form.close();
    }

    // Rich text editor (3.2.e): the textarea stays the field, the controller (loaded only by the page that uses it) builds the
    // toolbar and the area; what is sent is the cleaned HTML, and the form sees an `input` event on the textarea.
    {
        const rich = await browser.newPage();
        await rich.setViewport({width: 1280, height: 900});
        const downloads = [];
        // The controller is a lazy chunk: its file is rich_text_controller.js with the importmap, a numbered and hashed chunk
        // with Webpack in production. What tells it is what the script holds (a class of the editor that no other file has).
        rich.on('response', async (response) => {
            try {
                if (response.request().resourceType() === 'script' && (await response.text()).includes('styleWithCSS')) {
                    downloads.push(response.url());
                }
            } catch {
                // A response without a body (redirect, cache)
            }
        });
        await rich.goto(new URL('vide', url).href, {waitUntil: 'networkidle0'});
        assert.equal(downloads.length, 0, 'rich text: a page without an editor downloads its controller');
        await rich.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        const id = 'kit-form-richtext-empty';
        await rich.waitForSelector(`#${id}_editor:not([hidden])`, {timeout: 5000});
        await new Promise((resolve) => setTimeout(resolve, 300));
        assert.equal(downloads.length, 1, 'rich text: the page that uses an editor downloads its controller once');

        const value = () => rich.$eval(`#${id}`, (e) => e.value);

        const pressed = (name) => rich.evaluate((id, name) => document.getElementById(id).closest('.crudit-ui-field').querySelector(`[data-tool="${name}"]`).getAttribute('aria-pressed'), id, name);
        const click = (name) => rich.evaluate((id, name) => document.getElementById(id).closest('.crudit-ui-field').querySelector(`[data-tool="${name}"]`).click(), id, name);
        await rich.evaluate((id) => { window.__richInputs = 0; document.getElementById(id).addEventListener('input', () => window.__richInputs++); }, id);

        assert.deepEqual(await rich.evaluate((id) => {
            const field = document.getElementById(id);
            const area = document.getElementById(`${id}_editor`);
            const toolbar = field.parentElement.querySelector('[role="toolbar"]');
            return [field.hidden, area.hidden, toolbar.hidden, area.getAttribute('role'), area.getAttribute('aria-multiline'), area.getAttribute('aria-labelledby') === document.querySelector(`label[for="${id}"]`).id, toolbar.getAttribute('aria-label')];
        }, id), [true, false, false, 'textbox', 'true', true, 'Formatting: Comment'], 'rich text: the textarea is hidden, the area is a textbox named by the label, the toolbar by the label too');
        assert.deepEqual(await rich.evaluate((id) => [...document.getElementById(id).parentElement.querySelectorAll('[data-tool]')].map((t) => t.tabIndex), id), [0, ...Array(18).fill(-1)], 'rich text: one stop of the Tab key in the toolbar');

        await rich.click(`label[for="${id}"]`);
        assert.equal(await rich.evaluate((id) => document.activeElement.id, id), `${id}_editor`, 'rich text: the label focuses the area');
        await rich.keyboard.type('Bonjour');
        assert.equal(await value(), '<p>Bonjour</p>', 'rich text: what is typed is in the textarea');
        assert.equal((await rich.evaluate(() => window.__richInputs)) > 0, true, 'rich text: the textarea gets an input event (the form sees the change)');
        await rich.keyboard.press('Shift+Home');
        await rich.keyboard.press('Control+b');
        assert.equal(await value(), '<p><strong>Bonjour</strong></p>', 'rich text: Ctrl+B');
        assert.equal(await pressed('bold'), 'true', 'rich text: the tool says it is pressed');
        await rich.keyboard.press('Control+b');
        assert.equal(await value(), '<p>Bonjour</p>', 'rich text: Ctrl+B again');
        await click('undo');
        assert.equal((await value()).includes('<strong>'), true, 'rich text: undo');
        await click('redo');
        assert.equal(await value(), '<p>Bonjour</p>', 'rich text: redo');
        // The style menu: opened by a click, a choice formats the paragraph and closes it, the button says the style
        const style = (tag) => rich.evaluate((id, tag) => document.getElementById(id).closest('.crudit-ui-field').querySelector(`[data-menu="style"] [data-value="${tag}"]`).click(), id, tag);
        const styleState = () => rich.evaluate((id) => { const f = document.getElementById(id).closest('.crudit-ui-field'); const b = f.querySelector('[data-tool="style"]'); return [b.getAttribute('aria-expanded'), f.querySelector('[data-menu="style"]').hidden, b.textContent.replace(/\s+/g, ' ').trim()]; }, id);
        assert.deepEqual(await styleState(), ['false', true, 'Style: Normal'], 'rich text: the style menu is closed, the style is a paragraph');
        await click('style');
        assert.deepEqual((await styleState()).slice(0, 2), ['true', false], 'rich text: the style button opens the list');
        await style('h3');
        assert.equal(await value(), '<h3>Bonjour</h3>', 'rich text: Subtitle is an h3 (the page has its h1)');
        assert.deepEqual(await styleState(), ['false', true, 'Style: Subtitle'], 'rich text: a choice closes the list, the button says the style');
        assert.equal(await rich.evaluate((id) => document.activeElement.id, id), `${id}_editor`, 'rich text: the focus is back in the area');
        await style('p');
        assert.equal(await value(), '<p>Bonjour</p>', 'rich text: Normal takes the heading away');

        // Underline, alignment, size, colours: the browser's commands, written as the editor (and the server) keep them
        const choose = (menu, v) => rich.evaluate((id, menu, v) => document.getElementById(id).closest('.crudit-ui-field').querySelector(`[data-menu="${menu}"] [data-value="${v}"]`).click(), id, menu, v);
        await rich.keyboard.press('Control+a');
        await rich.keyboard.press('Control+u');
        assert.equal(await value(), '<p><u>Bonjour</u></p>', 'rich text: Ctrl+U underlines');
        assert.equal(await pressed('underline'), 'true', 'rich text: the underline tool is pressed');
        await rich.keyboard.press('Control+u');
        assert.equal(await value(), '<p>Bonjour</p>', 'rich text: Ctrl+U again');
        const tool = (name) => rich.evaluate((id, name) => document.getElementById(id).closest('.crudit-ui-field').querySelector(`[data-tool="${name}"]`).click(), id, name);
        await tool('align-center');
        assert.equal(await value(), '<p style="text-align:center">Bonjour</p>', 'rich text: centred');
        assert.deepEqual(await Promise.all(['align-left', 'align-center', 'align-right', 'align-justify'].map(pressed)), ['false', 'true', 'false', 'false'], 'rich text: only the alignment in use is pressed');
        await tool('align-justify');
        assert.equal(await value(), '<p style="text-align:justify">Bonjour</p>', 'rich text: justified');
        await tool('align-left');
        assert.equal(await value(), '<p>Bonjour</p>', 'rich text: left in a left-to-right text is no style');
        assert.equal(await pressed('align-left'), 'true', 'rich text: left is pressed without a style');
        await rich.evaluate((id) => document.getElementById(`${id}_editor`).blur(), id);
        assert.deepEqual(await Promise.all(['align-left', 'bold', 'underline'].map(pressed)), ['false', 'false', 'false'], 'rich text: outside the editor no tool is pressed');
        await rich.evaluate((id) => document.getElementById(`${id}_editor`).focus(), id);
        assert.equal(await pressed('align-left'), 'true', 'rich text: back in the editor the state of the caret is shown again');
        await rich.keyboard.press('Control+a');
        await choose('size', 'large');
        assert.equal((await value()).includes('<span style="font-size:1.25em">Bonjour</span>'), true, `rich text: a larger size is an em (${await value()})`);
        await choose('size', 'small');
        assert.equal((await value()).includes('<span style="font-size:0.85em">Bonjour</span>'), true, 'rich text: a smaller size');
        await choose('size', 'xxx-large');
        assert.equal((await value()).includes('<span style="font-size:2em">Bonjour</span>'), true, 'rich text: the largest size');
        await choose('size', 'x-small');
        assert.equal((await value()).includes('<span style="font-size:0.7em">Bonjour</span>'), true, 'rich text: the smallest size');
        await choose('size', 'normal');
        assert.equal((await value()).includes('font-size'), false, 'rich text: the normal size has no style');
        await rich.keyboard.press('Control+a');
        await choose('color', '#dc2626');
        assert.equal((await value()).includes('<span style="color:#dc2626">Bonjour</span>'), true, `rich text: a colour is a #rrggbb (${await value()})`);
        assert.equal(await rich.evaluate((id) => document.getElementById(id).closest('.crudit-ui-field').querySelector('[data-swatch="color"]').style.getPropertyValue('--crudit-ui-swatch'), id), '#dc2626', 'rich text: the colour in use is shown under the icon');
        await choose('background', '#fef08a');
        assert.equal((await value()).includes('color:#dc2626;background-color:#fef08a'), true, `rich text: the colour and the background in one span (${await value()})`);
        await rich.evaluate((id) => {
            const field = document.getElementById(id).closest('.crudit-ui-field');
            const picker = field.querySelector('[data-menu="color"] input[type="color"]');
            picker.value = '#00ff00';
            picker.dispatchEvent(new Event('change', {bubbles: true}));
        }, id);
        assert.equal((await value()).includes('color:#00ff00'), true, 'rich text: a colour of the picker of the browser');
        await choose('color', '');
        await choose('background', '');
        assert.equal(await value(), '<p>Bonjour</p>', `rich text: no colour, no background (${await value()})`);
        await rich.keyboard.press('Control+a');
        await rich.keyboard.press('End');
        await rich.keyboard.press('Enter');
        await rich.keyboard.type('un');
        await click('bulleted-list');
        await rich.keyboard.press('Enter');
        await rich.keyboard.type('deux');
        await click('indent');
        assert.equal(await value(), '<p>Bonjour</p><ul><li>un<ul><li>deux</li></ul></li></ul>', 'rich text: a list, an item indented');
        await rich.keyboard.press('Control+[');
        assert.equal(await value(), '<p>Bonjour</p><ul><li>un</li><li>deux</li></ul>', 'rich text: Ctrl+[ outdents');
        await click('bulleted-list');

        // The toolbar: Alt+F10, arrows, Home, End, Escape
        await rich.keyboard.press('Alt+F10');
        const focusedTool = () => rich.evaluate(() => document.activeElement.dataset.tool ?? null);
        const first = await focusedTool();
        assert.equal(first !== null, true, 'rich text: Alt+F10 goes to the toolbar');
        await rich.keyboard.press('ArrowRight');
        assert.notEqual(await focusedTool(), first, 'rich text: the right arrow goes to the next tool');
        await rich.keyboard.press('End');
        assert.equal(await focusedTool(), 'indent', 'rich text: End goes to the last tool');
        await rich.keyboard.press('Escape');
        assert.equal(await rich.evaluate((id) => document.activeElement.id, id), `${id}_editor`, 'rich text: Escape goes back to the area');

        // The style menu by keyboard: ArrowDown opens it on the current style, arrows move, Enter chooses, Escape closes
        await rich.keyboard.press('Control+End');
        await rich.keyboard.press('Alt+F10');
        await rich.keyboard.press('Home');
        await rich.keyboard.press('ArrowRight');
        await rich.keyboard.press('ArrowRight');
        assert.equal(await focusedTool(), 'style', 'rich text: the style button is in the roving toolbar');
        await rich.keyboard.press('ArrowDown');
        assert.equal(await rich.evaluate(() => document.activeElement.dataset.value ?? null), 'p', 'rich text: ArrowDown opens the list on the current style');
        await rich.keyboard.press('ArrowDown');
        await rich.keyboard.press('ArrowDown');
        assert.equal(await rich.evaluate(() => document.activeElement.dataset.value ?? null), 'h3', 'rich text: the arrows go through the styles');
        await rich.keyboard.press('Escape');
        assert.deepEqual(await rich.evaluate(() => [document.activeElement.dataset.tool, document.activeElement.getAttribute('aria-expanded')]), ['style', 'false'], 'rich text: Escape closes the list and goes back to the button');
        await rich.keyboard.press('ArrowDown');
        await rich.keyboard.press('ArrowDown');
        await rich.keyboard.press('Enter');
        assert.equal(await rich.evaluate((id) => document.activeElement.id, id), `${id}_editor`, 'rich text: a style chosen goes back to the area');
        assert.equal((await value()).includes('<h2>'), true, 'rich text: Title by keyboard is an h2');
        await style('p');

        // A link: a dialog, an address checked, the focus back in the area
        await rich.keyboard.press('Control+End');
        await rich.keyboard.press('Enter');
        await rich.keyboard.press('Control+k');
        await rich.waitForSelector(`#${id}_link[open]`, {timeout: 3000});
        await rich.fill(`#${id}_link_url`, 'javascript:alert(1)');
        await rich.keyboard.press('Enter');
        assert.equal(await rich.$eval(`#${id}_link_error`, (e) => !e.hidden), true, 'rich text: an address that is not one is refused');
        assert.equal(await rich.$eval(`#${id}_link_url`, (e) => e.getAttribute('aria-invalid')), 'true', 'rich text: the address is invalid');
        await rich.fill(`#${id}_link_url`, 'exemple.fr');
        await rich.fill(`#${id}_link_text`, 'le site');
        await rich.keyboard.press('Enter');
        assert.equal((await value()).includes('<a href="https://exemple.fr">le site</a>'), true, 'rich text: the link is inserted, https:// added');
        assert.equal(await rich.evaluate((id) => document.activeElement.id, id), `${id}_editor`, 'rich text: the focus is back in the area');
        assert.equal(await rich.evaluate((id) => document.getElementById(`${id}_link_url`).form === null, id), true, 'rich text: the inputs of the dialog are not in the form');

        // A paste: the cleaned HTML only
        await rich.evaluate((id) => {
            const area = document.getElementById(`${id}_editor`);
            area.focus();
            const data = new DataTransfer();
            data.setData('text/html', '<meta charset="utf-8"><div style="color:red"><b style="font-weight:normal"><p><span style="font-weight:700">Gras</span> <script>alert(1)</script>et <a href="javascript:x">lien</a></p></b></div>');
            data.setData('text/plain', 'Gras et lien');
            area.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
        }, id);
        const pasted = await value();
        assert.equal(pasted.includes('<strong>Gras</strong> et lien') && !/script|style|javascript/.test(pasted), true, `rich text: a paste is cleaned (${pasted})`);
        await rich.evaluate((id) => {
            const area = document.getElementById(`${id}_editor`);
            area.focus();
            const data = new DataTransfer();
            data.setData('text/html', '<span style="color: rgb(34, 34, 34); background-color: rgb(255, 255, 255); font-size: 12px; text-decoration: underline">Souligné</span>');
            data.setData('text/plain', 'Souligné');
            area.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
        }, id);
        const styled = await value();
        assert.equal(styled.includes('<u>Souligné</u>') && !/color|background|font-size|#222222|rgb/.test(styled), true, `rich text: a paste keeps the underline and brings no colour, background or size (${styled})`);

        // The state of the textarea follows on the area
        assert.deepEqual(await rich.evaluate(() => ['kit-form-richtext-invalid', 'kit-form-richtext-readonly', 'kit-form-richtext-disabled'].map((id) => {
            const area = document.getElementById(`${id}_editor`);
            return [area.getAttribute('aria-invalid'), area.getAttribute('contenteditable')].join();
        })), ['true,true', ',false', ',false'], 'rich text: invalid, read-only and disabled editors');
        assert.equal(await rich.evaluate(() => { document.getElementById('kit-form-richtext-invalid').focus(); return document.activeElement.id; }), 'kit-form-richtext-invalid_editor', 'rich text: the focus of the textarea goes to the area (summary of the errors)');
        await rich.setViewport({width: 360, height: 800});
        assert.equal(await rich.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'rich text: the page scrolls sideways on a phone');
        await rich.close();
    }

    // Markdown editor (3.2.e): the textarea is the field and shows the Markdown; the tools write the syntax through the undo
    // stack. The kit has no server, so no preview tool (the preview is tested with CruditBundle, which has the route).
    {
        const md = await browser.newPage();
        await md.setViewport({width: 1280, height: 900});
        const downloads = [];
        md.on('response', async (response) => {
            try {
                if (response.request().resourceType() === 'script' && (await response.text()).includes('crudit-ui-rich-text__preview-message')) {
                    downloads.push(response.url());
                }
            } catch {
                // A response without a body (redirect, cache)
            }
        });
        await md.goto(new URL('vide', url).href, {waitUntil: 'networkidle0'});
        assert.equal(downloads.length, 0, 'markdown: a page without an editor downloads its controller');
        await md.goto(new URL('crudit-ui/kit', url).href, {waitUntil: 'networkidle0'});
        const id = 'kit-form-markdown-empty';
        await md.waitForSelector(`#${id}`, {timeout: 5000});
        await md.waitForFunction((id) => !document.getElementById(id).parentElement.querySelector('[role="toolbar"]').hidden, {timeout: 5000}, id);
        await new Promise((resolve) => setTimeout(resolve, 300));
        assert.equal(downloads.length, 1, 'markdown: the page that uses an editor downloads its controller once');
        const value = () => md.$eval(`#${id}`, (e) => e.value);
        const tool = (name) => md.$eval(`#${id}`, (e, name) => e.parentElement.querySelector(`[data-tool="${name}"]`).click(), name);
        const pressed = (name) => md.$eval(`#${id}`, (e, name) => e.parentElement.querySelector(`[data-tool="${name}"]`).getAttribute('aria-pressed'), name);
        assert.deepEqual(await md.$eval(`#${id}`, (e) => [e.hidden, e.parentElement.querySelector('[role="toolbar"]').getAttribute('aria-label'), e.parentElement.querySelector('[data-tool="preview"]') === null, [...e.parentElement.querySelectorAll('[data-tool]')].map((t) => t.tabIndex).join()]),
            [false, 'Formatting: Comment', true, [0, ...Array(11).fill(-1)].join()], 'markdown: the textarea stays visible, the toolbar is named by the label, one stop of the Tab key, no preview tool without a server');
        await md.click(`label[for="${id}"]`);
        await md.keyboard.type('Hello');
        await md.keyboard.press('Control+a');
        await md.keyboard.press('Control+b');
        assert.equal(await value(), '**Hello**', 'markdown: bold');
        assert.equal(await pressed('bold'), 'true', 'markdown: bold is pressed at the caret');
        await tool('undo');
        assert.equal(await value(), 'Hello', 'markdown: undo');
        await tool('bulleted-list');
        assert.equal(await value(), '- Hello', 'markdown: bulleted list');
        await md.keyboard.press('End');
        await md.keyboard.press('Enter');
        await md.keyboard.type('World');
        assert.equal(await value(), '- Hello\n- World', 'markdown: Enter goes on with the list');
        // rows gives the height: 4 lines are lower than the 8 of the default
        assert.equal(await md.evaluate(() => document.getElementById('kit-form-markdown-empty').getBoundingClientRect().height < document.getElementById('kit-form-markdown').getBoundingClientRect().height), true, 'markdown: rows gives the height');
        // A bullet is not an italic marker: `* one and *two*` is one word in italic
        await md.click(`#${id}`);
        await md.keyboard.press('Control+a');
        await md.keyboard.type('* one and *two*');
        await md.keyboard.press('Home');
        for (let i = 0; i < 4; i++) {
            await md.keyboard.press('ArrowRight');
        }
        assert.equal(await pressed('italic'), 'false', 'markdown: the caret in "one" is not in italic');
        await md.keyboard.press('End');
        await md.keyboard.press('ArrowLeft');
        await md.keyboard.press('ArrowLeft');
        assert.equal(await pressed('italic'), 'true', 'markdown: the caret in "two" is in italic');
        // Numbers count by level of indentation
        await md.keyboard.press('Control+a');
        await md.keyboard.type('a\n    b\n    c\nd');
        await md.keyboard.press('Control+a');
        await tool('numbered-list');
        assert.equal(await value(), '1. a\n    1. b\n    2. c\n2. d', 'markdown: numbers by level');
        // Enter in a fenced block of code is a line break
        await md.keyboard.press('Control+a');
        await md.keyboard.type('```\n- foo');
        await md.keyboard.press('Enter');
        assert.equal(await value(), '```\n- foo\n', 'markdown: Enter in a block of code continues nothing');
        // A block of code in the middle of a line has its fences on lines of their own
        await md.keyboard.press('Control+a');
        await md.keyboard.type('before one\ntwo after');
        await md.evaluate((id) => { const field = document.getElementById(id); field.setSelectionRange(7, 14); }, id);
        await tool('code');
        assert.equal(await value(), 'before \n```\none\ntwo\n```\n after', 'markdown: fences on lines of their own');
        await tool('code');
        assert.equal(await value(), 'before one\ntwo after', 'markdown: the second click takes the fences and their line breaks away');
        // A longer fence is closed by a fence as long, not by a shorter one
        await md.keyboard.press('Control+a');
        await md.keyboard.type('````\n```\n- foo');
        await md.keyboard.press('Enter');
        assert.equal(await value(), '````\n```\n- foo\n', 'markdown: a shorter fence does not close a block of code');
        // Locked editors do nothing
        assert.deepEqual(await md.evaluate(() => ['kit-form-markdown-readonly', 'kit-form-markdown-disabled'].map((id) => {
            const field = document.getElementById(id);
            field.parentElement.querySelector('[data-tool="bold"]').click();
            return [field.value, field.parentElement.querySelector('[role="toolbar"]').hasAttribute('data-locked')].join();
        })), ['Written by **the customer service**.,true', 'Archived text.,true'], 'markdown: read-only and disabled editors keep their text');
        await md.setViewport({width: 360, height: 800});
        assert.equal(await md.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, 'markdown: the page scrolls sideways on a phone');
        await md.close();
    }

    assert.deepEqual(errors, [], 'errors while loading the page');
    console.log(`OK ${url}`);
} finally {
    await browser.close();
}

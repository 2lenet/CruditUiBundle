import { Controller } from '@hotwired/stimulus';

const SUMMARY = '2lenet--crudit-ui-bundle--error-summary';
let uid = 0;

/*
 * Form validation (lot 3.2.d), on the <form> (attributes: `ui_form_attr()`, which also set `novalidate`: the browser
 * never shows its own bubbles).
 *
 * The browser checks first: if it refuses the form, the server would refuse it too, so nothing is sent and the page does
 * not reload. **Only the attributes HTML are checked** (`required`, `type`, `min`, `max`, `step`, `minlength`, `maxlength`,
 * `pattern`, through `validity`): no rule of the project is written in JavaScript. What an attribute cannot say (a unique
 * value, a rule of the business, two dates that depend on each other) is the server's, and comes back with the summary.
 *
 * - **Messages**: those of the bundle, in the language of the page (value `messages`), never those of the browser. They
 *   name the field (its label, without the star) and give the limit.
 * - **When the form is sent**: each field is checked. With errors: nothing is sent, each field in error has its border, its
 *   icon and its message under it (`<id>_error`, in `aria-describedby`, `aria-invalid`), and the summary (Form:ErrorSummary)
 *   is built at the top of the form and takes the focus. A summary sent by the server is replaced.
 * - **After a first try** (an attempt of the browser, or a form sent back by the server: the value `submitted`): a field in
 *   error is read again as it changes. Valid: its error goes away and so does its entry in the summary. Still wrong: the
 *   message follows the new state. An error that only the server could give (not an attribute) goes away as soon as the value
 *   changes, and may come back with the next sending. A field the user changes and that becomes wrong is marked on `change`
 *   (not at each key: "a@" is not an error yet); it joins the summary at the next sending.
 * - **Before a first try**: no error while typing, except an e-mail or a URL that is not well formed, when the user leaves the
 *   field.
 * - The required fields that the markup does not mark `required` (a translated field in a hidden panel, a combobox, a cron
 *   expression: they would block the form with no message the browser could show) carry `aria-required="true"`: an empty value
 *   is refused all the same.
 *
 * A field hidden (another tab, a closed section) is checked like the others; its link in the summary shows it first
 * (`crudit-ui:reveal`: translatable, tabs and disclosure listen to it).
 *
 * The summary (Form:ErrorSummary) of the server must be **inside the `<form>`**, where this controller looks for it (to
 * replace it and to follow the fields as they are corrected); one above the form would stay beside the client's.
 * A field that cannot be validated (`willValidate` false: disabled, in a disabled fieldset, read-only) is not checked.
 */
export default class extends Controller {
    static values = { messages: Object, submitted: Boolean };

    connect() {
        this.form = this.element;
        this.locale = this.pageLocale();
        this.attempted = this.submittedValue;
        this.listeners = [];
        this.listen(this.form, 'submit', (event) => this.submit(event));
        this.listen(this.form, 'input', (event) => this.read(event.target, false));
        this.listen(this.form, 'change', (event) => this.read(event.target, true));
        this.listen(this.form, 'focusout', (event) => this.blurred(event.target));
    }

    disconnect() {
        this.listeners.forEach(([type, handler]) => this.form.removeEventListener(type, handler));
        this.listeners = [];
    }

    listen(target, type, handler) {
        target.addEventListener(type, handler);
        this.listeners.push([type, handler]);
    }

    // ---- the fields -------------------------------------------------------------------------------------------------

    controls() {
        const seen = new Set();

        return [...this.form.elements].filter((element) => {
            if (!['INPUT', 'SELECT', 'TEXTAREA'].includes(element.tagName) || !element.willValidate || !element.id && !element.name) {
                return false;
            }
            // willValidate: not a disabled field (nor one of a disabled fieldset), a read-only field, a button, a hidden input.
            if (['hidden', 'submit', 'button', 'image', 'reset'].includes(element.type) || element.hasAttribute('data-crudit-ui-novalidate')) {
                return false;
            }
            // A group of radios is one field, named by its first radio.
            if (element.type === 'radio') {
                if (seen.has(element.name)) {
                    return false;
                }
                seen.add(element.name);
            }

            return true;
        });
    }

    // The code of the problem of a field (the key of the message), or null.
    problem(element) {
        const validity = element.validity;
        if (validity.customError && element.validationMessage) {
            return 'custom';
        }
        const missing = validity.valueMissing || this.missing(element);
        if (missing) {
            return element.type === 'file' ? 'valueMissingFile' : (['select-one', 'select-multiple', 'radio'].includes(element.type) ? 'valueMissingChoice' : 'valueMissing');
        }
        if (validity.typeMismatch) {
            return { email: 'typeMismatchEmail', url: 'typeMismatchUrl' }[element.type] ?? 'typeMismatch';
        }
        if (validity.badInput) {
            return element.type === 'number' ? 'badInputNumber' : 'badInput';
        }
        if (validity.tooShort) {
            return this.plural(element.minLength) === 'one' ? 'tooShortOne' : 'tooShortMany';
        }
        if (validity.tooLong) {
            return this.plural(element.maxLength) === 'one' ? 'tooLongOne' : 'tooLongMany';
        }
        if (validity.rangeUnderflow) {
            return 'rangeUnderflow';
        }
        if (validity.rangeOverflow) {
            return 'rangeOverflow';
        }
        if (validity.stepMismatch) {
            return 'stepMismatch';
        }
        if (validity.patternMismatch) {
            return 'patternMismatch';
        }

        return validity.valid ? null : 'invalid';
    }

    // Required by aria-required (the markup could not use `required`): an empty text, or an empty combobox.
    missing(element) {
        if (element.getAttribute('aria-required') !== 'true' || element.required) {
            return false;
        }
        if (element.getAttribute('role') === 'combobox') {
            const value = element.closest('.crudit-ui-combobox')?.querySelector('input[type="hidden"]');

            return value ? value.value.trim() === '' : false;
        }

        return ['checkbox', 'radio', 'file'].includes(element.type) ? false : element.value.trim() === '';
    }

    // Intl only knows BCP 47 tags: fr_FR, written by many applications from their locale, is read as fr-FR. A lang it
    // still refuses, or an empty one, gives the language of the browser instead of an error that would stop the
    // message (as char_count).
    pageLocale() {
        const lang = document.documentElement.lang;
        if (lang) {
            try {
                return Intl.getCanonicalLocales(lang.replace(/_/g, '-'))[0];
            } catch {
                // The language of the browser
            }
        }

        return undefined;
    }

    plural(count) {
        return new Intl.PluralRules(this.locale).select(count);
    }

    // What the field is called: its label (or the legend of its group), without the star nor the hidden complements.
    name(element) {
        const group = element.closest('fieldset');
        const label = element.type === 'radio'
            ? group?.querySelector(':scope > legend')
            : (element.labels?.[0] ?? (element.id ? this.form.querySelector(`label[for="${CSS.escape(element.id)}"]`) : null));
        const text = label ? this.text(label) : (element.getAttribute('aria-label') || element.getAttribute('name') || '');

        return text.replace(/\s+/g, ' ').trim();
    }

    text(node) {
        const copy = node.cloneNode(true);
        copy.querySelectorAll('.crudit-ui-required, .crudit-ui-visually-hidden, [aria-hidden="true"], svg').forEach((hidden) => hidden.remove());

        return copy.textContent ?? '';
    }

    message(element, code) {
        if (code === 'custom') {
            return element.validationMessage;
        }
        const messages = this.messagesValue;
        const values = {
            '%field%': this.name(element),
            '%min%': this.limit(element, element.getAttribute('min') ?? element.minLength),
            '%max%': this.limit(element, element.getAttribute('max') ?? element.maxLength),
            '%step%': element.getAttribute('step') ?? '',
        };

        const text = (messages[code] ?? messages.invalid ?? '').replace(/%field%|%min%|%max%|%step%/g, (token) => values[token]);

        // The `title` of an input with a `pattern` says what the pattern wants (the convention of HTML): it follows.
        return code === 'patternMismatch' && element.title ? `${text} ${element.title}` : text;
    }

    // A date or a time limit is written in the language of the page, a number as it is.
    limit(element, value) {
        if (element.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return new Intl.DateTimeFormat(this.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
        }

        return String(value);
    }

    // ---- the errors of a field ---------------------------------------------------------------------------------------

    // The element that carries aria-invalid and aria-describedby: the input, or the fieldset of a group of radios.
    described(element) {
        return element.type === 'radio' ? (element.closest('fieldset') ?? element) : element;
    }

    row(element) {
        return this.described(element).closest('.crudit-ui-field') ?? this.described(element).parentElement;
    }

    mark(element, text) {
        const described = this.described(element);
        const row = this.row(element);
        const id = `${element.id || element.name}_error`;
        let error = document.getElementById(id);
        if (!error) {
            error = document.createElement('p');
            error.id = id;
            error.className = 'crudit-ui-error';
            error.innerHTML = `${this.messagesValue.icon ?? ''}<span></span>`;
            row.append(error);
        }
        error.querySelector('span').textContent = text;
        row.classList.add('crudit-ui-field--invalid');
        described.setAttribute('aria-invalid', 'true');
        const ids = (described.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
        if (!ids.includes(id)) {
            described.setAttribute('aria-describedby', [...ids, id].join(' '));
        }
    }

    clear(element) {
        const described = this.described(element);
        const id = `${element.id || element.name}_error`;
        document.getElementById(id)?.remove();
        this.row(element).classList.remove('crudit-ui-field--invalid');
        described.removeAttribute('aria-invalid');
        const ids = (described.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((token) => token && token !== id);
        if (ids.length) {
            described.setAttribute('aria-describedby', ids.join(' '));
        } else {
            described.removeAttribute('aria-describedby');
        }
    }

    // A field whose validity is kept by another controller (it sets and removes aria-invalid itself): `data-crudit-ui-validity-owned`.
    owned(element) {
        return this.described(element).hasAttribute('data-crudit-ui-validity-owned');
    }

    invalid(element) {
        return this.described(element).getAttribute('aria-invalid') === 'true';
    }

    // ---- sending ---------------------------------------------------------------------------------------------------

    submit(event) {
        if (event.submitter?.hasAttribute('formnovalidate')) {
            return;
        }
        const errors = [];
        this.controls().forEach((element) => {
            const code = this.problem(element);
            if (code) {
                const text = this.message(element, code);
                this.mark(element, text);
                errors.push({ message: text, target: element.id || element.name });
            } else if (this.invalid(element) && !this.owned(element)) {
                // Valid, but marked by the server: the browser cannot say it is wrong, the server will.
                this.clear(element);
            }
        });
        this.attempted = true;
        if (!errors.length) {
            this.summary()?.remove();
            return;
        }
        event.preventDefault();
        this.show(errors);
    }

    summary() {
        return this.form.querySelector('.crudit-ui-error-summary');
    }

    // The summary of the errors, built as the component Form:ErrorSummary writes it: its controller takes the focus.
    show(errors) {
        const messages = this.messagesValue;
        const level = messages.level ?? 2;
        const count = errors.length;
        const base = `${this.form.id || `form-${++uid}`}-errors`;
        const summary = document.createElement('div');
        summary.className = 'crudit-ui-error-summary';
        summary.setAttribute('role', 'alert');
        summary.tabIndex = -1;
        summary.setAttribute('aria-labelledby', `${base}-title`);
        summary.dataset.controller = SUMMARY;
        Object.entries({ one: 'summaryOne', many: 'summaryMany', none: 'summaryNone', 'remaining-one': 'summaryRemainingOne', 'remaining-many': 'summaryRemainingMany' }).forEach(([name, key]) => {
            summary.setAttribute(`data-${SUMMARY}-${name}-value`, messages[key] ?? '');
        });
        const title = document.createElement(`h${level}`);
        title.className = 'crudit-ui-error-summary__title';
        title.id = `${base}-title`;
        title.setAttribute(`data-${SUMMARY}-target`, 'title');
        title.innerHTML = `${messages.icon ?? ''}<span data-${SUMMARY}-target="titleText"></span>`;
        title.querySelector('span:last-child').textContent = (count === 1 ? messages.summaryOne : messages.summaryMany).replace('%count%', String(count));
        const list = document.createElement('ul');
        list.className = 'crudit-ui-error-summary__list';
        list.setAttribute(`data-${SUMMARY}-target`, 'list');
        errors.forEach((error) => {
            const item = document.createElement('li');
            item.dataset.target = error.target;
            const link = document.createElement('a');
            link.className = 'crudit-ui-error-summary__link';
            link.href = `#${error.target}`;
            link.setAttribute('data-action', `${SUMMARY}#go`);
            link.textContent = error.message;
            item.append(link);
            list.append(item);
        });
        const status = document.createElement('p');
        status.className = 'crudit-ui-visually-hidden';
        status.setAttribute('role', 'status');
        status.setAttribute(`data-${SUMMARY}-target`, 'status');
        summary.append(title, list, status);
        this.summary()?.remove();
        this.form.prepend(summary);
    }

    // ---- reading again ---------------------------------------------------------------------------------------------

    // A field changes (input: a key; change: the value is committed).
    read(field, committed) {
        if (!this.form.contains(field) || !['INPUT', 'SELECT', 'TEXTAREA'].includes(field.tagName) || ['hidden', 'submit', 'button', 'image', 'reset'].includes(field.type)) {
            return;
        }
        const element = this.canonical(field);
        const code = this.problem(element);
        if (this.invalid(element)) {
            if (code === null) {
                // Fixed, or an error that only the server could give: it goes away with the next change. Not the state of a
                // field that another controller keeps itself (a format helper that checks an address): it is its own.
                if (!this.owned(element)) {
                    this.resolved(element);
                }
            } else {
                const text = this.message(element, code);
                this.mark(element, text);
                this.entry(element)?.querySelector('a')?.replaceChildren(text);
            }
        } else if (code && this.attempted && committed) {
            this.mark(element, this.message(element, code));
        }
    }

    // A group of radios is one field, named by its first radio.
    canonical(element) {
        return element.type === 'radio' && element.name
            ? (this.form.querySelector(`input[type="radio"][name="${CSS.escape(element.name)}"]`) ?? element)
            : element;
    }

    resolved(element) {
        const target = element.id || element.name;
        this.clear(element);
        const summary = this.summary();
        if (summary) {
            this.application.getControllerForElementAndIdentifier(summary, SUMMARY)?.resolve(target);
        }
    }

    entry(element) {
        return this.summary()?.querySelector(`li[data-target="${CSS.escape(element.id || element.name)}"]`) ?? null;
    }

    // Before the first try, an e-mail or a URL that is not well formed is said when the user leaves the field.
    blurred(element) {
        if (this.attempted || !['email', 'url'].includes(element?.type) || element.value === '') {
            return;
        }
        const code = this.problem(element);
        if (code) {
            this.mark(element, this.message(element, code));
        }
    }
}

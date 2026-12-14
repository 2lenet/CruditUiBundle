# Form theme

`@LleCruditUi/form/theme.html.twig` is a Symfony form theme built on `form_div_layout.html.twig`, **without Bootstrap**:
the inputs of the design system. It needs `symfony/form` in the project (the bundle does not require it). The design
kit page shows its markup (section *Form inputs*).

## Using it

For the whole project:

```yaml
# config/packages/twig.yaml
twig:
    form_themes: ['@LleCruditUi/form/theme.html.twig']
```

For one form only, whatever the global theme (`only` leaves out the themes of the project, `bootstrap_5_layout`…):

```twig
{% form_theme form with ['@LleCruditUi/form/theme.html.twig'] only %}
```

An application keeps its own layout (sections, grid, buttons) in a theme of its own, on top of this one:

```twig
{# templates/form/theme.html.twig #}
{% use '@LleCruditUi/form/theme.html.twig' %}

{% block crudit_ui_label_after %}{# after the label, on its line: a Toggletip #}{% endblock %}
```

CruditBundle does so (`@LleCrudit/form/theme.html.twig`, sections and grid of 4 columns).

## What it renders

| | Markup |
|---|---|
| Row | `div.crudit-ui-field` (`--invalid` with an error), `row_attr` merged on it |
| Label | above the input, `label.crudit-ui-label` pointing to it (`for`), in `div.crudit-ui-field__label-row` |
| Required | the attribute `required`, and a star `span.crudit-ui-required` hidden from assistive technologies: **explain it** above the form ("The fields marked with a star (*) are required"). A compound field has the star only when it is one field (choices as boxes, a date or a time in lists), not a sub-form, a collection or a repeated field |
| Help | `div.crudit-ui-help#<id>_help` (a `div`: with `help_html`, it may hold a list or paragraphs) |
| Error | `p.crudit-ui-error#<id>_error`, with an icon; the input has `aria-invalid="true"` |
| `aria-describedby` | the unit of an amount or a percentage, then the ids given by the project in `attr`, then the help, the counter of characters and the error; each list of a date or a time in lists is also attached to the help and the error of its field |
| Errors of the whole form | `div.crudit-ui-form-errors` with `role="alert"` |
| Compound field, choices as boxes | `fieldset.crudit-ui-field.crudit-ui-field__group` named by its `legend` |
| Text, number, date… | `input.crudit-ui-input` |
| Keyboard of a phone | `inputmode` for the kind of the value, unless `attr` gives one: an integer is `type="number"` (the keyboard of the browser, with a minus key on iOS), `numeric` (the digit pad, no minus key on iOS) only with `attr.min` at 0 or more; `numeric` for each input of a date or a time in inputs (`widget: 'text'`); `decimal` for a number, an amount or a percentage typed as text (Symfony sets it for a number and an amount, `numeric` with `scale: 0`); an e-mail, a phone and a URL have their keyboard from their type (`email`, `tel`, `url`); `spellcheck="false"` on an e-mail address. A number stays typed as text (Symfony reads the point and the comma); with `html5: true`, `type="number"` has the keyboard of the browser. The keyboard `decimal` of iOS has no minus key either: `attr: {inputmode: 'text'}` for a number that may be negative |
| Counter of characters | a long text with `attr.maxlength`: `p.crudit-ui-field__count#<id>_count` under the help ("27 / 80 characters"), attached to the input; the controller `char-count` (on the input) updates it while typing and tells the characters left to assistive technologies near the limit (the last tenth, 5 at least; `data-2lenet--crudit-ui-bundle--char-count-threshold-value` on the input to change it), once the typing pauses (not when the page is loaded, nothing typed yet), in a live region `span#<id>_count_live` next to the counter: not inside it, the description of the input stays the count. Two forms of the message, `crudit_ui.form.count.left_one` (the plural category `one`) and `left_many` (all the others), chosen in the locale of the request (`data-2lenet--crudit-ui-bundle--char-count-locale-value`, a tag BCP 47: `ar_SA` becomes `ar-SA`; the `lang` of the page without a request or if `Intl` refuses the locale): a language with the forms `few` or `many` (Polish, Russian, Arabic…) needs more messages; none left has its own message `full`. A text on one line has it with the variable `counter`, `{{ form_row(form.code, {counter: true}) }}` (Symfony puts the length of the column of a string in `maxlength`: every text would have one); `counter: false` takes it away from a long text. The counter comes with the row: `form_widget()` alone has none, and is not attached to one |
| Date or time in lists | `widget: 'choice'` or `'text'`: the lists or the inputs on one line (`.crudit-ui-date-lists`), wrapped when the room is short; an input as wide as its digits (two, four for the year: `.crudit-ui-input--year`), with the digit pad (`inputmode="numeric"`); the legend names the field, each list (or input of `widget: 'text'`) its part, `aria-label` *Day*, *Month*, *Year*, *Hour*, *Minute*, *Second* |
| List | `select.crudit-ui-select`; the empty option of a required list is disabled: once a value is chosen, it cannot be chosen again |
| Long text | `textarea.crudit-ui-input.crudit-ui-textarea` |
| List with search | a list (not `expanded`) with the variable `combobox`: see [List with search](#list-with-search) |
| Translated field, cron expression | templates included by a field type (CruditBundle): see [Translated field](#translated-field) and [Cron expression](#cron-expression) |
| Checkboxes, radios | `ul.crudit-ui-check-list > li > label.crudit-ui-check` (input and label); each input is attached to the help and the error of the field |
| Segmented control | short choices, one answer (`expanded`, not `multiple`), asked with the variable `segmented` (like `counter`, a variable of the call to `form_row()`, as `label` or `help`: no `crudit_ui_` prefix, but do not define a variable of these names in a theme stacked with `{% use %}`): `{{ form_row(form.size, {segmented: true}) }}` (CruditBundle: the option `segmented` of a choice). `div.crudit-ui-segmented > label.crudit-ui-segmented__option` with the native radio (`__input`, invisible over its label: the arrows of the keyboard, sent with the form) and its label (`__label`); each radio is attached to the help and the error. Not required: an empty choice first ("None", the option `placeholder` to name it, `placeholder: false` to take it away). Made for a few short choices: on one line, they go on the next lines when the room is short (a phone, each choice 6rem at least) |
| A checkbox alone | its label next to it, inside the widget: `label_attr` goes on this `label.crudit-ui-check` |
| Switch | a checkbox with `attr: {role: 'switch'}`: `label.crudit-ui-switch`, a native `input[type=checkbox][role=switch]` (sent with the form) and its state written, *Yes* / *No* (hidden from assistive technologies, which read the state of the switch); its label stays above |
| Amount, percentage | `div.crudit-ui-input-group` with the unit (`span.crudit-ui-input-group__unit#<id>_unit`, read with the input: `aria-describedby`): the focus surrounds the input and its unit |
| Colour | `div.crudit-ui-input-group.crudit-ui-input-group--color`: the native picker and its code next to it (hidden from assistive technologies: the picker tells its value), kept up to date by the controller `color-code` |
| File | a drop zone covered by the native `input[type=file]`: see [File](#file) |
| Collection | a list of named lines, with the buttons Add, Remove, Move up and Move down: see [Collection](#collection) |

No floating label, no `placeholder` used as a label.

The controllers `char-count` and `color-code` are enabled by Flex (`assets/controllers.json`, see
[Installation](installation.md)); without them the counter shows the length of the value when the page is loaded and
the code of a colour its value then. This length is counted by the server (characters), the browser and `maxlength`
count UTF-16 units and a line break as one character, where a stored value often has two (`\r\n`): without the
controller, the first count may differ a little; the controller counts again when it connects. Both controllers show the
values put back by a reset of the form; a value changed by a script is shown after an `input` event
(`input.dispatchEvent(new Event('input', {bubbles: true}))`).

## List with search

A list with the variable `combobox` (`{{ form_row(form.zones, {combobox: true}) }}`; CruditBundle sets it on a choice
with several answers) is a list with search, the ARIA combobox pattern (the field `UiCombobox` of the crudit-v2 mockup,
in place of Tom Select):

- `div.crudit-ui-combobox` (`--invalid`, `--disabled`), with the controller `combobox`;
- the choices made, `ul.crudit-ui-combobox__tokens` named "*Zones*: choices made", each `li.crudit-ui-combobox__token`
  with a button *Remove …* (none when the field is disabled; a script that disables or enables the input is followed:
  `--disabled` and the buttons come and go with it);
- the input `input#<id>.crudit-ui-combobox__input`, `role="combobox"`, attached to `ul#<id>_listbox` (`role="listbox"`,
  `aria-multiselectable` with several answers), to the help and the error; `aria-required` instead of `required`;
  the placeholder of the field, else *Search…*;
- a live region that tells the count of choices, a choice added or removed, no result, an error, *Loading…* when
  Enter is pressed before the choices of the text are there;
- the value is sent by a hidden `<select>` with the name of the field (its options are the choices).

The choices are those of the field, groups flattened. The preferred choices that are not among the others
(`duplicate_preferred_choices: false`) come first, as in a native list. A disabled choice (`choice_attr` with
`disabled`) is shown (`aria-disabled`) but cannot be chosen; already chosen, it keeps its token without a button. The
options of the hidden `<select>` are read again each time the list opens: a script may change them (a field that
depends on another one). The reset of the form gives back the choices made of the server (also after a restore from the
cache of Turbo).

The keyboard: the list opens on the focus, a click and the arrows; up and down move the active option
(`aria-activedescendant`, the focus stays in the input), Enter chooses it without sending the form, Escape closes the
list (not a dialog around it), Backspace in an empty input removes the last choice. With several answers the list stays
open, else a choice replaces the other one and closes it. What is typed filters the choices, accents and case left
aside, and is marked in them. With one answer too, Backspace in an empty input removes the choice, as its button does
(as the mockup): a required field left empty is refused by the validation when the form is sent.

The first 50 choices that match are shown, then a line tells how many there are (*First 50 results of 1234: refine the
search.*); the count read by a screen reader is the total. For more than a few hundred choices, prefer the choices from
the server (`AutocompleteType` of CruditBundle): all the choices of the page are in the HTML.

The list is in `position: fixed`, under the field, or above it when there is no room below: a dialog, a card or a table
that scrolls does not cut it. It follows the field when the page scrolls, and stays in the part of the page seen on a
phone, above the virtual keyboard (`visualViewport`).

**From the server**: a field type whose widget block renders `crudit_ui_combobox_widget` and sets `combobox_url` (and
`combobox_selected`, the choices made: `[{value, label}]`), such as `AutocompleteType` of CruditBundle, asks its choices to `GET <url>?q=<text>&offset=<n>&limit=20`, answered by
`{"items": [{"id", "text"}], "next_offset": <n>, "total_count": <n>}` (the answer of the route `autocomplete` of
CruditBundle). The first choices are asked when the list opens (`combobox_min_length`: characters typed before a
request, 0), the ones of the text 200 ms after the last key, the next ones when the list is scrolled to its end;
the request still running is cancelled by a newer one. The first page of the empty text is kept: the list opens again on
it without a request (Tab through a form). The list asks no more once `next_offset` reaches `total_count`, or when a
page is empty. The value is sent by a hidden input, the values joined by a comma
(`combobox_separator`): the field type reads this text (a data transformer, as `EntityToIdTransformer` of CruditBundle),
so a value must not contain the separator (ids do not). A `ChoiceType` reads a list: on it, `combobox_url` is ignored and
its choices stay in the page.

The markup is in `@LleCruditUi/form/_combobox.html.twig`, which a page without a Symfony form can include with plain
values (see its header; the kit does so). JavaScript is needed: without it the choices cannot be changed. The controller
`combobox` is loaded when a page has one (`fetch: lazy`).

## Collection

The theme replaces the rendering of every `CollectionType` and every `FileType` of the application, not only those of
CruditBundle. An application with its own JavaScript for collections or files (lines added from the prototype, buttons
of its own) removes it, else both run on the same field.

A `CollectionType` (the field `CollectionField` of the crudit-v2 mockup) is a fieldset named by its legend, holding
`div.crudit-ui-collection#<id>` with the controller `collection`:

- `ol.crudit-ui-collection__rows`, one `li.crudit-ui-collection__row` per line, named by `aria-label` ("Line 2") and
  numbered (`span.crudit-ui-collection__index`, hidden from assistive technologies). The lines are numbered in the order
  of the page, not by their keys. The text that names a line is the variable `collection_entry_label`, with `%index%`
  (translated in the domain of the field: `{{ form_row(form.lines, {collection_entry_label: 'Piece %index%'}) }}`;
  CruditBundle: the option `entry_label`), else `crudit_ui.collection.entry` ("Line %index%");
- the fields of a line in `div.crudit-ui-collection__fields`, each one its row with its label, followed by the name of
  its line, read but not shown ("Quantity, Line 2"). On a wide screen (`md` and more) the fields of a line are side by
  side, in columns of the same width on every line, and their labels are shown on the first line only; on a narrow one
  they are one under the other, each with its label. This supposes the same fields in the same order on every line (a
  `CollectionType` of one entry type): lines with fields of their own (a listener `PRE_SET_DATA` of the entry type) would
  have their columns under the labels of the first line. A line of one field (a `TextType` entry) has a hidden label,
  the name of the line;
- with `allow_delete`, a button "Remove: Line 2" on each line (`.crudit-ui-collection__remove`);
- with the variable `collection_sortable`, the name of the field of the position of a line (a `HiddenType` of the entry
  type: `{{ form_row(form.lines, {collection_sortable: 'position'}) }}`; CruditBundle: the option `sortable`, which
  requires it), the buttons
  "Move up: Line 2" and "Move down: Line 2" (the first line cannot go up, the last one cannot go down). Each time the
  lines change, the controller writes 1, 2, 3… in this field (`input[data-crudit-ui-collection-position]`); the values of
  the server are kept until then. **The order is kept only if the application reads the lines in this order**
  (Doctrine: `#[ORM\OrderBy(['position' => 'ASC'])]` on the relation). The field is rendered without a label: use a
  `HiddenType` (its errors go up, as for any hidden field: `error_bubbling`; the errors kept by the field, another type
  or `error_bubbling: false`, are shown under it). The lines are shown in the order of their positions, those without a
  position (or with one that is not a number) last: a form sent back with errors shows the order chosen by the user
  (Symfony keeps the lines in the order of their keys), the order that will be saved;
- with `allow_add`, the prototype in a `<template>` and a button "Add" (named "Add: *Lines*"); a line added takes the
  index after the greatest one (`data-…-index-value`), so the names of the fields stay unique;
- an empty collection says it (`p.crudit-ui-collection__empty`, "No lines yet.").

A line rendered alone (`{{ form_row(form.lines[0]) }}`, to lay out the lines yourself) reads its collection: its name, its
number and its buttons come from its place among the lines of the collection ("Line 1" for the first one), in the order
of their positions with `collection_sortable`. Each line reads all the lines of its collection: rendering many lines one
by one costs more than rendering the collection.

**A collection inside a line** (a collection in the entry type): give it a `prototype_name` of its own (`'__part__'`),
as Symfony asks. The prototype of the inner collection is inside the one of the outer collection: when a line is added,
the controller writes its index in place of the name of the outer prototype everywhere in its HTML, also in the inner
prototype (its fields have the index of their line: `form[lines][4][parts][__part__][name]`). With the same name
(`__name__` at both levels), the inner placeholder would be replaced too and the inner button Add would no longer work:
in debug (`kernel.debug`), rendering the inner collection throws a `LogicException` that names it.

The controller moves the focus after each action (the first field of a line added; after a removal the first field of
the line that takes its place, else the button Add; after a move the same button, or the other one at the end) and tells
the change in a live region (`role="status"`): "Line 3 added.", "Line 2 removed.", "Moved to position 1 of 3.". The
names of the lines, of their buttons and of their fields follow the lines. Without JavaScript the lines are shown and
sent, the buttons do nothing. A reset of the form gives back the values of the fields, not the lines: the lines added,
removed or moved stay as they are (their positions follow them). The controller `collection` is loaded when a page has
one (`fetch: lazy`).

## File

A `FileType` (the field `FileUpload` of the crudit-v2 mockup) is `div.crudit-ui-file` with the controller `file-drop`:

- `div.crudit-ui-file__zone`, "Drop a file here or browse" (hidden from assistive technologies: the input is named by the
  label of the field), covered by the native `input[type=file].crudit-ui-file__input`, transparent: a click anywhere
  opens the picker of the browser and a file dropped on the zone is chosen, also without JavaScript; the zone shows the
  focus of the input. `attr` (`accept`…), the help and the error are those of the input;
- the files chosen, listed by the controller in `ul.crudit-ui-file__list`: the name, the size ("12 KB", "1.5 MB", in the
  locale of the request, Latin digits) and, for an image, a preview (`alt` "Preview of *name*"), with a button "Remove
  *name*" that empties the input (several files: the others are kept) and gives the focus back to it;
- the file already sent, given by the form theme of the application (CruditBundle: VichUploaderBundle) with the variable
  `crudit_ui_file_current`: `{name, size, download, preview}` (size in bytes, or `null`: "Current file" without size;
  download and preview: URLs, or `null`). Its preview, a link "Download *name*", and, with the variable
  `crudit_ui_file_delete` (the name of a checkbox that asks the deletion), a button "Delete *name*": it checks the hidden
  checkbox, the line is struck through and says "Will be deleted when saved", a button "Cancel the deletion" puts it
  back. The focus goes from one button to the other.
  For one file per field (not `multiple`), a file chosen replaces it when the form is saved (VichUploaderBundle sends it
  even when the deletion is asked): while a file is chosen, the line is struck through and says "Will be replaced when
  saved". The two actions exclude each other: choosing a file cancels the deletion asked, Delete removes the file chosen.

Each change is told in a live region. A dragged file marks the zone (`crudit-ui-file--dragging`). The markup is in
`@LleCruditUi/form/_file.html.twig`, with the HTML of the input (see its header; the kit and CruditBundle include it);
`form_widget(form.file, {crudit_ui_file_input_only: true})` renders the input alone. The controller `file-drop` is
loaded when a page has one (`fetch: lazy`).

## Translated field

`@LleCruditUi/form/_translatable.html.twig` (the field `TranslatableField` of the crudit-v2 mockup; CruditBundle:
`GedmoTranslatableType`) shows one tab per language, the input of the language in its panel. It has the markup of the
component [Tabs](components.md) (classes `crudit-ui-tabs*`, ARIA tabs pattern, controller `tabs`: arrows, Home, End),
built from plain values (see the header of the template), since `Tabs` wants a Twig block per tab:

- the tablist is named "Languages: *Title*", a tab by the name of its language, then a star (hidden from assistive
  technologies) when the language is required;
- a tab says the state of its language, as part of its name: "English · empty", or "Deutsch · error" with an icon;
- each panel has a hidden label "*Title* (*language*)" (`<input_id>_label`), the input (given as HTML, with its own
  `lang`, `required`, `aria-describedby`), then its errors;
- the tab shown first is the first in error (after a form sent, the error is not hidden behind another tab), else
  `selected`, else the first.

The input of the first language, also pointed by the visible label of the field, gets
`aria-labelledby="<input_id>_label"`: its name is then "*Title* (*language*)", not the two labels. The controller
`translatable` (`fetch: lazy`) updates " · empty" on the event `input`; " · error" stays until the form is sent again.
The [rich text editor](#rich-text) dispatches `input` on its textarea, so the tab follows it (an editor that does not leaves " · empty" as it was). Unlike
`Tabs`, the panels have no `tabindex`: each one holds an input, the next stop of the keyboard after the tab. The
controller takes `required` away from the inputs (`aria-required="true"` instead): a required input in a hidden panel
would stop the form in the browser with no message it can show (see [`novalidate`](#novalidate)); the server refuses an
empty value.

## Rich text

`@LleCruditUi/form/_rich_text.html.twig` (the field `RichTextEditor` of the crudit-v2 mockup; CruditBundle: `RichTextType`,
which replaces `CKEditorType` and FOSCKEditorBundle) is a toolbar and an editing area for the HTML of a `<textarea>`,
with the controller `rich-text` (`fetch: lazy`: a page without an editor does not download it). It is given the HTML of
the textarea (`input`, `id`), the name of the field (`label`) and, if needed, `tools`, `invalid` and `class` (see the
header of the template; the kit and CruditBundle include it).

**The textarea stays the field of the form**: its `name`, `id`, `required`, help, error and value are those of any
textarea, and it is what the form sends. Without JavaScript the toolbar and the area have `hidden` and the textarea is
shown as it is, a text area of HTML. The controller takes `hidden` away, hides the textarea and follows its changes
(`disabled`, `readonly`, `aria-invalid`, `aria-describedby`, `aria-required`) on the area. `rows` gives the height of the
area (8 lines by default).

- **The area** is `div[contenteditable][role="textbox"][aria-multiline]`, named by the label of the field
  (`label[for]`; a click on the label focuses it), described by the help, the error and a hint of the keyboard ("Formatting
  toolbar: Alt+F10"), with `dir="auto"`. A required textarea gets `aria-required="true"` instead of `required` (a field with
  `hidden` cannot show the message of the browser); the server refuses an empty value. `focus()` of the textarea sends the
  focus to the area: the summary of the errors, the validation of the form and the translated fields (`crudit-ui:reveal`)
  reach the editor as they reach any field. An empty editor says its `placeholder`.
- **The toolbar** is `role="toolbar"` named "Formatting: *Title*", with one stop of the Tab key (roving `tabindex`), the
  arrows (reversed in right-to-left), Home and End between the tools, Escape back to the area, Alt+F10 from the area to
  the toolbar. Tools: undo, redo, style, size, bold, italic, underline, text colour, background colour, the four alignments (`align-left`, `align-center`, `align-right`, `align-justify`), link, quote, bulleted and numbered lists, outdent and indent
  (`tools` chooses and orders them; `"|"` separates the groups, which wrap as a whole). A toggle says `aria-pressed`
  (bold, italic, underline, the alignments, quote, lists; one alignment is pressed); an action that cannot run says `aria-disabled` (undo and redo with nothing to
  undo; indent and outdent outside a list: they only move the items of a list, never a paragraph). A tool takes the focus back
  to the area. Each tool is an [IconButton](components.md) with a tooltip that says its shortcut: Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+K
  (link), Ctrl+Z, Ctrl+Shift+Z, Ctrl+[ and Ctrl+] (outdent and indent a list item; by the position of the key, so on an AZERTY keyboard the keys of "^" and "$"; they are not announced in the tooltip nor in `aria-keyshortcuts`, which cannot name a key by its place).
- **Menus** (`style`, `size`, `color`, `background`): a button of the toolbar (it keeps the one stop of the Tab key
  and the arrows of the toolbar) and a list under it, as the [Dropdown](components.md) (disclosure pattern, not an ARIA menu).
  The down arrow opens the list on the current choice, the arrows (and Home, End) go through it, Enter chooses and goes back to
  the area, Escape closes it and goes back to the button, Tab closes it and goes on, a click outside closes it. The choice in
  use is `aria-pressed`. The mouse does not take the focus from the area (the selection stays). The commands are the browser's
  (`execCommand`), so the undo stack stays.
  - **Style**: *Normal*, *Title* (`<h2>`), *Subtitle* (`<h3>`), *Small title* (`<h4>`; the page has its `<h1>`), each shown at
    the size it has in the text. The button shows the style at the caret (its name is "Style: Subtitle"). There are no
    `heading-1/2/3` tools.
  - **Size**: seven steps (very small, small, normal, large, very large, huge, giant): a `<span style="font-size:0.7em|0.85em|1.25em|1.5em|1.75em|2em">` (normal has no style; no free size: the steps are relative to the text around, so the font size chosen by the reader still applies).
  - **Alignment**: four toggle buttons (not a menu: one click, and the state is seen at once): left, centre, right, justified: `style="text-align:left|center|right|justify"` on the paragraph, the
    heading, the item or the quote. A choice that is the direction of the text anyway (left in a left-to-right block) writes
    nothing. The values are physical, not `start` and `end`: the user chooses a side.
  - **Colours** (`color`, `background`): a palette of buttons named by a hidden text (never by the colour alone), "no colour"
    (default colour, no background) and *Other colour…*, the picker of the browser (an `input type="color"` with no form). A
    `<span style="color:#rrggbb;background-color:#rrggbb">`. The colour in use is a bar under the icon of the button
    (decoration, `aria-hidden`). The palettes are the template variables `colors` and `backgrounds` (name => `#rrggbb`; the
    name is translated `crudit_ui.rich_text.color.<name>`, `.background.<name>`, or shown as it is); `RichTextType` has the
    options `colors` and `backgrounds`.
  - What these styles produce is the author's: the contrast and the legibility of the text, in the light and in the dark
    theme, are not checked.
- **What is written and kept**: p, h2 to h4, strong, em, u, span, a, blockquote, ul, ol, li, br, and `style` only as above
  (`utils/html.js` in the browser, `StyleAttributeSanitizer` on the server, the same rules: a colour as `#rrggbb`, the six
  sizes, the four alignments, nothing else). A paste brings the underline and the alignments, **not** the colours, the
  backgrounds and the sizes of the page it comes from (a white background or a grey text would stay in the text).
- **The link** is edited in a [Dialog](components.md): the address (`http`, `https`, `mailto`, `tel` or an address of the site;
  `example.org` becomes `https://example.org`, an e-mail address `mailto:`; `javascript:` and the like are refused with a
  message), the text when nothing is selected, and "Remove link" on an existing link. The inputs of the dialog have a `form`
  attribute that names nothing: they are not sent and are not changes of the form.
- **Paste and drop**: only the cleaned HTML or the plain text is inserted (nothing of the styles of Word or of a web page: a
  span in bold becomes `strong`, `<div>` a paragraph, headings from `h1` to `h6` one of the three levels). A file dropped is
  refused.

**The HTML the editor writes** is cleaned in the browser (`dist/utils/html.js`: `p`, `h2` to `h4`, `strong`, `em`,
`u`, `span`, `a[href]`, `blockquote`, `ul`, `ol`, `li`, `br`; attributes: the `href`, and a `style` of a closed list, see above) and written in the textarea after each
change, which gets an `input` event (the tracking of the changes, the validation, the translated fields and the counters
see the editor as a field) and, when the editor is left, a `change`. This cleaning is not a barrier: the server cleans
again with the same list (CruditBundle: `HtmlSanitizer`). The area itself is only rewritten when the form is reset, when a
script changes the value of the textarea, or on a paste: the caret never moves while typing.

The engine is `document.execCommand`, the only way that keeps the undo stack of the browser (Ctrl+Z, the menu, the keyboard of
a phone). Chrome and Safari (iOS too) are tested; the commands that restructure the text (lists, headings, indentation)
put the selection back where it was. A table, an image or a style are not part of the editor: what a pasted text brings of
them is dropped.


## Markdown editor

`@LleCruditUi/form/_markdown.html.twig` (CruditBundle: `MarkdownType`, which replaces the EasyMDE editor) is a toolbar and a
preview around a `<textarea>` that holds Markdown, with the controller `markdown-editor` (`fetch: lazy`). It is the frame of
the [rich text](#rich-text) (`crudit-ui-rich-text crudit-ui-rich-text--markdown`) with the textarea in place of the editing
area. It is given the textarea (`input`, `id`), the name of the field (`label`) and, if needed, `tools`, `preview_url`,
`preview_token`, `invalid` and `class` (see the header of the template).

**The textarea stays the field of the form and shows the Markdown itself**: what the form sends is what is typed, and without
JavaScript the toolbar and the preview have `hidden` and the textarea works as it is. `rows` gives the height (8 lines by default).

- **The tools write the syntax** around the selection, through `execCommand('insertText')`, so the undo stack of the browser
  (Ctrl+Z, the menu, the keyboard of a phone) keeps every change. *Bold* (`**`), *italic* (`*`) and *code* (`` ` ``, a fenced
  block when several lines are selected) wrap the selection, or take the markers away when it is already wrapped; with nothing
  selected they put the two markers and the caret between them. *Quote*, *bulleted list* and *numbered list* add or take away a
  prefix on every line of the selection (a list becomes the other kind, a numbered list counts up). *Outdent* and *indent* move the items of a list by four spaces (nested lists; `aria-disabled` on other lines; Ctrl+[ and Ctrl+]). The *style* menu (normal,
  title `#`, subtitle `##`, small title `###`: the levels of the text, which the field shows under the `h1` of the page as `h4` to `h6`) sets the heading level of the lines. The toolbar shows the
  state at the caret: `aria-pressed` on the tools, the style in its button.
- **Enter in a list or a quote** goes on with the next item (the number counts up) and, on an empty item, ends the list.
- **The toolbar** is the one of the rich text: `role="toolbar"` named "Formatting: *Title*", one stop of the Tab key, the arrows
  (reversed in right-to-left), Home and End, Escape back to the text, Alt+F10 from the text to the toolbar. Shortcuts: Ctrl+B,
  Ctrl+I, Ctrl+K (link), Ctrl+Z, Ctrl+Shift+Z. `tools` chooses and orders them (`undo`, `redo`, `style`, `bold`, `italic`,
  `link`, `quote`, `code`, `bulleted-list`, `numbered-list`, `outdent`, `indent`, `preview`; `"|"` separates the groups).
- **The link** is a [Dialog](components.md) (address and text) that writes `[text](address)`; with the caret in a link of the text it
  edits it, and "Remove the link" keeps the text.
- **The preview** is a toggle (`aria-pressed`). The Markdown is sent to the server (`POST preview_url`, `markdown` and
  `_token` = `preview_token`), which answers the HTML fragment the page shows for this text, so the preview is what will be read
  (there is no converter in the browser that could differ). While it is shown: the textarea is out of sight but stays in the page and in
  the form, with its value (`aria-hidden`, `tabindex="-1"`; a required field that is not there could not show its message), the
  other tools are `aria-disabled`, the focus goes to the preview (`role="region"`, named "Preview of the text") and a `role="status"` says
  *Loading* / *Preview shown* / the error. Escape or the toggle goes back to the text; a text that has not changed is not sent
  again; an error is a message in the preview (`role="alert"`) and the toggle tries again. Without `preview_url` and
  `preview_token` the tool is left out (the kit has no server).
- The preview has the look of the text of the pages (the same as the editing area of the rich text, plus `code`, `pre`, `hr`).
- **Events**: the textarea is the real one, it emits `input` and `change` by itself; the tracking of the changes, the validation
  and the counters see it as a field. The inputs of the link dialog have a `form` attribute that names nothing.

## Cron expression

`@LleCruditUi/form/_cron.html.twig` (the field `CronField` of the crudit-v2 mockup, with the controller `cron`, `fetch:
lazy`; CruditBundle: `CronExpressionType`) writes a recurrence in the real text input, which is what the form sends.
**Render it in a fieldset named by the label of the field**, the pattern of a compound field
(`fieldset.crudit-ui-field.crudit-ui-field__group > legend.crudit-ui-label`, as CruditBundle does): a `<label for>`
would point to the text input, hidden unless the frequency is Custom. In it:

- a segmented control of the frequency, a radiogroup named "Frequency": None (not with `required`, the radiogroup is
  then `aria-required`), Every day, Every week, Every month, Custom;
- the days of the week, always Monday first whatever the language, each named in full, its short name shown ("Mo",
  "Tu"), the day of the month (1 to 28), the time;
- a sentence ("Every Monday and Thursday at 8:30 AM", the time in the format of the language; `aria-live` on the
  sentence only, once written; `<id>_summary`, in the `aria-describedby` of the days and the time, so that "Choose at
  least one day." is read on the day again; the seven days checked: "Every day at…") and the expression (`30 8 * * 1,4`),
  the value of the text input.

Expressions written: `m h * * *`, `m h * * 1,4`, `m h D * *`, an empty value for None. A week without a day, or an empty
time: the sentence asks for it ("Choose at least one day.", "Choose a time."), the expression stays incomplete (four
fields) and the server refuses it; the days are invalid (`aria-invalid`) while none is checked. Custom shows the text
input, its expression kept as it is: an expression the widget cannot show (`*/15 6-20 * * 1-5`, `0 18 L * *`) is opened
in Custom; leaving Custom reads the expression typed when it has one of the forms of the widget (`00 08 * * *` too, day
`7` read as Sunday), else the controls keep their state. Coming back to Custom puts back an expression the widget cannot show:
trying Every day on `*/15 6-20 * * 1-5` does not lose it; an expression it can show is read, the changes made in the
controls are kept. The help and the error (`describedby`, `invalid`) are attached to every control.

Without JavaScript only the text input is shown and works (the controls have `hidden`, the controller takes it away).
Only the text input is read by the form: the radios of the frequency have a name outside the form (`<id>__frequency`,
sent with it, ignored by Symfony, which reads its own name), the other controls have none. The state of the widget is
read by the server from the value (`state`: see the header of the template; CruditBundle reads it).

**The template validates nothing.** A week without a day or an empty time sends an incomplete expression, on purpose: the
server must refuse it. With CruditBundle, `CronExpressionType` adds the constraint `CronExpression`. If you render the
template without this type, add a constraint yourself, or an invalid expression is saved.

**Time zone.** The sentence says "at 8:30 AM" without a time zone: the widget does not know where the expression will
run. It runs in the time zone of the code of the project that reads it (the scheduler, the crontab of the server…). If
your users are not all in this time zone, say it in the help of the field ("Paris time").

The controller reads whether the field is required from the value `required` set by the template, not from the input:
it also works when the controller is connected again (Turbo cache, element moved). A required text input is `required` only in Custom, when shown
(`aria-required="true"` always): hidden, it would stop the form in the browser with no message it can show (see
[`novalidate`](#novalidate)); the server refuses an empty value.

### novalidate

The theme does not change the `<form>` tag. Without `novalidate` on it, the browser checks the required fields itself
before sending the form and shows its own bubbles instead of the errors of the theme. To show only the messages of the
server, add it to the form:

```twig
{{ form_start(form, {attr: {novalidate: 'novalidate'}}) }}
```

## Classes

`crudit-ui-field`, `crudit-ui-field--invalid`, `crudit-ui-field__group`, `crudit-ui-field__label-row`,
`crudit-ui-label`, `crudit-ui-required`, `crudit-ui-help`, `crudit-ui-error`, `crudit-ui-form-errors`,
`crudit-ui-input`, `crudit-ui-select`, `crudit-ui-textarea`, `crudit-ui-input-group`, `crudit-ui-input-group__unit`,
`crudit-ui-input-group--color`, `crudit-ui-field__count`, `crudit-ui-date-lists`, `crudit-ui-check-list`,
`crudit-ui-check`, `crudit-ui-check__input`, `crudit-ui-check__label`, `crudit-ui-segmented`,
`crudit-ui-segmented__option`, `crudit-ui-segmented__input`, `crudit-ui-segmented__label`, `crudit-ui-switch`,
`crudit-ui-switch__input`, `crudit-ui-switch__state` (`--on`, `--off`), `crudit-ui-combobox` (`--invalid`,
`--disabled`, `__field`, `__tokens`, `__token`, `__token-label`, `__remove`, `__input`, `__chevron`, `__listbox`,
`__option`, `__option--active`, `__check`, `__label`, `__message`), `crudit-ui-collection` (`__empty`, `__rows`,
`__row`, `__row--invalid`, `__index`, `__fields`, `__actions`, `__add`, `__remove`), `crudit-ui-file` (`--dragging`,
`--invalid`, `--disabled`, `__zone`, `__icon`, `__text`, `__browse`, `__input`, `__list`, `__file`, `__file--deleted`,
`__preview`, `__file-icon`, `__name`, `__label`, `__size`, `__note`, `__action-label`), `crudit-ui-translatable` (`__state`,
`__state--invalid`, `__panel`), `crudit-ui-cron` (`--invalid`, `__frequency`, `__details`, `__part`, `__hint`, `__days`,
`__day`, `__day-input`, `__day-label`, `__summary`, `__code`, `__custom`), `crudit-ui-rich-text` (`--invalid`, `__toolbar`,
`__group`, `__separator`, `__menu`, `__menu-btn`, `__panel`, `__menu-item`, `__palette`, `__colour`, `__current-colour`, `__custom`, `__area`, and for the Markdown editor `--markdown`, `__source--away`, `__preview`, `__preview-message`).
They can be used without the theme, in a form written by hand.

The help opened by a button next to a label is the component [Toggletip](components.md#llecrudituitoggletip).

## Behaviours of a form (unsaved changes, validation)

Two controllers on the `<form>`, with the attributes of the Twig function `ui_form_attr()` (`novalidate`, `data-controller`,
the messages in the language of the page; CruditBundle merges them in its `form_start()`):

```twig
<form id="visit-form" method="post" {% for name, value in ui_form_attr() %}{{ name }}="{{ value }}" {% endfor %}>…</form>
<twig:LleCruditUi:Form:Actions form="visit-form" cancelHref="/visits" subject="the visit V-0412" saveAndNewLabel="Save and create another"/>
```

Options: `validate` (`true`), `guard` (`true`), `dirty` and `submitted` (`false`: the form is sent back by the server with its
errors, so it already has changes to save and the errors are read again as soon as a field changes), `summaryLevel` (`2`; `3`
under the title of the form). The attributes `data-controller` are a list: merge them with those of the project.

**`form-validate` : the browser checks first, only the attributes HTML.** `required`, `type` (`email`, `url`, `number`, `date`…),
`min`, `max`, `step`, `minlength`, `maxlength`, `pattern`, read through `validity`: no rule of the project is written in
JavaScript. If the form is refused, nothing is sent and the page does not reload; the server would have refused it too. What an
attribute cannot say (a unique value, two dates that depend on each other, a rule of the business) is the server's and comes
back in the summary of the page sent back (`Form:ErrorSummary`). The messages are the bundle's (`crudit_ui.form.error.*`, fr / en /
de / it), never the browser's, and name the field (its label without the star, or the legend of a group of radios) and its
limit; the `title` of an input with a `pattern` follows its message. A required field that the markup cannot make `required`
(a translated field in a hidden panel, a combobox, a cron expression) has `aria-required="true"`: an empty value is refused all
the same. A field that cannot be validated (`willValidate` false: disabled, in a disabled `fieldset`, read-only) is not checked. `data-crudit-ui-novalidate` on a field leaves it out; `formnovalidate` on a button sends without checking. A field whose `aria-invalid`
is set and removed by another controller (a format helper that checks an address) carries `data-crudit-ui-validity-owned`: `form-validate`
still checks its attributes, but never clears a state that is not its own.

**Put `Form:ErrorSummary` inside the `<form>`**: `form-validate` looks for the summary of the server there, to replace it and to follow the
fields as they are corrected. One placed above the form would stay beside the one of the client.

When the form is refused, each field in error has its border, its icon and its message under it (`<id>_error`, in
`aria-describedby`, with `aria-invalid`), and the summary is built at the top of the form and takes the focus. After a first try
a field in error is read again as it changes: fixed, its message and its entry go away (and the title: "2 errors left", then "No
error left"); still wrong, the message follows; an error that only the server gave goes away with the next change of the value.
A field that becomes wrong after the first try is marked when its value is committed (`change`), not at each key. Before a first
try nothing is said while typing, but an e-mail or a URL that is not well formed, when the user leaves the field.

**`form-guard`: the changes are not lost without a question.** The values of the form (`FormData`; a file by its name and size)
are compared with those of the load; a change put back is not a change. Until the user touches the form, what the other
controllers write at their connection is the starting point, so a form never starts modified. Said by `data-form-dirty` on the
form and the event `crudit-ui:form-dirty`. Closing the tab, reloading, Back (without Turbo): the native warning of the browser. With Turbo, Back is a visit that restores the page: no `beforeunload` and no `turbo:before-visit`, so nothing is asked; the draft is not lost, it comes back from the snapshot (see below). A click on a link
of the application (the Cancel link included) or a visit of Turbo (`turbo:before-visit`): the dialog of `Form:Actions` (focus on
"Stay on the form"; Escape stays; "Leave without saving" clicks the link again, so its own attributes stay: `data-turbo-method`,
`data-turbo="false"`; a visit with no link is made by `Turbo.visit()`). The click is heard after the controllers of the link have run
(a link that opens a modal is not held; a link `data-turbo-method` is held before Turbo sends anything: the guard listens on `<html>`, where Turbo listens too). A link with a target, a download, a modifier key, an anchor of the same page, `mailto:`
or `tel:`, or that only navigates a Turbo Frame, is not a leaving. **Without the dialog** (no `Form:Actions`, or `:guard="false"`)
a click on a link is left to the browser, whose native warning stands; a visit of Turbo, which never raises it, is confirmed with
`window.confirm()`. Once a leaving is confirmed, the guard stays aside until the user acts again (a key in the form, a pointer press anywhere on the page): the navigation can take several steps (a form sent by Turbo, then its redirect), and a download or an answer 204 keeps the page. Sending is never a leaving:
the warning is lifted when the form is sent, back if a listener cancels the sending or if Turbo's answer keeps the page. Another
form of the page (a search, a logout by POST) is not held, the browser warns natively. A page restored from the cache of the browser takes the
values it shows as its starting point. With Turbo, a form left with unsaved changes (after "Leave") is stored as modified in the
snapshot: Back restores what was typed, and the draft stays guarded.

# Components

The bundle gives Twig components (Symfony UX TwigComponent) with the look of the crudit-v2 mockup, and a **design
kit** page that shows them in all their states. The components come with the lot 1.5 of the redesign; this page
gives the conventions they all follow and the contract each one documents.

## Using a component

```twig
<twig:LleCruditUi:Kit:Section id="colors" title="Colors">
    …
</twig:LleCruditUi:Kit:Section>
```

The prefix is always `LleCruditUi:`, the Twig namespace of the bundle: the template of `LleCruditUi:Kit:Section` is
`@LleCruditUi/components/Kit/Section.html.twig`. A shorter prefix such as `Ui:` is not used on purpose: some projects
already have components of their own named `Ui:Menu` or `Ui:Chip`, which TwigComponent would render in place of
those of the bundle, in the screens of CruditBundle too.

## Conventions

- **Anonymous by default**: one template, `templates/components/<Name>.html.twig`, with its `{% props %}`. A PHP
  class (`src/Twig/Component/<Name>.php`, namespace `Lle\CruditUiBundle\Twig\Component`) only when the props must be
  validated or something computed. It gives its name and its template, the same as an anonymous one, so a project does
  not see the difference: `#[AsTwigComponent('LleCruditUi:Dialog', template: '@LleCruditUi/components/Dialog.html.twig')]`.
- **CSS**: one partial per component, `assets/styles/components/_<name>.scss`, in the `crudit-ui` layer, with BEM
  classes prefixed `crudit-ui-` (`crudit-ui-btn`, `crudit-ui-btn--primary`, `crudit-ui-btn__icon`). The
  component reads the tokens (`var(--c-primary)`); a token of its own takes the prefix (`--crudit-ui-table-row-height`).
- **Attributes**: the root element takes the attributes the project passes (`{{ attributes.defaults({class: '…'}) }}`),
  so a project can add a class, an `id` or a `data-` attribute.
- **JavaScript**: a Stimulus controller of the bundle, `2lenet--crudit-ui-bundle--<name>`, never a script in the
  template. No JavaScript of Bootstrap.
- **Forced states**, for the design kit only: `crudit-ui-is-focus` draws the focus ring (generic, in
  `utilities/_a11y.scss`); `crudit-ui-is-hover` is added by each component next to its `:hover`
  (`&:hover, &.crudit-ui-is-hover`). The component stays usable in a forced state.
- **Texts** of the component are translated in the `LleCruditUiBundle` domain; the icons come from `ui_icon()`.
- **Boolean props**: `reverse` or `:reverse="true"` for true, `:reverse="false"` for false. Without the colon,
  `reverse="false"` gives the string `"false"`, which is true in Twig.
- **Variables in the content** of a component: its props hide the variables of the template with the same name.
  In `{% for variant in variants %}<twig:LleCruditUi:Button …>{{ variant.label }}</twig:LleCruditUi:Button>`,
  `variant` is the prop of the button: name the loop variable otherwise.

## Contract of a component

Each component documents what a project may rely on, and override. Copy this block in `docs/components.md` for each
new component:

```markdown
### LleCruditUi:Name

What it is, and when to use it (or not).

| Prop | Type | Default | |
|---|---|---|---|
| `tone` | `'neutral'`, `'success'`… | `'neutral'` | |

Blocks: `content` (…). Events: those its controller dispatches (name, detail), when it has one.
Accessibility: role, name, keyboard, what is announced.
```

The props, the blocks and the events are the contract: changing them is a breaking change for the projects that
override the component.

## Components of the bundle

### LleCruditUi:Button

A button, or a link that looks like one (`href`). **One primary button per zone**; the others are secondary, ghost
or link.

```twig
<twig:LleCruditUi:Button variant="primary" icon="save" type="submit">Save</twig:LleCruditUi:Button>
<twig:LleCruditUi:Button href="{{ path('list') }}">Back to the list</twig:LleCruditUi:Button>
```

| Prop | Type | Default | |
|---|---|---|---|
| `variant` | `primary`, `secondary`, `ghost`, `warning`, `danger`, `danger-outline`, `link` | `secondary` | `warning` goes on a warning background, `link` looks like a link |
| `size` | `md`, `small` | `md` | 32 and 28 px high, 44 and 40 px on touch screens |
| `icon` | string | `null` | logical or Iconify name, before the label |
| `href` | string | `null` | renders an `<a>` instead of a `<button>` |
| `type` | `button`, `submit`, `reset` | `button` | |
| `disabled` | bool | `false` | `disabled` on a button; a link loses its `href` and gets `aria-disabled` |
| `loading` | bool | `false` | spinner in place of the icon, `aria-disabled` and `aria-busy`: the focus stays on the button, the label too, and the click is ignored (no second sending of the form). A loading link loses its `href`, as a disabled one: neither followed (click, middle click, Ctrl+click) nor focused |
| `busyOnSubmit` | bool | `true` for `type="submit"` | once the button sends its form, it is put in loading: a double click, or Enter pressed twice, sends the form once. It goes back to normal if the submit is cancelled (`preventDefault()`, by any listener), when Turbo has sent the form (`turbo:submit-end`), and when the Back button restores the page. Nothing for a form sent to another window or frame (`target`, `formtarget`), nor for a `<form method="dialog">`, which sends nothing (it closes its dialog). Pass `:busyOnSubmit="false"` when the page does not change after the submit and the bundle cannot know it: a form sent by the project in Ajax (it handles `loading`), an **export** whose answer is a downloaded file. A submit button keeps the template of its spinner either way: a script puts it in loading with the controller (`busy()`, `restore()`) |
| `count` | int | `null` | counter after the label, read with it (`Filters 3`) |

Block: `content`, the label. The other attributes (`class`, `form`, `data-action`, `aria-keyshortcuts`…) go on the
element; `class` and `data-controller` are added to those of the component, the others replace its own.

Events of its controller: `2lenet--crudit-ui-bundle--button:busy` and `…:idle`, when it goes in loading (busyOnSubmit)
and back.

To keep a disabled button focusable (a form without change), pass `aria-disabled="true"` instead of `disabled`: it
looks the same. The controller of the component, `2lenet--crudit-ui-bundle--button`, then ignores the click, Enter on
the button and Enter in a field of its form; only a `form.submit()` in JavaScript still sends it. A disabled button
does not change on hover.

A value of `variant` or `size` outside the list is not checked: the button has no style. The design kit shows each
value. A bundle that checks a variant before giving it (the actions of CruditBundle: `setVariant()`) reads the list
from the enum `Lle\CruditUiBundle\Component\ButtonVariant` (`ButtonVariant::values()`, `ButtonVariant::tryFrom()`),
not a copy of it.

### LleCruditUi:IconButton

A button with an icon only. Its `label` is its accessible name, read but not shown: **required**, and it holds the
whole information (`Notifications (3 unread)`).

```twig
<twig:LleCruditUi:IconButton icon="edit" label="Edit {{ entity }}" href="{{ path('edit', {id: entity.id}) }}"/>
```

| Prop | Type | Default | |
|---|---|---|---|
| `icon` | string | required | |
| `label` | string | required | accessible name, visually hidden |
| `size`, `href`, `type`, `disabled`, `loading`, `busyOnSubmit` | | | as for `Button` |
| `count` | int | `null` | badge on the corner of the icon, hidden from assistive technologies: put the count in `label` |

No block. A button that opens a panel (`aria-expanded="true"`) keeps the look of its hover.

### LleCruditUi:ButtonGroup

Buttons side by side, with a small gap: save and cancel of the edit in place, the bar of a form.

```twig
<twig:LleCruditUi:ButtonGroup label="{{ 'Edit in place'|trans }}">
    <twig:LleCruditUi:IconButton icon="check" label="Save" size="small" type="submit"/>
    <twig:LleCruditUi:IconButton icon="close" label="Cancel" size="small"/>
</twig:LleCruditUi:ButtonGroup>
```

| Prop | Type | Default | |
|---|---|---|---|
| `label` | string | `null` | with a label, a named group (`role="group"`); without, a layout only |

Block: `content`, the buttons.

### Status and badges

What describes a value, in a list or a record. **Never the colour alone**: a status has its label, a badge its text,
a boolean its Yes or No, a colour its code. `tone` takes `neutral`, `info`, `primary`, `success`, `warning`,
`danger`, a hue of the extended palette (`blue`, `teal`, `green`, `lime`, `yellow`, `orange`, `red`, `pink`,
`purple`, `indigo`, `gray`), or a colour of the project. The component takes the class `crudit-ui-tone--<tone>`, which
sets two variables that it reads. A project adds a colour with its two tokens, in light and dark (contrast of 4.5:1
at its charge), and one rule:

```css
.crudit-ui-tone--coral {
    --crudit-ui-tone-bg: var(--c-coral-bg);
    --crudit-ui-tone-text: var(--c-coral-text);
}
```

A value without its rule gives a component in the neutral colours.

```twig
<twig:LleCruditUi:Status tone="{{ state.tone }}">{{ state.label }}</twig:LleCruditUi:Status>
<twig:LleCruditUi:Badge tone="danger" label="visits to plan">12</twig:LleCruditUi:Badge>
<twig:LleCruditUi:Boolean :value="visit.done"/>

<twig:LleCruditUi:Counters label="Orders by state">
    {% for state in states %}
        <twig:LleCruditUi:Counter :value="state.count" tone="{{ state.tone }}" href="{{ state.url }}">{{ state.label }}</twig:LleCruditUi:Counter>
    {% endfor %}
</twig:LleCruditUi:Counters>
```

| Component | Props | Block | Accessibility |
|---|---|---|---|
| `LleCruditUi:Status` | `tone` (`neutral`), `size` (`md`, `small`: less padding, same text size, as in the mockup) | `content`: the label | outlined pill; the dot is hidden, the label written |
| `LleCruditUi:Badge` | `tone` (`neutral`), `label` | `content`: the text | `label` is read after the text, not shown: a counter says what it counts (`12` + `visits to plan`) |
| `LleCruditUi:Boolean` | `value` (`true`, `false`, `null`), `yes`, `no` (translated Yes and No), `reverse` (`false`; `true`: Yes in the danger tone, No in the success one, when Yes is the bad news) | | icon hidden, Yes or No written; `null` is a dash read as "Not set"; `reverse` changes the colours only (Yes stays in medium weight) |
| `LleCruditUi:ColorSwatch` | `value` | | the swatch is hidden, the code written. The swatch is drawn only for a colour: a hexadecimal (`#0077a8`, `#07a`, with an alpha), `rgb()`, `rgba()`, `hsl()`, `hsla()`, `hwb()`, `lab()`, `lch()`, `oklab()`, `oklch()` with numbers and units only (`hsl(200deg 50% 40%)`; no parenthesis, semicolon, quote nor colon inside, so no `url()`), or a name (`teal`). Anything else (a value typed in a form, `red; background: url(…)`) gives an empty, dashed swatch |
| `LleCruditUi:Tag` | `pressed`, `busy` | `content`: the label | toggle button (`aria-pressed`): solid border, check and weight when associated; `busy` shows a spinner and ignores the click. The project switches the props; group the tags in a `role="group"` named by their title |
| `LleCruditUi:Chip` | `removeLabel`, `removable` (`true`) | `content`: the text only (it is rendered twice: shown, and in the name of the button) | an active filter, in a `<ul class="crudit-ui-chips">` named "Active filters"; the remove button is named "Remove the filter " and the text of the chip ("Remove the filter Status: planned"), or by `removeLabel`. Its attributes are passed with the `remove:` prefix: `remove:data-action="filters#remove"` |
| `LleCruditUi:Avatar` | `name` (required), `size` (`small`, `md`, `large`), `impersonated` | | the initials (two at most) are hidden: write the name next to it. The impersonation is read ("(impersonation)") |
| `LleCruditUi:Counters` | `label` (names the list) | `content`: the `Counter` | a list (`<ul>`): one box per state, side by side, as many per line as fit. Always name it: by `label`, or by `aria-labelledby` towards the visible title of the widget |
| `LleCruditUi:Counter` | `value` (required, a number in the format of the locale), `tone` (`neutral`), `href` | `content`: the label | always inside a `Counters` (it renders its own `<li>`). The `Status` of the state (its tone, its label), then the number: a link is named "In progress 12". With `href`, the whole box is a link to the list filtered on the state. Its attributes go on the link or the box, not on the `<li>` |
| `LleCruditUi:ProgressBar` | `value`, `label` (required), `max` (`100`), `tone` (`primary`, `success` when `value` reaches `max`), `valueText` (the percentage in the format of the locale: `45 %` in French) | | the native `<progress>`, named by the label; the value is written. Above `max`, the bar is full and `valueText` says the real value. Write the level too when it matters: `valueText="85 %, to watch"`. An `id` passed by the project names the label too (`<id>-label`) |

### Loading, empty and messages

What concerns a whole zone: a list, a widget, a form.

```twig
<div aria-busy="true">
    <span class="crudit-ui-visually-hidden">{{ 'Loading the visits'|trans }}</span>
    <twig:LleCruditUi:Skeleton variant="title"/>
    <twig:LleCruditUi:Skeleton/>
</div>

<twig:LleCruditUi:EmptyState title="{{ 'No visit yet'|trans }}">
    {{ 'Visits appear here when they are created.'|trans }}
    <twig:block name="actions"><twig:LleCruditUi:Button variant="primary" icon="add" href="{{ path('visit_new') }}">{{ 'Create a visit'|trans }}</twig:LleCruditUi:Button></twig:block>
</twig:LleCruditUi:EmptyState>

<twig:LleCruditUi:Alert tone="danger" title="{{ 'The list could not be loaded'|trans }}" role="alert">…</twig:LleCruditUi:Alert>
```

| Component | Props | Blocks | Accessibility |
|---|---|---|---|
| `LleCruditUi:Spinner` | `label` (translated "Loading…") | | `role="status"`: the label is read, not shown |
| `LleCruditUi:Skeleton` | `variant` (`line`, `title`, `value`, `cell`) | | hidden; **its container** has `aria-busy="true"` and a hidden text. Not animated when motion is reduced |
| `LleCruditUi:EmptyState` | `title`, `icon` (`empty`; `null` for none), `compact`, `level` (`3`, level of the title, from 2 to 6) | `content`: the text, paragraphs or a list; `actions` | the icon is hidden; give the title the level that fits the page |
| `LleCruditUi:Alert` | `tone` (`info`, `success`, `warning`, `danger`; `info`), `title`, `inline`, `dismissible` | `content`: the text, paragraphs or a list; `actions` | the icon is hidden; the type is read first ("Error:"), before the title if there is one. Give an error `role="alert"` (announced at once); a message that appears, `role="status"`. `dismissible` adds a close button (controller `alert`): it dispatches `2lenet--crudit-ui-bundle--alert:close` (cancelable) and removes the alert. If the focus was in the alert, it goes to the closest focusable container, or to `<main>`, which then keeps `tabindex="-1"`; a close called from elsewhere leaves the focus where it is |

### Menus and tooltips

#### LleCruditUi:Dropdown

A button that opens a panel: the actions of a row or of a page, the user menu, a choice of columns. A **disclosure**,
not an ARIA menu (`role="menu"`): the panel holds links, buttons or fields, Tab goes from one to the next, there are
no arrow keys.

```twig
<twig:LleCruditUi:Dropdown label="{{ 'More actions for %name%'|trans({'%name%': visit}) }}" iconOnly floating>
    <twig:LleCruditUi:Menu>
        <twig:LleCruditUi:MenuItem icon="edit" href="{{ path('visit_edit', {id: visit.id}) }}">{{ 'Edit'|trans }}</twig:LleCruditUi:MenuItem>
        <twig:LleCruditUi:MenuItem icon="delete" tone="danger" data-action="visit#delete">{{ 'Delete'|trans }}</twig:LleCruditUi:MenuItem>
    </twig:LleCruditUi:Menu>
</twig:LleCruditUi:Dropdown>
```

| Prop | Type | Default | |
|---|---|---|---|
| `label` | string | required | text of the button; with `iconOnly`, its accessible name, not shown: name the element (`More actions for V-0412`) |
| `icon` | string | `null` | before the label; with `iconOnly`, the icon of the button (`more`, ⋮, by default) |
| `iconOnly` | bool | `false` | an icon button, as `IconButton` |
| `variant`, `size` | | `secondary`, `md` | as for `Button` (not with `iconOnly`, which takes `size` only) |
| `align` | `end`, `start` | `end` | edge of the button the panel is aligned on, in the reading direction |
| `floating` | bool | `false` | the panel in `position: fixed`, placed next to the button by the controller: it is not cut by a container that scrolls or hides its overflow (a table, a card). It closes when the page scrolls, and follows the button when the window is resized or when the page scrolls while the focus is in the panel (the virtual keyboard of a phone, opened by a field); then it closes if the button leaves the screen, unless a field of the panel has the focus |

Blocks: `content`, the panel (a `Menu`, or anything: `crudit-ui-dropdown__header`, `__title`, `__body` and `__footer`
lay out a panel with a title and buttons); `trigger`, the content of the button in place of the icon, the label and the
chevron (an avatar and a name). Attributes: on the root; `trigger:` on the button (`trigger:data-action`, added to the
toggle), `panel:` on the panel (`panel:class`). The `id` passed by the project, if any, names the panel too
(`<id>-panel`), and the button takes `aria-controls`. Without an `id`, the Dropdown has none: the controller finds its
button and its panel by their targets. So it can go in a cell of a `Table`, whose HTML is rendered twice and must not
carry an `id`.

Controller `2lenet--crudit-ui-bundle--dropdown`, events `…dropdown:open` and `…dropdown:close` on the root. A project
that writes its own markup gives the controller to a container, the target `button` and the action `toggle` to the
button (with `aria-expanded="false"`), the target `panel` to the panel (with `hidden`).

Accessibility: `aria-expanded` on the button, and `aria-controls` when the Dropdown has an `id` (optional in the
disclosure pattern: the panel follows the button). Escape closes the panel and gives the focus back to
the button (and stops there, its default prevented: a dialog around, a native `<dialog>` too, stays open); a click
outside or the focus leaving the dropdown close it; the choice of an item of a `Menu` closes it and gives the focus
back to the button, before the action of the item runs: a dialog that the action opens takes the focus, and gives it
back to the button. While an item sends a form (`type="submit"`), the button of the dropdown is in loading (its spinner
takes the place of the icon, or of the chevron). A dropdown in the panel of another one handles its own items: the
choice of one of them, or its loading, leaves the outer one as it is. The panel
closes when the controller disconnects and before Turbo caches the page. The panel is shifted to stay in the
screen; the root takes `crudit-ui-dropdown--open` while it is open, so that a sticky container (a cell, a bar) rises
above its neighbours: `.my-sticky:has(.crudit-ui-dropdown--open) { z-index: … }`.

#### LleCruditUi:Menu, LleCruditUi:MenuItem, LleCruditUi:MenuGroup

The list of a `Dropdown`: a `<ul>` of links and buttons.

```twig
<twig:LleCruditUi:Menu>
    <twig:LleCruditUi:MenuGroup label="{{ 'Export'|trans }}">
        <twig:LleCruditUi:MenuItem icon="file-csv" href="{{ path('visit_export', {format: 'csv'}) }}">CSV</twig:LleCruditUi:MenuItem>
    </twig:LleCruditUi:MenuGroup>
    <twig:LleCruditUi:MenuItem icon="locked" reason="{{ 'Only a finished visit can be archived'|trans }}">{{ 'Archive'|trans }}</twig:LleCruditUi:MenuItem>
</twig:LleCruditUi:Menu>
```

| Component | Props | Block | Accessibility |
|---|---|---|---|
| `LleCruditUi:Menu` | | `content`: the items | a list, not `role="menu"` |
| `LleCruditUi:MenuItem` | `icon`, `href` (a link, else a button), `type` (`button`), `tone` (`danger`: a destructive action, confirmed in a dialog that names the element), `disabled`, `reason` (why it is disabled: written under the label; disables the item), `current` (`null`: no check; `true`: checked; `false`: the room of the check is kept, in a list of options such as the languages) | `content`: the label | the attributes go on the button or the link (`data-action`, `form`, `hreflang`…), not on the `<li>`. Disabled: `aria-disabled`, still focusable, its reason read with its label; the click is ignored (controller `button`). A disabled link loses its `href` and is rendered as a button. `current`: `aria-current="true"`, the check is hidden |
| `LleCruditUi:MenuGroup` | `label` (required) | `content`: the items | a heading, then a list named by it (`aria-label`, no `id`: it can go in a cell of a `Table`); a rule sets the group apart |

#### LleCruditUi:Tooltip

A short text shown on the hover and the focus of the element it wraps: the name of an icon button, the meaning of a
pictogram. **Visual only** (`aria-hidden`): its text must also be the accessible name of the element (`label` of an
`IconButton`) or its description (`aria-describedby`). Never essential information nor links: it is not reachable on
a touch screen.

```twig
<twig:LleCruditUi:Tooltip text="{{ 'Edit'|trans }}">
    <twig:LleCruditUi:IconButton icon="edit" label="{{ 'Edit'|trans }}" href="{{ path('visit_edit', {id: visit.id}) }}"/>
</twig:LleCruditUi:Tooltip>
```

| Prop | Type | Default | |
|---|---|---|---|
| `text` | string | required | |
| `placement` | `above`, `below`, `beside` | `above` | `beside`: on the inline end side, centred (the collapsed menu bar); always floating |
| `align` | `end`, `start` | `end` | edge of the element it is aligned on, above or below |
| `floating` | bool | `false` | in `position: fixed`, placed by the controller when it is shown, and again when the page scrolls: inside a container that hides its overflow |

Block: `content`, the element (focusable). Attributes: on the host (`<span class="crudit-ui-tooltip-host">`).
Controller `2lenet--crudit-ui-bundle--tooltip`.

Accessibility (WCAG 1.4.13, RGAA 10.13): it can be hovered without closing; Escape hides the tooltips until the next
move of the pointer or of the focus (the class `crudit-ui-tooltips-dismissed` on `<html>`); it goes while the menu of
its button is open.

#### LleCruditUi:Toggletip

A button ⓘ that opens a short help: the help of a field next to its label, the meaning of a column. Unlike a
[Tooltip](#llecrudituitooltip), it is **reachable on a touch screen** and may hold rich content (bold text, a link, a
list). The panel is a native popover opened by the button (`popovertarget`): a click or a touch opens and closes it,
Escape and a click outside close it, the browser tells whether it is open (`aria-expanded`). Under its button where CSS
anchor positioning exists, in the middle of the screen elsewhere.

The controller `toggletip` (to enable in `assets/controllers.json`) also opens it **on the hover** of a mouse and on
the **keyboard focus**, and closes it when they leave the button and the panel (the panel can be hovered, WCAG
1.4.13); a click on a panel opened that way keeps it open. A touch fires no hover. Without the controller, the click
alone. The controller makes the panel a popover `hint` where the browser supports it: opened by the hover, it does not
close the other popovers open (a menu). Elsewhere, and without the controller, it stays a popover `auto`, which closes
them.

```twig
<twig:LleCruditUi:Toggletip label="{{ 'Help on the field %label%'|trans({'%label%': 'Phone'}) }}" id="phone-help">
    With the <b>country code</b>, for example +33 6 12 34 56 78.
</twig:LleCruditUi:Toggletip>
```

| Prop | Type | Default | |
|---|---|---|---|
| `label` | string | required | name of the button, which names the field or the column |
| `id` | string | required | id of the panel, unique in the page: never inside a cell of a `Table` (rendered twice) |

Block: `content`, the help. Attributes: on the button.

### Dialogs and drawer

#### LleCruditUi:Dialog

A modal window: the confirmation of an action, an action with fields, an export; with `variant="drawer"`, a side
panel (the filters on a phone, the configuration of a widget). A native `<dialog>`, opened with `showModal()`: the
browser keeps the focus in it, makes the rest of the page inert (neither clicked nor read), and gives the focus back to
the button that opened it. **Its title names the element concerned** ("Delete the visit V-0412?"); a destructive action
is confirmed in one.

```twig
<twig:LleCruditUi:Button variant="danger-outline" icon="delete" commandfor="visit-delete" command="show-modal">{{ 'Delete'|trans }}</twig:LleCruditUi:Button>

<twig:LleCruditUi:Dialog id="visit-delete" role="alertdialog" title="{{ 'Delete the visit %name%?'|trans({'%name%': visit}) }}" description="{{ 'This action cannot be undone.'|trans }}">
    <form id="visit-delete-form" method="post" action="{{ path('visit_delete', {id: visit.id}) }}">…</form>
    <twig:block name="footer">
        <twig:LleCruditUi:Button commandfor="visit-delete" command="close" autofocus>{{ 'Cancel'|trans }}</twig:LleCruditUi:Button>
        <twig:LleCruditUi:Button variant="danger" icon="delete" type="submit" form="visit-delete-form">{{ 'Delete'|trans }}</twig:LleCruditUi:Button>
    </twig:block>
</twig:LleCruditUi:Dialog>
```

| Prop | Type | Default | |
|---|---|---|---|
| `title` | string | required | the title (`h2`) and the accessible name of the dialog |
| `description` | string | `null` | under the title, read with it (`aria-describedby`): what the action does, what it changes |
| `variant` | `dialog`, `drawer` | `dialog` | `dialog`: centred, 32rem wide at most. `drawer`: on the inline end side (the left one in right to left), the whole height, 28rem wide, the whole width on a phone |
| `open` | bool | `false` | shown modal when the page loads: a form of the dialog sent back with its errors; also when a morph of Turbo puts it back. Never the attribute `open` of `<dialog>`, which shows a dialog that is not modal |

Blocks: `content`, the body, which scrolls (paragraphs, a form); `footer`, the buttons, hidden when empty (one primary
button, as in any zone). Attributes: on the `<dialog>` (`role="alertdialog"` for a confirmation, `class`, `data-`).
**Give it an `id`**: the target of the buttons, it names the title (`<id>-title`) and the description
(`<id>-description`). Without one, an id is generated, different at each rendering: no button can target it, and the
HTML changes from one rendering to the next.

**Open and close it** with the attributes of HTML, `commandfor="<id>"` and `command` on a `<button type="button">`
(a `Button`): `show-modal` opens it, `close` closes it (the `value` of the button becomes the `returnValue` of the
dialog), `request-close` closes it as Escape does. The browsers run them (Chrome 135, Firefox 144, Safari 26.2); the
controller runs them in the older ones, and dispatches on the dialog the same cancelable `command` event (`command`,
`source`). A `<form method="dialog">` in the dialog closes it too, without sending anything: its
submit button is then not put in loading (`busyOnSubmit`). In JavaScript, `dialog.showModal()` and `dialog.close()`,
or the actions `open`, `close` and `dismiss` of the controller.

Controller `2lenet--crudit-ui-bundle--dialog`, on the `<dialog>`. Events `…dialog:open` and `…dialog:close` on the
dialog, however it opens or closes; the native `cancel` and `close` of `<dialog>` are there too. **Escape, the close
button and a click on the backdrop fire `cancel` first**: a project cancels it (`preventDefault()`) to keep the dialog
open (a form with changes, to confirm). Chrome closes it all the same without a click or a key of the user before
(a `dismiss` called by a timer), or on a second try with none in between. A press in the dialog released on the backdrop (a selection of text) does not
close it. The dialog closes when the controller disconnects and before Turbo caches the page, also when it is moved in
the page (Stimulus disconnects it, and a modal dialog moved is no longer modal): do not move an open dialog. A page
refreshed by a morph of Turbo: the dialog follows the server, closed unless it has `open` (it then stays open as it
is, the focus where it was); the morph would otherwise remove the attribute `open` and leave the dialog hidden but
still modal, the page inert. A dialog to keep open across refreshes (a broadcast refresh) takes
`data-turbo-permanent`.

Accessibility: `role="dialog"` (native) or `alertdialog`, named by its title, described by its description. **Initial
focus**: on the element with `autofocus`, else on the first focusable one (the close button). Put `autofocus` on
Cancel in a confirmation (the least destructive choice), on the first field in a form. Tab stays in the dialog (the
browser may give it to its own interface on the way, never to the page). Escape closes it, except when a dropdown of
the dialog is open: Escape closes the dropdown first. The focus goes back to the button that opened it; if that one is
gone (the row it deleted), to `<main>`, given `tabindex="-1"`. The page under it does not scroll. The opening is
animated (fade, or slide of the drawer), not when motion is reduced.

### Toasts

#### LleCruditUi:Toasts and LleCruditUi:Toast

A short message on the result of an action: "The visit is saved.", "The server refused the record.". The flash
messages of the session become toasts. On the top inline end side (the left one in right to left), under the header
(`--topbar-h`), the whole width on a phone. **Not for what the user must read to go on** (the errors of a form go in
the form, an `Alert` of the zone): a toast goes away.

The region, **once per page**, in its layout:

```twig
<twig:LleCruditUi:Toasts/>
```

| Prop | Type | Default | |
|---|---|---|---|
| `flashes` | bool | `true` | shows the flash messages of the session (`app.flashes`, which reads them once): `success`; `info` and `notice`; `warning`; `danger` and `error` (an error); another type is an information. The message is translated (`trans`, domain `messages`) and **escaped**: a message that holds HTML shows its tags |
| `duration` | int | `6000` | ms before a toast that is not persistent goes |
| `max` | int | `4` | toasts at most (1 at least); beyond, the oldest that is not persistent goes (never the one just added) |

Block: `content`, toasts of the page (`Toast`). Attributes: on the region; its `id` is `crudit-ui-toasts` by default,
the target of a Turbo Stream (`<turbo-stream action="append" target="crudit-ui-toasts">` with a `Toast` in its
template).

A toast:

```twig
<twig:LleCruditUi:Toast tone="success">{{ 'The visit is saved.'|trans }}</twig:LleCruditUi:Toast>
```

| Prop | Type | Default | |
|---|---|---|---|
| `tone` | `info`, `success`, `warning`, `danger` | `info` | icon, colour, and the type read first ("Error:") |
| `persistent` | bool | `true` for `danger` | stays until it is closed. An error is always announced at once, persistent or not |

Block: `content`, the message (text, one or two short sentences). Attributes: on the toast. Outside a region, a toast
is only shown (neither announced nor removed).

**From the JavaScript** (an edit in place, an action in Ajax), an event on the document:

```js
document.dispatchEvent(new CustomEvent('crudit-ui:toast', {detail: {message: 'The visit is saved.', tone: 'success'}}));
```

`detail`: `message` (text, never read as HTML), `tone` (`info` by default), `persistent` (to change the default). The
toast is a copy of a template of the region, with its icon and its translated texts: the JavaScript has no text of
its own to translate, only the message. With several regions in the page (a page that adds its own to a layout that
has one: avoid it), the one in the open modal dialog takes the event, else the first one of the page.

Controller `2lenet--crudit-ui-bundle--toasts`, on the region; action `dismiss` on the close button of a toast.

- **In a modal dialog**: the page under it is inert, a toast there would be neither seen, nor read, nor closed. A toast
  added while a dialog is open moves the region into the dialog (in `position: fixed`, it stays in its place on the
  screen), once the opening of the dialog is over, until the dialog closes; then the region goes back with its toasts. A toast already shown when a dialog
  opens stays under it.
- **Turbo**: each page has its region and its flash messages; the toasts are removed before Turbo caches the page (a
  page shown again by Back does not show them again).
- **Sent before the region is there** (a region loaded later, a layout that renders it last, a script of the page that
  runs before it): the message waits, and the region shows it when it connects (10 messages at most, forgotten when
  Turbo starts a visit, not when a Turbo Frame navigates: the message may be for a region that comes in the frame). The controller must be loaded at once (`"fetch": "eager"`, its default in `controllers.json`):
  a lazy one would not hear the event.

Accessibility: each new toast is announced, a little after it appears, by one of the two hidden live regions of the
region: polite, assertive for an error (the type first, "Error: The server refused the record."). The toasts are not a
live region themselves: a region moved into a dialog would read them again; the hidden live regions are emptied when
the region moves, for the same reason. A toast that is not persistent goes after
6 seconds; **the time stops** while the pointer is on the region or the focus in it (WCAG 2.2.1), and while the page is
hidden. An error stays until it is closed. The close button ("Close the message") is a real button; when it is
pressed, the focus goes to the next toast, else to the close button of the dialog (or the dialog), to the closest focusable
container or to `<main>`. The toasts appear with a slide, not when motion is reduced; they are not printed.

### Command palette

#### LleCruditUi:CommandPalette

A search field in a window, which asks the server for results **by groups** as you type and opens the one that is
chosen: the global search of an application ("a client, an invoice, a screen"). The component knows nothing of what is
searched: the project (or CruditBundle) answers the address `url`. A native `<dialog>` (controller `dialog`: focus
trapped, <kbd>Esc</kbd>, click on the backdrop, focus given back) and an ARIA combobox (controller `command-palette`).
The whole screen on a phone, a window from `md`.

```twig
<twig:LleCruditUi:Button icon="search" commandfor="global-search" command="show-modal" aria-keyshortcuts="Control+K Meta+K">{{ 'Search'|trans }}</twig:LleCruditUi:Button>
<twig:LleCruditUi:CommandPalette id="global-search" url="{{ path('app_search') }}" title="{{ 'Global search'|trans }}" placeholder="{{ 'Client, invoice, screen…'|trans }}"/>
```

| Prop | Type | Default | |
|---|---|---|---|
| `url` | string | required | `GET <url>?q=<text>`, answers `{"groups": [{"id", "label", "results": [{"id", "title", "subtitle", "url"}]}]}`; `subtitle` is optional, a group without result is not shown, a result whose `url` is not http or https (`javascript:`…) is ignored |
| `title` | string | required | names the dialog (read, not shown) |
| `label` | string | `title` | names the field |
| `placeholder` | string | none | |
| `help` | string | none | what is searched, read with the field (`aria-describedby`) after "Enter at least 2 characters." |
| `minLength` | int | `2` | characters before the first request |
| `shortcut` | bool | `true` | <kbd>Ctrl</kbd> <kbd>K</kbd> and <kbd>Cmd</kbd> <kbd>K</kbd> open the palette, on every page, unless another dialog is open. The browser's own shortcut (the address bar of Firefox) is replaced. **A page has one palette with the shortcut** |

Its `id` is the target of `commandfor`; the attributes go on the `<dialog>`.

Behaviour: a request starts 200 ms after the last key; a newer one cancels the one still running, whose answer is never
shown. The text of the results is **set as text, never as HTML**; the text typed is marked, as one piece and at its first place only (`<mark>`, without regard
to the accents and the case). The up and down arrows (and <kbd>Ctrl</kbd> + <kbd>Home</kbd> / <kbd>End</kbd>) change
the active option, from the last to the first and back; **nothing opens before it is chosen** (<kbd>Enter</kbd> or a
click), by Turbo Drive when the page has it, else by the browser. The event `2lenet--crudit-ui-bundle--command-palette:select`
(`detail.result`, cancelable) lets the project open the result itself. The field is emptied when the dialog closes.

Accessibility: the combobox pattern (the focus stays in the field, `aria-activedescendant` names the active option,
`aria-expanded`, groups named by their title); the count of results is announced in a hidden live region 600 ms after
the last answer, as are "no result" and the error of the search (shown in the window, in `role="alert"`); the keys are
repeated in the footer, hidden from assistive technologies and from a phone.

### Collapsibles and tabs

#### LleCruditUi:Disclosure

A button that shows or hides a panel: sections of a record, sub-menus, a FAQ. It is **the only collapsible** of the
bundle: use it for a FAQ too (no styled `<details>`), the look stays the same everywhere.

```twig
<twig:LleCruditUi:Disclosure title="{{ 'Address'|trans }}" :level="2" open>
    …
</twig:LleCruditUi:Disclosure>
```

| Prop | Type | Default | |
|---|---|---|---|
| `title` | string | required | text of the button |
| `open` | bool | `false` | state when the page is rendered |
| `level` | int | `null` | from 2 to 6: the button is in a heading of that level (a section of a record). `null`, or another value: the button alone (a sub-menu) |
| `icon` | string | `dropdown` | the chevron: down when closed, up when open (turned by 180°, the same right to left) |
| `id` | string | random | base of the ids: the panel is `<id>-panel`. Give one for an anchor or a test, and for a disclosure rendered again (a Live Component, a morph of Turbo): without one, the ids change at each rendering |

Block: `content`, the panel. The button is a `<button type="button">` with `aria-expanded` and `aria-controls`: Enter
and Space work, and the focus stays on it. The server renders the state: the page is right before the JavaScript.
A disclosure that holds the field a link of the summary of the errors leads to is opened (event `crudit-ui:reveal`).

A closed panel has the class `crudit-ui-disclosure__panel--closed`, not the `hidden` attribute: `[hidden]` of the
reset is `!important`, the print could not open it. **Printed open.** The state is not remembered.

Controller `2lenet--crudit-ui-bundle--disclosure`: actions `toggle`, `open` and `close`, and the event
`2lenet--crudit-ui-bundle--disclosure:toggle` (`detail.open`) when the state changes. A disclosure inside another
one (a sub-menu of a sub-menu) has its own controller: it opens and closes by itself.

#### LleCruditUi:Tabs

Tabs, ARIA pattern: a `tablist` named by `label`, one `tab` per entry, one `tabpanel` per tab. All the panels are in
the page; only the selected one is shown.

```twig
<twig:LleCruditUi:Tabs id="visit" label="{{ 'Visit'|trans }}" urlParam="tab" :tabs="[
    {id: 'general', label: 'General'|trans},
    {id: 'parts', label: 'Parts'|trans, count: visit.parts|length},
]">
    <twig:block name="general">…</twig:block>
    <twig:block name="parts">…</twig:block>
</twig:LleCruditUi:Tabs>
```

| Prop | Type | Default | |
|---|---|---|---|
| `id` | string | required | base of the ids: `<id>-tab-<tab>`, `<id>-panel-<tab>`; not empty, without space (in debug, a `LogicException`, as for the id of a tab) |
| `label` | string | required | name of the list of tabs, read by screen readers |
| `tabs` | list of `{id, label, count?, content?}` | required | without `content`, `id` names the block of the panel: letters, digits and `_`, starting with a letter or `_`, as a Twig block (`2024` or `1_general` cannot name a block). A tab without its block is an error of Twig (`Block "parts" … does not exist`). `count`: a counter after the label, read with it (`Parts 3`), like the one of a button; `0` is shown. `content`: the panel given as a value, in place of its block (see below) |
| `selected` | string | the first tab | id of the selected tab; an unknown id gives the first one |
| `urlParam` | string | `null` | the address follows the tab: `?<urlParam>=<id>` |

**A list of tabs known only when the page is rendered** (tabs from a configuration, one per record…): a Twig block
cannot be declared in a loop, give the panel in `content`. **Capture it, `{% set x %}…{% endset %}`: the only HTML
printed as it is whatever the version of Twig.** Anything else is escaped, shown as text: a string, `|raw` put
straight in `content` (it is safe only when printed at once, not kept in a variable or a hash), and `include()` put
straight in `content` before Twig 3.28 (it returns a `Markup` since 3.28 only; the bundle accepts Twig 3.21).
`content: null` is an empty panel (a tab without the key `content` needs its block). The `id` is then free, as long
as it is a valid part of an HTML id (**no space**: `aria-controls` is a list of ids separated by spaces) and **unique
in the list** (tabs made from records: two with the same code would give the same ids). In debug (`kernel.debug`), an
empty id, an id with a space or the same id twice throws a `LogicException`; in production they are not checked. Ids
are compared as strings and exactly: `1` and `01` are two tabs, and an integer id is chosen by the address
(`?tab=2024`). Tabs with `content` and tabs with a block can be mixed.

```twig
{%- set tabs = [] -%}
{%- for section in sections -%}
    {#- The capture is required: content: include(…) is escaped before Twig 3.28, |raw always (see above) -#}
    {%- set content -%}{{ include('visit/_section.html.twig', {section: section}) }}{%- endset -%}
    {%- set tabs = tabs|merge([{id: section.code, label: section.label, count: section.items|length, content: content}]) -%}
{%- endfor -%}
<twig:LleCruditUi:Tabs id="visit" label="{{ 'Visit'|trans }}" urlParam="tab" :tabs="tabs"/>
```

Keyboard: Tab reaches the selected tab only, then the panel (`tabindex="0"`, as the ARIA pattern advises: a panel that starts with text is reached too; in a panel that starts with a field, it is one more stop before the field). ← and → select the next or previous tab at once (they
follow the screen: right to left, → goes to the previous tab), and loop; Home and End go to the first and the last
one. The tab whose panel holds the field a link of the summary of the errors leads to is shown (event `crudit-ui:reveal`).

Controller `2lenet--crudit-ui-bundle--tabs`, event `2lenet--crudit-ui-bundle--tabs:change` (`detail.id`).

**The tab chosen by the server.** With `urlParam`, the component reads the parameter of the request: a valid tab
in the address wins over `selected`, and a reload, a bookmark or a shared link opens the same tab. After a form saved
in a tab, redirect to the address with the parameter (`path('visit_show', {id: visit.id, tab: 'parts'})`). The
address changes without a new entry in the history: Back leaves the page, it does not go through the tabs (five tabs
seen would need five Back to leave).

Printed: the selected tab only, as on the screen (and in the mockup). A project that needs all of them on paper
prints a page made for it.

Not in this component: a panel loaded when it is opened, the title of the window per tab (dashboard, lot 4.2).

### History

The history of a record (the HistoryBrick of CruditBundle): a Timeline of entries, each with its changes in a Diff.

```twig
<twig:LleCruditUi:Timeline label="{{ 'History'|trans }}" filterLabel="{{ 'Author'|trans }}" :filterValues="authors">
    {% for entry in entries %}
        <twig:LleCruditUi:Timeline:Item id="history-{{ entry.id }}" author="{{ entry.author }}" :date="entry.date" :count="entry.changes|length" :open="loop.first">
            <twig:LleCruditUi:Diff caption="{{ 'Fields changed by %author%'|trans({'%author%': entry.author}) }}" :rows="entry.changes"/>
        </twig:LleCruditUi:Timeline:Item>
    {% endfor %}
</twig:LleCruditUi:Timeline>
```

#### LleCruditUi:Timeline

| Prop | Type | Default | |
|---|---|---|---|
| `label` | string | required | name of the list (`aria-label` of the `<ol>`) |
| `filterLabel` | string | `null` | label of the filter by the value of the entries (their author). `null`: no filter |
| `filterValues` | list of strings | `[]` | the values of the filter, in their order. The filter is shown from two values |
| `id` | string | random | base of the ids: the filter is `<id>-filter` |

Block: `content`, the entries. The filter is a labelled `<select>`, "All" first; it hides the other entries (`hidden`)
and announces how many are shown (a polite live region, the plural by the `lang` of the page). The choice is not
remembered (`autocomplete="off"`); a value the browser puts back anyway (Back) is applied when the controller connects.
A `data-controller` passed is added to the one of the timeline. Controller
`2lenet--crudit-ui-bundle--timeline` (lazy): action `filter`; an entry is a target `item` and its value is its
`data-value`.

#### LleCruditUi:Timeline:Item

| Prop | Type | Default | |
|---|---|---|---|
| `author` | string | required | name, with its initials (Avatar); the value of the filter |
| `date` | `DateTimeInterface` | required | relative when recent ("today 14:32", "yesterday 09:00", else the date): `ui_datetime('relative_medium', 'short')`; the full date and time in `datetime` |
| `icon` | string | `edit` | the marker, an icon of `ui_icon()`: `history-create`, `history-transition`… The icon tells the action |
| `tone` | string | `neutral` | colour of the marker, as a Badge (`success` for a creation, `primary` for a transition) |
| `action` | string | `null` | a text after the date ("creation") |
| `badge` | string | `null` | a text in a Badge: the record the entry is about, when the timeline merges several |
| `count` | int | `0` | the number of changes, text of the button ("3 fields"). `0`: the button says "Detail" |
| `open` | bool | `false` | the detail shown when the page is rendered |
| `id` | string | random | base of the ids: the detail is `<id>-panel`. Give one for a timeline rendered again |

Block: `content`, the detail; empty, neither button nor detail. The button is the one of a Disclosure (`aria-expanded`,
`aria-controls`, its controller; a `data-controller` passed is added to it): the detail is closed by the class
`crudit-ui-disclosure__panel--closed` and **printed open**.

#### LleCruditUi:Diff

| Prop | Type | Default | |
|---|---|---|---|
| `caption` | string | required | read by screen readers (`<caption>` hidden): what changed, by whom, when |
| `rows` | list of `{label, before, after}` | `[]` | a value is a string (escaped), HTML captured with `{% set %}` (a link to a related record) or a boolean ("Yes", "No"); `null`, `''` or an empty capture is empty. No rows: nothing is rendered, so an entry whose detail is an empty Diff has no button |

A table "Field / Before / After" (`<th scope>`). The value before is struck through (`<del>`), the value after in bold
(`<ins>`), as well as their colours: not the colour alone. An empty value is a dash, read "Not set". Fixed layout,
long words broken: no horizontal scroll on a phone.

### Page header and breadcrumb

#### LleCruditUi:PageHeader

The header of a page: the breadcrumb, the only `<h1>` of the page with its status, a subtitle, metadata and the
actions. Nothing about Crudit: the application gives the title and the levels of the breadcrumb.

```twig
<twig:LleCruditUi:PageHeader title="{{ visit.reference }}" subtitle="{{ visit.client }}" :breadcrumb="[
    {label: 'Home'|trans, url: path('home')},
    {label: 'Visits'|trans, url: path('visit_index')},
    {label: visit.reference},
]">
    <twig:block name="badge"><twig:LleCruditUi:Status tone="warning">{{ 'To plan'|trans }}</twig:LleCruditUi:Status></twig:block>
    <twig:block name="meta">{{ 'Created on %date%'|trans({'%date%': visit.createdAt|ui_date}) }}</twig:block>
    <twig:block name="actions"><twig:LleCruditUi:Button icon="edit" href="…">{{ 'Edit'|trans }}</twig:LleCruditUi:Button></twig:block>
</twig:LleCruditUi:PageHeader>
```

| Prop | Type | Default | |
|---|---|---|---|
| `title` | string | required | text of the `<h1>` |
| `subtitle` | string | `null` | under the title, muted; not rendered when null or empty |
| `breadcrumb` | list of `{label, url?}` | `[]` | items of the `Breadcrumb` (see below): none with fewer than two |
| `titleId` | string | `page-title` | id of the `<h1>` (an `id` passed by the project goes on the root, as for the other components) |

Blocks: `breadcrumb` (the `Breadcrumb` of the prop `breadcrumb`: give the block to replace it), `top` (at the end of
the line of the breadcrumb: a navigation between records…), `badge` (next to the title: a `Status`), `meta` (under the
subtitle, small and muted: dates, author), `actions` (at the end of the line of the title; under it below 576 px). The
zones left empty are not shown: `top` and `actions` without an element (and `top` below 768 px when the breadcrumb is
hidden), `meta` when it renders nothing but spaces.

Accessibility: **one `<h1>` per page**, this one (the design kit is the only exception: its examples add theirs). It
has `tabindex="-1"`, so that the application can give it the focus when the page changes without a full load (Turbo):
a screen reader then starts at the title. **The component does not do it**: it is the job of the application
(CruditBundle does it for its pages). The title has no focus ring, it is not a control.

One `PageHeader` per page: its `<h1>` has the id `page-title`. Two in the same page (a page under Turbo with a drawer
that holds another one): give the second its own `titleId`.

#### LleCruditUi:Breadcrumb

Where the page is, from the home page: a `nav` named "Breadcrumb", an ordered list, a chevron between the levels.

```twig
<twig:LleCruditUi:Breadcrumb :items="[
    {label: 'Home'|trans, url: path('home')},
    {label: 'Operations'|trans},
    {label: 'Visits'|trans},
]"/>
```

| Prop | Type | Default | |
|---|---|---|---|
| `items` | list of `{label, url?}` | required | from the home page to the current page; `label` already translated. The last one is the current page: never a link, `aria-current="page"`. Another one without `url` is a text (a group of the menu) |
| `label` | string | `crudit_ui.breadcrumb.label` | name of the `nav` ("Fil d'Ariane", "Breadcrumb"); an empty one gives the default too |

**Nothing is rendered with fewer than two items** (the home page: a breadcrumb of one level says nothing).
**Below 768 px**, only the last level with an url before the current page is shown, as a link "← parent" (arrow
`back`); without such a level, the whole `nav` is hidden (no empty landmark). The link may skip levels without an
url: Home › Operations (no url) › Settings gives "← Home". The chevrons and the arrow are hidden
from screen readers and follow the direction of reading. The levels wrap, they are never cut.

### Table

`LleCruditUi:Table`, with `LleCruditUi:Table:Row` and `LleCruditUi:Table:Actions`: the rows of a list, as a table from `md`
up and as cards below (the same data, the CSS shows one of the two). It is the table of the list and the sublist of
CruditBundle and of the List widget of DashboardBundle. It knows nothing of `CrudConfig`: the caller gives **columns and
rows as arrays**, with the cells already rendered.

```twig
<twig:LleCruditUi:Table id="visits" caption="Visits, sorted by date" :columns="columns" :rows="rows" :sort="{column: 'date', dir: 'asc'}" selectable>
    <twig:block name="footer">{# the pager #}</twig:block>
</twig:LleCruditUi:Table>
```

| Prop | Type | Default | |
|---|---|---|---|
| `id` | string | required | base of the ids (box of the page, help of the order, column help) |
| `caption` | string | required | read, not shown: title, sort, page |
| `columns` | list of columns | required | see below |
| `rows` | list of rows | `[]` | the rows of the page |
| `groups` | list of groups | `[]` | replace `rows`: one or two levels, each with its subtotals |
| `totals` | list of totals | `[]` | aligned on the columns; `standalone` ones are listed under the table |
| `totalLabel` | string | translated "Total" | label of the totals row |
| `sort` | `{column, dir}` | `null` | the current sort: `aria-sort` of its column (`asc`, `desc`) |
| `selectable` | bool | `false` | a column of boxes named after the row, and a box for the page |
| `sortable` | bool, or `{url, token, tokenHeader, disabledReason}` | `false` | manual order of the rows (inside each group); `disabledReason`: why it cannot change now (a filter is active) |
| `state` | `ready`, `loading`, `empty`, `error` | `ready` | `empty` is also chosen when there is no row |
| `retryUrl` | string | `null` | the "Try again" link of the `error` state |

**Column**: `id` (key of `row.cells`), `label` (already translated), `sortUrl` (a link: the sort works without
JavaScript; none: not sortable, no `aria-sort`), `align` (`start`, `end` for numbers and amounts), `primary` (main
column: `<th scope="row">`, link to the record, title of the card, sticky), `priority` (`medium` hidden below `lg`, `low`
below `xl`, in the table only), `card` (shown in the card), `hidden` (not rendered), `info` (help in a dropdown, a button
named "Help on the column …").

**Row**: `id`, `domId` (the `id` attribute of the row), `label` (names the box, the actions and the handle), `url` (the row is clickable with the mouse, the link of
the main cell does the job by keyboard), `tone` (`warning`, `danger`, `success`, `info`: a tinted background, the state is
also written in a cell), `selected`, `actions`, `cells` (column id → a string, which is text and is escaped, or
`{html, secondary, url, id}`). **`html` is rendered as it is: the caller escapes it.** `secondary` is a second line under the
value (a text, or `{text, tone}`), `url` makes the value a link.

**Action** (`row.actions`): `label`, `icon`, `url`, `visible` (an icon button named "Edit V-0412"; the others go in the
"More actions for V-0412" dropdown), `tone` (`danger`), `disabledReason` (the action stays focusable, the reason is read and
written under the label in the menu), `attr` (map of attributes: the `data-` attributes that open a confirmation or a
dialog), `items` (a group of actions in the menu).

**Group**: `key`, `label`, `count` (text), `rows` or `children` (groups of the second level), `subtotals` (column id → a text, escaped, or `{html}`, like a cell).
**Total**: `column` (id; none for a `standalone` one), `label`, `html`, `standalone`, `id`. The component adds nothing up: the
caller gives the values. The first visible column of the totals row holds the label (`totalLabel`, a row header for
screen readers): a total aimed at that column is ignored, so aim it at another one.

Blocks: `before` (above the table), `empty` (the empty state: put the action that creates the first record), `footer`
(under the table: the pager). The cells are not a block: the caller renders them.
Controllers: `table` (second scrollbar above the table, sticky header, click on a row, folding of groups, selection;
keeps the ids checked, and the mode "all the results", when the user goes to another page with the pager (`sessionStorage`, read once); dispatches `select` with `{table, ids, count, pageSelected, all, exitedAll}`, also when it connects) and `table-sort` (when `sortable`, loaded on demand). The bar of the selection, `LleCruditUi:SelectionBar`, has its own controller `selection-bar`.
Events: `2lenet--crudit-ui-bundle--table:select` (`event.detail.table`, `ids`: those of the pages visited with the pager, `count`: rows of the page, `pageSelected`: of them checked, `all`: the mode "all the results", `exitedAll`: it has just ended); `2lenet--crudit-ui-bundle--table-sort:sorted` and `…:failed` (`event.detail.ids`).
Accessibility: `<caption>`, `scope`, `aria-sort`, a `<tbody>` per group with a `aria-expanded` button, boxes named after
the row, a handle that is a button (↑ ↓ move the row and announce the new position; "Move up" and "Move down" buttons in
the cards, for touch), `aria-busy` while loading, `role="alert"` on the error. The second scrollbar is `aria-hidden` and
out of the tab order.

The order is sent as CruditBundle saves it: a `POST` of the JSON list of the ids, in the new order, to `sortable.url`.
The orders are sent one at a time: moves made while a request is on its way are sent together afterwards. When the
server refuses, the rows go back to the last order it accepted and the error is announced. A drag that is cancelled
(Esc, dropped outside the table) changes nothing. With groups, a row moves inside its group (and its subgroup), never
into another one; the cards have one list per group or subgroup, so the position of a row (announced, and on its card) is
counted in it. **The list sent holds the rows of the page shown**: with a pager, the server has to place them among the
rows of the other pages. The CSRF token is given by the caller (`sortable.token`, for instance `csrf_token('…')`): the component sends it in the
header `X-CSRF-Token`, or the one named by `sortable.tokenHeader`, and sends no header without a token.
Folding a group hides its rows but "select all" still ticks them.

The heading of the table follows the page under the header of the application (the first `header` element, or the
selector of the value `header-selector` of the controller) with an animation linked to the scroll, without JavaScript
in the loop. Without that CSS function (Firefox) it scrolls with the table. The table scrolls horizontally when it is too
wide: the main column and the actions stay visible.

The cards repeat the cells of the table in the page, hidden by the CSS: the HTML of a cell is rendered twice, so **the
`id` of a row, a cell or a total (`domId`, `id`) goes on the table only**, and on the card as `data-row-id` and
`data-cell-id`. A script that refreshes a cell by its id (CruditBundle, `fieldsToUpdate`) updates `#<id>` and
`[data-cell-id="<id>"]`: the page has each id once, and the table and the card stay in step. The content of the
cell, in the HTML you give, must not carry an `id`.

### LleCruditUi:Pager

Where the user is among the pages of a list, and the way to the other pages: the summary ("1 to 30 of 131 visits"),
the pages and the rows per page. **At the bottom of a `Table`, in its `footer` block, never above it.** It knows nothing
of Crudit: it counts the pages from `total` and `perPage`, and builds its addresses from `path` and `query`.

```twig
<twig:LleCruditUi:Table id="visits" caption="Visits" :columns="columns" :rows="rows">
    <twig:block name="footer">
        <twig:LleCruditUi:Pager id="visits-pager" label="visits" :total="131" :perPage="30" :page="2"
            :perPageChoices="[10, 30, 50, 100]" path="/visits" :query="app.request.query.all"/>
    </twig:block>
</twig:LleCruditUi:Table>
```

| Prop | Type | Default | |
|---|---|---|---|
| `id` | string | required | base of the ids (`<id>-limit`, the selector of the rows per page) |
| `label` | string | required | the elements, plural and translated: "visits" (summary and name of the `nav`) |
| `total` | int | required | all the results, not only the page. **Nothing is rendered when it is 0**: the empty state of the table says it |
| `page` | int | `1` | the current page; past the last one, the last one |
| `perPage` | int | required | rows per page |
| `perPageChoices` | list of int | `[]` | the choices of the selector; none, or a list that fits the smallest choice: no selector |
| `path` | string | required | the address without its query |
| `query` | map | `{}` | the other parameters (filters, sort, other lists…), nested or not. The page and the rows per page of the query are replaced, not repeated |
| `pageParam` | string | `page` | name of the page parameter (Crudit: `<list>_offset`) |
| `mode` | `page` \| `offset` | `page` | `offset`: the parameter holds the number of the first row, `(page - 1) × perPage` (Crudit) |
| `limitParam` | string | `limit` | name of the rows per page parameter (Crudit: `<list>_limit`) |
| `anchor` | string | none | `#tab`, added to every address (a list in a tab) |

- The pages are **links** (GET): they work without JavaScript and open in another tab. First, previous, then the
  numbers, next, last. The numbers are the first page, the last one and the neighbours of the current page; a gap
  of one page shows its number (`1 2 3 4 5 … 12`, not `1 … 3 4 5 … 12`). The current page is `aria-current="page"` and
  is not a link. **First and previous on the first page** (next and last on the last) are
  `role="link" aria-disabled="true"`, not links: read as unavailable, no dead address. The names are read
  ("Page 4", "Last page (12)").
- Below 768 px: previous, "2 / 5" (hidden from screen readers: the current page is `aria-current`), next. The
  summary and the selector wrap.
- **The rows per page** is a native `<select>` in a GET form. The list reloads at once when the choice is made
  (controller `pager`; Turbo handles the form like any other); a help text read by the screen reader says so.
  - **Keyboard**: a closed `<select>` fires `change` at each arrow, and at each letter or digit typed, on some
    browsers (Chrome and Firefox on Windows). A change made by a key waits for Enter or for the focus to leave the
    field, and is sent only if the choice differs from the one the server rendered (the option `defaultSelected`:
    Firefox and the snapshots of Turbo may restore another value in the field). A choice made with the mouse or the
    touch screen, or in the open list, is sent at once. If the user presses a link of the pager (the pointer, not the focus:
    Safari and Firefox on macOS do not focus a link), the waiting choice is dropped, the field shows the value of the
    list again and nothing is sent later. Shift+Tab to the last link is not that: it leaves the field, the choice is sent.
  - Without JavaScript, a button "Apply" shows (`<noscript>`).
  - The form **sends the first page** (the page parameter at `1`, or `0` in the mode `offset`): the list goes back
    to the first page, and a server that keeps the page in its session does not read the old one.
  - The rows per page in use is **always one of the choices** (added, in order, without doubles), so the selector
    shows what the list shows. With `perPage` 5 and 8 results, the selector stays for the choices above 5.
- The attributes of the root (`class`, `id`, `data-` …) are the project's; a `data-controller` or a `data-action` it
  passes is **added** to those of the pager (the controller `pager` and the press on a link), they do not replace
  them.
- **The selection of the table follows the pager** (3.1.c): the table recognises a link that only changes the page by its
  parameter, `page` or a name ending with `_offset`. With another `pageParam`, the selection is not kept from one page
  to the other.
- Texts in the `crudit_ui.pager.*` keys (fr, en, de, it); the arrows are the icons `first`, `back`, `next`, `last`,
  mirrored in right to left. Hidden when printing.
- Twig functions: `ui_query_pairs(query)` turns a query into the hidden fields of a form (`a[b]` for nested values),
  `ui_pager_pages(current, count)` gives the numbers to show (`null` for a gap) and
  `ui_pager_choices(choices, perPage)` the choices with the rows per page in use. The numbers of the summary follow
  the language (`12 345`, `12,345`).
- The label is the plural of the elements: with one result the summary reads "1 to 1 of 1 visits"; give a label that
  reads well with any number ("results") when it matters.

### LleCruditUi:ExportDialog

The dialog of the export of a list (3.1.g): the format as cards (radio buttons), a sentence that says what the file will
hold, "Cancel" and "Export". It knows nothing of Crudit: the caller gives the formats and the sentence. Opened by a
button of the page (`commandfor="<id>" command="show-modal"`).

| Prop | Type | Default | |
|---|---|---|---|
| `id` | string | required | target of `commandfor`; names the title (`<id>-title`) and the description |
| `title` | string | required | names the elements: "Export the visits" |
| `description` | string \| null | `null` | what the file holds: "The 137 visits that match the current filters." Read with the title |
| `action` | string | required | address of the export |
| `formats` | list | `[]` | `{value, label, description, icon}`; `icon` is an icon of the catalogue (`file-excel`, `file-csv`, `file-pdf`), optional |
| `format` | string \| null | first | the format checked |
| `params` | map | `{}` | other fields sent (`name => value`), hidden |
| `timeout` | int | `60000` | ms to wait for the download to begin before the error |

- The form is a **GET** with `data-turbo="false"` (the answer is a file, not a page), so it works without JavaScript and
  is a normal download. The button is **not** put in loading by its own `busyOnSubmit` (`false`): the controller `export`
  does it with the controller of the button (`busy()`, `restore()`: the spinner), because it is the one that knows when
  the download begins.
- **Controller `export`** (on the form). It puts a random token in `download_token` and shows the status "Export in
  progress…" (a polite live region), the button in loading (a second click does nothing), and sends the form **into a
  hidden `<iframe>`**, so that the page never moves. Two signals end the wait:
  - **The cookie.** The server answers the file with a cookie `crudit_export=<token>`; seen, the dialog closes and a toast
    "Export done." is shown (event `crudit-ui:toast`), whether the dialog is still open or not.
  - **The frame.** A file does not fire `load` on the frame; **a page does**: an error (500, 403), the login after the
    session ended, a redirect to the list with a message. The error "The export did not start. Try again, or reload the page if your session has expired." is then shown at once (an
    expired session is the usual cause, hence the hint), in a `role="alert"` element, and the form can be sent again. It goes
    when the dialog opens again.
  - **The reason of the error.** If the page that loads has an element `data-crudit-export-error` (same origin), its text
    replaces the generic message: `<p data-crudit-export-error>The export could not be generated.</p>`. An application
    that refuses an export from the dialog answers a small page like that with a 422 (CruditBundle does), not a redirection:
    a redirection to the list would render the whole list in the hidden frame, and use up the flash message there.
  - **Nothing for `timeout` ms** (the server hangs): the same error. **The token is still watched** (ten times the delay):
    a file that comes late closes the dialog and shows the toast, so that nobody exports twice because the server was slow.
    Each attempt has its own token: if the user has sent the form again, a late file of the first attempt only shows the
    toast, the attempt in progress goes on. Each attempt also has its own hidden frame (own name), kept while its token is
    watched: sending the form again does not cancel the request of the first one. After a download the frame is removed ten seconds later (not at once, so that no browser cancels the
    download with it), and all of them before Turbo caches the page.
  - **A file shown inline** (no `Content-Disposition: attachment`): the frame loads it like a page, so `load` fires although
    the cookie came. The cookie arrives with the headers, before `load` (which waits for the whole file), so the controller also
    looks at the frame when it sees the cookie: a download leaves it on `about:blank`, an inline answer has already
    started the navigation. Nothing was downloaded: the dialog says so ("The file was made but not downloaded. Contact the
    administrator.") and the console warns the developer. **The `attachment` disposition is part of the contract.**
  - Without JavaScript there is no frame. A download leaves the page as it is (the dialog stays open); a page answered in
    place of the file (an error, the login) replaces the page.
  - **Content Security Policy**: the hidden frame is a navigation to the address of the export, so the page must allow
    `frame-src 'self'` (or `default-src 'self'`). With `frame-src 'none'` the browser blocks it and every export fails,
    although the server answers well. An `X-Frame-Options: DENY` on the **file** would too; on an error page or the login
    it is harmless (the page is an error anyway).
- **The contract of the server** (a helper for it, `Lle\CruditBundle\Exporter\DownloadCookie::attach()`, is being added to CruditBundle on the `feature/export` branch and is not released yet: until then, set the cookie by hand as below).
  The file comes with `Content-Disposition: attachment`, and the cookie must be **readable by the
  script** (`HttpOnly` false: `Cookie::create()` of Symfony is HttpOnly by default, and then every export ends in an
  error), at the **path `/`** (the controller deletes it there), and its value is the token **and nothing else**. The
  token comes from the client and ends in a header: accept only `[A-Za-z0-9-]{8,64}`.

  ```php
  $token = (string) $request->query->get('download_token', '');
  if (preg_match('/^[A-Za-z0-9-]{8,64}$/', $token) === 1) {
      $response->headers->setCookie(Cookie::create('crudit_export', $token, path: '/', httpOnly: false, sameSite: Cookie::SAMESITE_LAX));
  }
  ```
- `format` and `download_token` are the fields of the dialog: a `params` of that name is left out. A `format` that is not
  among the formats checks the first one.
- The formats are radio buttons in a `<fieldset>` with a `<legend>` "Format"; the focus ring is on the card. In forced colors (Windows high contrast) the checked card has a thicker border in `Highlight`.
- Texts in the `crudit_ui.export.*` keys (fr, en, de, it).

### LleCruditUi:SelectionBar

The bar of the actions on the rows checked in a `Table` (controller `selection-bar`), stuck at the bottom of the screen and
hidden while no row is checked. It listens to the event `select` of the table, says how many rows are selected (in a live
region: "3 rows selected", then "Selection cleared."), and when the whole page is checked and the list has more results
(`total`), offers "Select all the N results": the actions then receive `all_page=1`.

**Place it after the `Table`, in the same container.** The bar is `position: sticky` and sticks inside its parent: it stays
at the bottom of the screen as long as its parent is in view: put it in a container that holds the table and little else, or it stays
stuck below the other content of the container. The root of the component has no box
(`display: contents`), so the parent is the container of the table, not the component.

Props: `table` (required: the `id` of the Table), `total` (the number of results of the list, all pages; without it, no offer
to select them all), `label` (names the region). Blocks: `actions` (buttons, links, menus), `after` (the dialogs of the actions
with a form, in the scope of the controller).

**The actions get the selection by the controller**
- a link with `data-action="2lenet--crudit-ui-bundle--selection-bar#fill"` (or `data-selection-link` in a dialog) always has `ids`
  (separated by commas) and `all_page` (0 or 1) in its address, kept up to date as the selection changes: a middle click, "open in a
  new tab" and "copy the link" work. **A long selection makes a long address** (a few hundred ids and more may be refused by
  the server or a proxy): for such an action, send a form (POST) instead;
- a form with the same `data-action` on its `submit` event fills the fields `data-selection-field="ids"` and
  `data-selection-field="all_page"`;
- a button that opens a dialog (`commandfor`) with `data-action="…selection-bar#fillDialog"` feeds the dialog when it opens,
  whatever its content: the fields `data-selection-field`, the links `data-selection-link`, `data-ids` and `data-all-page` on the
  `<dialog>`, and the event `crudit-ui:selection` (`detail.ids`, `detail.allPage`) for a script of the project.

**The selection follows the pager only.** A click on a link that changes nothing but the page (`page` or `<list>_offset`, same
address, same filters and sort) keeps the ids and the mode "all the results" for the next page: the Table writes them in one go in
`sessionStorage`, the next page reads them once (if the entry is less than 15 seconds old) and checks the rows again. A sort, a
filter, a reload, a return to the list or an action start from an empty selection: acting on rows the user no longer sees is
dangerous. The rows `selected` by the server are part of the selection. On a list that takes more than 15 seconds to load, the
selection is lost without a word.

In the mode "all the results", every row of the next pages is shown checked. Unchecking one leaves the mode, and the bar says so
("The selection of all the results ended: 5 rows still selected."): the rows still checked are the only ones left. "Deselect all"
puts the focus back on the box of the page of the table.

**Browsers.** The buttons that open a dialog use `commandfor` / `command` (Invoker Commands). The controller `dialog` of the bundle
runs them itself in the browsers that do not know them yet, so nothing to add (the selection is given to the dialog on the click
of the button, before the dialog opens).

### LleCruditUi:Filter:Field and LleCruditUi:Filter:Operator

One filter of a list, on two lines: its label, then one frame `[condition ▾ | input]`. The frame carries the border and the
focus. It knows nothing of Crudit: the project (or the `FilterBrick`) gives the names, the conditions and the values, and the
form that holds the field sends them as `<name>_op`, `<name>_value` and, for a range, `<name>_to` (the names of the 1.x of Crudit).
**It works without JavaScript**: the conditions are radio buttons, the chosen one is what the form sends.

`Filter:Field` props: `name` (required: prefix of the names), `label` (required), `type` (`text`, `number`, `range`, `boolean`,
`date`, `datetime`, `period`, `choice`; `text`), `choices` (of a `choice`: `{value, label}`), `operators` (list of `{value, label, icon, noValue}`; `icon` is a name of the icon catalogue,
`operator-equals`…; none or a single one: no condition button), `operator` (current value, the first by default), `value`, `to`
(second bound of a range), `unit` (after the input), `placeholder`, `id` (base of the ids, random otherwise), `inline` (of a `period`: the dates shown directly, for a field already in a menu; the bar sets it on the main filters). A `boolean` sends
`all`, `true` or `false`, as the 1.x does. A `number` and a `range` are `type="number"`, with the keyboard of the browser:
it has the minus key, a negative bound can be typed on a phone (`inputmode="decimal"` would take it away on iOS).

`Filter:Operator` props: `name`, `label`, `operators`, `current`, `id`. It is a `Dropdown` of radio buttons, used by the field.

A `choice` is a list with search (`form/_combobox.html.twig`, controller `combobox` to enable, see *Forms*): the chosen
values in tokens, the choices filtered in the page as the user types, sent by its hidden `<select multiple name="<name>_value[]">`;
under an "is empty" condition it is disabled, its chosen values kept in tokens without their button (not sent), and
given back when the condition is "in" again. `value` is the list of the chosen values, or a
string separated by commas (the format the 1.x of Crudit stores). **The form sends an array**: `FilterState` accepts it in
CruditBundle (lot 3.1.e). A `period` is a `Filter:Period` (below); it needs the script to edit the dates, but the dates are sent
by the form even when its panel is closed.

`Filter:Period` props: `name`, `label`, `value` and `to` (`Y-m-d`), `preset` (the name of the ready-made period chosen, sent as `<name>_preset`), `id`, `inline` (the dates and the periods shown directly, for
a menu that already is a panel), `disabled` (the dates are not sent: an "is empty" condition; `Filter:Field` sets it), `periods` (list of `{label, from, to}` and, to be stored by name, `id`: today, the last 7 and 30 days, this month, last month,
next month and this year by default, from the Twig function `ui_period_presets()` and the enum `Lle\CruditUiBundle\Filter\PeriodPreset`, computed on the server's today; `PeriodPreset::fromName($name)?->range($now)` works the dates out again later, so a stored "this month" stays true). Controller `filter-period`: a ready-made period fills the
two dates and the hidden field `<name>_preset` (emptied when a date is typed), the summary of the button follows them; event `2lenet--crudit-ui-bundle--filter-period:change` (`detail.start`, `detail.end`, `detail.chosen`: true for a ready-made period, false for a date typed).

Controller `filter-field`: keeps the pictogram and the name of the button in step with the choice; an `isnull` / `isnotnull`
kind of condition (`noValue: true`) replaces the input by the label of the condition and **disables** the inputs and the `<select>` of a list with search, so the old
value is not sent. Event `2lenet--crudit-ui-bundle--filter-field:operator` (`detail.value`, `detail.noValue`).

Accessibility: the label is tied to the input by `for` (a `fieldset` and `legend` for a range or a boolean); the button of the
condition is named "Condition for Duration: Is greater than" and its pictogram is never the only information (the list shows
the label); a range keeps a hidden label on each field ("Amount, minimum"); the checked boolean option is told by its fill and
its weight, not by the colour alone.

### LleCruditUi:Filter:Bar

The filters of a list, in **one GET form**: the search, the chips of the active filters, the main filters (a button each, that opens
its field), a button "Filters" that opens the panel of all the others, and the buttons of the panel ("Reset", "Apply"). It knows
nothing of Crudit: the project (the `FilterBrick`) gives the filters as data, the form sends them as `Filter:Field` does
(`<name>_op`, `<name>_value`, `<name>_to`), and the server does what it does with them.

- **The search and the main filters apply at once**: the form is sent when one of their fields changes (a short delay while one
  types). The dates of a main period are sent when its dropdown closes (a ready-made period sends at once). **What is in the panel
  is a draft**: a filter of the panel changed since the page was drawn is left out of a send that does not come from the panel (the
  search, the bar, a chip), so the server keeps its previous value; "Apply" (or Enter in a field of the panel) sends them all.
  The changes left out are kept once in `sessionStorage` and put back in the panel of the page that replaces this one, so they are
  not lost. **The server must keep the value of a filter that is absent from the request** (CruditBundle: `FilterState`, in the
  session); with a state read from the address, the filter would be reset. The fields are disabled for the time of the send, in the
  same task: the form data is read synchronously (browser, Turbo), a listener that reads it later sees them enabled.
  The panel closed by its button or Escape stays closed after a reload.
- **The panel** is a `Dialog` (`variant="drawer"`): shown **in the page from 768 px** (not modal, between the bar and the list; it
  stays open after "Apply", and is open again after a reload if the user left it so: `sessionStorage`), a **modal side panel below**.
  Its fields are in a grid of **4 per row at the most**, never narrower than 14rem. The button "Filters" shows the number of active
  filters and carries `aria-expanded` and `aria-controls`.
- **Below 1024 px the main filters move into the panel** (the same fields, moved, never duplicated) and go back above.
- **Chips**: the active filters that are not main ones ("Title: **boiler**" and a button "Remove the filter Title: boiler"). A chip
  empties its filter's fields (inputs, lists, text areas; an "is empty" condition goes back to the first one that takes a value) and sends the form. "Clear all" (the address `resetUrl`) shows from two active filters.
- **A filter whose `hidden` is true shows nowhere**: neither in the bar, the panel nor as a chip. The server keeps its value.
- A field that is **not checked, not typed** sends nothing: that is why every filter with a condition sends `<name>_op` (a hidden
  field when it has only one), so that the server knows the filter was in the form and empty. **The server must take an `_op` with no
  `_value` as an empty filter.**

Props: `id` (required: base of the ids; the panel is `<id>-panel`), `label` (required: names the search region, "Filter the visits"),
`filters` (required, see below), `action` (the address of the form; the current page), `resetUrl` ("Reset" and "Clear all"),
`applyName` (a hidden field sent with every submit, `<set>_filter` in Crudit: it takes the list back to page 1), `search`
(`{name, value, label}`; none, no search), `title` (title of the panel; "Filters"), `saved` (the sets of the user, below). Block: `tools` (the tools of the list, kept
on the line of the button "Filters"). Controller `filters`. A `data-action` given to the component is added after those of the bar.

Each filter of `filters`: the keys of `Filter:Field` (`name`, `label`, `type`, `operators`, `operator`, `value`, `to`, `choices`,
`unit`, `placeholder`) and `id` (names the filter for a chip), `primary` (in the bar; **none primary, no main filter**), `hidden`,
`active` (the filter has a value: counts in the button, makes a chip), `summary` (its value in words, for the chip and the button).

**Saved filters** (prop `saved`, none without: nothing of what follows is shown). `saved` is `{saveUrl, token, redirect, max, items}`, with
`items` a list of `{id, name, summary, current, applyUrl, deleteUrl}` (the sets of the user for this list, by name; `summary` the
first criteria in words, `current` true for the set whose criteria are the ones in use). The component sends nothing itself: it
gives **POST forms** with `token` (a CSRF token, `_token`) and `redirect` (the address to come back to), and the server does the rest
(CruditBundle: `SavedFiltersController`, lot 3.1.f).

- **"My filters"** (`Filter:Saved`, a Dropdown next to "Filters"): a click on a set sends the form `<id>-saved-form` to its `applyUrl`;
  the set in use is checked, its name is in the button, the bookmark is full, and a click on it is the link `resetUrl` (its filters
  are removed). The bin asks **in place** ("Delete the filters “X”?", the focus on "Cancel", Escape folds it): a dialog would close
  the dropdown. Without a set the button says where to save one; with `max` sets it says so. Below 768 px the button keeps the
  bookmark, the name stays in its accessible name. **Those buttons belong to a second form, outside the GET form of the filters**
  (attribute `form`), so that the token and the sets never travel in the address of the list.
- **"Save these filters"** (a button of the panel) shows "Name of the filters" under the filters, which are **saved as they are in the
  panel** (the draft too) by a POST of the form of the filters to `saveUrl`. The name, `_token` and `redirect` of that form are
  `disabled` until "Save" is clicked (controller `saved-filters`, action `arm`): a GET of the filters, which is the form's usual send,
  must not carry them. A name already taken (without regard to the case) turns "Save" into "Replace" and says so; Enter in the name
  saves, Escape folds the field without closing the panel. The controller needs JavaScript; the server checks everything again.
  `required` is set on the name only for the click on "Save" (a `required` field, even without `name`, would stop every send of the
  filters while it is empty). The name is sent as it was compared: spaces merged and trimmed (`cleanName()`).
- **What the server must do** (CruditBundle does it): compare names the way the field does, spaces merged, trimmed and lower-cased
  (`preg_replace('/\s+/u', ' ')`, `mb_strtolower()`), or "Replace" would say the wrong thing; **validate `redirect`** (an address
  of the site: one slash, no host), it comes from a form the user can edit, or it is an open redirect; check the token, the maximum
  and the owner.
- **A period and its name** (`<name>_preset`, "this_month"): a date typed by hand empties the name; a ready-made period fills both.
  The draft that a send leaves out keeps the name with the dates (a hidden field never looks changed, so the draft takes every
  hidden field of a changed filter). When both come to the server, the name wins if it is one of `PeriodPreset`, and the dates are
  worked out again from it; an unknown name is dropped and the dates stay.
- `ui_period_presets()` works out "today" in the time zone of Twig (`twig.date.timezone`), not that of PHP.
- The texts that tell the maximum use the plural of the translator (`%count%`): "1 set at most", "3 sets at most".
- Controller `saved-filters` (`eager`, to enable in `controllers.json` with Flex; values `names`, `max`, `texts`, set by the
  component). Texts: `crudit_ui.filter.saved.*` (fr, en, de, it).

Accessibility: the form is `role="search"`, named by `label`; the panel is a named dialog; the button "Filters" reads "Filters,
2" (the number is read with the word); a chip's button says what it removes; the main filters in the panel keep their label; the
focus of the search is given back after the page is replaced. The panel that opens in the page does not take the focus (it is not
modal): the button stays where it is, and Tab goes on to the first filter.

### LleCruditUi:Form:Actions and LleCruditUi:Form:ErrorSummary

The behaviours of a form (lot 3.2.d). Neither knows Symfony Form: the `<form>` stays the project's, the components plug into it.

**`Form:Actions`**: the bar of the actions of a form, sticky at the bottom of the screen **inside its container** (`position:
sticky`, not `fixed`: it stops with the form and never covers the footer). Cancel (a **link**: it navigates, secondary), a second
submit button "Save and create another" when the form offers it, and Save (the primary button, last). **The buttons are outside
the `<form>` in the DOM**: they are linked to it by their attribute `form`, so the bar can sit after a long grid. The button
"Save and create another" is named `crudit_save_and_new` (value `1`): the server reads it. Without JavaScript the bar works
(Cancel, Save, Save and create another).

| Prop | Type | Default | |
|---|---|---|---|
| `form` | string | required | the `id` of the `<form>` |
| `cancelHref` | string | required | address of Cancel |
| `sticky` | bool | `true` | `false`: the bar is in the page (the form of a dialog, a line added under a list) |
| `cancelLabel`, `saveLabel` | string | Cancel, Save | |
| `saveAndNewLabel` | string \| null | `null` | `null`: no second button |
| `status` | bool | `true` | says whether the form has unsaved changes |
| `dirty` | bool \| null | `null` | the state at the first render; `null`: not known, **the status stays hidden** (nothing is said that is not known) |
| `saveHidden` | bool | `false` | a form with nothing to save: Cancel only |
| `guard` | bool | `true` | the dialog of the controller `form-guard` (leave without saving?), `<form id>-leave` |
| `subject` | string \| null | `null` | what the changes are made to ("the visit V-0412"); without it the dialog says "the form" |
| `reset` | bool | `false` | Cancel becomes **"Discard changes"**, a link to `cancelHref` (the record itself): the record loaded again without the dialog, then "Changes discarded" is said if there were changes |
| `resetLabel`, `resetShortLabel` | string \| null | Discard changes, Discard | the short label is shown on a phone; the full one stays the accessible name |
| `disableWhenClean` | bool | `false` | without changes, Discard and Save are `aria-disabled` (not `disabled`: the focus stays on them) and only say "Nothing to save". Needs the guard of the form (`ui_form_attr()`); "Save and create another" and the block `after` are not disabled |
| `shortcut` | bool | `false` | **Ctrl+S / ⌘+S** saves the form from anywhere in the page (`aria-keyshortcuts` on Save) |

Block: `after` (more buttons, before Save). The status is a polite live region: a dot **and** a text ("Unsaved changes" / "No
changes"), never the colour alone. The controller `form-actions` updates it on the event `crudit-ui:form-dirty` (on `document`;
`detail.form` is the id of the form, `detail.dirty` a boolean), which the controller `form-guard` fires. On a phone the status takes its own line.

**The bar of a record that is its own form** (lot 3.3.g of CruditBundle): `reset`, `disableWhenClean` and `shortcut`.
"Discard changes" fires `crudit-ui:form-discard` (`detail.form`) on the form, so that `form-guard` lets the page go without
the dialog nor the warning of the browser, then loads the page again (`Turbo.visit(…, {action: 'replace'})`, else the browser;
the browser too when the page has `<meta name="turbo-refresh-method" content="morph">`: a morph would keep the controllers and
what is typed in the field that has the focus): the values saved come back in every field, the lists with search, collections
and editors included. "Changes discarded" (only if there were changes, and only by the page loaded, soon after) and "Nothing
to save" are said in a polite live region of their own, apart from the status.

`disableWhenClean` is applied by the controller, from the state of the guard of the form (`form-guard`, given by
`ui_form_attr()`): the server renders the buttons usable. Without JavaScript the link loads the record and the buttons work,
and look so; the buttons may show usable for an instant while the page loads. A bar that connects later (replaced on its
own, or its controller loaded lazily by the project) takes the state the guard wrote on the form (`data-form-dirty`). Without a guard (`ui_form_attr({guard: false})`),
nothing says the changes: `disableWhenClean` has no effect, the buttons stay usable. It disables Discard and Save only: "Save
and create another" is offered when an element is created, not on a record, and the buttons of the block `after` are the
project's.

Ctrl+S sends the form with the button Save (`requestSubmit`): the checks of the browser and the name of the button apply;
the page is never saved by the browser. It sends nothing while Save refuses a click (nothing to save, the form already
sent), without Save (`saveHidden`: nothing to save), for a key held down, under a modal dialog (the form behind is not the one being typed in), nor for a key that a
script handled already (`event.defaultPrevented`: an editor that saves on its own, a second bar with `shortcut`). On a
keyboard that types no Latin letter on that key (Russian, Greek, Arabic), the S is its physical key (`event.code`); on
Dvorak or Bépo it stays the letter S. The guard says a change at the next frame: a Ctrl+S in the same frame as a value set
by a script (a paste or an autofill by script) may still say "Nothing to save". On a phone, the status on its own line, then Discard and Save side by side.

**`Form:ErrorSummary`**: the errors of a form in one list at its top. `errors` is a list of `{message, target}` (`target`: the
`id` of the field; without it the message is text only, for an error of the whole form). Nothing is rendered without an error.
A `<div role="alert" tabindex="-1">` with a title (`<h2>`, or `level="3"` under the title of the form) "One error prevents saving"
/ "N errors prevent saving" (`title` to replace it; `focus: false` for a page that shows several summaries, as the kit), then **one link per error**: `href="#<target>"` leads to the field without
JavaScript. The controller `error-summary` **takes the focus when it is shown** (a `role="alert"` present at the load is not always
read, the focus makes the title read), sends the focus of a link to its field (it fires `crudit-ui:reveal` on the field first, for
a field hidden in a tab or a closed section: the controllers `translatable`, `tabs` and `disclosure` listen to it), and `resolve(target)` removes the entry of a field that is valid again and says how
many are left ("2 errors left", then "No error left" and the summary goes away). Place it **inside the `<form>`**: `form-validate` looks for the summary of the server there.

### LleCruditUi:Kit:Section

A section of the design kit page, with its title; used by the kit only.

| Prop | Type | Default | |
|---|---|---|---|
| `id` | string | required | anchor `kit-<id>`, also the id of the title |
| `title` | string | required | title of the section (`h2`) |

Blocks: `content`. Accessibility: a `section` named by its `h2` (`aria-labelledby`).

## Content Security Policy

The components write no `style` attribute and no script: they need neither `'unsafe-inline'` in `style-src` nor in
`script-src` (their behaviour is in Stimulus controllers). The colour of a swatch is an SVG `fill`, the progress bar
is the native `<progress>`. Only the design kit page, for development, has style attributes (the swatches and scales
of the tokens). The rest of the page is the project's business: with AssetMapper, `importmap()` writes inline scripts,
which need a nonce under a strict policy.

## Overriding a component

A project replaces a component of the bundle as any template of a bundle, in `templates/bundles/LleCruditUiBundle/`:

```
templates/bundles/LleCruditUiBundle/components/Kit/Section.html.twig
```

It keeps the props and the blocks of the [contract](#contract-of-a-component). The design kit page is overridden the
same way (`templates/bundles/LleCruditUiBundle/kit/index.html.twig`).

## Design kit

The design kit page shows the tokens and every component in its states (forced hover and focus, disabled,
loading…), in the theme and the language of the page. It is meant for development: import its routes under
`when@dev`, in `config/routes/crudit_ui_kit.yaml`:

```yaml
when@dev:
    crudit_ui_kit:
        resource: '@LleCruditUiBundle/config/routes/kit.php'
```

The page is then at `/crudit-ui/kit` (prefix it with `prefix:` if needed), and in another language at
`/crudit-ui/kit/<locale>` (`/crudit-ui/kit/ar` for right to left). It extends the `base.html.twig` of the project,
which loads the stylesheet and the controllers of the bundle (see [Installation](installation.md#assets)). The base
needs the blocks `title` and `body`, and `<meta name="viewport" content="width=device-width, initial-scale=1">`:
without it, a phone lays the page out on 980 px and shrinks it. The kit is a `<div>`, not a `<main>`: the layout of the
project may have its own.

The styles of the page are in `ui.css` (`components/_kit.scss`, about 0.7 KB compressed), loaded in production
too: the page then works with Encore and AssetMapper alike, without a stylesheet of its own.

Each group of components has its section: `templates/kit/_<id>.html.twig`, listed in `sections` of
`templates/kit/index.html.twig` and wrapped in `<twig:LleCruditUi:Kit:Section>`. The test applications import the routes in
every environment, and their smoke test audits the page with axe-core (see [Contributing](development.md)).

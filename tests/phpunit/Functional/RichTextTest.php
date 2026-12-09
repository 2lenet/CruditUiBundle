<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Tests\Functional;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Filesystem\Filesystem;

/**
 * The template of the rich text editor (`form/_rich_text.html.twig`): the markup the controller starts from. Without
 * JavaScript the textarea alone works, so the toolbar and the area are `hidden`.
 */
class RichTextTest extends TestCase
{
    use RendersTwig;

    private const RT = '2lenet--crudit-ui-bundle--rich-text';

    protected function tearDown(): void
    {
        (new Filesystem())->remove(sys_get_temp_dir() . '/lle_crudit_ui_bundle');
    }

    public function testTheToolbarAndTheAreaAreHiddenUntilTheControllerShowsThem(): void
    {
        $html = $this->richText();

        $root = $html->querySelector('.crudit-ui-rich-text');
        self::assertSame(self::RT, $root?->getAttribute('data-controller'));
        self::assertSame(\sprintf('focusin->%1$s#enter focusout->%1$s#leave', self::RT), $root->getAttribute('data-action'));

        $toolbar = $root->querySelector('[role="toolbar"]');
        self::assertTrue((bool) $toolbar?->hasAttribute('hidden'));
        self::assertTrue((bool) $html->getElementById('description_editor')?->hasAttribute('hidden'));
        // The textarea is the field: it stays visible, outside of what is hidden.
        $textarea = $root->querySelector('textarea#description');
        self::assertNotNull($textarea);
        self::assertFalse($textarea->hasAttribute('hidden'));
    }

    public function testTheToolbarIsNamedByTheFieldAndControlsTheArea(): void
    {
        $toolbar = $this->richText()->querySelector('[role="toolbar"]');

        self::assertSame('Formatting: Description', $toolbar?->getAttribute('aria-label'));
        self::assertSame('description_editor', $toolbar->getAttribute('aria-controls'));
    }

    public function testTheAreaIsAnEditableZoneWithTheKeyboardShortcutToTheToolbarAndItsHint(): void
    {
        $html = $this->richText();

        $area = $html->getElementById('description_editor');
        self::assertSame('true', $area?->getAttribute('contenteditable'));
        self::assertSame('Alt+F10', $area->getAttribute('aria-keyshortcuts'));
        self::assertSame('area', $area->getAttribute('data-' . self::RT . '-target'));

        // The hint of the keyboard is text for assistive technologies only, the controller points to it.
        $hint = $html->getElementById('description_hint');
        self::assertSame('Formatting toolbar: Alt+F10', $hint?->textContent);
        self::assertSame('crudit-ui-visually-hidden', $hint->getAttribute('class'));
    }

    public function testTheDefaultToolsAreButtonsInGroupsSeparatedByASeparator(): void
    {
        $toolbar = $this->richText()->querySelector('[role="toolbar"]');
        self::assertNotNull($toolbar);

        $tools = [];
        foreach ($toolbar->querySelectorAll('[data-tool]') as $button) {
            $tools[] = $button->getAttribute('data-tool');
        }
        self::assertSame(['undo', 'redo', 'style', 'size', 'bold', 'italic', 'underline', 'color', 'background', 'align-left', 'align-center', 'align-right', 'align-justify', 'link', 'quote', 'bulleted-list', 'numbered-list', 'outdent', 'indent'], $tools);
        self::assertCount(5, $toolbar->querySelectorAll('[role="separator"]'));
        self::assertCount(6, $toolbar->querySelectorAll('.crudit-ui-rich-text__group'));
        foreach ($toolbar->querySelectorAll('[data-tool]') as $button) {
            self::assertSame('button', $button->getAttribute('type'), $button->getAttribute('data-tool') ?? '');
        }
    }

    public function testTheToolsAreNamedAndTheTogglesHaveAPressedState(): void
    {
        $toolbar = $this->richText()->querySelector('[role="toolbar"]');

        $bold = $toolbar?->querySelector('[data-tool="bold"]');
        self::assertSame('Bold', $bold?->querySelector('.crudit-ui-visually-hidden')?->textContent);
        self::assertSame('false', $bold->getAttribute('aria-pressed'));
        self::assertSame('Control+B Meta+B', $bold->getAttribute('aria-keyshortcuts'));

        // An action is not a toggle: no state.
        $undo = $toolbar->querySelector('[data-tool="undo"]');
        self::assertSame('Undo', $undo?->querySelector('.crudit-ui-visually-hidden')?->textContent);
        self::assertFalse($undo->hasAttribute('aria-pressed'));
        $link = $toolbar->querySelector('[data-tool="link"]');
        self::assertFalse($link?->hasAttribute('aria-pressed'));

        // The tooltip tells the shortcut; a tool without one tells its name.
        $text = $this->richText()->body->textContent ?? '';
        self::assertStringContainsString('Bold (Ctrl+B)', $text);
        self::assertStringNotContainsString('Quote (', $text);
    }

    public function testTheStyleIsAMenuButtonWithTheCurrentStyleInItsName(): void
    {
        $html = $this->richText();

        $button = $html->querySelector('[data-tool="style"]');
        self::assertSame('button', $button?->getAttribute('type'));
        self::assertSame('false', $button->getAttribute('aria-expanded'));
        self::assertSame('description_style', $button->getAttribute('aria-controls'));
        // The name is "Style: Normal": the context hidden, the current style shown (the controller changes it)
        self::assertSame('Style: Normal', preg_replace('/\s+/', ' ', trim($button->textContent ?? '')));
        self::assertFalse($button->hasAttribute('aria-pressed'));
    }

    public function testTheStyleListHasTheFourStylesAndIsHiddenUntilItIsOpened(): void
    {
        $list = $this->richText()->getElementById('description_style');

        self::assertTrue((bool) $list?->hasAttribute('hidden'));
        self::assertSame('Style', $list->getAttribute('aria-label'));
        $items = [];
        foreach ($list->querySelectorAll('button') as $item) {
            $items[$item->getAttribute('data-value') ?? ''] = trim($item->textContent ?? '');
            self::assertSame('button', $item->getAttribute('type'));
            self::assertSame('false', $item->getAttribute('aria-pressed'));
            // Out of the tab order: the arrows go through it
            self::assertSame('-1', $item->getAttribute('tabindex'));
        }
        self::assertSame(['p' => 'Normal', 'h2' => 'Title', 'h3' => 'Subtitle', 'h4' => 'Small title'], $items);
    }

    public function testTheUnderlineIsAToggleWithItsShortcut(): void
    {
        $underline = $this->richText()->querySelector('[data-tool="underline"]');

        self::assertSame('Underline', $underline?->querySelector('.crudit-ui-visually-hidden')?->textContent);
        self::assertSame('false', $underline->getAttribute('aria-pressed'));
        self::assertSame('Control+U Meta+U', $underline->getAttribute('aria-keyshortcuts'));
        self::assertStringContainsString('Underline (Ctrl+U)', $this->richText()->body->textContent ?? '');
    }

    public function testSizeIsAListOfChoices(): void
    {
        $html = $this->richText();

        foreach (['size' => ['x-small', 'small', 'normal', 'large', 'x-large', 'xx-large', 'xxx-large']] as $menu => $values) {
            $button = $html->querySelector(\sprintf('[data-tool="%s"]', $menu));
            self::assertSame('false', $button?->getAttribute('aria-expanded'), $menu);
            self::assertSame('description_' . $menu, $button->getAttribute('aria-controls'), $menu);
            // An icon: the name is a hidden text, there is no state on the button (it is on the choices)
            self::assertFalse($button->hasAttribute('aria-pressed'), $menu);
            $panel = $html->getElementById('description_' . $menu);
            self::assertTrue((bool) $panel?->hasAttribute('hidden'), $menu);
            self::assertSame($menu, $panel->getAttribute('data-menu'));
            $items = [];
            foreach ($panel->querySelectorAll('button') as $item) {
                $items[] = $item->getAttribute('data-value');
                self::assertSame('false', $item->getAttribute('aria-pressed'));
                self::assertSame('-1', $item->getAttribute('tabindex'));
            }
            self::assertSame($values, $items, $menu);
        }
        self::assertSame('Very large', trim($html->querySelector('#description_size [data-value="x-large"]')->textContent ?? ''));
        self::assertSame('Giant', trim($html->querySelector('#description_size [data-value="xxx-large"]')->textContent ?? ''));
    }

    public function testTheFourAlignmentsAreToggleButtons(): void
    {
        $html = $this->richText();

        self::assertNull($html->getElementById('description_align'));
        foreach (['align-left' => 'Align left', 'align-center' => 'Center', 'align-right' => 'Align right', 'align-justify' => 'Justify'] as $tool => $name) {
            $button = $html->querySelector(\sprintf('[data-tool="%s"]', $tool));
            self::assertNotNull($button, $tool);
            self::assertSame('false', $button->getAttribute('aria-pressed'), $tool);
            self::assertFalse($button->hasAttribute('aria-expanded'), $tool);
            self::assertStringContainsString($name, (string) $button->textContent, $tool);
        }
    }

    public function testAColourMenuHasAPaletteNoColourAndThePickerOfTheBrowser(): void
    {
        $html = $this->richText();

        foreach (['color' => [9, '#dc2626', 'Red', 'Default colour'], 'background' => [8, '#fef08a', 'Yellow', 'No background']] as $menu => [$count, $hex, $name, $none]) {
            $panel = $html->getElementById('description_' . $menu);
            self::assertTrue((bool) $panel?->hasAttribute('hidden'), $menu);
            $swatches = $panel->querySelectorAll('.crudit-ui-rich-text__colour');
            self::assertCount($count, $swatches, $menu);
            // A colour is a button named by a hidden text (never by its colour only), with its value
            $swatch = $panel->querySelector(\sprintf('[data-value="%s"]', $hex));
            self::assertSame($name, $swatch?->querySelector('.crudit-ui-visually-hidden')?->textContent, $menu);
            self::assertSame('button', $swatch->getAttribute('type'));
            self::assertSame('false', $swatch->getAttribute('aria-pressed'));
            self::assertStringContainsString('--crudit-ui-swatch: ' . $hex, $swatch->getAttribute('style') ?? '');
            // "No colour" is a choice with an empty value
            self::assertSame($none, trim($panel->querySelector('[data-value=""]')->textContent ?? ''), $menu);
            // The picker is not a field of the form
            $picker = $panel->querySelector('input[type="color"]');
            self::assertSame('description_no_form', $picker?->getAttribute('form'), $menu);
            self::assertNull($picker->getAttribute('name'));
            self::assertSame('Other colour…', trim($panel->querySelector('.crudit-ui-rich-text__custom span')->textContent ?? ''));
        }
        // The colour in use is shown under the icon, hidden from assistive technologies
        self::assertSame('true', $html->querySelector('[data-tool="color"] [data-swatch="color"]')?->getAttribute('aria-hidden'));
    }

    public function testThePalettesAreGivenByTheCaller(): void
    {
        $html = $this->richText(['colors' => ['red' => '#ff0000', 'blue' => '#0000ff']]);

        self::assertCount(2, $html->querySelectorAll('#description_color .crudit-ui-rich-text__colour'));
        self::assertNotNull($html->querySelector('#description_color [data-value="#0000ff"]'));
        self::assertCount(8, $html->querySelectorAll('#description_background .crudit-ui-rich-text__colour'));
    }

    public function testTheToolsAndTheirOrderAreGivenByTheCaller(): void
    {
        $html = $this->richText(['tools' => ['bold', '|', 'link']]);

        $tools = [];
        foreach ($html->querySelectorAll('[role="toolbar"] [data-tool]') as $button) {
            $tools[] = $button->getAttribute('data-tool');
        }
        self::assertSame(['bold', 'link'], $tools);
        self::assertCount(1, $html->querySelectorAll('[role="separator"]'));
    }

    public function testTheLinkDialogHasLabelledInputsThatAreNotPartOfTheForm(): void
    {
        $html = $this->richText();

        $dialog = $html->getElementById('description_link');
        self::assertNotNull($dialog);
        foreach (['description_link_url', 'description_link_text'] as $id) {
            $input = $html->getElementById($id);
            self::assertSame('description_no_form', $input?->getAttribute('form'), $id);
            self::assertNotNull($html->querySelector(\sprintf('label[for="%s"]', $id)), $id);
        }
        self::assertSame('Link address', $html->querySelector('label[for="description_link_url"]')?->textContent);

        // The error is read when it appears, and the address field points to it.
        $error = $html->getElementById('description_link_error');
        self::assertSame('alert', $error?->getAttribute('role'));
        self::assertTrue($error->hasAttribute('hidden'));
        self::assertSame('description_link_error', $html->getElementById('description_link_url')?->getAttribute('aria-describedby'));
        self::assertNotNull($dialog->querySelector('[data-' . self::RT . '-target="remove"][hidden]'));
    }

    public function testTheRootIsMarkedInvalidAndTakesTheClassOfTheCaller(): void
    {
        $root = $this->richText(['invalid' => true, 'class' => 'is-wide'])->querySelector('.crudit-ui-rich-text');

        self::assertSame('crudit-ui-rich-text crudit-ui-rich-text--invalid is-wide', $root?->getAttribute('class'));
        self::assertSame('crudit-ui-rich-text', $this->richText()->querySelector('.crudit-ui-rich-text')?->getAttribute('class'));
    }

    /**
     * @param array<string, mixed> $options
     */
    private function richText(array $options = []): \Dom\HTMLDocument
    {
        return $this->html($this->render(new TestKernel(), "{{ include('@LleCruditUi/form/_rich_text.html.twig', {id: 'description', label: 'Description', input: input}|merge(options), with_context: false) }}", [
            'input' => '<textarea id="description" name="description"><p>Hello</p></textarea>',
            'options' => $options,
        ]));
    }
}

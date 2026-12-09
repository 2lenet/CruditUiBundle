<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Tests\Functional;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Filesystem\Filesystem;

/**
 * The template of the Markdown editor (`form/_markdown.html.twig`): the markup the controller starts from. Without
 * JavaScript the textarea alone works, so the toolbar and the preview are `hidden`.
 */
class MarkdownEditorTest extends TestCase
{
    use RendersTwig;

    private const MD = '2lenet--crudit-ui-bundle--markdown-editor';

    protected function tearDown(): void
    {
        (new Filesystem())->remove(sys_get_temp_dir() . '/lle_crudit_ui_bundle');
    }

    public function testTheToolbarAndThePreviewAreHiddenAndTheTextareaIsTheField(): void
    {
        $html = $this->markdown();

        $root = $html->querySelector('.crudit-ui-rich-text.crudit-ui-rich-text--markdown');
        self::assertSame(self::MD, $root?->getAttribute('data-controller'));
        self::assertTrue((bool) $root->querySelector('[role="toolbar"]')?->hasAttribute('hidden'));
        self::assertTrue((bool) $html->getElementById('notes_preview')?->hasAttribute('hidden'));
        $textarea = $root->querySelector('textarea#notes');
        self::assertNotNull($textarea);
        self::assertFalse($textarea->hasAttribute('hidden'), 'it is the field: visible, whatever the JavaScript does');
        self::assertSame($root, $textarea->parentNode, 'a direct child of the root, where the controller looks for it');
    }

    public function testTheToolbarIsNamedByTheFieldAndControlsTheTextarea(): void
    {
        $toolbar = $this->markdown()->querySelector('[role="toolbar"]');
        self::assertNotNull($toolbar);

        self::assertSame('Formatting: Notes', $toolbar->getAttribute('aria-label'));
        self::assertSame('notes', $toolbar->getAttribute('aria-controls'));
    }

    public function testTheDefaultToolsWithThePreviewLast(): void
    {
        $toolbar = $this->markdown()->querySelector('[role="toolbar"]');
        self::assertNotNull($toolbar);

        $tools = [];
        foreach ($toolbar->querySelectorAll('[data-tool]') as $button) {
            $tools[] = $button->getAttribute('data-tool');
        }
        self::assertSame(['undo', 'redo', 'style', 'bold', 'italic', 'link', 'quote', 'code', 'bulleted-list', 'numbered-list', 'outdent', 'indent', 'preview'], $tools);
        self::assertCount(5, $toolbar->querySelectorAll('[role="separator"]'));
    }

    public function testWithoutAServerThereIsNoPreviewTool(): void
    {
        $html = $this->markdown(['preview_url' => null, 'preview_token' => null]);

        self::assertNull($html->querySelector('[data-tool="preview"]'));
        self::assertFalse($html->querySelector('.crudit-ui-rich-text')?->hasAttribute('data-' . self::MD . '-preview-url-value'));
    }

    public function testThePreviewKnowsItsRouteAndItsToken(): void
    {
        $root = $this->markdown()->querySelector('.crudit-ui-rich-text');

        self::assertSame('/crudit/markdown/preview', $root?->getAttribute('data-' . self::MD . '-preview-url-value'));
        self::assertSame('a-token', $root->getAttribute('data-' . self::MD . '-token-value'));
    }

    public function testTheTogglesHaveAPressedStateAndTheActionsDoNot(): void
    {
        $toolbar = $this->markdown()->querySelector('[role="toolbar"]');
        self::assertNotNull($toolbar);

        foreach (['bold', 'italic', 'quote', 'code', 'bulleted-list', 'numbered-list', 'preview'] as $tool) {
            self::assertSame('false', $toolbar->querySelector('[data-tool="' . $tool . '"]')?->getAttribute('aria-pressed'), $tool);
        }
        foreach (['undo', 'redo', 'link'] as $tool) {
            self::assertFalse($toolbar->querySelector('[data-tool="' . $tool . '"]')?->hasAttribute('aria-pressed'), $tool);
        }
        self::assertSame('Control+B Meta+B', $toolbar->querySelector('[data-tool="bold"]')?->getAttribute('aria-keyshortcuts'));
        self::assertSame('Code', $toolbar->querySelector('[data-tool="code"] .crudit-ui-visually-hidden')?->textContent);
        self::assertSame('Preview', $toolbar->querySelector('[data-tool="preview"] .crudit-ui-visually-hidden')?->textContent);
    }

    public function testTheStyleMenuListsTheLevelsAndTheButtonDoesNotNameOneOfThem(): void
    {
        $html = $this->markdown();

        $button = $html->querySelector('[data-tool="style"]');
        self::assertSame('false', $button?->getAttribute('aria-expanded'));
        self::assertSame('notes_style', $button->getAttribute('aria-controls'));
        $values = [];
        foreach ($html->querySelectorAll('#notes_style [data-value]') as $item) {
            $values[] = $item->getAttribute('data-value');
            self::assertSame('false', $item->getAttribute('aria-pressed'));
        }
        self::assertSame(['p', 'h2', 'h3', 'h4'], $values);
        self::assertTrue((bool) $html->getElementById('notes_style')?->hasAttribute('hidden'));
    }

    public function testThePreviewIsARegionNamedAndFocusableByScript(): void
    {
        $html = $this->markdown();

        $preview = $html->getElementById('notes_preview');
        self::assertSame('region', $preview?->getAttribute('role'));
        self::assertSame('Preview of the text', $preview->getAttribute('aria-label'));
        self::assertSame('-1', $preview->getAttribute('tabindex'));
        $messages = json_decode((string) $preview->getAttribute('data-messages'), true, 512, \JSON_THROW_ON_ERROR);
        self::assertSame(['empty', 'loading', 'error', 'ready'], array_keys($messages));
        self::assertSame('status', $html->querySelector('[data-' . self::MD . '-target="status"]')?->getAttribute('role'));
        self::assertSame('Markdown toolbar: Alt+F10', $html->getElementById('notes_hint')?->textContent);
    }

    public function testTheInputsOfTheLinkDialogAreNotFieldsOfTheForm(): void
    {
        $dialog = $this->markdown()->getElementById('notes_link');

        self::assertNotNull($dialog);
        foreach ($dialog->querySelectorAll('input') as $input) {
            self::assertNotSame('', $input->getAttribute('form'));
            self::assertNull($input->getAttribute('name'));
        }
        self::assertNotNull($dialog->querySelector('[data-' . self::MD . '-target="remove"][hidden]'));
    }

    public function testTheToolsAreAnOption(): void
    {
        $html = $this->markdown(['tools' => ['bold', '|', 'link']]);

        $tools = [];
        foreach ($html->querySelectorAll('[data-tool]') as $button) {
            $tools[] = $button->getAttribute('data-tool');
        }
        self::assertSame(['bold', 'link'], $tools);
    }

    public function testAnInvalidFieldHasTheErrorFrame(): void
    {
        $root = $this->markdown(['invalid' => true])->querySelector('.crudit-ui-rich-text');

        self::assertStringContainsString('crudit-ui-rich-text--invalid', (string) $root?->getAttribute('class'));
    }

    /**
     * @param array<string, mixed> $options
     */
    private function markdown(array $options = []): \Dom\HTMLDocument
    {
        return $this->html($this->render(new TestKernel(), "{{ include('@LleCruditUi/form/_markdown.html.twig', {id: 'notes', label: 'Notes', input: input, preview_url: '/crudit/markdown/preview', preview_token: 'a-token'}|merge(options), with_context: false) }}", [
            'input' => '<textarea id="notes" name="notes"># Title</textarea>',
            'options' => $options,
        ]));
    }
}

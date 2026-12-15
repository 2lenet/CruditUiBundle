<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Tests\Functional;

use PHPUnit\Framework\TestCase;

/**
 * LleCruditUi:Form:Actions and LleCruditUi:Form:ErrorSummary (docs/components.md).
 */
class FormActionsTest extends TestCase
{
    use RendersTwig;

    private const string ACTIONS = '2lenet--crudit-ui-bundle--form-actions';

    private function actions(string $props): \Dom\Element
    {
        return $this->element('<twig:LleCruditUi:Form:Actions form="visit-form" cancelHref="/visits" ' . $props . '/>', 'div');
    }

    public function testTheBarHasCancelAsALinkAndSaveAsThePrimarySubmitLinkedToTheForm(): void
    {
        $root = $this->actions('');

        $cancel = $root->querySelector('a');
        self::assertSame('/visits', $cancel?->getAttribute('href'));
        self::assertSame('Cancel', trim((string) $cancel->textContent));
        $buttons = $root->querySelectorAll('button[type=submit]');
        self::assertCount(1, $buttons);
        self::assertSame('visit-form', $buttons[0]->getAttribute('form'));
        self::assertStringContainsString('crudit-ui-btn--primary', (string) $buttons[0]->getAttribute('class'));
        self::assertStringContainsString('crudit-ui-form-actions--sticky', (string) $root->getAttribute('class'));
        self::assertNull($root->querySelector('[name=crudit_save_and_new]'));
    }

    public function testSaveAndNewIsASecondSubmitButtonThatIsNotPrimary(): void
    {
        $root = $this->actions('saveAndNewLabel="Save and create another" :guard="false"');

        $second = $root->querySelector('button[name=crudit_save_and_new]');
        self::assertSame('1', $second?->getAttribute('value'));
        self::assertSame('visit-form', $second->getAttribute('form'));
        self::assertSame('Save and create another', trim((string) $second->textContent));
        self::assertCount(1, $root->querySelectorAll('.crudit-ui-btn--primary'), 'one primary action per zone');
        $order = array_map(static fn (\Dom\Element $b): string => trim((string) $b->textContent), iterator_to_array($root->querySelectorAll('button')));
        self::assertSame(['Save and create another', 'Save'], $order, 'the primary action is last');
    }

    public function testTheBarIsInThePageWithoutSticky(): void
    {
        $root = $this->actions(':sticky="false"');

        self::assertStringNotContainsString('--sticky', (string) $root->getAttribute('class'));
    }

    public function testTheStatusIsHiddenUntilTheStateIsKnown(): void
    {
        $unknown = $this->actions('');
        self::assertTrue($unknown->querySelector('.crudit-ui-form-actions__status')?->hasAttribute('hidden'));
        self::assertNull($unknown->getAttribute('data-dirty'));
        self::assertSame('visit-form', $unknown->getAttribute('data-' . self::ACTIONS . '-form-value'));

        $dirty = $this->actions(':dirty="true"');
        self::assertFalse($dirty->querySelector('.crudit-ui-form-actions__status')?->hasAttribute('hidden'));
        self::assertSame('true', $dirty->getAttribute('data-dirty'));
        self::assertSame('Unsaved changes', trim((string) $dirty->querySelector('.crudit-ui-form-actions__text')?->textContent));

        $clean = $this->actions(':dirty="false"');
        self::assertSame('No changes', trim((string) $clean->querySelector('.crudit-ui-form-actions__text')?->textContent));
        self::assertSame('polite', $clean->querySelector('.crudit-ui-form-actions__status')?->getAttribute('aria-live'));
    }

    public function testWithoutStatusThereIsNoController(): void
    {
        $root = $this->actions(':status="false"');

        self::assertNull($root->querySelector('.crudit-ui-form-actions__status'));
        self::assertNull($root->getAttribute('data-controller'));
    }

    public function testTheBarOfARecordHasDiscardChangesAndItsButtonsAreDisabledByTheController(): void
    {
        $root = $this->actions(':dirty="false" :reset="true" :disableWhenClean="true" :shortcut="true" :guard="false"');

        self::assertSame(self::ACTIONS, $root->getAttribute('data-controller'));
        self::assertSame('true', $root->getAttribute('data-' . self::ACTIONS . '-reset-value'));
        self::assertSame('Nothing to save: no changes', $root->getAttribute('data-' . self::ACTIONS . '-nothing-text-value'));
        self::assertSame('Changes discarded', $root->getAttribute('data-' . self::ACTIONS . '-discarded-text-value'));
        self::assertStringContainsString('crudit-ui-form-actions--reset', (string) $root->getAttribute('class'));

        $discard = $root->querySelector('a');
        self::assertSame('/visits', $discard?->getAttribute('href'), 'a link: without the script the record is loaded again');
        self::assertSame('Discard changes', $discard->getAttribute('aria-label'), 'the full label stays the name on a phone');
        self::assertSame('Discard', trim((string) $discard->querySelector('.crudit-ui-form-actions__short')?->textContent));
        self::assertSame(self::ACTIONS . '#discard', $discard->getAttribute('data-action'));
        self::assertSame('false', $root->getAttribute('data-dirty'), 'the state of the server, read by the controller');
        self::assertSame('true', $root->getAttribute('data-' . self::ACTIONS . '-disable-when-clean-value'));

        // Disabled by the controller only (with a guard on the form): without the script they work, and look so
        $save = $root->querySelector('button[type=submit]');
        self::assertNull($root->querySelector('[aria-disabled]'), 'not by the server: without the script the buttons work');
        self::assertNotNull($save);
        self::assertFalse($save->hasAttribute('disabled'));
        self::assertSame('Control+S Meta+S', $save->getAttribute('aria-keyshortcuts'));

        $announce = $root->querySelector('[data-' . self::ACTIONS . '-target=announce]');
        self::assertSame('polite', $announce?->getAttribute('aria-live'));
    }

    public function testTheBarOfARecordWithChangesHasItsButtonsEnabled(): void
    {
        $root = $this->actions(':dirty="true" :reset="true" :disableWhenClean="true" :status="false" :guard="false"');

        self::assertSame(self::ACTIONS, $root->getAttribute('data-controller'), 'the bar of a record needs the controller, even without status');
        self::assertSame('true', $root->getAttribute('data-dirty'));
        self::assertNull($root->querySelector('[aria-disabled]'));
        self::assertNull($root->querySelector('[aria-keyshortcuts]'));
    }

    public function testTheBarOfAnEditPageIsUnchanged(): void
    {
        $root = $this->actions('');

        self::assertSame('Cancel', trim((string) $root->querySelector('a')?->textContent));
        self::assertNull($root->querySelector('[aria-disabled], [aria-keyshortcuts], [data-' . self::ACTIONS . '-target=announce]'));
        self::assertNull($root->getAttribute('data-' . self::ACTIONS . '-reset-value'));
    }

    public function testAFormWithNothingToSaveHasOnlyTheCancelLink(): void
    {
        $root = $this->actions(':saveHidden="true" saveAndNewLabel="Save and create another" :guard="false"');

        self::assertCount(0, $root->querySelectorAll('button'));
        self::assertNotNull($root->querySelector('a'));
    }

    public function testTheLabelsAreThoseOfTheProject(): void
    {
        $root = $this->actions('cancelLabel="Back" saveLabel="Create"');

        self::assertSame('Back', trim((string) $root->querySelector('a')?->textContent));
        self::assertSame('Create', trim((string) $root->querySelector('button')?->textContent));
    }

    public function testTheDialogOfTheGuardAsksToStayOrToLeave(): void
    {
        $root = $this->actions('subject="the visit V-0412"');

        $dialog = $root->querySelector('dialog#visit-form-leave');
        self::assertNotNull($dialog);
        self::assertSame('Leave without saving?', trim((string) $dialog->querySelector('h2')?->textContent));
        self::assertStringContainsString('The changes made to the visit V-0412 will be lost.', (string) $dialog->textContent);
        $stay = $dialog->querySelector('[data-crudit-ui-leave=stay]');
        self::assertNotNull($stay);
        self::assertTrue($stay->hasAttribute('autofocus'), 'the focus starts on Stay');
        self::assertNotNull($dialog->querySelector('[data-crudit-ui-leave=leave]'));
    }

    public function testTheDialogSaysTheFormWithoutSubjectAndIsLeftOutWithoutGuard(): void
    {
        self::assertStringContainsString('The changes made to the form will be lost.', (string) $this->actions('')->textContent);
        self::assertNull($this->actions(':guard="false"')->querySelector('dialog'));
    }

    /**
     * @param array<string, mixed> $context
     */
    private function summary(string $props, array $context = []): ?\Dom\Element
    {
        $template = '<twig:LleCruditUi:Form:ErrorSummary id="visit" ' . $props . '/>';

        return trim($this->render(new TestKernel(), $template, $context)) === '' ? null : $this->element($template, 'div', $context);
    }

    public function testNothingIsRenderedWithoutError(): void
    {
        self::assertNull($this->summary(':errors="[]"'));
    }

    public function testTheSummaryIsAnAlertWithTheFocusAndALinkPerError(): void
    {
        $root = $this->summary(':errors="[{message: \'Name is required.\', target: \'visit_name\'}, {message: \'Phone is not valid.\', target: \'visit_phone\'}, {message: \'Already exists.\'}]"');

        self::assertSame('alert', $root?->getAttribute('role'));
        self::assertSame('-1', $root->getAttribute('tabindex'));
        self::assertSame('visit-title', $root->getAttribute('aria-labelledby'));
        self::assertSame('3 errors prevent saving', trim((string) $root->querySelector('h2')?->textContent));
        $links = $root->querySelectorAll('a');
        self::assertCount(2, $links);
        self::assertSame('#visit_name', $links[0]->getAttribute('href'));
        self::assertSame('Already exists.', trim((string) $root->querySelectorAll('li')[2]->textContent), 'an error without target is text');
    }

    public function testOneErrorUsesTheSingularTitleAndTheLevelCanChange(): void
    {
        $root = $this->summary(':level="3" :errors="[{message: \'Name is required.\', target: \'visit_name\'}]"');

        self::assertSame('One error prevents saving', trim((string) $root?->querySelector('h3')?->textContent));
        self::assertNull($root?->querySelector('h2'));
    }

    public function testTheLevelOfTheTitleStaysBetweenTwoAndSix(): void
    {
        $errors = ':errors="[{message: \'Name is required.\', target: \'visit_name\'}]"';

        self::assertNotNull($this->summary(':level="9" ' . $errors)?->querySelector('h6'), 'h9 does not exist');
        self::assertNotNull($this->summary(':level="0" ' . $errors)?->querySelector('h2'), 'h0 does not exist');
        self::assertNotNull($this->summary(':level="1" ' . $errors)?->querySelector('h2'), 'one h1 per page');
    }

    public function testTheTitleOfTheProjectAndTheEscapingOfTheMessages(): void
    {
        $root = $this->summary('title="The visit was not saved" :errors="errors"', ['errors' => [['message' => '<b>x</b> & y', 'target' => 'a"b']]]);

        self::assertSame('The visit was not saved', trim((string) $root?->querySelector('h2')?->textContent));
        self::assertSame('<b>x</b> & y', trim((string) $root?->querySelector('a')?->textContent));
        self::assertNull($root?->querySelector('li b'));
        self::assertSame('#a"b', $root?->querySelector('a')?->getAttribute('href'));
    }
}

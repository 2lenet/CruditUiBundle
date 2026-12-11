<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Tests\Functional;

use PHPUnit\Framework\TestCase;
use Symfony\Component\Filesystem\Filesystem;

/**
 * The history of a record: Timeline, Timeline:Item and Diff.
 */
class HistoryTest extends TestCase
{
    use RendersTwig;

    private const TIMELINE = <<<'TWIG'
        <twig:LleCruditUi:Timeline id="history" label="History of the visit" filterLabel="Author" :filterValues="authors">
            <twig:LleCruditUi:Timeline:Item id="entry-2" author="Claire Martin" :date="date('2026-10-13 14:32')" icon="history-transition" tone="primary" badge="Report" :count="2" open>
                <twig:LleCruditUi:Diff caption="Fields changed" :rows="rows"/>
            </twig:LleCruditUi:Timeline:Item>
            <twig:LleCruditUi:Timeline:Item id="entry-1" author="Karim Benali" :date="date('2026-10-12 09:00')" icon="history-create" tone="success" action="creation" :count="1">
                <p>Detail</p>
            </twig:LleCruditUi:Timeline:Item>
            <twig:LleCruditUi:Timeline:Item id="entry-0" author="Karim Benali" :date="date('2026-10-11 09:00')"/>
        </twig:LleCruditUi:Timeline>
        TWIG;

    protected function tearDown(): void
    {
        (new Filesystem())->remove(sys_get_temp_dir() . '/lle_crudit_ui_bundle');
    }

    public function testTheTimelineIsAListNamedWithItsFilter(): void
    {
        $html = $this->html($this->render(new TestKernel(), self::TIMELINE, ['authors' => ['Claire Martin', 'Karim Benali'], 'rows' => []]));

        $timeline = $html->querySelector('div#history.crudit-ui-timeline');
        self::assertNotNull($timeline);
        self::assertSame('2lenet--crudit-ui-bundle--timeline', $timeline->getAttribute('data-controller'));
        self::assertSame('History of the visit', $html->querySelector('ol.crudit-ui-timeline__list')?->getAttribute('aria-label'));
        self::assertCount(3, $html->querySelectorAll('ol > li.crudit-ui-timeline__item'));

        $select = $html->querySelector('select#history-filter');
        self::assertNotNull($select);
        self::assertSame('off', $select->getAttribute('autocomplete'), 'not put back by the browser on a reload: the entries would not be filtered');
        self::assertSame('Author', $html->querySelector('label[for="history-filter"]')?->textContent);
        $options = array_map(static fn (\Dom\Element $option): array => [$option->getAttribute('value'), $option->textContent], iterator_to_array($select->querySelectorAll('option')));
        self::assertSame([['', 'All'], ['Claire Martin', 'Claire Martin'], ['Karim Benali', 'Karim Benali']], $options);
        $status = $html->querySelector('[data-2lenet--crudit-ui-bundle--timeline-target="status"]');
        self::assertNotNull($status);
        self::assertSame('polite', $status->getAttribute('aria-live'));
        self::assertSame('%count% entry shown.', $status->getAttribute('data-one'));
        self::assertSame('%count% entries shown.', $status->getAttribute('data-other'));
    }

    public function testNoFilterForOneAuthorOrWithoutLabel(): void
    {
        $html = $this->html($this->render(new TestKernel(), self::TIMELINE, ['authors' => ['Claire Martin'], 'rows' => []]));
        self::assertNull($html->querySelector('select'));

        $html = $this->html($this->render(new TestKernel(), '<twig:LleCruditUi:Timeline label="History" :filterValues="[\'A\', \'B\']"/>'));
        self::assertNull($html->querySelector('select'));
    }

    public function testAnEntryHasItsAuthorItsDateAndAButtonForItsDetail(): void
    {
        $html = $this->html($this->render(new TestKernel(), self::TIMELINE, ['authors' => [], 'rows' => []]));

        $entry = $html->querySelector('li#entry-2');
        self::assertNotNull($entry);
        self::assertSame('Claire Martin', $entry->getAttribute('data-value'));
        self::assertSame('item', $entry->getAttribute('data-2lenet--crudit-ui-bundle--timeline-target'));
        self::assertSame('2lenet--crudit-ui-bundle--disclosure', $entry->getAttribute('data-controller'));
        $marker = $entry->querySelector('.crudit-ui-timeline__marker');
        self::assertNotNull($marker);
        self::assertSame('true', $marker->getAttribute('aria-hidden'));
        self::assertStringContainsString('crudit-ui-tone--primary', (string) $marker->getAttribute('class'));
        self::assertSame('CM', trim((string) $entry->querySelector('.crudit-ui-avatar')?->textContent));
        self::assertSame('Claire Martin', $entry->querySelector('strong.crudit-ui-timeline__author')?->textContent);
        self::assertStringStartsWith('2026-10-13T14:32:00', (string) $entry->querySelector('time')?->getAttribute('datetime'));
        self::assertSame('Report', trim((string) $entry->querySelector('.crudit-ui-badge')?->textContent));

        $button = $entry->querySelector('button.crudit-ui-timeline__toggle');
        self::assertNotNull($button);
        self::assertSame('2 fields', trim((string) $button->textContent));
        self::assertSame('true', $button->getAttribute('aria-expanded'));
        self::assertSame('entry-2-panel', $button->getAttribute('aria-controls'));
        self::assertSame('crudit-ui-timeline__panel', $html->querySelector('#entry-2-panel')?->getAttribute('class'));

        // Closed by default; the action after the date, separated for screen readers too
        $creation = $html->querySelector('li#entry-1');
        self::assertNotNull($creation);
        self::assertSame('1 field', trim((string) $creation->querySelector('button')?->textContent));
        self::assertSame('false', $creation->querySelector('button')?->getAttribute('aria-expanded'));
        self::assertStringContainsString('crudit-ui-disclosure__panel--closed', (string) $html->querySelector('#entry-1-panel')?->getAttribute('class'));
        self::assertMatchesRegularExpression('/ · , creation$/u', (string) $creation->querySelector('.crudit-ui-timeline__meta')?->textContent);
        self::assertNull($creation->querySelector('.crudit-ui-badge'));

        // Without change: neither button nor detail nor controller
        $empty = $html->querySelector('li#entry-0');
        self::assertNotNull($empty);
        self::assertNull($empty->querySelector('button'));
        self::assertNull($html->querySelector('#entry-0-panel'));
        self::assertFalse($empty->hasAttribute('data-controller'));
        self::assertStringContainsString('crudit-ui-tone--neutral', (string) $empty->querySelector('.crudit-ui-timeline__marker')?->getAttribute('class'));
    }

    public function testTheDiffStrikesTheValueBeforeAndShowsTheEmptyOnes(): void
    {
        $template = '{% set link %}<a href="/client/1">Acme</a>{% endset %}{% set blank %}{% endset %}<twig:LleCruditUi:Diff caption="Fields changed by Claire" :rows="[{label: \'Client\', before: null, after: link}, {label: \'Name\', before: \'<b>Old</b>\', after: \'\'}, {label: \'City\', before: blank, after: \'0\'}]"/>';
        $html = $this->html($this->render(new TestKernel(), $template));

        $table = $html->querySelector('table.crudit-ui-diff');
        self::assertNotNull($table);
        self::assertSame('Fields changed by Claire', $table->querySelector('caption')?->textContent);
        $headers = array_map(static fn (\Dom\Element $th): ?string => $th->textContent, iterator_to_array($table->querySelectorAll('thead th[scope="col"]')));
        self::assertSame(['Field', 'Before', 'After'], $headers);
        $rows = $table->querySelectorAll('tbody tr');
        self::assertCount(3, $rows);
        self::assertSame('Client', $rows[0]->querySelector('th[scope="row"]')?->textContent);
        self::assertSame('Not set', $rows[0]->querySelector('td.crudit-ui-diff__before .crudit-ui-visually-hidden')?->textContent);
        self::assertSame('/client/1', $rows[0]->querySelector('td.crudit-ui-diff__after ins a')?->getAttribute('href'));
        // A string is text, escaped
        self::assertSame('<b>Old</b>', $rows[1]->querySelector('td.crudit-ui-diff__before del')?->textContent);
        self::assertNull($rows[1]->querySelector('del b'));
        self::assertNotNull($rows[1]->querySelector('td.crudit-ui-diff__after .crudit-ui-empty-value'));
        // An empty capture is empty; "0" is a value
        self::assertNotNull($rows[2]->querySelector('td.crudit-ui-diff__before .crudit-ui-empty-value'));
        self::assertSame('0', $rows[2]->querySelector('td.crudit-ui-diff__after ins')?->textContent);
    }

    public function testABooleanIsYesOrNo(): void
    {
        $html = $this->html($this->render(new TestKernel(), '<twig:LleCruditUi:Diff caption="Fields changed" :rows="[{label: \'Urgent\', before: false, after: true}]"/>'));

        self::assertSame('No', $html->querySelector('td.crudit-ui-diff__before del')?->textContent, 'false is not empty');
        self::assertSame('Yes', $html->querySelector('td.crudit-ui-diff__after ins')?->textContent);
    }

    public function testADetailWithoutCountHasItsButton(): void
    {
        $template = '<twig:LleCruditUi:Timeline:Item id="a" author="Eve" :date="date(\'2026-10-12 09:00\')"><p>Moved</p></twig:LleCruditUi:Timeline:Item>'
            . '<twig:LleCruditUi:Timeline:Item id="b" author="Eve" :date="date(\'2026-10-12 09:00\')">  </twig:LleCruditUi:Timeline:Item>';
        $html = $this->html($this->render(new TestKernel(), $template));

        self::assertSame('Detail', trim((string) $html->querySelector('li#a button.crudit-ui-timeline__toggle')?->textContent), 'the detail is not lost when count is forgotten');
        self::assertSame('Moved', $html->querySelector('#a-panel p')?->textContent);
        self::assertSame('2lenet--crudit-ui-bundle--disclosure', $html->querySelector('li#a')?->getAttribute('data-controller'));
        self::assertNull($html->querySelector('li#b button'), 'an empty detail: no button');
        self::assertNull($html->querySelector('#b-panel'));
        self::assertFalse($html->querySelector('li#b')?->hasAttribute('data-controller'));
    }

    public function testADataControllerOfTheCallerIsAdded(): void
    {
        $template = '<twig:LleCruditUi:Timeline label="History" data-controller="audit">'
            . '<twig:LleCruditUi:Timeline:Item id="a" author="Eve" :date="date(\'2026-10-12 09:00\')" :count="1" data-controller="audit-entry"><p>x</p></twig:LleCruditUi:Timeline:Item>'
            . '<twig:LleCruditUi:Timeline:Item id="b" author="Eve" :date="date(\'2026-10-12 09:00\')" data-controller="audit-entry"/>'
            . '</twig:LleCruditUi:Timeline>';
        $html = $this->html($this->render(new TestKernel(), $template));

        self::assertSame('2lenet--crudit-ui-bundle--timeline audit', $html->querySelector('.crudit-ui-timeline')?->getAttribute('data-controller'));
        self::assertSame('2lenet--crudit-ui-bundle--disclosure audit-entry', $html->querySelector('li#a')?->getAttribute('data-controller'), 'the button still opens the detail');
        self::assertSame('audit-entry', $html->querySelector('li#b')?->getAttribute('data-controller'));
    }

    public function testADiffWithoutRowsIsNotRenderedNorItsDetail(): void
    {
        $html = $this->html($this->render(new TestKernel(), '<twig:LleCruditUi:Timeline:Item id="a" author="Eve" :date="date(\'2026-10-12 09:00\')"><twig:LleCruditUi:Diff caption="Fields changed" :rows="[]"/></twig:LleCruditUi:Timeline:Item>'));

        self::assertNull($html->querySelector('table'));
        self::assertNull($html->querySelector('li#a button'), 'no button "Detail" for a panel without any change');
        self::assertNull($html->querySelector('#a-panel'));
    }
}

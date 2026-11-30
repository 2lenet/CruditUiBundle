<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Tests\Unit;

use Lle\CruditUiBundle\Twig\FormThemeExtension;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Form\FormView;

class FormThemeExtensionTest extends TestCase
{
    public function testWithoutSortTheLinesKeepTheOrderOfTheirKeys(): void
    {
        $collection = $this->collection([5 => 2, 3 => 1, 8 => null]);

        self::assertSame([5 => 1, 3 => 2, 8 => 3], (new FormThemeExtension(false))->collectionOrder($collection));
        self::assertSame([5 => 1, 3 => 2, 8 => 3], (new FormThemeExtension(false))->collectionOrder($collection, ''));
    }

    public function testTheLinesAreInTheOrderOfTheirPositions(): void
    {
        $collection = $this->collection([3 => '2', 5 => 1, 8 => '-4', 9 => '10']);

        self::assertSame([8 => 1, 5 => 2, 3 => 3, 9 => 4], (new FormThemeExtension(false))->collectionOrder($collection, 'position'));
    }

    public function testALineWithoutPositionOrNotANumberGoesLast(): void
    {
        $collection = $this->collection([3 => 'last', 5 => '', 8 => 2, 9 => null, 10 => '1.5', 11 => 1]);

        self::assertSame([11 => 1, 8 => 2, 3 => 3, 5 => 4, 9 => 5, 10 => 6], (new FormThemeExtension(false))->collectionOrder($collection, 'position'));
    }

    public function testLinesOfTheSamePositionKeepTheOrderOfTheirKeys(): void
    {
        $collection = $this->collection([3 => 2, 5 => 1, 8 => 2, 9 => 1]);

        self::assertSame([5 => 1, 9 => 2, 3 => 3, 8 => 4], (new FormThemeExtension(false))->collectionOrder($collection, 'position'));
    }

    public function testALineWithoutTheFieldOfThePositionGoesLast(): void
    {
        $collection = $this->collection([3 => 2, 5 => 1]);
        $collection->children['4'] = new FormView($collection);

        self::assertSame([5 => 1, 3 => 2, 4 => 3], (new FormThemeExtension(false))->collectionOrder($collection, 'position'));
    }

    public function testTheOrderOfACollectionIsComputedOnceByFieldOfThePosition(): void
    {
        $extension = new FormThemeExtension(false);
        $collection = $this->collection([3 => 2, 5 => 1]);

        self::assertSame([5 => 1, 3 => 2], $extension->collectionOrder($collection, 'position'));
        self::assertSame([3 => 1, 5 => 2], $extension->collectionOrder($collection));

        // The lines of the page do not change between two renders: the order computed is kept
        $collection->children['3']->children['position']->vars['value'] = 0;
        self::assertSame([5 => 1, 3 => 2], $extension->collectionOrder($collection, 'position'));
    }

    /**
     * A collection whose lines have a field position, with these values.
     *
     * @param array<int, mixed> $positions the position of each line, by its key
     */
    protected function collection(array $positions): FormView
    {
        $collection = new FormView();
        foreach ($positions as $key => $position) {
            $line = new FormView($collection);
            $field = new FormView($line);
            $field->vars['value'] = $position;
            $line->children['position'] = $field;
            $collection->children[(string) $key] = $line;
        }

        return $collection;
    }
}

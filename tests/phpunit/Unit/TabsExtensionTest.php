<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Tests\Unit;

use Lle\CruditUiBundle\Twig\TabsExtension;
use PHPUnit\Framework\TestCase;

class TabsExtensionTest extends TestCase
{
    public function testUniqueIdsPassInDebug(): void
    {
        $this->expectNotToPerformAssertions();

        (new TabsExtension(true))->checkIds('visit', ['1', '01', 'notes-1']);
    }

    public function testIdsNotCheckedOutOfDebug(): void
    {
        $this->expectNotToPerformAssertions();

        // In production a mistake of the project does not break the page
        (new TabsExtension(false))->checkIds('visit', ['a', 'a', 'a b', '']);
    }

    public function testTheSameIdTwiceFailsInDebug(): void
    {
        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('The Tabs "visit" have two tabs of id "a"');

        (new TabsExtension(true))->checkIds('visit', ['a', 'b', 'a']);
    }

    public function testAnIdWithASpaceFailsInDebug(): void
    {
        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('The tab "a b" of the Tabs "visit"');

        (new TabsExtension(true))->checkIds('visit', ['a b']);
    }

    public function testAnIdOfTheTabsWithASpaceFailsInDebug(): void
    {
        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('The Tabs "visit tabs" have an id that is empty or has a space');

        (new TabsExtension(true))->checkIds('visit tabs', ['a']);
    }

    public function testAnEmptyIdOfTheTabsFailsInDebug(): void
    {
        $this->expectException(\LogicException::class);
        $this->expectExceptionMessage('The Tabs "" have an id that is empty or has a space');

        (new TabsExtension(true))->checkIds('', ['a']);
    }
}

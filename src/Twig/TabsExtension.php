<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Twig;

use Twig\Attribute\AsTwigFunction;

/**
 * Checks of the Tabs, in debug only: a mistake that would break the page without a message (two tabs selected, an
 * aria-controls that names two elements) throws instead.
 */
class TabsExtension
{
    public function __construct(
        protected bool $debug,
    ) {
    }

    /**
     * @param list<string> $ids the ids of the tabs, as strings
     *
     * @throws \LogicException in debug, if an id is empty, has a space or is given twice
     */
    #[AsTwigFunction('ui_tabs_check_ids')]
    public function checkIds(string $tabs, array $ids): void
    {
        if (!$this->debug) {
            return;
        }

        $seen = [];
        foreach ($ids as $id) {
            if ('' === $id || 1 === preg_match('/\s/u', $id)) {
                throw new \LogicException(\sprintf('The tab "%s" of the Tabs "%s" has an id that is empty or has a space: aria-controls and aria-labelledby are lists of ids separated by spaces.', $id, $tabs));
            }
            if (isset($seen[$id])) {
                throw new \LogicException(\sprintf('The Tabs "%s" have two tabs of id "%s": the ids of a list of tabs must be unique (tabs made from records: two with the same code).', $tabs, $id));
            }
            $seen[$id] = true;
        }
    }
}

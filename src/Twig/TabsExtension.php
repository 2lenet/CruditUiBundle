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
     * @param string $tabs the id of the Tabs, base of the ids of the tabs and panels
     *
     * @throws \LogicException in debug, if the id of the Tabs or of a tab is empty or has a space, or a tab id is given
     *                         twice
     */
    #[AsTwigFunction('ui_tabs_check_ids')]
    public function checkIds(string $tabs, array $ids): void
    {
        if (!$this->debug) {
            return;
        }

        if ('' === $tabs || 1 === preg_match('/\s/u', $tabs)) {
            throw new \LogicException(\sprintf('The Tabs "%s" have an id that is empty or has a space: it is the base of the ids of the tabs and panels, aria-controls and aria-labelledby are lists of ids separated by spaces.', $tabs));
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

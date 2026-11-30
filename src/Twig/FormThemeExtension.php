<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Twig;

use Symfony\Component\Form\FormView;
use Twig\Attribute\AsTwigFunction;

/**
 * Helpers of the form theme (`@LleCruditUi/form/theme.html.twig`): the order of the lines of a collection, and checks
 * in debug only (a mistake that would fail without a message in the page throws instead).
 */
class FormThemeExtension
{
    /**
     * The order of each collection already computed, by field of the position ('' without): each line rendered alone
     * reads it, the collection is sorted once.
     *
     * @var \WeakMap<FormView, array<string, array<int|string, int>>>
     */
    protected \WeakMap $orders;

    public function __construct(
        protected bool $debug,
    ) {
        $this->orders = new \WeakMap();
    }

    /**
     * The lines of a collection in the order shown, each with its place from 1. With the field of the position
     * ($sortable), by position; a line without position, or whose position is not a whole number, goes last. Lines of
     * the same position keep the order of their keys.
     *
     * @return array<int|string, int> the place of each line, by its name, in the order shown
     */
    #[AsTwigFunction('ui_collection_order')]
    public function collectionOrder(FormView $collection, ?string $sortable = null): array
    {
        $key = $sortable ?? '';
        if (isset($this->orders[$collection][$key])) {
            return $this->orders[$collection][$key];
        }

        $ranks = [];
        foreach ($collection->children as $name => $line) {
            $ranks[$name] = null === $sortable || '' === $sortable ? 0 : $this->rank($line->children[$sortable]->vars['value'] ?? null);
        }
        // Stable since PHP 8: lines of the same rank keep the order of their keys
        uasort($ranks, static fn (int $a, int $b): int => $a <=> $b);

        $order = [];
        $place = 0;
        foreach (array_keys($ranks) as $name) {
            $order[$name] = ++$place;
        }

        $orders = $this->orders[$collection] ?? [];
        $orders[$key] = $order;
        $this->orders[$collection] = $orders;

        return $order;
    }

    /**
     * A collection inside a line of another one with the same prototype name: when a line of the outer collection is
     * added, the controller collection replaces this name everywhere in its prototype, also in the inner prototype, and
     * the inner button Add no longer works (docs/forms.md, "A collection inside a line").
     *
     * @throws \LogicException in debug, if a collection around this one has a prototype of the same name
     */
    #[AsTwigFunction('ui_form_check_collection')]
    public function checkCollection(FormView $collection): void
    {
        $prototype = $collection->vars['prototype'] ?? null;
        if (!$this->debug || !$prototype instanceof FormView) {
            return;
        }

        $name = $prototype->vars['name'];
        for ($parent = $collection->parent; null !== $parent; $parent = $parent->parent) {
            $around = $parent->vars['prototype'] ?? null;
            if ($around instanceof FormView && $around->vars['name'] === $name) {
                throw new \LogicException(\sprintf('The collection "%s" has the prototype name "%s" of the collection "%s" around it: give it a prototype_name of its own (\'__%s__\'), else its button Add does not work.', $collection->vars['full_name'], $name, $parent->vars['full_name'], $collection->vars['name']));
            }
        }
    }

    /**
     * The rank of a line: its position if it is a whole number, else last.
     */
    protected function rank(mixed $position): int
    {
        $position = \is_scalar($position) || $position instanceof \Stringable ? (string) $position : '';

        return 1 === preg_match('/^-?\d+$/', $position) ? (int) $position : \PHP_INT_MAX;
    }
}

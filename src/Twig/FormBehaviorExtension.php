<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Twig;

use Symfony\Contracts\Translation\TranslatorInterface;
use Twig\Attribute\AsTwigFunction;

/**
 * The attributes that give a `<form>` its behaviours (lot 3.2.d): the controller `form-guard` (unsaved changes) and the
 * controller `form-validate` (the attributes HTML checked by the browser, the summary of the errors), with the messages
 * in the language of the page. A project writes them on its `<form>`; CruditBundle merges them in its `form_start()`.
 */
class FormBehaviorExtension
{
    public const string GUARD = '2lenet--crudit-ui-bundle--form-guard';
    public const string VALIDATE = '2lenet--crudit-ui-bundle--form-validate';

    private const string DOMAIN = 'LleCruditUiBundle';

    public function __construct(
        private readonly TranslatorInterface $translator,
        private readonly IconExtension $icons,
    ) {
    }

    /**
     * The attributes of a form: `data-controller` (to merge with the project's own), `novalidate` (the browser never
     * shows its own bubbles), the messages, and the state of a page sent back by the server.
     *
     * Options: `validate` (true: the browser checks the attributes HTML before sending; false keeps the server alone),
     * `guard` (true: warns when leaving with unsaved changes), `dirty` (false: the form is sent back by the server with
     * its errors, so it already has changes to save), `submitted` (false: the same form, the errors are read again as
     * soon as a field changes), `summaryLevel` (2: the level of the title of the summary of the errors; 3 under the
     * title of the form).
     *
     * @param array{validate?: bool, guard?: bool, dirty?: bool, submitted?: bool, summaryLevel?: int} $options
     *
     * @return array<string, string>
     */
    #[AsTwigFunction('ui_form_attr')]
    public function attributes(array $options = []): array
    {
        $options += ['validate' => true, 'guard' => true, 'dirty' => false, 'submitted' => false, 'summaryLevel' => 2];
        $controllers = array_filter([
            $options['guard'] ? self::GUARD : null,
            $options['validate'] ? self::VALIDATE : null,
        ]);
        $attributes = ['novalidate' => 'novalidate'];
        if ([] === $controllers) {
            return $attributes;
        }

        $attributes['data-controller'] = implode(' ', $controllers);
        if ($options['guard'] && $options['dirty']) {
            $attributes['data-' . self::GUARD . '-dirty-value'] = 'true';
        }
        if ($options['guard']) {
            // The text of the confirmation of last resort (a visit of Turbo with no dialog on the page).
            $attributes['data-' . self::GUARD . '-message-value'] = $this->translator->trans('crudit_ui.form.leave.title', [], self::DOMAIN)
                . "\n\n" . $this->translator->trans('crudit_ui.form.leave.description_generic', [], self::DOMAIN);
        }
        if ($options['validate']) {
            $attributes['data-' . self::VALIDATE . '-messages-value'] = json_encode($this->messages($options['summaryLevel']), JSON_THROW_ON_ERROR);
            if ($options['submitted']) {
                $attributes['data-' . self::VALIDATE . '-submitted-value'] = 'true';
            }
        }

        return $attributes;
    }

    /**
     * @return array<string, mixed>
     */
    private function messages(int $level): array
    {
        $keys = [
            'valueMissing', 'valueMissingChoice', 'valueMissingFile', 'typeMismatchEmail', 'typeMismatchUrl', 'typeMismatch',
            'badInput', 'badInputNumber', 'tooShortOne', 'tooShortMany', 'tooLongOne', 'tooLongMany', 'rangeUnderflow', 'rangeOverflow',
            'stepMismatch', 'patternMismatch', 'invalid',
        ];
        $messages = ['icon' => $this->icons->icon('error'), 'level' => max(2, min(6, $level))];
        foreach ($keys as $key) {
            $messages[$key] = $this->translator->trans('crudit_ui.form.error.' . $key, [], self::DOMAIN);
        }
        foreach (['one', 'many', 'none', 'remaining_one', 'remaining_many'] as $key) {
            $messages['summary' . ucfirst(str_replace('_', '', ucwords($key, '_')))] = $this->translator->trans('crudit_ui.form.summary.' . $key, [], self::DOMAIN);
        }

        return $messages;
    }
}

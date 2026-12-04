<?php

declare(strict_types=1);

namespace Lle\CruditUiBundle\Tests\Functional;

use PHPUnit\Framework\TestCase;

/**
 * `ui_form_attr()`: the attributes of a form with its behaviours (docs/forms.md).
 */
class FormBehaviorTest extends TestCase
{
    use RendersTwig;

    private const string GUARD = '2lenet--crudit-ui-bundle--form-guard';
    private const string VALIDATE = '2lenet--crudit-ui-bundle--form-validate';

    /**
     * @return array<string, string>
     */
    private function attributes(string $options = ''): array
    {
        $html = $this->render(new TestKernel(), '<form {% for name, value in ui_form_attr(' . $options . ') %}{{ name }}="{{ value }}" {% endfor %}></form>');
        $form = $this->element($html, 'form');
        $attributes = [];
        foreach ($form->attributes as $attribute) {
            $attributes[$attribute->name] = $attribute->value;
        }

        return $attributes;
    }

    public function testBothControllersAndNovalidateByDefault(): void
    {
        $attributes = $this->attributes();

        self::assertSame('novalidate', $attributes['novalidate']);
        self::assertSame(self::GUARD . ' ' . self::VALIDATE, $attributes['data-controller']);
        self::assertArrayNotHasKey('data-' . self::GUARD . '-dirty-value', $attributes);
        self::assertArrayNotHasKey('data-' . self::VALIDATE . '-submitted-value', $attributes);
    }

    public function testTheMessagesAreInTheLanguageOfThePageAndNameTheField(): void
    {
        /** @var array<string, mixed> $messages */
        $messages = json_decode($this->attributes()['data-' . self::VALIDATE . '-messages-value'], true, flags: JSON_THROW_ON_ERROR);

        self::assertSame('The field “%field%” is required.', $messages['valueMissing']);
        self::assertSame('“%field%”: enter at least %min% characters.', $messages['tooShortMany']);
        self::assertSame('One error prevents saving', $messages['summaryOne']);
        self::assertSame('%count% errors left', $messages['summaryRemainingMany']);
        self::assertSame(2, $messages['level']);
        self::assertStringContainsString('<svg', $messages['icon'], 'the icon of the errors of the theme');
        foreach ($messages as $key => $message) {
            self::assertNotSame('', $message, $key);
            self::assertStringNotContainsString('crudit_ui.', (string) $message, $key . ' is translated');
        }
    }

    public function testTheGuardHasTheTextOfItsLastResortConfirmation(): void
    {
        $message = $this->attributes()['data-' . self::GUARD . '-message-value'];

        self::assertStringContainsString('Leave without saving?', $message);
        self::assertStringContainsString('The changes made to the form will be lost.', $message);
        self::assertArrayNotHasKey('data-' . self::GUARD . '-message-value', $this->attributes('{guard: false}'));
    }

    public function testAFormSentBackByTheServerIsModifiedAndAlreadyTried(): void
    {
        $attributes = $this->attributes("{dirty: true, submitted: true, summaryLevel: 3}");

        self::assertSame('true', $attributes['data-' . self::GUARD . '-dirty-value']);
        self::assertSame('true', $attributes['data-' . self::VALIDATE . '-submitted-value']);
        self::assertStringContainsString('"level":3', $attributes['data-' . self::VALIDATE . '-messages-value']);
    }

    public function testEachBehaviourCanBeTurnedOff(): void
    {
        $guardOnly = $this->attributes('{validate: false}');
        self::assertSame(self::GUARD, $guardOnly['data-controller']);
        self::assertArrayNotHasKey('data-' . self::VALIDATE . '-messages-value', $guardOnly);

        $validateOnly = $this->attributes('{guard: false}');
        self::assertSame(self::VALIDATE, $validateOnly['data-controller']);

        $none = $this->attributes('{guard: false, validate: false}');
        self::assertSame(['novalidate' => 'novalidate'], $none);
    }
}

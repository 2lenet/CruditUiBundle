<?php

declare(strict_types=1);

use Lle\CruditUiBundle\Format\Formatter;
use Lle\CruditUiBundle\Icon\IconFinder;
use Lle\CruditUiBundle\Icon\IconLibrary;
use Lle\CruditUiBundle\Locale\RequestLocale;
use Lle\CruditUiBundle\Twig\FilterExtension;
use Lle\CruditUiBundle\Twig\FormatExtension;
use Lle\CruditUiBundle\Twig\FormBehaviorExtension;
use Lle\CruditUiBundle\Twig\FormThemeExtension;
use Lle\CruditUiBundle\Twig\IconExtension;
use Lle\CruditUiBundle\Twig\LocaleExtension;
use Lle\CruditUiBundle\Twig\PagerExtension;
use Lle\CruditUiBundle\Twig\TabsExtension;
use Lle\CruditUiBundle\Twig\ThemeExtension;
use Symfony\Component\DependencyInjection\Loader\Configurator\ContainerConfigurator;

use function Symfony\Component\DependencyInjection\Loader\Configurator\param;
use function Symfony\Component\DependencyInjection\Loader\Configurator\service;

return static function (ContainerConfigurator $container): void {
    $services = $container->services()
        ->defaults()
            ->autowire()
            ->autoconfigure()
            ->private();

    // an enum is excluded from autowiring: passed by its id
    $services->set(IconLibrary::class)
        ->factory([IconLibrary::class, 'from'])
        ->args([param('lle_crudit_ui.icons.library')]);

    $services->set(IconExtension::class)
        ->arg('$library', service(IconLibrary::class))
        ->arg('$map', param('lle_crudit_ui.icons.map'));

    // tagged ux_icons.finder by autoconfiguration: read by ux:icons:lock and the cache warmer
    $services->set(IconFinder::class)
        ->arg('$library', service(IconLibrary::class))
        ->arg('$map', param('lle_crudit_ui.icons.map'));

    $services->set(ThemeExtension::class);

    $services->set(PagerExtension::class);

    $services->set(TabsExtension::class)
        ->arg('$debug', param('kernel.debug'));

    $services->set(RequestLocale::class)
        ->arg('$defaultLocale', param('kernel.default_locale'));

    $services->set(Formatter::class);

    $services->set(FormatExtension::class);

    $services->set(FilterExtension::class);

    // helpers of the form theme (order of the lines of a collection; checks in debug only)
    $services->set(FormThemeExtension::class)
        ->arg('$debug', param('kernel.debug'));

    // attributes of a <form> with its behaviours (unsaved changes, validation of the attributes HTML)
    $services->set(FormBehaviorExtension::class);

    $services->set(LocaleExtension::class)
        ->arg('$rtlLanguages', param('lle_crudit_ui.rtl_languages'));
};

import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { PublicLink } from '@/content/types';
import type { Locale } from '@/i18n/locales';
import { LanguageSwitch } from './LanguageSwitch';

function isExternal(href: string): boolean {
  return /^(https?:|mailto:)/i.test(href);
}

/** CMS links use root-relative paths; public pages always stay inside the selected language. */
export function localisedHref(href: string, locale: Locale): string {
  if (isExternal(href)) {
    return href;
  }
  return href === '/' ? `/${locale}` : `/${locale}${href}`;
}

export function SiteLink({
  link,
  locale,
  className,
}: {
  link: PublicLink;
  locale: Locale;
  className?: string;
}) {
  if (isExternal(link.href)) {
    const newWindow = /^https?:/i.test(link.href);
    return (
      <a
        href={link.href}
        className={className}
        target={newWindow ? '_blank' : undefined}
        rel={newWindow ? 'noreferrer' : undefined}
      >
        {link.label}
      </a>
    );
  }
  return (
    <Link to={localisedHref(link.href, locale)} className={className}>
      {link.label}
    </Link>
  );
}

export function SiteHeader({
  locale,
  navigation,
  kicker,
  compact = false,
}: {
  locale: Locale;
  navigation: PublicLink[];
  kicker?: string;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <header
      className={`flex flex-wrap items-center justify-between ${compact ? 'gap-x-2 gap-y-1' : 'gap-x-3 gap-y-2'}`}
    >
      <Link to={`/${locale}`} className="flex items-center gap-2.5">
        <span aria-hidden className="size-2 rounded-full bg-signal" />
        <span
          className={`${compact ? 'text-[0.6875rem]' : 'text-[0.8125rem]'} font-semibold tracking-[0.28em]`}
        >
          {t('appName')}
        </span>
      </Link>
      <div
        className={`flex min-w-0 flex-1 flex-wrap items-center justify-end ${compact ? 'gap-x-2 gap-y-1' : 'gap-x-4 gap-y-2'}`}
      >
        {navigation.length > 0 && (
          <nav
            aria-label={t('site.navigation')}
            className={`flex min-w-0 flex-wrap justify-end ${compact ? 'gap-x-2' : 'gap-x-3'} gap-y-1`}
          >
            {navigation.map((link) => (
              <SiteLink
                key={`${link.label}-${link.href}`}
                link={link}
                locale={locale}
                className={`${compact ? 'text-xs' : 'text-sm'} [overflow-wrap:anywhere] text-mist transition-colors hover:text-foam`}
              />
            ))}
          </nav>
        )}
        {kicker && (
          <span className="hidden label text-signal sm:inline">{kicker}</span>
        )}
        <LanguageSwitch />
      </div>
    </header>
  );
}

export function SiteFooter({
  locale,
  links,
  compact = false,
}: {
  locale: Locale;
  links: PublicLink[];
  compact?: boolean;
}) {
  const { t } = useTranslation();
  if (!links.length) {
    return null;
  }
  return (
    <footer className={compact ? 'pt-8 pb-2 md:pt-3 md:pb-0' : 'pt-8 pb-2'}>
      <nav
        aria-label={t('site.footer')}
        className={`flex flex-wrap justify-between ${compact ? 'gap-4 md:gap-2' : 'gap-4'}`}
      >
        {links.map((link) => (
          <SiteLink
            key={`${link.label}-${link.href}`}
            link={link}
            locale={locale}
            className={`${compact ? 'text-sm md:text-xs' : 'text-sm'} [overflow-wrap:anywhere] text-mist transition-colors hover:text-foam`}
          />
        ))}
      </nav>
    </footer>
  );
}

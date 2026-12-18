import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useParams } from 'react-router';
import { ContentUnavailable } from '@/components/ContentUnavailable';
import { LoadingIndicator } from '@/components/LoadingIndicator';
import {
  RichText,
  richTextPlainText,
  richTextPreview,
} from '@/components/RichText';
import { ChevronLeft, ChevronRight } from '@/components/scene/icons';
import { SiteFooter, SiteHeader, SiteLink } from '@/components/SiteChrome';
import { usePage, useSite } from '@/content/hooks';
import { imageSrcSet } from '@/content/media';
import type {
  PageSection,
  Partner,
  RichText as RichTextValue,
} from '@/content/types';
import { useLocale } from './LocaleLayout';
import { NotFoundRoute } from './NotFoundRoute';

export function sectionIdFromHash(hash: string): string | null {
  const fragment = hash.startsWith('#') ? hash.slice(1) : hash;
  if (!fragment) {
    return null;
  }
  try {
    return decodeURIComponent(fragment);
  } catch {
    return null;
  }
}

export function sectionAnchorId(heading: string): string | undefined {
  const normalized = heading
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized || undefined;
}

function PartnerCard({
  partner,
  onToggle,
}: {
  partner: Partner;
  onToggle: (open: boolean) => void;
}) {
  const image = partner.logo;
  const hasDescription = Boolean(partner.description.trim());
  const name =
    !hasDescription && partner.url ? (
      <a
        href={partner.url}
        target="_blank"
        rel="noreferrer"
        className="page-route-partner-name min-w-0 flex-1 text-xs leading-snug [overflow-wrap:anywhere] text-foam underline decoration-signal/50 underline-offset-[3px] transition-colors hover:text-signal hover:decoration-signal"
      >
        {partner.name}
      </a>
    ) : (
      <span className="page-route-partner-name min-w-0 flex-1 text-xs leading-snug [overflow-wrap:anywhere] text-foam">
        {partner.name}
      </span>
    );
  const heading = (
    <>
      {image ? (
        <span className="shrink-0 overflow-hidden rounded-lg">
          <img
            src={image.url}
            srcSet={imageSrcSet(image)}
            sizes="(min-width: 768px) 20vw, 40vw"
            alt={partner.alternativeText}
            className="max-h-8 max-w-20 object-contain"
          />
        </span>
      ) : null}
      {name}
      <span
        aria-hidden
        aria-disabled={!hasDescription}
        className={`flex size-5 shrink-0 items-center justify-center rounded-full border text-xs ${hasDescription ? 'border-line text-signal' : 'border-line/50 text-dim'}`}
      >
        i
      </span>
    </>
  );

  if (!hasDescription) {
    return (
      <div className="page-route-partner-card rounded-card panel p-3">
        <div className="flex min-h-10 items-center gap-3">{heading}</div>
      </div>
    );
  }

  return (
    <details
      className="page-route-partner-card rounded-card panel p-3"
      onToggle={(event) => onToggle(event.currentTarget.open)}
    >
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        {heading}
      </summary>
      <div className="mt-3 space-y-3 border-t border-line pt-3 text-sm leading-relaxed text-mist">
        {partner.description && (
          <p className="[overflow-wrap:anywhere]">{partner.description}</p>
        )}
        {partner.url && (
          <a
            href={partner.url}
            target="_blank"
            rel="noreferrer"
            className="block [overflow-wrap:anywhere] text-foam underline decoration-signal/50 underline-offset-[3px] transition-colors hover:text-signal hover:decoration-signal"
          >
            {partner.url}
          </a>
        )}
      </div>
    </details>
  );
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

function PartnersCarousel({
  heading,
  partners,
}: {
  heading: string;
  partners: Partner[];
}) {
  const { t } = useTranslation();
  const rail = useRef<HTMLUListElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [openPartners, setOpenPartners] = useState<Set<Partner>>(
    () => new Set(),
  );
  const [orderedPartners, setOrderedPartners] = useState(partners);
  const [step, setStep] = useState(0);
  const [moving, setMoving] = useState(false);
  const reducedMotion = useReducedMotion();
  const paused = hovered || focused || openPartners.size > 0 || reducedMotion;
  const partnerWidthClass = (() => {
    if (partners.length === 1) {
      return 'w-full';
    }
    if (partners.length === 2) {
      return 'w-[calc((100%-0.75rem)/2)]';
    }
    if (partners.length === 3) {
      return 'w-[calc((100%-0.75rem)/2)] md:w-[calc((100%-1.5rem)/3)]';
    }
    return 'w-[calc((100%-0.75rem)/2)] md:w-[calc((100%-2.25rem)/4)]';
  })();

  useEffect(() => {
    const element = rail.current;
    const first = element?.firstElementChild as HTMLElement | null;
    if (!element || !first) {
      return;
    }
    const measure = () => {
      const styles = getComputedStyle(element);
      const gap = Number.parseFloat(styles.columnGap || styles.gap) || 0;
      setStep(first.offsetWidth + gap);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [orderedPartners.length]);

  const moveNext = useCallback(() => {
    if (
      moving ||
      step <= 0 ||
      orderedPartners.length < 2 ||
      openPartners.size > 0
    ) {
      return;
    }
    setMoving(true);
  }, [moving, openPartners.size, orderedPartners.length, step]);

  const movePrevious = () => {
    if (moving || orderedPartners.length < 2 || openPartners.size > 0) {
      return;
    }
    setOrderedPartners((current) => {
      const last = current.at(-1);
      return last ? [last, ...current.slice(0, -1)] : current;
    });
  };

  useEffect(() => {
    if (paused || orderedPartners.length < 2) {
      return;
    }
    const interval = window.setInterval(moveNext, 5000);
    return () => window.clearInterval(interval);
  }, [moveNext, orderedPartners.length, paused]);

  const setPartnerOpen = (partner: Partner, open: boolean) => {
    if (open) {
      setMoving(false);
    }
    setOpenPartners((current) => {
      const next = new Set(current);
      if (open) {
        next.add(partner);
      } else {
        next.delete(partner);
      }
      return next;
    });
  };

  return (
    <div
      className="max-w-full min-w-0"
      data-partner-count={Math.min(partners.length, 4)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setFocused(false);
        }
      }}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 className="page-route-partners-title min-w-0 display text-base leading-tight font-light [overflow-wrap:anywhere] text-foam md:text-lg">
          {heading}
        </h2>
        <div className="flex shrink-0 gap-1.5">
          <button
            type="button"
            aria-label={t('page.previousPartners')}
            disabled={
              orderedPartners.length < 2 || moving || openPartners.size > 0
            }
            onClick={movePrevious}
            className="flex size-8 items-center justify-center rounded-full panel text-foam transition-colors enabled:hover:border-signal/60 enabled:hover:text-signal disabled:text-dim/70"
          >
            <ChevronLeft />
          </button>
          <button
            type="button"
            aria-label={t('page.nextPartners')}
            disabled={
              orderedPartners.length < 2 || moving || openPartners.size > 0
            }
            onClick={moveNext}
            className="flex size-8 items-center justify-center rounded-full panel text-foam transition-colors enabled:hover:border-signal/60 enabled:hover:text-signal disabled:text-dim/70"
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="mt-3 max-w-full min-w-0 overflow-hidden">
        <ul
          ref={rail}
          aria-label={heading}
          onTransitionEnd={(event) => {
            if (event.target !== event.currentTarget || !moving) {
              return;
            }
            setOrderedPartners((current) => {
              const first = current[0];
              if (!first) {
                return current;
              }
              return [...current.slice(1), first];
            });
            setMoving(false);
          }}
          style={{ transform: `translateX(${moving ? -step : 0}px)` }}
          className={`flex min-w-0 items-start gap-3 ${moving ? 'transition-transform duration-500 ease-out' : ''}`}
        >
          {orderedPartners.map((partner) => (
            <li
              key={partner.name}
              className={`${partnerWidthClass} page-route-partner-item min-w-0 shrink-0`}
            >
              <PartnerCard
                partner={partner}
                onToggle={(open) => setPartnerOpen(partner, open)}
              />
            </li>
          ))}
          {orderedPartners.length > 1 && orderedPartners[0] && (
            <li
              aria-hidden
              inert
              className={`${partnerWidthClass} page-route-partner-item min-w-0 shrink-0`}
            >
              <PartnerCard partner={orderedPartners[0]} onToggle={() => {}} />
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}

function CardBody({ value }: { value: RichTextValue }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const preview = richTextPreview(value, 200);
  const plainText = richTextPlainText(value);
  const requiresDisclosure =
    preview.truncated ||
    Array.from(plainText).length > 120 ||
    plainText.includes('\n');
  const richTextClass =
    'text-[0.8125rem] leading-[1.125rem] [overflow-wrap:anywhere] [&_a]:[overflow-wrap:anywhere]';

  if (!requiresDisclosure) {
    return (
      <RichText
        value={value}
        className={`page-route-rich-text ${richTextClass}`}
      />
    );
  }

  return (
    <>
      <div
        id={contentId}
        className={
          expanded
            ? 'page-route-disclosure is-expanded'
            : 'page-route-disclosure'
        }
      >
        <RichText
          value={value}
          className={`page-route-disclosure-full page-route-rich-text ${richTextClass}`}
        />
        <p className="page-route-preview line-clamp-2 text-[0.8125rem] leading-[1.125rem] [overflow-wrap:anywhere] whitespace-pre-line text-foam/85 md:line-clamp-3">
          {preview.text}
        </p>
      </div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={contentId}
        onClick={() => setExpanded((current) => !current)}
        className="page-route-disclosure-toggle mt-2 w-fit text-xs text-signal underline decoration-signal/50 underline-offset-[3px] transition-colors hover:text-foam hover:decoration-signal"
      >
        {expanded ? t('page.readLess') : t('page.readMore')}
      </button>
    </>
  );
}

function ContentCard({
  section,
}: {
  section: Extract<PageSection, { type: 'content-card' }>;
}) {
  const locale = useLocale();
  const widthClass = section.fullWidth ? ' page-route-card--full-width' : '';

  return (
    <section
      className={`page-route-card${widthClass} flex w-full max-w-full min-w-0 flex-col rounded-card panel p-3 md:p-4`}
    >
      <h2 className="page-route-card-title display text-base leading-tight font-light [overflow-wrap:anywhere] text-foam md:text-lg">
        {section.heading}
      </h2>
      <div className="page-route-card-body mt-2 min-w-0">
        <CardBody value={section.body} />
      </div>
      <div className="mt-auto min-h-6 pt-2 text-xs leading-4">
        {section.link && (
          <SiteLink
            link={section.link}
            locale={locale}
            className="text-xs text-foam underline decoration-signal/50 underline-offset-[3px] transition-colors hover:text-signal hover:decoration-signal"
          />
        )}
      </div>
    </section>
  );
}

function PageSectionView({ section }: { section: PageSection }) {
  if (section.type === 'content-card') {
    return <ContentCard section={section} />;
  }
  return (
    <section
      id={sectionAnchorId(section.heading)}
      className="page-route-partners-section mb-2 w-full max-w-full min-w-0 scroll-mt-4 md:col-span-2"
    >
      <PartnersCarousel
        key={JSON.stringify(section.partners)}
        heading={section.heading}
        partners={section.partners}
      />
    </section>
  );
}

function PageContent({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const locale = useLocale();
  const { hash, key: locationKey } = useLocation();
  const page = usePage(slug, locale);
  const site = useSite(locale);
  const settings = site.status === 'ready' ? site.data : null;
  const pageData = page.status === 'ready' ? page.data : null;

  useEffect(() => {
    const sectionId = sectionIdFromHash(hash);
    if (!sectionId || !pageData) {
      return;
    }
    document.getElementById(sectionId)?.scrollIntoView({ block: 'start' });
  }, [hash, locationKey, pageData]);

  if (page.status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-abyss">
        <LoadingIndicator label={t('status.loading')} />
      </div>
    );
  }
  if (page.status === 'error') {
    return (
      <div className="min-h-dvh bg-abyss p-5 md:p-6">
        <ContentUnavailable onRetry={page.retry} />
      </div>
    );
  }
  if (!page.data) {
    return <NotFoundRoute />;
  }

  return (
    <div className="page-route-viewport min-h-dvh max-w-full min-w-0 bg-abyss p-3 md:p-4">
      <div className="page-route-shell mx-auto flex min-h-[calc(100dvh-1.5rem)] w-full max-w-6xl min-w-0 flex-col md:min-h-[calc(100dvh-2rem)]">
        <SiteHeader
          compact
          locale={locale}
          navigation={settings?.navigation ?? []}
        />
        <main className="min-w-0 flex-1 py-2 md:py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              to={`/${locale}`}
              aria-label={t('status.backHome')}
              className="flex size-9 shrink-0 items-center justify-center rounded-full panel text-foam transition-colors hover:border-signal/60 hover:text-signal"
            >
              <ChevronLeft />
            </Link>
            <h1 className="max-w-3xl min-w-0 display text-lg leading-tight font-light [overflow-wrap:anywhere] text-foam md:text-2xl">
              {page.data.title}
            </h1>
          </div>
          <div className="page-route-content-grid mt-3 grid min-w-0 items-start gap-3 md:grid-cols-2">
            {page.data.content.map((section, index) => (
              <PageSectionView
                key={`${section.type}-${index}`}
                section={section}
              />
            ))}
          </div>
        </main>
        <SiteFooter
          compact
          locale={locale}
          links={settings?.footerLinks ?? []}
        />
      </div>
    </div>
  );
}

export function PageRoute() {
  const { slug = '' } = useParams();
  return <PageContent key={slug} slug={slug} />;
}

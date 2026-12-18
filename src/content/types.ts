import type { Locale } from '@/i18n/locales';
import type {
  BlockNodeDto,
  HotspotDto,
  InlineNodeDto,
  LinkNodeDto,
  MediaDto,
  PageDto,
  PageSectionDto,
  PartnerDto,
  PublicLinkDto,
  RichTextDto,
  SceneDetailDto,
  SceneSummaryDto,
  SiteSettingsDto,
  TextNodeDto,
  ViewpointDto,
} from '@/api-contracts';

// The CMS's public API contracts are the source of truth for content shapes; these are the names
// the app uses for them. A null `model` means the built-in fallback scene is used.
export type MediaAsset = MediaDto;
export type RichText = RichTextDto;
export type TextNode = TextNodeDto;
export type LinkNode = LinkNodeDto;
export type InlineNode = InlineNodeDto;
export type BlockNode = BlockNodeDto;
export type Viewpoint = ViewpointDto;
export type SceneSummary = SceneSummaryDto;
export type Hotspot = HotspotDto;
export type Scene = SceneDetailDto;
export type PublicLink = PublicLinkDto;
export type SiteSettings = SiteSettingsDto;
export type Partner = PartnerDto;
export type PageSection = PageSectionDto;
export type Page = PageDto;
/** One picture or video on a hotspot card. */
export interface CardMedia {
  kind: 'image' | 'video';
  url: string;
  alt: string;
  caption?: string;
  /** Images: smaller copies for the browser to pick from, and the original's size in pixels. */
  srcSet?: string | undefined;
  width?: number | undefined;
  height?: number | undefined;
}

export interface ContentSource {
  listScenes(locale: Locale, signal?: AbortSignal): Promise<SceneSummary[]>;
  /** Resolves to null when the scene doesn't exist, rejects when the CMS can't be reached. */
  getScene(
    slug: string,
    locale: Locale,
    signal?: AbortSignal,
  ): Promise<Scene | null>;
  /** The optional shared site configuration, or null before an editor has configured it. */
  getSite(locale: Locale, signal?: AbortSignal): Promise<SiteSettings | null>;
  /** A public CMS page, or null when it does not exist in either locale. */
  getPage(
    slug: string,
    locale: Locale,
    signal?: AbortSignal,
  ): Promise<Page | null>;
}

export class ContentUnavailableError extends Error {
  override name = 'ContentUnavailableError';
}

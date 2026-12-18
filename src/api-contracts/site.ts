import { z } from "zod";
import { MediaSchema } from "./media";
import { LocaleSchema } from "./scenes";

export const PublicHrefSchema = z.union([
  z.url({ protocol: /^(?:https?|mailto)$/ }),
  z.string().regex(/^\/(?!\/)/),
]);

export const PublicLinkSchema = z.object({
  label: z.string().max(100),
  href: PublicHrefSchema,
});

export const SiteQuerySchema = z.object({
  locale: LocaleSchema.default("de"),
});

export const SiteSettingsSchema = z.object({
  landingTitle: z.string().max(100),
  landingDescription: z.string().max(500),
  landingBackground: MediaSchema.nullable(),
  navigation: z.array(PublicLinkSchema),
  footerLinks: z.array(PublicLinkSchema),
});

export const SiteResponseSchema = z.object({
  data: SiteSettingsSchema,
});

export type PublicLinkDto = z.infer<typeof PublicLinkSchema>;
export type SiteSettingsDto = z.infer<typeof SiteSettingsSchema>;
export type SiteResponseDto = z.infer<typeof SiteResponseSchema>;

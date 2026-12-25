import { z } from "zod";
import { MediaSchema } from "./media";
import { RichTextSchema } from "./rich-text";
import { PublicLinkSchema } from "./site";

// These are CMS write limits. Response schemas intentionally remain permissive
// so content written before the editorial limits was introduced stays readable.
export const PAGE_SECTION_HEADING_MAX_LENGTH = 40;
export const PARTNER_NAME_MAX_LENGTH = 40;
export const PARTNER_DESCRIPTION_MAX_LENGTH = 350;
export const CONTENT_CARD_BODY_MAX_LENGTH = 1000;

const PageSlugSchema = z
  .string()
  .max(60)
  .regex(/^(?!scenes$)[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const PageParamsSchema = z.object({
  slug: PageSlugSchema,
});

export const PartnerUrlSchema = z.url({ protocol: /^https?$/ });

export const PartnerSchema = z.object({
  name: z.string().max(100),
  logo: MediaSchema.nullable(),
  alternativeText: z.string(),
  description: z.string(),
  url: PartnerUrlSchema.nullable(),
});

export const ContentCardSchema = z.object({
  type: z.literal("content-card"),
  heading: z.string().max(100),
  body: RichTextSchema,
  fullWidth: z.boolean().optional(),
  link: PublicLinkSchema.nullable(),
});

export const PartnersSectionSchema = z.object({
  type: z.literal("partners"),
  heading: z.string().max(100),
  partners: z.array(PartnerSchema),
});

export const PageSectionSchema = z.discriminatedUnion("type", [
  ContentCardSchema,
  PartnersSectionSchema,
]);

export const PageSchema = z.object({
  id: z.string().min(1),
  title: z.string().max(100),
  slug: PageSlugSchema,
  content: z.array(PageSectionSchema),
});

export const PageResponseSchema = z.object({
  data: PageSchema,
});

export type PartnerDto = z.infer<typeof PartnerSchema>;
export type ContentCardDto = z.infer<typeof ContentCardSchema>;
export type PartnersSectionDto = z.infer<typeof PartnersSectionSchema>;
export type PageSectionDto = z.infer<typeof PageSectionSchema>;
export type PageDto = z.infer<typeof PageSchema>;
export type PageResponseDto = z.infer<typeof PageResponseSchema>;

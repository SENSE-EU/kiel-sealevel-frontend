import { z } from "zod";

const RootRelativeUrlSchema = z.string().regex(/^\/(?!\/)/);

export const PublicUrlSchema = z.union([
  z.url({ protocol: /^https?$/ }),
  RootRelativeUrlSchema,
]);

/** A smaller copy of an image that Strapi made on upload, for `srcset`. */
export const MediaVariantSchema = z.object({
  url: PublicUrlSchema,
  width: z.number().int().positive(),
});

export const MediaSchema = z.object({
  url: PublicUrlSchema,
  alt: z.string(),
  caption: z.string().optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
  /** Images only: the original's size in pixels. */
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** Images only: smaller copies, narrowest first. Absent or empty means only the original exists. */
  variants: z.array(MediaVariantSchema).optional(),
});

export type MediaVariantDto = z.infer<typeof MediaVariantSchema>;

export type MediaDto = z.infer<typeof MediaSchema>;

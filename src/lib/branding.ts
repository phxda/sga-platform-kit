/** Public URL of the uploaded logo (the 'branding' bucket is public), or null for the placeholder. */
export function logoUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/branding/${path}`;
}

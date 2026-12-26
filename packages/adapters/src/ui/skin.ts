/** Serialize a content-resolved asset URL for use in a CSS custom property. */
export function cssAssetUrl(url: string): string {
  return `url(${JSON.stringify(url)})`;
}

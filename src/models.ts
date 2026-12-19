/** Normalizes a Build.MODEL value for lookups. Browser-safe (no Node imports). */
export function normalizeModel(model: string): string {
  return model.trim().toUpperCase();
}

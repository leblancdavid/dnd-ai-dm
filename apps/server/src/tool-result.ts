export function ok(summary: string, extra: Record<string, unknown> = {}) {
  return { ok: true as const, summary, ...extra };
}

export function fail(error: string) {
  return { ok: false as const, error };
}

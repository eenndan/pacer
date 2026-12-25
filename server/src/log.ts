// What of an error may be written down. Never what was asked with: that is somebody's, and a SyntaxError quotes the text it stumbled over.
export function told(e: unknown): { error: string; stack?: string } {
  if (!(e instanceof Error)) return { error: typeof e }
  const at = e.stack?.split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 12).join('\n')
  return { error: e instanceof SyntaxError ? e.name : `${e.name}: ${e.message}`.slice(0, 500), ...(at ? { stack: at } : {}) }
}

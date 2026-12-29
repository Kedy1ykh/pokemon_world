/**
 * The production/release resolution of the acceptance runtime seam. It has no
 * bridge, deterministic seed plumbing, or fault-injecting save port.
 */
export function createAcceptanceRuntime(
  _contentVersion: string,
): null {
  return null;
}

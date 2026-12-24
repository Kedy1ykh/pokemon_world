/**
 * Stand-in for Phaser's optional `phaser3spectorjs` DEBUG dependency.
 *
 * Phaser's WebGL renderer has a top-level `if (typeof WEBGL_DEBUG)` block that
 * requires the package. Vite resolves that require even though a production
 * build never defines `WEBGL_DEBUG` and the package is not installed. When the
 * flag is on, Phaser only constructs a `Spector` and registers one capture
 * handler; production leaves both unused and this registration is a no-op.
 */
export class Spector {
  readonly onCapture = {
    add: (_handler: () => void): void => undefined,
  };
}

/**
 * Phaser's module init runs a canvas feature probe (`checkInverseAlpha`) even
 * for the HEADLESS renderer. jsdom ships no 2D canvas implementation, so the
 * headless scene test needs a tiny no-op 2D context shim. It is installed
 * before Phaser is imported and never affects the browser build.
 */
export function installCanvas2dShim(): () => void {
  const prototype = HTMLCanvasElement.prototype as unknown as {
    getContext: (type: string) => unknown;
  };
  const original = prototype.getContext;
  const originalImage = globalThis.Image;
  const noop = (): void => undefined;
  const contexts = new WeakMap<HTMLCanvasElement, Record<string, unknown>>();

  prototype.getContext = function getContext(
    this: HTMLCanvasElement,
    type: string,
  ): unknown {
    if (type !== '2d') return null;
    const existing = contexts.get(this);
    if (existing !== undefined) return existing;
    const context: Record<string, unknown> = {
      canvas: this,
      fillStyle: '#000000',
      strokeStyle: '#000000',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      miterLimit: 10,
      font: '10px sans-serif',
      textAlign: 'start',
      textBaseline: 'alphabetic',
      direction: 'ltr',
      imageSmoothingEnabled: true,
      shadowBlur: 0,
      shadowColor: 'rgba(0, 0, 0, 0)',
      shadowOffsetX: 0,
      shadowOffsetY: 0,
      filter: 'none',
      save: noop,
      restore: noop,
      scale: noop,
      rotate: noop,
      translate: noop,
      transform: noop,
      setTransform: noop,
      resetTransform: noop,
      clearRect: noop,
      fillRect: noop,
      strokeRect: noop,
      beginPath: noop,
      closePath: noop,
      moveTo: noop,
      lineTo: noop,
      bezierCurveTo: noop,
      quadraticCurveTo: noop,
      arc: noop,
      arcTo: noop,
      ellipse: noop,
      rect: noop,
      fill: noop,
      stroke: noop,
      clip: noop,
      drawImage: noop,
      putImageData: noop,
      fillText: noop,
      strokeText: noop,
      setLineDash: noop,
      getLineDash: () => [],
      getImageData: (_sx: number, _sy: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(Math.max(0, width * height * 4)),
        width,
        height,
        colorSpace: 'srgb',
      }),
      createImageData: (width: number, height: number) => ({
        data: new Uint8ClampedArray(Math.max(0, width * height * 4)),
        width,
        height,
        colorSpace: 'srgb',
      }),
      createLinearGradient: () => ({ addColorStop: noop }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createPattern: () => ({}),
      measureText: (text: string) => ({
        width: text.length * 8,
        actualBoundingBoxAscent: 8,
        actualBoundingBoxDescent: 2,
      }),
      isPointInPath: () => false,
    };
    contexts.set(this, context);
    return context;
  };

  // Phaser's default textures are Base64 images loaded through Image.onload.
  // jsdom never fetches them, so a tiny synchronous image lets the real
  // TextureManager finish its normal boot path with real texture entries.
  class FakeImage {
    width = 32;
    height = 32;
    naturalWidth = 32;
    naturalHeight = 32;
    complete = true;
    crossOrigin: string | null = null;
    decoding = 'auto';
    onload: ((event?: Event) => void) | null = null;
    onerror: ((event?: Event) => void) | null = null;
    #src = '';

    get src(): string {
      return this.#src;
    }

    set src(value: string) {
      this.#src = value;
      queueMicrotask(() => {
        this.onload?.(new Event('load'));
      });
    }
  }
  globalThis.Image = FakeImage as unknown as typeof Image;

  return () => {
    prototype.getContext = original;
    globalThis.Image = originalImage;
  };
}

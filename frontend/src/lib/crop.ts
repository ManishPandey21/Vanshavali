/**
 * Which square of a photo shows in the round profile picture. `x` and `y` (-1 … 1) say how far the
 * square is moved from the middle towards an edge; at 0, 0 and zoom 1 it is exactly what the plain
 * photo already shows in a circle.
 */
export interface Crop {
  zoom: number;
  x: number;
  y: number;
}
export const CENTRED: Crop = { zoom: 1, x: 0, y: 0 };
export const MAX_ZOOM = 4;

const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The square of the source image to draw, always inside the image. */
export function cropSquare(width: number, height: number, c: Crop): { sx: number; sy: number; size: number } {
  const size = Math.min(width, height) / within(c.zoom, 1, MAX_ZOOM);
  const roomX = (width - size) / 2;
  const roomY = (height - size) / 2;
  return { sx: roomX * (1 + within(c.x, -1, 1)), sy: roomY * (1 + within(c.y, -1, 1)), size };
}

/** Dragging the picture by `dx`, `dy` screen pixels in a frame `frame` pixels wide. */
export function dragCrop(width: number, height: number, c: Crop, dx: number, dy: number, frame: number): Crop {
  const { size } = cropSquare(width, height, c);
  const move = (v: number, d: number, side: number) => {
    const room = (side - size) / 2;
    return room > 0 ? within(v - (d * size) / frame / room, -1, 1) : 0;
  };
  return { ...c, x: move(c.x, dx, width), y: move(c.y, dy, height) };
}

export const isCentred = (c: Crop) => c.zoom === 1 && c.x === 0 && c.y === 0;

/** A place on the earth, in degrees: what a `field.position()` holds. */
export interface Position {
  latitude: number;
  longitude: number;
}

/** What `where: { at: … }` takes: a place, and how far from it in kilometres. */
export interface Around {
  near: Position;
  within: number;
}

const turned = (degrees: number): number => (degrees * Math.PI) / 180;

/** How many kilometres lie between two places, as the crow flies. */
export function distance(one: Position, other: Position): number {
  const half = (of: keyof Position) => Math.sin(turned(other[of] - one[of]) / 2) ** 2;
  const level = Math.cos(turned(one.latitude)) * Math.cos(turned(other.latitude));
  return 12_742 * Math.asin(Math.sqrt(Math.min(1, half("latitude") + level * half("longitude"))));
}

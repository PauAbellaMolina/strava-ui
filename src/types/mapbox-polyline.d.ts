declare module '@mapbox/polyline' {
  export function decode(s: string): [number, number][];
  export function encode(c: [number, number][]): string;
  const _default: { decode: typeof decode; encode: typeof encode };
  export default _default;
}

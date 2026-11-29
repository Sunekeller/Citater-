declare module "heic-decode" {
  type Decoded = { width: number; height: number; data: Uint8ClampedArray };
  const decode: (opts: { buffer: Uint8Array }) => Promise<Decoded>;
  export default decode;
}

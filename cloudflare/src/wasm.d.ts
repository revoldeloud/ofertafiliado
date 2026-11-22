declare module '*.wasm' {
  const wasm: WebAssembly.Module | ArrayBuffer | Uint8Array;
  export default wasm;
}

// Типы для tools/release-audit/png.mjs (используются в tests/release-audit.test.ts).
export function decodePng(buffer: Buffer): { width: number; height: number; at(x: number, y: number): [number, number, number] };

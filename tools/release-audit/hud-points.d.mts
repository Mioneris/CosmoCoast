// Типы для tools/release-audit/hud-points.mjs (используются в tests/release-audit.test.ts).
export interface AuditBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface AuditPoint {
  readonly x: number;
  readonly y: number;
}
export const ZONE: { readonly width: number; readonly height: number };
export const HUD_BOXES: Readonly<Record<'pause' | 'dust' | 'sound' | 'sectorChip' | 'atlas' | 'themes', AuditBox>>;
export const TAP: Readonly<Record<'firstBody' | 'pause' | 'sound' | 'close' | 'atlas' | 'discovery' | 'resume', AuditPoint>>;
export const LANDSCAPE: { readonly height: number; readonly minWidth: number; readonly maxWidth: number; readonly landscapeFromAspect: number };
export function orientationOf(width: number, height: number): 'portrait' | 'landscape';
export function hudFitOf(width: number, height: number): number;
export function zoneInWindow(width: number, height: number): { scale: number; left: number; top: number; zoneWidth?: number };
export function zoneWidthOf(width: number, height: number): number;
export function hudBoxesFor(width: number, height: number): Readonly<Record<'pause' | 'dust' | 'sound' | 'sectorChip' | 'atlas' | 'themes', AuditBox>>;
export function tapPointsFor(width: number, height: number): Readonly<Record<'firstBody' | 'pause' | 'sound' | 'atlas' | 'discovery' | 'resume', AuditPoint>>;
export function closePointInWindow(width: number, height: number): AuditPoint;
export function toWindow(point: AuditPoint, width: number, height: number): AuditPoint;
export function boxInWindow(box: AuditBox, width: number, height: number): AuditBox;
export function insideWindow(box: AuditBox, width: number, height: number, slack?: number): boolean;
export const WINDOWS: readonly { readonly width: number; readonly height: number; readonly dpr: number }[];

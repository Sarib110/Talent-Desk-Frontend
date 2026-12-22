import { AvatarComponent } from './avatar.component';
import { DialComponent } from './dial.component';
import { DocThumbComponent } from './doc-thumb.component';
import { GaugeComponent } from './gauge.component';
import { IconComponent } from './icon.component';
import { RingsComponent } from './rings.component';
import { ScoreRingComponent } from './score-ring.component';

/** The small pieces every page is built from; their shared styles are in src/ui.css. */
export const UI = [AvatarComponent, DialComponent, DocThumbComponent, GaugeComponent, IconComponent, RingsComponent, ScoreRingComponent] as const;
export type { DocKind } from './doc-thumb.component';
export { docKind } from './doc-thumb.component';
export type { Ring } from './rings.component';
export type { IconName } from './icon.component';
export { TONE_ICON } from './icon.component';
export type { GaugePart } from './gauge.component';

/** `count` squares of one colour each part, at most `max` in all: beyond that a square stands for several. */
export function cellsOf(parts: readonly { count: number; c: string }[], max: number): string[] {
  const shown = parts.filter((p) => p.count > 0);
  const total = shown.reduce((sum, p) => sum + p.count, 0);
  const per = Math.max(1, Math.ceil(total / Math.max(1, max - shown.length)));
  return shown.flatMap((p) => Array.from({ length: Math.ceil(p.count / per) }, () => p.c));
}

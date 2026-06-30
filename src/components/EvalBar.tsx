import { useEffect, useRef, useState } from 'react';

interface EvalBarProps {
  scoreCp: number | null;
  scoreMate: number | null;
  showText?: boolean;
  title?: string;
  orientation?: 'vertical' | 'horizontal';
  position?: 'left' | 'right' | 'top' | 'bottom';
  status?: 'idle' | 'loading' | 'ready' | 'thinking' | 'error';
  bestLine?: { depth: number } | null;
}

/** Maps an eval category to a fraction for the bar. Clamped at ±500 cp so
 *  +5 and +9 both look «winning» without a visual jump. */
function labelToFraction(cp: number): number {
  const clamped = Math.max(-500, Math.min(500, cp));
  return 0.5 + 0.5 * Math.tanh(clamped / 400);
}

function isValidScore(cp: number | null, mate: number | null): boolean {
  if (mate !== null && Number.isFinite(mate)) return true;
  return cp !== null && Number.isFinite(cp);
}

function evalLabel(cp: number | null, mate: number | null): string {
  if (mate !== null && Number.isFinite(mate)) {
    if (mate === 0) return 'Equal';
    return mate > 0 ? `M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (cp === null || !Number.isFinite(cp)) return '…';
  if (cp >= 400)  return 'White winning';
  if (cp >= 150)  return 'White better';
  if (cp >= 50)   return 'White slightly better';
  if (cp > -50)   return 'Equal';
  if (cp <= -400) return 'Black winning';
  if (cp <= -150) return 'Black better';
  return 'Black slightly better';
}

export function EvalBar({
  scoreCp,
  scoreMate,
  showText = true,
  title,
  orientation = 'vertical',
  position = 'left',
  status = 'thinking',
  bestLine = null,
}: EvalBarProps) {
  const hasScore = isValidScore(scoreCp, scoreMate);
  const [animatedCp, setAnimatedCp] = useState<number | null>(scoreCp);
  const targetRef = useRef<number | null>(scoreCp);
  const rafRef = useRef<number | null>(null);
  const lastUpdateRef = useRef<number>(performance.now());

  useEffect(() => {
    targetRef.current = scoreCp;
    if (scoreCp === null) { setAnimatedCp(null); return; }
    if (animatedCp === null) { setAnimatedCp(scoreCp); return; }
    // Animate smoothly even when the sign changes (white→black).
    // The previous snap logic looked like a "flip" to the user when
    // the eval crossed zero during navigation; the smoother
    // exponential approach is calmer and reads as a single motion.
    if (rafRef.current !== null) return;
    const tick = (now: number) => {
      const dt = (now - lastUpdateRef.current) / 1000;
      lastUpdateRef.current = now;
      const current = targetRef.current;
      if (current === null) { rafRef.current = null; return; }
      setAnimatedCp((prev) => {
        if (prev === null) return current;
        // Slightly slower time-constant (140ms) so the swing across
        // zero reads as a single arc instead of a snap.
        const tau = 0.14;
        const alpha = 1 - Math.exp(-dt / tau);
        return prev + (current - prev) * alpha;
      });
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [scoreCp]);

  let fraction = 0.5;
  let label = '';
  let mateInProgress = false;

  if (!hasScore) {
    if (bestLine && bestLine.depth > 0) label = `d${bestLine.depth}`;
    else if (status === 'loading') label = '…';
    else if (status === 'error') label = '!';
    else label = '…';
  } else if (scoreMate !== null && Number.isFinite(scoreMate)) {
    if (scoreMate === 0) { fraction = 0.5; label = 'Equal'; }
    else if (scoreMate > 0) { fraction = labelToFraction(1000); label = `M${scoreMate}`; }
    else { fraction = labelToFraction(-1000); label = `-M${Math.abs(scoreMate)}`; }
  } else if (animatedCp !== null && Number.isFinite(animatedCp)) {
    fraction = labelToFraction(animatedCp);
    if (Math.abs(animatedCp) < 5 && bestLine && bestLine.depth <= 2) {
      label = `d${bestLine.depth}`;
    } else {
      label = evalLabel(animatedCp, null);
    }
  } else if (scoreCp !== null) {
    fraction = labelToFraction(scoreCp);
    if (Math.abs(scoreCp) < 5 && bestLine && bestLine.depth <= 2) {
      label = `d${bestLine.depth}`;
    } else {
      label = evalLabel(scoreCp, null);
    }
  }

  if (scoreMate !== null && Number.isFinite(scoreMate) && scoreMate !== 0) mateInProgress = true;

  const isHorizontal = orientation === 'horizontal';
  // Place the label dead-center on the bar. Use `mix-blend-mode: difference`
  // on white text so it inverts to black when it overlaps the white section
  // and stays white on the black section.
  const labelEl = showText ? (
    <span className="eval-label eval-label-centered">{label}</span>
  ) : null;

  return (
    <div
      className={`eval-bar ${isHorizontal ? 'eval-bar-horizontal' : 'eval-bar-vertical'} eval-pos-${position} ${hasScore ? '' : 'eval-bar-loading'}`}
      title={title}
      data-empty={!hasScore ? 'true' : 'false'}
      data-status={status}
    >
      {isHorizontal ? (
        <>
          <div className="eval-bar-white-h" style={{ width: `${fraction * 100}%` }} />
          <div className="eval-bar-black-h" style={{ width: `${(1 - fraction) * 100}%` }} />
          {labelEl}
        </>
      ) : (
        <>
          <div className="eval-bar-black" style={{ height: `${(1 - fraction) * 100}%` }} />
          <div className="eval-bar-white" style={{ height: `${fraction * 100}%` }} />
          {labelEl}
        </>
      )}
      {!hasScore && (
        <div className="eval-bar-think" aria-hidden="true">
          <span className="dot" /><span className="dot" /><span className="dot" />
        </div>
      )}
      {mateInProgress && <div className="eval-bar-mate-badge">M</div>}
    </div>
  );
}

import { useState } from 'react';
import type { MoveTag } from '../chess/classifier';
import { TAG_LABEL } from '../chess/moveIcons';
import type { ClassifiedPly } from '../chess/classifier';
import { captureGameVideo } from '../chess/captureVideo';

interface CaptureGameDialogProps {
  open: boolean;
  onClose: () => void;
  fullHistory: string[];
  classifications: ClassifiedPly[];
  defaultCategories: MoveTag[];
}

const CATEGORIES: MoveTag[] = ['book', 'brilliant', 'great', 'good', 'inaccuracy', 'mistake', 'blunder'];

export function CaptureGameDialog({ open, onClose, fullHistory, classifications, defaultCategories }: CaptureGameDialogProps) {
  const [enabledCategories, setEnabledCategories] = useState<MoveTag[]>(defaultCategories);
  const [startPly, setStartPly] = useState(0);
  const [endPly, setEndPly] = useState(fullHistory.length);
  const [reviewSide, setReviewSide] = useState<'w' | 'b'>('w');
  const [capturing, setCapturing] = useState(false);
  const [progress, setProgress] = useState('');

  if (!open) return null;

  const toggleCategory = (tag: MoveTag) => {
    setEnabledCategories((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleCapture = async () => {
    setCapturing(true);
    setProgress('Preparing capture...');

    // Build tag-by-ply map (1-indexed)
    const tagByPly = new Map<number, MoveTag>();
    for (const c of classifications) {
      if (enabledCategories.includes(c.classification.tag)) {
        tagByPly.set(c.ply, c.classification.tag);
      }
    }

    setProgress('Recording video...');

    try {
      const blob = await captureGameVideo({
        moves: fullHistory,
        tagByPly,
        startPly,
        endPly: Math.min(endPly, fullHistory.length),
        reviewSide,
      });

      if (blob) {
        const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `chess-game-capture.${ext}`;
        a.click();
        URL.revokeObjectURL(url);
        setProgress('Video saved!');
      } else {
        setProgress('Video recording not supported in this browser.');
      }
    } catch (err) {
      setProgress(`Error: ${err}`);
    }

    setTimeout(() => {
      setCapturing(false);
      setProgress('');
      onClose();
    }, 1500);
  };

  const moveCount = Math.min(endPly, fullHistory.length) - startPly;

  return (
    <div className="promotion-backdrop" onClick={capturing ? undefined : onClose}>
      <div className="promotion-dialog capture-dialog" onClick={(e) => e.stopPropagation()}>
        <h2>Capture Game Video</h2>

        {capturing ? (
          <div className="capture-progress">
            <div className="capture-spinner" />
            <p>{progress}</p>
          </div>
        ) : (
          <>
            <div className="capture-section">
              <div className="capture-section-label">Move Classifications to Include</div>
              <div className="capture-categories">
                {CATEGORIES.map((tag) => (
                  <label key={tag} className="capture-category-row">
                    <input
                      type="checkbox"
                      checked={enabledCategories.includes(tag)}
                      onChange={() => toggleCategory(tag)}
                    />
                    <span className={`move-icon icon-${tag}`} />
                    {TAG_LABEL[tag]}
                  </label>
                ))}
              </div>
            </div>

            <div className="capture-section">
              <div className="capture-section-label">Range</div>
              <div className="capture-range">
                <label>
                  From move
                  <input
                    type="number"
                    min={0}
                    max={fullHistory.length}
                    value={startPly}
                    onChange={(e) => setStartPly(Math.max(0, Math.min(fullHistory.length, Number(e.target.value))))}
                  />
                </label>
                <label>
                  To move
                  <input
                    type="number"
                    min={0}
                    max={fullHistory.length}
                    value={endPly}
                    onChange={(e) => setEndPly(Math.max(0, Math.min(fullHistory.length, Number(e.target.value))))}
                  />
                </label>
              </div>
              <div className="capture-hint">{moveCount} move{moveCount !== 1 ? 's' : ''} selected</div>
            </div>

            <div className="capture-section">
              <div className="capture-section-label">Review As</div>
              <div className="capture-side-options">
                <label className={`capture-side-btn${reviewSide === 'w' ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="reviewSide"
                    value="w"
                    checked={reviewSide === 'w'}
                    onChange={() => setReviewSide('w')}
                  />
                  White at bottom
                </label>
                <label className={`capture-side-btn${reviewSide === 'b' ? ' active' : ''}`}>
                  <input
                    type="radio"
                    name="reviewSide"
                    value="b"
                    checked={reviewSide === 'b'}
                    onChange={() => setReviewSide('b')}
                  />
                  Black at bottom
                </label>
              </div>
            </div>

            <div className="capture-actions">
              <button className="primary-action" onClick={handleCapture} disabled={moveCount === 0}>
                Start Capture ({moveCount} moves)
              </button>
              <button onClick={onClose}>Cancel</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

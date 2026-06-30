import { useState } from 'react';
import { exportPgn, fenAtPly } from '../chess/pgnUtils';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  moves: string[];
  headers: Record<string, string> | null;
  currentPly: number;
}

export function ExportDialog({ open, onClose, moves, headers, currentPly }: ExportDialogProps) {
  const [copied, setCopied] = useState<'pgn' | 'fen' | null>(null);

  if (!open) return null;

  const pgn = exportPgn(moves, headers ?? undefined);
  const fen = fenAtPly(moves, currentPly);

  const copy = async (type: 'pgn' | 'fen', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(type);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // fallback: select the text
    }
  };

  return (
    <div className="promotion-backdrop" onClick={onClose}>
      <div
        className="promotion-dialog export-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        <h2>Export</h2>

        <div className="export-section">
          <div className="export-header">
            <span>PGN</span>
            <button className="primary-action" onClick={() => copy('pgn', pgn)}>
              {copied === 'pgn' ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <textarea
            className="export-textarea"
            value={pgn}
            readOnly
            rows={5}
            onClick={(e) => (e.target as HTMLTextAreaElement).select()}
          />
        </div>

        <div className="export-section">
          <div className="export-header">
            <span>FEN</span>
            <button className="primary-action" onClick={() => copy('fen', fen)}>
              {copied === 'fen' ? 'Copied!' : 'Copy'}
            </button>
          </div>
          <input
            className="export-fen-input"
            value={fen}
            readOnly
            onClick={(e) => (e.target as HTMLInputElement).select()}
          />
        </div>

        <div className="lichess-actions">
          <button onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

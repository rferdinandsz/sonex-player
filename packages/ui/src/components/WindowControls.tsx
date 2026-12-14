import { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import { usePlayer } from '../player-context.js';

export function WindowControls() {
  const { backend } = usePlayer();
  const [isMaximized, setIsMaximized] = useState(false);

  const hasWindowControls = Boolean(
    backend.minimizeWindow && backend.toggleMaximizeWindow && backend.closeWindow
  );

  useEffect(() => {
    if (!hasWindowControls) return;
    let mounted = true;
    void backend.isWindowMaximized?.().then((val) => {
      if (mounted) setIsMaximized(Boolean(val));
    });
    const unsubscribe = backend.onWindowMaximizedChange?.((val) => {
      setIsMaximized(val);
    });
    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [backend, hasWindowControls]);

  if (!hasWindowControls) return null;

  return (
    <div className="window-controls" aria-label="Window controls">
      <span className="window-controls-divider" aria-hidden="true" />
      <button
        type="button"
        className="window-ctrl-btn"
        onClick={() => void backend.minimizeWindow?.()}
        title="Minimize"
        aria-label="Minimize window"
      >
        <Minus size={14} strokeWidth={2} />
      </button>
      <button
        type="button"
        className="window-ctrl-btn"
        onClick={() => {
          void backend.toggleMaximizeWindow?.().then((val) => {
            setIsMaximized(Boolean(val));
          });
        }}
        title={isMaximized ? 'Restore Down' : 'Maximize'}
        aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
      >
        {isMaximized ? (
          <Copy size={12} strokeWidth={2} style={{ transform: 'scaleX(-1)' }} />
        ) : (
          <Square size={12} strokeWidth={2} />
        )}
      </button>
      <button
        type="button"
        className="window-ctrl-btn close"
        onClick={() => void backend.closeWindow?.()}
        title="Close"
        aria-label="Close window"
      >
        <X size={15} strokeWidth={2} />
      </button>
    </div>
  );
}

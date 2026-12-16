import { useEffect, useRef } from 'react';
import { usePlayer } from '../player-context.js';

export function AudioVisualizer({ height = 56 }: { height?: number }) {
  const { isPlaying, readVisualizerBins } = usePlayer();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bins = new Uint8Array(new ArrayBuffer(64));
    let rafId = 0;

    const draw = () => {
      const width = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, width, h);

      const hasData = isPlaying && readVisualizerBins(bins);
      const barCount = 36;
      const gap = 4;
      const barWidth = Math.max(3, (width - gap * (barCount - 1)) / barCount);

      const styles = window.getComputedStyle(document.documentElement);
      const accent = styles.getPropertyValue('--accent').trim() || '#e89a67';
      const bright = styles.getPropertyValue('--accent-bright').trim() || '#f3b185';
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0, accent);
      grad.addColorStop(0.65, bright);
      grad.addColorStop(1, '#ffffff');
      ctx.fillStyle = grad;

      for (let i = 0; i < barCount; i++) {
        const rawVal = hasData ? bins[i] ?? 0 : 12;
        const normalized = Math.max(0.06, rawVal / 255);
        const barHeight = Math.max(4, normalized * (h - 4));
        const x = i * (barWidth + gap);
        const y = h - barHeight;

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 3);
        ctx.fill();
      }

      if (isPlaying) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, readVisualizerBins]);

  return (
    <canvas
      ref={canvasRef}
      width={340}
      height={height}
      style={{
        width: 'min(360px, 86vw)',
        height,
        display: 'block',
        opacity: isPlaying ? 0.95 : 0.45,
        transition: 'opacity 0.25s ease',
      }}
    />
  );
}

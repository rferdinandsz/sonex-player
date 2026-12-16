import { useEffect, useState } from 'react';
import sonexIconUrl from '../assets/sonex-icon.png';
import { WindowControls } from './WindowControls.js';

export function LaunchSplash({ onComplete }: { onComplete: () => void }) {
  const [fadingOut, setFadingOut] = useState(false);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const fadeAt = prefersReduced ? 180 : 1760;
    const doneAt = prefersReduced ? 420 : 2280;

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, fadeAt);

    const doneTimer = window.setTimeout(() => {
      onComplete();
    }, doneAt);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(doneTimer);
    };
  }, [onComplete]);

  return (
    <div
      className={`launch-splash ${fadingOut ? 'fading' : ''}`}
      aria-hidden="true"
    >
      {/* Top draggable header + native-grade window controls */}
      <div className="launch-splash-topbar">
        <WindowControls />
      </div>

      {/* Central Stage */}
      <div className="launch-splash-stage">
        {/* All volumetric glows, reticles, sonar rings, arc trace, and mark share exact concentric 1/1 grid center */}
        <div className="launch-emblem-rig">
          <div className="launch-nebula primary" />
          <div className="launch-nebula secondary" />
          <div className="launch-reticle reticle-outer" />
          <div className="launch-reticle reticle-inner" />
          <div className="launch-ring ring-1" />
          <div className="launch-ring ring-2" />
          <div className="launch-emblem-glow" />

          <svg
            className="launch-orbit-arc"
            viewBox="0 0 180 180"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <linearGradient
                id="sonexOrbitGrad"
                x1="15"
                y1="25"
                x2="165"
                y2="155"
                gradientUnits="userSpaceOnUse"
              >
                <stop offset="0%" stopColor="#c084fc" stopOpacity="0" />
                <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
              </linearGradient>
            </defs>
            <circle
              className="launch-orbit-stroke"
              pathLength={1}
              cx="90"
              cy="90"
              r="76"
              stroke="url(#sonexOrbitGrad)"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>

          <div className="launch-mark-reveal">
            <img
              src={sonexIconUrl}
              alt=""
              className="launch-mark-img"
              draggable={false}
            />
            <div
              className="launch-mark-sheen"
              style={{
                WebkitMaskImage: `url(${sonexIconUrl})`,
                maskImage: `url(${sonexIconUrl})`,
              }}
            />
          </div>
        </div>

        {/* Optically Centered Wordmark & Acoustic Equalizer */}
        <div className="launch-brand-stack">
          <div className="launch-wordmark">SoneX</div>
          <div className="launch-hairline" />
          <div className="launch-spectrum" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="launch-subtag">Powered by NetchX</div>
        </div>
      </div>
    </div>
  );
}

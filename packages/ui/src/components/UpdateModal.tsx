import { APP_CONFIG } from '@player/core';
import {
  AlertTriangle,
  ArrowDownCircle,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { usePlayer } from '../player-context.js';
import { WindowControls } from './WindowControls.js';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function UpdateModal({
  forced,
  onDismiss,
}: {
  forced: boolean;
  onDismiss?: () => void;
}) {
  const {
    appVersion,
    releaseUpdate,
    updateProgress,
    isInstallingUpdate,
    updateError,
    installAvailableUpdate,
    openReleaseDownloadUrl,
  } = usePlayer();

  if (!releaseUpdate || !releaseUpdate.updateAvailable) return null;

  const { manifest, latestVersion } = releaseUpdate;
  const pct = Math.min(100, Math.max(0, updateProgress?.percent ?? 0));

  return (
    <div
      className={`update-overlay ${forced ? 'forced' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={forced ? 'Mandatory SoneX Update Required' : 'SoneX Update Available'}
    >
      {forced && (
        <header className="update-forced-topbar">
          <span className="update-forced-brand">
            {APP_CONFIG.name} • Required Update
          </span>
          <WindowControls />
        </header>
      )}

      <div className="update-modal-card">
        {!forced && onDismiss && !isInstallingUpdate && (
          <button
            type="button"
            className="update-close-btn"
            onClick={onDismiss}
            aria-label="Remind me later"
          >
            <X size={16} />
          </button>
        )}

        <div className={`update-badge ${forced ? 'forced' : ''}`}>
          {forced ? <ShieldAlert size={14} /> : <Sparkles size={14} />}
          <span>
            {forced
              ? 'Mandatory Update Required'
              : `New ${manifest.channel === 'stable' ? 'Release' : 'Beta Update'} Available`}
          </span>
        </div>

        <h2 className="update-title">
          {forced
            ? `Update to ${APP_CONFIG.name} ${latestVersion}`
            : `${APP_CONFIG.name} ${latestVersion} is ready`}
        </h2>

        <p className="update-desc">
          {forced
            ? `Your installed version (${appVersion}) is no longer supported. Install this update to continue streaming.`
            : `You are running v${appVersion}. Update now to receive the latest improvements and fixes.`}
        </p>

        <div className="update-version-strip">
          <div className="update-ver-box">
            <span className="update-ver-label">Current</span>
            <span className="update-ver-num">v{appVersion}</span>
          </div>
          <span className="update-ver-arrow">→</span>
          <div className="update-ver-box latest">
            <span className="update-ver-label">Latest</span>
            <span className="update-ver-num">v{latestVersion}</span>
          </div>
        </div>

        {manifest.releaseNotes && (
          <div className="update-notes-box">
            <div className="update-notes-heading">Release Notes</div>
            <p className="update-notes-text">{manifest.releaseNotes}</p>
          </div>
        )}

        {isInstallingUpdate && (
          <div className="update-progress-wrap">
            <div className="update-progress-top">
              <span>
                {updateProgress?.status === 'installing'
                  ? 'Launching installer...'
                  : `Downloading installer (${pct}%)`}
              </span>
              <span>
                {updateProgress?.totalBytes
                  ? `${formatBytes(updateProgress.transferredBytes)} / ${formatBytes(updateProgress.totalBytes)}`
                  : ''}
              </span>
            </div>
            <div className="update-progress-track">
              <div
                className="update-progress-fill"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )}

        {updateError && (
          <div className="error-banner" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <AlertTriangle size={15} />
            <span>{updateError}</span>
          </div>
        )}

        <div className="update-actions">
          <button
            type="button"
            className="primary-btn update-primary-cta"
            disabled={isInstallingUpdate}
            onClick={() => void installAvailableUpdate()}
          >
            {isInstallingUpdate ? (
              <>
                <Loader2 size={15} className="spin" />
                <span>{updateProgress?.status === 'installing' ? 'Installing...' : `Downloading ${pct}%`}</span>
              </>
            ) : updateError ? (
              <>
                <RefreshCw size={15} />
                <span>Retry Update</span>
              </>
            ) : (
              <>
                <ArrowDownCircle size={15} />
                <span>Download &amp; Install</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="secondary-btn"
            disabled={isInstallingUpdate}
            onClick={() => void openReleaseDownloadUrl()}
          >
            <ExternalLink size={14} />
            <span>Open Link in Browser</span>
          </button>

          {!forced && onDismiss && !isInstallingUpdate && (
            <button
              type="button"
              className="secondary-btn"
              onClick={onDismiss}
            >
              Later
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

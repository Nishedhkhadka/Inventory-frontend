import { useState, useEffect, useCallback } from "react";
import { CloudUploadIcon, FileDown, X, Clock } from "lucide-react";
import { exportAllUrl } from "../api/export";
import { downloadFile } from "../utils/download";
import { todayStr } from "../utils/dateFmt";

// Set to `false` when ready for normal 7-day weekly production behavior.
const TEST_KEEP_VISIBLE = false;

const STORAGE_KEY = "zeno_last_backup_at";
const SNOOZE_KEY = "zeno_backup_snooze_until";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export default function WeeklyBackupNotice() {
  const [visible, setVisible] = useState(TEST_KEEP_VISIBLE);
  const [daysSince, setDaysSince] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const evaluateNoticeState = useCallback(() => {
    const now = Date.now();
    const lastBackup = Number(localStorage.getItem(STORAGE_KEY) || 0);
    const computedDays = lastBackup
      ? Math.max(0, Math.floor((now - lastBackup) / ONE_DAY_MS))
      : null;

    setDaysSince(computedDays);

    if (TEST_KEEP_VISIBLE) {
      setVisible(true);
      return;
    }

    const snoozeUntil = Number(localStorage.getItem(SNOOZE_KEY) || 0);
    if (now < snoozeUntil) {
      setVisible(false);
      return;
    }

    if (!lastBackup) {
      setVisible(true);
      return;
    }

    setVisible(now - lastBackup >= SEVEN_DAYS_MS);
  }, []);

  useEffect(() => {
    evaluateNoticeState();
  }, [evaluateNoticeState]);

  const handleBackupNow = async () => {
    setDownloading(true);
    const today = todayStr();
    try {
      await downloadFile(
        exportAllUrl({ to: today }),
        `zeno ${today}.xlsx`
      );
      localStorage.setItem(STORAGE_KEY, String(Date.now()));
      localStorage.removeItem(SNOOZE_KEY);
      evaluateNoticeState();
    } finally {
      setDownloading(false);
    }
  };

  const handleSnooze = () => {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + ONE_DAY_MS));
    evaluateNoticeState();
  }; 

  if (!visible) return null;

  const today = todayStr();

  return (
    <div
      role="region"
      aria-label="Weekly data backup reminder"
      className="relative overflow-hidden bg-card border border-line rounded-xl px-3.5 py-3 sm:px-5 sm:py-3.5 shadow-xs transition-all duration-300"
    >


      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pl-1.5">
        <div className="flex items-start gap-2.5 sm:items-center sm:gap-3 min-w-0 pr-6 sm:pr-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
            <CloudUploadIcon size={17} />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <p className="text-sm font-medium text-ink leading-snug">
                Weekly backup due
              </p>
              <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-full bg-paper border border-line text-muted">
                <Clock size={10} />
                {daysSince !== null ? `${daysSince}d ago` : "Every 7d"}
              </span>
              {TEST_KEEP_VISIBLE && (
                <span className="text-[10px] font-mono uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
                  Test
                </span>
              )}
            </div>
            <p className="text-xs text-muted mt-0.5">
              Data till <span className="font-mono text-ink">{today}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSnooze}
          aria-label="Dismiss reminder for today"
          className="sm:hidden absolute top-2.5 right-2.5 p-1.5 rounded-md text-muted hover:text-ink hover:bg-paper transition-colors cursor-pointer"
        >
          <X size={15} />
        </button>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0">
          <button
            type="button"
            onClick={handleSnooze}
            className="flex-1 sm:flex-initial whitespace-nowrap text-xs px-3 py-2 rounded-lg border border-line text-muted hover:text-ink hover:border-moss transition-colors cursor-pointer"
          >
            Later
          </button>

          <button
            type="button"
            onClick={handleBackupNow}
            disabled={downloading}
            className="flex-[1.6] sm:flex-initial whitespace-nowrap inline-flex items-center justify-center gap-1.5 text-xs font-medium px-3.5 py-2 rounded-lg bg-ink text-paper hover:bg-moss-dark transition-colors disabled:opacity-60 cursor-pointer"
          >
            <FileDown size={14} className="shrink-0" />
            <span>{downloading ? "Exporting…" : "Export"}</span>
          </button>

          <button
            type="button"
            onClick={handleSnooze}
            aria-label="Dismiss reminder for today"
            className="hidden sm:inline-flex p-1.5 rounded-md text-muted hover:text-ink hover:bg-paper transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>
      </div>
    </div>
  );
}
import { setCarTitleRefresh } from "@/hooks/use-player";
import { usePersistentString } from "@/hooks/use-persistent-state";
import { SwitchReadMore } from "@/components/radio/SwitchReadMore";
import { CAR_REFRESH_KEY, carRefreshEnabled } from "@/lib/radio/car-refresh";
import { cn } from "@/lib/utils";

/** Stable fallback for the persisted hook (referential stability matters). */
const REFRESH_OFF = "0";

/**
 * Car-display refresh switch for Settings (APK only — a browser has no
 * Bluetooth stereo to refresh, and the lock screen and notification already
 * follow every title on their own). One tap flips the persisted toggle and
 * live-applies it, exactly like `NormalizeSwitch`.
 *
 * The visible description stays one short sentence; the mechanism and the
 * click or rebuffer cost live behind the read-more expansion.
 */
export function CarRefreshSwitch() {
  const [value, setValue] = usePersistentString(CAR_REFRESH_KEY, REFRESH_OFF);
  const on = carRefreshEnabled(value);

  const toggle = () => {
    const next = !on;
    setValue(next ? "1" : "0");
    setCarTitleRefresh(next);
  };

  return (
    <div>
      <div className='flex items-start gap-3'>
        <div className='min-w-0 flex-1'>
          <p className='text-sm font-medium'>Refresh car display</p>
          <p className='mt-0.5 text-xs text-muted-foreground'>
            Nudges playback at each song change so older Bluetooth car displays update the title.
          </p>
          <SwitchReadMore title='Refresh car display'>
            Some Bluetooth stereos keep the first title they receive and only refresh it when playback state changes.
            The nudge can cause a brief click or rebuffer, so leave it off unless your car shows a stale title. Your
            lock screen and notification already update on their own.
          </SwitchReadMore>
        </div>
        <button
          type='button'
          role='switch'
          aria-checked={on}
          aria-label='Nudge playback so a Bluetooth car display refreshes the song title'
          onClick={toggle}
          className={cn(
            "relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            on ? "bg-primary" : "bg-muted",
          )}>
          <span
            aria-hidden='true'
            className={cn(
              "absolute top-1 left-1 size-5 rounded-full bg-white shadow transition-transform",
              on && "translate-x-5",
            )}
          />
        </button>
      </div>
    </div>
  );
}

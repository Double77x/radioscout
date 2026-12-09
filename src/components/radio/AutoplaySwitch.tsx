import { usePersistentString } from "@/hooks/use-persistent-state";
import { SwitchReadMore } from "@/components/radio/SwitchReadMore";
import { AUTOPLAY_KEY, autoplayEnabled } from "@/lib/radio/autoplay";
import { cn } from "@/lib/utils";

/** Stable fallback for the persisted hook (referential stability matters). */
const AUTOPLAY_OFF = "0";

/**
 * Launch-autoplay switch for Settings (APK only — a browser tab must never
 * start audible playback unasked, and the WebView `<audio>` path is subject
 * to autoplay policy anyway). Unlike the leveling/car switches there is no
 * live apply: the persisted toggle is read once at launch, so flipping it
 * mid-session changes nothing until the next cold start.
 *
 * The visible description stays one short sentence; the exit-intent rule
 * in `resolveAutoplayStation` and the mobile-data cost live behind the
 * read-more expansion.
 */
export function AutoplaySwitch() {
  const [value, setValue] = usePersistentString(AUTOPLAY_KEY, AUTOPLAY_OFF);
  const on = autoplayEnabled(value);

  const toggle = () => {
    setValue(on ? "0" : "1");
  };

  return (
    <div>
      <div className='flex items-start gap-3'>
        <div className='min-w-0 flex-1'>
          <p className='text-sm font-medium'>Autoplay</p>
          <p className='mt-0.5 text-xs text-muted-foreground'>
            Plays your last station on launch after a pause, or your first Saved station after a Stop.
          </p>
          <SwitchReadMore title='Autoplay'>
            Applies from the next launch. If you left while listening, that station resumes too, and after a Stop your
            first Saved station plays instead. Every launch starts a stream, so it uses mobile data and stays off by
            default.
          </SwitchReadMore>
        </div>
        <button
          type='button'
          role='switch'
          aria-checked={on}
          aria-label='Autoplay music when the app opens'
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

import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Read-more disclosure for a settings switch whose trade-offs do not fit
 * the description line. Inline by design: the card grows in place (no
 * nested popover to layer, position or dismiss), and the full-width
 * 40px row is a comfortable touch target on phones. The height animates
 * through the grid-rows trick and stands still under reduced motion.
 * Switches using this top-align their toggle row so expansion never
 * moves the switch.
 */
export function SwitchReadMore({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <div className='mt-1'>
      <button
        type='button'
        onClick={() => {
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? `Show less about ${title}` : `Read more about ${title}`}
        className='flex min-h-10 w-full items-center gap-1 rounded-md text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'>
        {open ? "Show less" : "Read more"}
        <ChevronDown
          className={cn("size-3.5 transition-transform motion-safe:duration-300", open && "rotate-180")}
          aria-hidden='true'
        />
      </button>
      <div
        id={panelId}
        className={cn(
          "grid motion-safe:transition-[grid-template-rows] motion-safe:duration-300",
          open ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
        )}>
        <div className='min-h-0 overflow-hidden'>
          <p className='pb-1 text-xs leading-relaxed text-muted-foreground'>{children}</p>
        </div>
      </div>
    </div>
  );
}

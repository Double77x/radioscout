import { useState, useCallback, useMemo, useRef, useEffect, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { useHotkey } from "@tanstack/react-hotkeys";
import { flippedTheme, useTheme } from "@/lib/theme";
import { Search, X, type LucideIcon } from "lucide-react";
import Fuse from "fuse.js";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { COMMAND_ACTION_SETTINGS, COMMAND_ACTION_THEME, COMMAND_STATIC_ITEMS } from "@/data/navigation";

interface CommandItem {
  id: string;
  title: string;
  category: "Sections" | "Legal" | "Actions" | "Links";
  to?: string;
  href?: string;
  action?: () => void;
  icon: LucideIcon;
  synonyms: string[];
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const navigate = useNavigate();
  const { setTheme } = useTheme();

  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // 1. TanStack Hotkeys registrations
  useHotkey("Mod+K", (event) => {
    event.preventDefault();
    setOpen((prev) => !prev);
  });

  // The bare "/" shortcut is intentionally not bound: Scout home owns a real
  // search field and the key must keep typing there. Mod+K stays global.

  useHotkey(
    "Escape",
    (event) => {
      event.preventDefault();
      setOpen(false);
    },
    { enabled: open },
  );

  // 2. Define searchable items — single source in data/navigation.ts
  const ALL_ITEMS: CommandItem[] = useMemo(() => {
    return [
      ...COMMAND_STATIC_ITEMS,
      {
        ...COMMAND_ACTION_THEME,
        action: () => {
          setTheme(flippedTheme());
        },
      } as CommandItem,
      {
        ...COMMAND_ACTION_SETTINGS,
        action: () => {
          globalThis.dispatchEvent(new CustomEvent("open-settings"));
        },
      } as CommandItem,
    ];
  }, [setTheme]);

  // 3. Initialize Fuse.js fuzzy search
  const fuse = useMemo(
    () =>
      new Fuse(ALL_ITEMS, {
        keys: [
          { name: "title", weight: 1 },
          { name: "category", weight: 0.6 },
          { name: "synonyms", weight: 0.4 },
        ],
        threshold: 0.35,
        ignoreLocation: true,
      }),
    [ALL_ITEMS],
  );

  // 4. Filtered Results
  const filteredItems = useMemo(() => {
    if (!query.trim()) return ALL_ITEMS;
    const results = fuse.search(query.trim());
    return results.map((r) => r.item).slice(0, 7);
  }, [query, ALL_ITEMS, fuse]);

  // 4b. List sections. Grouped by category only with an empty query: search
  // results stay in relevance order so keyboard order matches visual order.
  const listSections = useMemo((): {
    category: CommandItem["category"] | null;
    entries: { item: CommandItem; index: number }[];
  }[] => {
    if (query.trim()) {
      return [{ category: null, entries: filteredItems.map((item, index) => ({ item, index })) }];
    }
    const sections: { category: CommandItem["category"] | null; entries: { item: CommandItem; index: number }[] }[] =
      [];
    for (const [index, item] of filteredItems.entries()) {
      const section = sections.find((s) => s.category === item.category);
      if (section) section.entries.push({ item, index });
      else sections.push({ category: item.category, entries: [{ item, index }] });
    }
    return sections;
  }, [filteredItems, query]);

  // 5. Item Execution Handler
  const handleSelect = useCallback(
    (item: CommandItem) => {
      if (item.action) {
        item.action();
      } else if (item.href) {
        globalThis.open(item.href, "_blank", "noopener,noreferrer");
      } else if (item.to) {
        if (item.to.startsWith("/#")) {
          const hash = item.to.slice(1);
          const section = hash.startsWith("#home-section-") ? hash.slice("#home-section-".length) : null;
          // Section jumps clear search (filtering hides the sections) and let
          // Home expand the accordion before scrolling into view.
          void navigate({ to: "/", search: (prev) => ({ ...prev, q: undefined, tag: undefined }) });
          if (section) {
            globalThis.dispatchEvent(new CustomEvent("open-home-section", { detail: { section } }));
          } else {
            setTimeout(() => {
              document.querySelector(hash)?.scrollIntoView({ behavior: "smooth" });
            }, 100);
          }
        } else {
          void navigate({ to: item.to });
        }
      }
      setOpen(false);
      setQuery("");
    },
    [navigate],
  );

  // 6. Autocomplete Ghost Suggestion
  const suggestion = useMemo(() => {
    if (query.length < 2 || filteredItems.length === 0) return "";
    const bestMatch = filteredItems[0]?.title ?? "";
    if (bestMatch.toLowerCase().startsWith(query.toLowerCase())) {
      return bestMatch.slice(query.length);
    }
    return "";
  }, [query, filteredItems]);

  // 7. Scoped keyboard handling. onKeyDown on the popup replaces a global
  // document listener: focus is trapped in the dialog while open, so every
  // keystroke bubbles through here with no subscription to manage.
  const onPopupKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (filteredItems.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = (selectedIndex + 1) % filteredItems.length;
      setSelectedIndex(next);
      itemRefs.current[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const next = (selectedIndex - 1 + filteredItems.length) % filteredItems.length;
      setSelectedIndex(next);
      itemRefs.current[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      const item = filteredItems[selectedIndex];
      if (item) handleSelect(item);
    } else if (event.key === "Tab" && suggestion && filteredItems[0]) {
      event.preventDefault();
      setQuery(filteredItems[0].title);
      setSelectedIndex(0);
    }
  };

  // 8. Focus the search field on open. Imperative by necessity: the dialog
  // focus trap settles after mount, so the timer (not autoFocus) wins the race.
  useEffect(() => {
    if (!open) return () => {};

    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 50);
    return () => {
      clearTimeout(timer);
    };
  }, [open]);

  // 9. Custom global event listener for navbar search button
  useEffect(() => {
    const onExternalOpen = () => {
      setOpen(true);
    };
    globalThis.addEventListener("open-command-palette", onExternalOpen);
    return () => {
      globalThis.removeEventListener("open-command-palette", onExternalOpen);
    };
  }, []);

  return (
    <BaseDialog.Root open={open} onOpenChange={setOpen}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className='fixed inset-0 z-200 bg-background/80 backdrop-blur-sm transition-opacity duration-200 animate-in fade-in data-ending-style:opacity-0 data-starting-style:opacity-0' />
        <BaseDialog.Popup
          onKeyDown={onPopupKeyDown}
          className='fixed left-1/2 z-300 max-w-xl -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-card shadow-2xl transition duration-200 animate-in slide-in-from-top-4 zoom-in-95 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0'
          style={{ top: "15%", width: "calc(100% - 2rem)" }}>
          <BaseDialog.Title className='sr-only'>Quick Find Command Palette</BaseDialog.Title>
          <BaseDialog.Description className='sr-only'>
            Search Scout for spaces, pages, settings, and actions.
          </BaseDialog.Description>

          {/* Search Header */}
          <div className='flex items-center gap-3 border-b border-border bg-surface-1 px-3 py-2.5'>
            <Search className='size-4 shrink-0 text-muted-foreground' />
            <div className='relative flex-1'>
              <Input
                ref={inputRef}
                id='command-palette-search'
                className='relative z-10 h-auto w-full border-0 bg-transparent px-3 text-base font-medium tracking-tight outline-none placeholder:text-muted-foreground/60 shadow-none focus-visible:ring-0'
                placeholder='Type a command or search...'
                aria-label='Search Scout'
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
              />
              {suggestion && (
                <div className='pointer-events-none absolute inset-0 z-0 hidden items-center overflow-hidden whitespace-nowrap md:flex'>
                  <span className='text-base font-medium tracking-tight whitespace-pre text-transparent'>{query}</span>
                  <span className='text-base font-medium tracking-tight text-muted-foreground/40'>{suggestion}</span>
                </div>
              )}
            </div>
            <kbd className='hidden shrink-0 rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground sm:block'>
              Ctrl+K
            </kbd>
            <button
              type='button'
              onClick={() => {
                setOpen(false);
              }}
              aria-label='Close Quick Find'
              className='grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'>
              <X className='size-4' />
            </button>
          </div>

          {/* Results List */}
          <div className='max-h-80 overflow-y-auto p-1.5'>
            {filteredItems.length > 0 ? (
              listSections.map((section, sectionIndex) => (
                <div key={section.category ?? "results"}>
                  {section.category && (
                    <p
                      className={cn(
                        "px-2.5 pb-1 text-xs font-medium text-muted-foreground",
                        sectionIndex === 0 ? "pt-1.5" : "pt-3",
                      )}>
                      {section.category}
                    </p>
                  )}
                  <div className='flex flex-col gap-0.5'>
                    {section.entries.map(({ item, index }) => {
                      const Icon = item.icon;
                      const isSelected = selectedIndex === index;
                      return (
                        <button
                          key={item.id}
                          ref={(el) => {
                            itemRefs.current[index] = el;
                          }}
                          type='button'
                          data-selected={isSelected}
                          onClick={() => {
                            handleSelect(item);
                          }}
                          onMouseMove={() => {
                            if (selectedIndex !== index) setSelectedIndex(index);
                          }}
                          className={cn(
                            "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors",
                            isSelected ? "bg-accent text-accent-foreground" : "text-foreground hover:bg-muted/60",
                          )}>
                          <Icon
                            className={cn(
                              "size-4 shrink-0",
                              isSelected ? "text-accent-foreground" : "text-muted-foreground",
                            )}
                          />
                          <span className='truncate font-medium'>{item.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            ) : (
              <div className='py-8 text-center text-sm text-muted-foreground'>
                No matching results found for &ldquo;<span className='font-semibold text-foreground'>{query}</span>
                &rdquo;
              </div>
            )}
          </div>
        </BaseDialog.Popup>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

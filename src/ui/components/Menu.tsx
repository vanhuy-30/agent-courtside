import { useId, useRef, useState, type KeyboardEvent } from "react";

export interface MenuItem {
  label: string;
  run: () => void;
}

/** A popup menu that works with the arrow keys. The popover closes on Escape and on a click outside. */
export function Menu({ label, items, disabled }: { label: string; items: MenuItem[]; disabled?: boolean }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const place = (): void => {
    const from = trigger.current?.getBoundingClientRect();
    const box = menu.current;
    if (!from || !box) return;
    const below = from.bottom + 4;
    box.style.left = `${Math.max(8, Math.min(from.right - box.offsetWidth, window.innerWidth - box.offsetWidth - 8))}px`;
    box.style.top = `${below + box.offsetHeight > window.innerHeight ? from.top - box.offsetHeight - 4 : below}px`;
  };

  const move = (event: KeyboardEvent<HTMLDivElement>): void => {
    const buttons = [...(menu.current?.querySelectorAll("button") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1 + buttons.length, Home: 0, End: buttons.length - 1 }[event.key];
    if (to !== undefined) {
      event.preventDefault();
      buttons[to % buttons.length]?.focus();
    } else if (event.key === "Tab") menu.current?.hidePopover();
  };

  return (
    <>
      <button ref={trigger} type="button" className="more" popoverTarget={id} aria-label={label} aria-haspopup="menu" aria-expanded={open} disabled={disabled}>
        <span aria-hidden="true">⋯</span>
      </button>
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        className="menu"
        onKeyDown={move}
        onToggle={(event) => {
          const opened = event.newState === "open";
          setOpen(opened);
          if (!opened) return;
          place();
          menu.current?.querySelector("button")?.focus();
        }}
      >
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => {
              menu.current?.hidePopover();
              item.run();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}

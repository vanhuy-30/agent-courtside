import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";

/** A modal dialog. It gives focus back to where it was, and closes on Escape or a click outside. */
export function Dialog({ open, onClose, className, labelledBy, children }: { open: boolean; onClose: () => void; className: string; labelledBy: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) element?.showModal();
    if (!open && element?.open) element.close();
  }, [open]);

  // Safari does not know `closedby` yet.
  const outside = (event: MouseEvent<HTMLDialogElement>): void => {
    if (event.target !== dialog.current || "closedBy" in HTMLDialogElement.prototype) return;
    const box = dialog.current.getBoundingClientRect();
    const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (!inside) dialog.current.close();
  };

  return (
    <dialog ref={dialog} className={className} aria-labelledby={labelledBy} onClick={outside} onClose={() => open && onClose()} {...{ closedby: "any" }}>
      {open && children}
    </dialog>
  );
}

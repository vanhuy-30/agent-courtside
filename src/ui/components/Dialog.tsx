import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";

/** A modal dialog. It gives focus back to where it was, and closes on Escape or a click outside. */
export function Dialog({ open, onClose, className, labelledBy, children }: { open: boolean; onClose: () => void; className: string; labelledBy: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (open && !element?.open) element?.showModal();
    if (!open && element?.open) element.close();
  }, [open]);

  // Safari does not know `closedby` yet. A press that began inside, such as selecting text, must not close.
  const pressedOutside = useRef(false);
  const isOutside = (event: MouseEvent<HTMLDialogElement>): boolean => {
    if (event.target !== dialog.current) return false;
    const box = dialog.current.getBoundingClientRect();
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  };
  const press = (event: MouseEvent<HTMLDialogElement>): void => {
    pressedOutside.current = isOutside(event);
  };
  const click = (event: MouseEvent<HTMLDialogElement>): void => {
    if (!("closedBy" in HTMLDialogElement.prototype) && pressedOutside.current && isOutside(event)) dialog.current?.close();
  };

  return (
    <dialog ref={dialog} className={className} aria-labelledby={labelledBy} onPointerDown={press} onClick={click} onClose={() => open && onClose()} {...{ closedby: "any" }}>
      {open && children}
    </dialog>
  );
}

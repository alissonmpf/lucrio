import { useEffect, useId, useRef } from "react";
import { t } from "../lib/i18n";

// Native <dialog>: focus trap, Esc and stacking come from the browser. Mount it
// to open it; onClose unmounts it. Mark the field to focus with data-autofocus.
export default function Modal({ title, subtitle, onClose, wide = false, headerExtra, footer, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    // showModal() moves focus to the first focusable element (the close
    // button); React's autoFocus runs before it, so it is lost
    dialog.querySelector("[data-autofocus]")?.focus();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""}`}
      aria-labelledby={titleId}
      // Esc fires "cancel": let React unmount instead of the browser closing it
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // a click on the dialog element itself is a click on the backdrop
      onClick={(e) => e.target === ref.current && onClose()}
    >
      <div className="modal-head">
        <div>
          <h2 id={titleId}>{title}</h2>
          {subtitle && <div className="muted">{subtitle}</div>}
        </div>
        {headerExtra}
        <button type="button" className="icon-button" aria-label={t("Close")} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="modal-body">{children}</div>
      {footer && <div className="modal-foot">{footer}</div>}
    </dialog>
  );
}

import { useId, useState } from "react";
import { useWords } from "../i18n.ts";

/** A text field with one button. The text stays when sending fails. */
export function Reason({ label, button, disabled, send, cancel }: { label: string; button: string; disabled: boolean; send: (text: string) => Promise<boolean>; cancel?: () => void }) {
  const { t } = useWords();
  const id = useId();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  return (
    <form
      className="reason"
      onSubmit={(event) => {
        event.preventDefault();
        setSending(true);
        void send(text.trim()).then((sent) => {
          setSending(false);
          if (sent) setText("");
        });
      }}
    >
      <label htmlFor={id}>{label}</label>
      <textarea id={id} value={text} onChange={(e) => setText(e.target.value)} rows={3} required />
      <div className="row">
        <button type="submit" className="act strong" disabled={disabled || sending || text.trim() === ""}>
          {sending ? t("ui.sending") : button}
        </button>
        {cancel && (
          <button type="button" className="act" onClick={cancel}>
            {t("ui.cancel")}
          </button>
        )}
      </div>
    </form>
  );
}

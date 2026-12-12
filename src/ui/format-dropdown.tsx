import { useId, useRef, useState } from "react";
import { exchangeLabels, type ExchangeFormat } from "../interchange/formats";

export function FormatDropdown({ label, formats, disabled, blocked, onChoose }: {
  label: "Import" | "Export";
  formats: readonly ExchangeFormat[];
  disabled: boolean;
  blocked?: (format: ExchangeFormat) => boolean;
  onChoose: (format: ExchangeFormat) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  return <div className="format-dropdown" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }} onKeyDown={event => {
    if (open && event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      button.current?.focus();
    }
  }}>
    <button type="button" ref={button} aria-expanded={open && !disabled} aria-controls={listId}
      disabled={disabled} onClick={() => setOpen(value => !value)}>
      {label} <span aria-hidden="true">▾</span>
    </button>
    <div id={listId} hidden={!open || disabled} className="format-options" role="group" aria-label={`${label} formats`}>
      {formats.map(format => <button type="button" key={format} disabled={blocked?.(format)}
        title={format === "svg" && label === "Export" ? "Export selected sketch profiles as SVG" : undefined}
        onClick={() => {
          setOpen(false);
          button.current?.focus();
          onChoose(format);
        }}>{exchangeLabels[format]}</button>)}
    </div>
  </div>;
}

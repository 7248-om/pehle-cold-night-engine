import React, { useId, useRef, useState } from "react";
import { GLOSSARY } from "./glossary.js";

export default function GlossaryTerm({ term, children }) {
  const definition = GLOSSARY[term];
  const [open, setOpen] = useState(false);
  const pointerActive = useRef(false);
  const tipId = useId();

  if (!definition) return children;

  return (
    <span className="glossary-wrap">
      <button
        type="button"
        className="glossary-term"
        aria-expanded={open}
        aria-describedby={open ? tipId : undefined}
        onPointerDown={() => { pointerActive.current = true; }}
        onFocus={() => {
          if (!pointerActive.current) setOpen(true);
        }}
        onClick={() => {
          pointerActive.current = false;
          setOpen(prev => !prev);
        }}
        onBlur={() => {
          pointerActive.current = false;
          setOpen(false);
        }}
        onKeyDown={e => {
          if (e.key === "Escape") setOpen(false);
        }}
      >
        <abbr title={definition}>{children}</abbr>
      </button>
      {open && (
        <span id={tipId} role="tooltip" className="glossary-tip">
          {definition}
        </span>
      )}
    </span>
  );
}

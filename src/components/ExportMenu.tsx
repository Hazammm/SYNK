"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, FileSpreadsheet, FileText } from "lucide-react";
import { messageOf } from "@/lib/client-http";
import { Button } from "./Primitives";
import shell from "./Synk.module.css";
import styles from "./ExportMenu.module.css";

// The Export button of a report page. Its menu offers the same data as an Excel report or as plain CSV rows.
export default function ExportMenu({ disabled, onExcel, onCsv, onError }: { disabled: boolean; onExcel: () => void; onCsv: () => void; onError: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [open]);

  const close = () => { setOpen(false); root.current?.querySelector("button")?.focus(); };
  const choose = (save: () => void) => { close(); try { save(); } catch (error) { onError(messageOf(error)); } };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!open) { if (event.key === "ArrowDown" && !disabled) { event.preventDefault(); setOpen(true); } return; }
    const items = [...root.current!.querySelectorAll<HTMLElement>("[role=menuitem]")], current = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: (current + 1) % items.length, ArrowUp: (current - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key];
    if (next !== undefined) { event.preventDefault(); items[next].focus(); }
    else if (event.key === "Escape") { event.stopPropagation(); close(); }
    else if (event.key === "Tab") setOpen(false);
  };

  return <div ref={root} className={styles.root} onKeyDown={onKeyDown}>
    <Button aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)}><Download size={15} aria-hidden="true" /> Export <ChevronDown size={14} aria-hidden="true" /></Button>
    {open && <div className={`${shell.menu} ${styles.menu}`} role="menu" aria-label="Export">
      {[
        { label: "Excel report", hint: "Stats, charts and every row", icon: FileSpreadsheet, save: onExcel },
        { label: "CSV", hint: "Rows only, for other tools", icon: FileText, save: onCsv },
      ].map(({ label, hint, icon: Icon, save }, index) => <button key={label} type="button" role="menuitem" tabIndex={-1} autoFocus={index === 0} className={`${shell.menuItem} ${styles.item}`} onClick={() => choose(save)}>
        <span className={shell.menuIcon}><Icon size={15} aria-hidden="true" /></span>
        <span><strong>{label}</strong><small>{hint}</small></span>
      </button>)}
    </div>}
  </div>;
}

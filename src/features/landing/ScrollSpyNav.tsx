"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { LogoMark } from "@/components/Logo";

export type SpySection = { id: string; label: string };
// A sticky bar of section links under the page header. The link for the section in view gets
// aria-current, a sliding indicator follows it, and <html data-section> names it for page CSS.
// Each sample styles it through its CSS module (spy, spyInner, spyBrand, spyList, spyLink,
// spyIndicator, spyProgress, spyCta); the behaviour is the same everywhere.
export default function ScrollSpyNav({ sections, styles: c, cta, label = "On this page" }: {
  sections: SpySection[];
  styles: Record<string, string>;
  cta?: { href: string; label: string };
  label?: string;
}) {
  const [active, setActive] = useState(sections[0]?.id);
  const [stuck, setStuck] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // The active section is the last one whose top has passed 30% of the window.
  useEffect(() => {
    const root = document.documentElement;
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = innerHeight * 0.3;
      let current = sections[0]?.id;
      for (const { id } of sections) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && top <= line) current = id;
      }
      const max = root.scrollHeight - innerHeight;
      if (max > 0 && scrollY >= max - 2) current = sections[sections.length - 1].id;
      setActive(current);
      navRef.current?.style.setProperty("--progress", String(max > 0 ? Math.min(1, scrollY / max) : 0));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule);
    return () => {
      removeEventListener("scroll", schedule);
      removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      delete root.dataset.section;
    };
  }, [sections]);

  // Slide the indicator under the active link and keep that link in view when the bar scrolls sideways.
  const place = useCallback((scroll: boolean) => {
    const list = listRef.current;
    const link = list?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (!list || !link) return;
    list.style.setProperty("--x", `${link.offsetLeft}px`);
    list.style.setProperty("--w", `${link.offsetWidth}px`);
    if (scroll) list.scrollTo({ left: link.offsetLeft - (list.clientWidth - link.offsetWidth) / 2, behavior: "smooth" });
  }, [active]);

  useEffect(() => {
    if (active) document.documentElement.dataset.section = active;
    place(true);
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => place(false));
    observer.observe(list);
    document.fonts?.ready.then(() => place(false));
    return () => observer.disconnect();
  }, [active, place]);

  // The bar counts as stuck once the line just above it has scrolled out of view.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(([entry]) => setStuck(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  function go(event: MouseEvent<HTMLAnchorElement>, id: string) {
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
    if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    history.replaceState(null, "", `#${id}`);
  }

  return <>
    <div ref={sentinelRef} aria-hidden="true" style={{ height: 1, marginBottom: -1 }} />
    <nav ref={navRef} aria-label={label} className={c.spy} data-stuck={stuck || undefined}>
      <div className={c.spyInner}>
        <Link href="/" className={c.spyBrand} aria-label="Synk home" inert={!stuck}><LogoMark size={20} /></Link>
        <div ref={listRef} className={c.spyList}>
          {sections.map(({ id, label: text }) => <a key={id} href={`#${id}`} data-id={id} className={c.spyLink} aria-current={id === active ? "true" : undefined} onClick={event => go(event, id)}>{text}</a>)}
          <span className={c.spyIndicator} aria-hidden="true" />
        </div>
        {cta && <Link href={cta.href} className={c.spyCta} inert={!stuck}>{cta.label}</Link>}
      </div>
      <span className={c.spyProgress} aria-hidden="true" />
    </nav>
  </>;
}

import {
  useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject,
} from "react";
import { Check, Plus, Search } from "lucide-react";
import type { Locale } from "@/lib/preferences";
import { fold, match } from "./suggest";

export type Option<T> = { value: T; label: string; detail?: string; icon?: ReactNode; color?: string; action?: ReactNode };
export type Group<T> = { label?: string; options: Option<T>[] };

// A list opened from a text field, which keeps the focus and passes on its keys.
// With "typed" there is no control at all: the field also holds what to look for.
export type Driven = {
  field?: RefObject<HTMLInputElement | null>;
  typed?: string;
  anchor?: () => Element | null;
  close?: () => void;
};

type Shared<T> = Driven & {
  label: string;
  groups: Group<T>[];
  search?: string;
  button: ReactNode;
  locale?: Locale;
  align?: "start" | "end";
  // The design board shows the list without its control, already open.
  held?: boolean;
  query?: string;
};
type Single<T> = {
  create?: (name: string) => void;
  createLabel?: (name: string) => string;
  parse?: (text: string) => Option<T> | undefined;
  empty?: string;
  after?: (pick: (value: T) => void) => ReactNode;
};
type Row<T> = { option: Option<T>; create?: string };

const gap = 6;
const margin = 8;
const tallest = 320;
const popover: CSSProperties = { position: "fixed", inset: "auto", margin: 0, border: 0, color: "inherit" };
const spoken: CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" };

export function same<T>(a: T, b: T) {
  return Object.is(a, b) || JSON.stringify(a) === JSON.stringify(b);
}

export function filterGroups<T>(groups: Group<T>[], query: string): Group<T>[] {
  if (!query.trim()) return groups.filter((group) => group.options.length);
  const hits = groups.flatMap((group) => group.options)
    .map((option) => ({ option, hit: match(query, option.label) }))
    .filter((row) => row.hit)
    .sort((a, b) => a.hit!.rank - b.hit!.rank);
  return hits.length ? [{ options: hits.map((row) => row.option) }] : [];
}

function Label({ text, query }: { text: string; query: string }) {
  const hit = match(query, text);
  if (!hit) return <>{text}</>;
  return <>{text.slice(0, hit.from)}<u>{text.slice(hit.from, hit.to)}</u>{text.slice(hit.to)}</>;
}

function Below<T>(p: { render: (pick: (value: T) => void) => ReactNode; pick: (value: T) => void }) {
  return p.render(p.pick);
}

function place(button: Element, menu: HTMLElement, list: HTMLElement, whole: boolean, align: "start" | "end") {
  const scrolled = list.scrollTop;
  menu.style.maxHeight = "none";
  const box = button.getBoundingClientRect();
  const { width, height: natural } = menu.getBoundingClientRect();
  const below = window.innerHeight - box.bottom - gap - margin;
  const above = box.top - gap - margin;
  const wanted = whole ? natural : Math.min(natural, tallest);
  const up = wanted > below && above > below;
  const height = Math.min(wanted, whole ? window.innerHeight - 2 * margin : up ? above : below);
  menu.style.maxHeight = `${height}px`;
  list.scrollTop = scrolled;
  const within = (value: number, size: number, room: number) => Math.max(margin, Math.min(value, room - margin - size));
  const left = (align === "end") !== (getComputedStyle(button).direction === "rtl") ? box.right - width : box.left;
  menu.style.top = `${within(up ? box.top - gap - height : box.bottom + gap, height, window.innerHeight)}px`;
  menu.style.left = `${within(left, width, window.innerWidth)}px`;
}

function Dropdown<T>(p: Shared<T> & Single<T> & {
  chosen: (value: T) => boolean;
  pick: (value: T) => void;
  many?: boolean;
}) {
  const { held, many, align = "start", locale = "en", typed: driven } = p;
  const t = (en: string, ar: string) => locale === "en" ? en : ar;
  const id = useId();
  const [shown, setShown] = useState(false);
  const visible = shown || driven !== undefined;
  const open = held || visible;
  const [asked, setQuery] = useState(p.query ?? "");
  const query = driven ?? asked;
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  const all = p.groups.flatMap((group) => group.options);
  const typed = query.trim();
  const parsed = typed && p.parse ? p.parse(typed) : undefined;
  const groups = typed && p.parse ? (parsed ? [{ options: [parsed] }] : []) : filterGroups(p.groups, query);
  const rows: Row<T>[] = groups.flatMap((group) => group.options).map((option) => ({ option }));
  if (typed && p.create && !all.some((option) => fold(option.label) === fold(typed))) {
    const label = p.createLabel?.(typed) ?? t(`Create “${typed}”`, `اعمل “${typed}”`);
    rows.push({ option: { value: undefined as T, label }, create: typed });
  }
  const current = Math.max(0, all.findIndex((option) => p.chosen(option.value)));
  const [wanted, setWanted] = useState(typed ? 0 : current);
  const [searched, setSearched] = useState(query);
  if (searched !== query) {
    setSearched(query);
    if (typed || driven !== undefined) setWanted(0);
  }
  const at = Math.min(wanted, rows.length - 1);
  const searchable = driven === undefined && !!p.search && (!!p.create || !!p.parse || all.length > 6);
  const whole = !!p.after;
  const focused = rows.length ? `${id}-${at}` : undefined;

  const show = () => {
    opener.current = p.field?.current && document.activeElement === p.field.current ? p.field.current : button.current;
    setQuery("");
    setWanted(current);
    setShown(true);
  };
  const close = (restore = true) => {
    if (driven !== undefined) return p.close?.();
    if (held || !shown) return;
    setShown(false);
    if (restore) opener.current?.focus();
  };
  const pick = (value: T) => {
    p.pick(value);
    if (!many) close();
  };
  const choose = (index: number) => {
    const row = rows[index];
    if (!row) return;
    setWanted(index);
    if (row.create === undefined) return pick(row.option.value);
    p.create?.(row.create);
    close();
  };

  useLayoutEffect(() => {
    if (!visible || !menu.current) return;
    menu.current.showPopover();
    if (shown) (search.current ?? opener.current)?.focus();
  }, [visible, shown]);

  const anchor = useEffectEvent(() => p.anchor?.() ?? null);
  useLayoutEffect(() => {
    if (!visible) return;
    const move = (event?: Event) => {
      if (event?.target instanceof Node && menu.current?.contains(event.target)) return;
      const control = anchor() ?? button.current?.closest(".chip") ?? button.current;
      if (control && menu.current && list.current) place(control, menu.current, list.current, whole, align);
    };
    move();
    window.addEventListener("resize", move);
    document.addEventListener("scroll", move, true);
    return () => {
      window.removeEventListener("resize", move);
      document.removeEventListener("scroll", move, true);
    };
  }, [visible, align, whole, query, rows.length]);

  const leaveField = useEffectEvent(() => p.close?.());
  useEffect(() => {
    if (!visible) return;
    const away = (event: PointerEvent) => {
      if ((root.current ?? menu.current)?.contains(event.target as Node)) return;
      if (!shown) return leaveField();
      setShown(false);
      // The control gets focus back unless the click itself focused something.
      requestAnimationFrame(() => { if (document.activeElement === document.body) opener.current?.focus(); });
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [visible, shown]);

  useEffect(() => {
    if (visible && focused) document.getElementById(focused)?.scrollIntoView({ block: "nearest" });
  }, [visible, focused]);

  const jump = (key: string) => {
    const order = rows.map((_, index) => (at + 1 + index) % rows.length);
    const next = order.find((index) => fold(rows[index]!.option.label).startsWith(fold(key)));
    if (next !== undefined) setWanted(next);
  };
  const press = (key: string) => {
    if (key === "ArrowDown") setWanted(Math.min(rows.length - 1, at + 1));
    else if (key === "ArrowUp") setWanted(Math.max(0, at - 1));
    else if (key === "Home" && driven === undefined) setWanted(0);
    else if (key === "End" && driven === undefined) setWanted(Math.max(0, rows.length - 1));
    else if (key === "Enter" || (key === " " && !searchable && driven === undefined)) choose(at);
    else if (key === "Escape") close();
    else if (!searchable && driven === undefined && key.length === 1) jump(key);
    else return false;
    return true;
  };
  const plain = (event: globalThis.KeyboardEvent) =>
    !event.isComposing && !event.metaKey && !event.ctrlKey && !event.altKey;
  const keys = (event: KeyboardEvent) => {
    if (!plain(event.nativeEvent)) return;
    if (open ? !press(event.key) : !["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) return;
    if (!open) show();
    event.preventDefault();
    event.stopPropagation();
  };
  const fromField = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (!plain(event) || !press(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  });
  const field = p.field;
  useEffect(() => {
    const input = field?.current;
    if (!input || !visible || searchable) return;
    const handle = (event: globalThis.KeyboardEvent) => fromField(event);
    input.addEventListener("keydown", handle, true);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", `${id}-list`);
    return () => {
      input.removeEventListener("keydown", handle, true);
      for (const name of ["role", "aria-expanded", "aria-controls", "aria-activedescendant"]) input.removeAttribute(name);
    };
  }, [field, visible, searchable, id]);
  useEffect(() => {
    if (visible && !searchable && focused) field?.current?.setAttribute("aria-activedescendant", focused);
  }, [field, visible, searchable, focused]);
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || held) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };
  const leave = (event: FocusEvent) => {
    if (event.relatedTarget && !root.current?.contains(event.relatedTarget as Node)) close(false);
  };

  const row = ({ option, create }: Row<T>, index: number) => {
    const chosen = create === undefined && p.chosen(option.value);
    const line = (
      <button
        key={index}
        type="button"
        id={`${id}-${index}`}
        role="option"
        tabIndex={-1}
        aria-selected={chosen}
        className={`op${index === at ? " hi" : ""}${create === undefined ? "" : " new"}`}
        onMouseMove={() => { if (index !== at) setWanted(index); }}
        onClick={() => choose(index)}
      >
        {many ? <span className={`bx${chosen ? " on" : ""}`}>{chosen ? <Check className="i" /> : null}</span> : null}
        {create === undefined ? option.icon : <Plus className="i" />}
        <span className="l"><Label text={option.label} query={create === undefined && !parsed ? query : ""} /></span>
        {option.detail ? <span className="cap num">{option.detail}</span> : null}
        {chosen && !many ? <Check className="i" /> : null}
      </button>
    );
    return option.action ? <div key={index} role="presentation" className="row" style={{ gap: 2 }}>{line}{option.action}</div> : line;
  };
  const starts = groups.map((_, index) => groups.slice(0, index).reduce((sum, group) => sum + group.options.length, 0));
  const created = rows.at(-1)?.create === undefined ? null : rows.length - 1;

  const panel = open ? (
    <div
      ref={menu}
      popover={held ? undefined : "manual"}
      className={held ? "menu" : "menu pop"}
      style={held ? undefined : { ...popover, flexDirection: "column", display: "flex" }}
      onKeyDown={escape}
      onMouseDown={(event) => { if (!(event.target instanceof HTMLInputElement)) event.preventDefault(); }}
    >
      {searchable ? (
        <div className="q" style={{ flex: "none" }}>
          <Search className="i" style={{ width: 14, height: 14 }} />
          <input
            ref={search}
            role="combobox"
            aria-label={p.search}
            aria-expanded
            aria-controls={`${id}-list`}
            aria-autocomplete="list"
            aria-activedescendant={focused}
            autoComplete="off"
            spellCheck={false}
            value={query}
            placeholder={p.search}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={keys}
          />
        </div>
      ) : null}
      <div ref={list} className="ls" id={`${id}-list`} role="listbox" aria-label={p.label} aria-multiselectable={many || undefined}
        style={held ? undefined : { overflowY: "auto", minHeight: 0, flex: whole ? "none" : undefined }}>
        {groups.map((group, index) => (
          <div key={index} role="group" aria-labelledby={group.label ? `${id}-g${index}` : undefined}>
            {group.label ? <h6 role="presentation" id={`${id}-g${index}`}>{group.label}</h6> : index ? <hr role="presentation" /> : null}
            {group.options.map((_, offset) => row(rows[starts[index]! + offset]!, starts[index]! + offset))}
          </div>
        ))}
        {rows.length ? null : <div className="cap" style={{ padding: "8px 9px" }}>{p.empty ?? t("Nothing found", "مفيش نتيجة")}</div>}
        {created === null ? null : <>{created ? <hr role="presentation" /> : null}{row(rows[created]!, created)}</>}
      </div>
      {p.after && !typed ? <Below render={p.after} pick={pick} /> : null}
      {typed ? (
        <span role="status" style={spoken}>
          {t(`${rows.length - (created === null ? 0 : 1)} found`, `${rows.length - (created === null ? 0 : 1)} نتيجة`)}
          {created === null ? "" : `, ${rows[created]!.option.label}`}
        </span>
      ) : null}
    </div>
  ) : null;

  if (held || driven !== undefined) return panel;
  return (
    <div ref={root} className="choice" onBlur={leave}>
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-label={p.label}
        aria-haspopup="listbox"
        aria-expanded={shown}
        aria-controls={shown ? `${id}-list` : undefined}
        aria-activedescendant={shown && !searchable ? focused : undefined}
        className="pick"
        onMouseDown={(event) => { if (field?.current && document.activeElement === field.current) event.preventDefault(); }}
        onClick={() => shown ? close() : show()}
        onKeyDown={keys}
      >
        {p.button}
      </button>
      {panel}
    </div>
  );
}

export function Choice<T>({ value, onChange, ...p }: Shared<T> & Single<T> & { value: T | undefined; onChange: (value: T) => void }) {
  const chosen = (option: T) => value !== undefined && same(option, value);
  return <Dropdown {...p} chosen={chosen} pick={(option) => { if (!chosen(option)) onChange(option); }} />;
}

export function ChoiceMany<T>({ values, onChange, ...p }: Shared<T> & { values: T[]; onChange: (values: T[]) => void }) {
  const chosen = (option: T) => values.some((value) => same(value, option));
  return (
    <Dropdown {...p} many chosen={chosen}
      pick={(option) => onChange(chosen(option) ? values.filter((value) => !same(value, option)) : [...values, option])} />
  );
}

// One list over several facets: each has its own tick, and picking one closes the list.
export function ChoiceAmong<T>({ values, onPick, ...p }: Shared<T> & { values: T[]; onPick: (value: T) => void }) {
  return <Dropdown {...p} chosen={(option) => values.some((value) => same(value, option))} pick={onPick} />;
}

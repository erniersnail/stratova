"use client";

import { useEffect, useRef, useState } from "react";

export interface SymbolOption {
  symbol: string;
}

interface SymbolComboboxProps {
  name?: string;
  defaultValue?: string;
  required?: boolean;
  placeholder?: string;
}

export default function SymbolCombobox({
  name = "symbol",
  defaultValue = "",
  required = true,
  placeholder = "Search NSE symbol (e.g. TIINDIA)",
}: SymbolComboboxProps) {
  const [options, setOptions] = useState<SymbolOption[]>([]);
  const [query, setQuery] = useState(defaultValue.toUpperCase());
  const [debouncedQuery, setDebouncedQuery] = useState(defaultValue.toUpperCase());
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim().toUpperCase());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();

    fetch(`/api/admin/nse-symbols?q=${encodeURIComponent(debouncedQuery)}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { items?: SymbolOption[] } | null) => {
        if (Array.isArray(data?.items)) {
          setOptions(data.items);
          setActiveIndex(0);
        }
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          setOptions([]);
        }
      });

    return () => controller.abort();
  }, [debouncedQuery, open]);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  function selectOption(symbol: string) {
    const upper = symbol.toUpperCase();
    setQuery(upper);
    setDebouncedQuery(upper);
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (options.length ? (prev + 1) % options.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (options.length ? (prev - 1 + options.length) % options.length : 0));
    } else if (e.key === "Enter" && options[activeIndex]) {
      e.preventDefault();
      selectOption(options[activeIndex].symbol);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <input
        type="text"
        name={name}
        value={query}
        required={required}
        autoComplete="off"
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQuery(e.target.value.toUpperCase());
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        className="mt-1 w-full rounded border border-border bg-background px-3 py-2 text-sm uppercase"
      />

      {open && options.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-30 mt-1 max-h-60 w-full overflow-auto rounded-md border border-border bg-surface py-1 shadow-lg"
        >
          {options.map((item, idx) => (
            <li key={item.symbol}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => selectOption(item.symbol)}
                className={`flex w-full items-center px-3 py-2 text-left text-sm ${
                  idx === activeIndex ? "bg-surface-hover text-foreground" : "text-secondary"
                }`}
              >
                <span className="font-medium text-foreground">{item.symbol}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

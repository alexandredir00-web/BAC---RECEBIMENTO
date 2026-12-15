import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { RouteClientItem, RouteEntry } from '../types';
import { normalizeName } from '../utils/storage';

export interface ClientSuggestionItem {
  key: string;
  codigoCliente: string;
  nomeCliente: string;
  isPaidOnDate: boolean;
}

interface ClientAutocompleteInputProps {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onSelectClient: (client: {
    codigoCliente: string;
    nomeCliente: string;
  }) => void;
  routeClients: RouteClientItem[];
  entries: RouteEntry[];
  activeDate: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  inputClassName?: string;
}

export const ClientAutocompleteInput: React.FC<
  ClientAutocompleteInputProps
> = ({
  id,
  value,
  onChange,
  onSelectClient,
  routeClients,
  entries,
  activeDate,
  disabled = false,
  required = false,
  placeholder = 'Digite ao menos 2 letras ou código do cliente...',
  inputClassName,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Deduplicate clients across routeClients and historical entries
  const catalog = useMemo(() => {
    const map = new Map<string, ClientSuggestionItem>();

    const paidSet = new Set<string>();
    for (const e of entries) {
      if (!activeDate || e.dataRota === activeDate) {
        paidSet.add(normalizeName(e.nomeCliente));
      }
    }

    for (const c of routeClients) {
      const name = c.nomeCliente.trim();
      const code = c.codigoCliente.trim();
      if (!name) continue;
      const normName = normalizeName(name);
      const existing = map.get(normName);
      if (!existing || (!existing.codigoCliente && code)) {
        map.set(normName, {
          key: `rc-${c.id}-${normName}`,
          codigoCliente: code,
          nomeCliente: name,
          isPaidOnDate: paidSet.has(normName),
        });
      }
    }

    for (const e of entries) {
      const name = e.nomeCliente.trim();
      const code = e.codigoCliente.trim();
      if (!name) continue;
      const normName = normalizeName(name);
      const existing = map.get(normName);
      if (!existing || (!existing.codigoCliente && code)) {
        map.set(normName, {
          key: `ent-${normName}`,
          codigoCliente: code,
          nomeCliente: name,
          isPaidOnDate: paidSet.has(normName),
        });
      }
    }

    return Array.from(map.values()).sort((a, b) =>
      a.nomeCliente.localeCompare(b.nomeCliente, 'pt-BR')
    );
  }, [routeClients, entries, activeDate]);

  // Only show matches when user types >= 2 characters (name or code)
  const suggestions = useMemo(() => {
    const trimmed = value.trim();
    if (trimmed.length < 2) return [];

    const qNorm = normalizeName(trimmed);
    const qRaw = trimmed.toLowerCase();

    const matched: ClientSuggestionItem[] = [];
    for (const item of catalog) {
      const nameMatch = normalizeName(item.nomeCliente).includes(qNorm);
      const codeMatch =
        item.codigoCliente.trim().toLowerCase().includes(qRaw) &&
        item.codigoCliente.trim().length > 0;
      if (nameMatch || codeMatch) {
        matched.push(item);
        if (matched.length >= 25) break;
      }
    }
    return matched;
  }, [catalog, value]);

  // Close when clicking/tapping outside
  useEffect(() => {
    const handleOutside = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const showDropdown =
    isOpen && !disabled && value.trim().length >= 2 && suggestions.length > 0;

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={120}
          value={value}
          disabled={disabled}
          required={required}
          placeholder={placeholder}
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          onFocus={() => {
            if (value.trim().length >= 2) {
              setIsOpen(true);
            }
          }}
          onChange={(e) => {
            const next = e.target.value;
            onChange(next);
            setIsOpen(next.trim().length >= 2);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setIsOpen(false);
            }
          }}
          className={
            inputClassName ||
            'w-full min-h-[48px] pl-3.5 pr-9 rounded-xl border border-neutral-300 bg-white text-neutral-900 text-base placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#b58938] focus:border-[#b58938] disabled:bg-neutral-100'
          }
        />
        <Search
          className="w-4 h-4 text-neutral-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
      </div>

      {showDropdown && (
        <ul
          role="listbox"
          className="absolute left-0 right-0 top-full mt-1 z-40 max-h-60 overflow-y-auto rounded-xl border border-neutral-300 bg-white shadow-xl divide-y divide-neutral-100"
        >
          {suggestions.map((item) => (
            <li key={item.key} role="option" aria-selected={false}>
              <button
                type="button"
                onMouseDown={(e) => {
                  // Prevent input blur before selection completes on desktop/mobile
                  e.preventDefault();
                }}
                onClick={() => {
                  onSelectClient({
                    codigoCliente: item.codigoCliente,
                    nomeCliente: item.nomeCliente,
                  });
                  setIsOpen(false);
                }}
                className="w-full px-3.5 py-2.5 text-left hover:bg-amber-50 active:bg-amber-100 transition-colors flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <span className="text-sm font-semibold text-neutral-900 block truncate">
                    {item.nomeCliente}
                  </span>
                  {item.codigoCliente && (
                    <span className="text-[11px] font-mono-tabular text-neutral-500">
                      Cód. {item.codigoCliente}
                    </span>
                  )}
                </div>
                {item.isPaidOnDate && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                    <Check className="w-3 h-3" />
                    Lançado
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

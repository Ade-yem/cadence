/** @file Days and rosters: choosing a day, and who works when. */
import React from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Button } from './actions.js';

const move = (day: string, by: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
};

/** One day, with the days either side a tap away. Every day is `YYYY-MM-DD`. */
export function DayField({
  label = 'Day',
  value,
  today,
  max,
  onChange,
}: {
  label?: string;
  value: string;
  today: string;
  /** The last day that can be chosen. Pass `today` where nothing lies ahead. */
  max?: string;
  onChange: (day: string) => void;
}): React.ReactElement {
  const arrow = (name: string, Icon: typeof ChevronLeft, by: number) => (
    <button
      type="button"
      className="cd-btn is-icon"
      aria-label={name}
      disabled={by > 0 && max !== undefined && value >= max}
      onClick={() => onChange(move(value, by))}
    >
      <Icon size={18} aria-hidden="true" />
    </button>
  );
  return (
    <div className="cd-day" role="group" aria-label={label}>
      {arrow('Previous day', ChevronLeft, -1)}
      <input
        type="date"
        aria-label={label}
        value={value}
        max={max}
        onChange={(event) => {
          const day = event.target.value;
          // A half-typed date is empty; keep the day on screen until it is whole.
          if (day && (!max || day <= max)) onChange(day);
        }}
      />
      {arrow('Next day', ChevronRight, 1)}
      {value !== today && <Button onClick={() => onChange(today)}>Today</Button>}
    </div>
  );
}

export interface RosterColumn {
  key: string;
  label: string;
  /** Such as "7:00 am to 5:00 pm". */
  detail?: string;
}
export interface RosterRow {
  id: string;
  label: string;
  /** Who has each column's shift. A missing one is open. */
  people: Record<string, string | undefined>;
}

/** Who works when, one row per department. An open shift is a dashed box that asks to be filled. */
export function Roster({
  label,
  rowHeading,
  columns,
  rows,
  onOpen,
}: {
  label: string;
  rowHeading: string;
  columns: readonly RosterColumn[];
  rows: readonly RosterRow[];
  /** Assigns or changes a shift. Leave out to only show it. */
  onOpen?: (rowId: string, columnKey: string) => void;
}): React.ReactElement {
  return (
    <table className="cd-roster" aria-label={label}>
      <thead>
        <tr>
          <th scope="col">{rowHeading}</th>
          {columns.map((column) => (
            <th key={column.key} scope="col">
              {column.label}
              {column.detail && <small>{column.detail}</small>}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id}>
            <th scope="row">{row.label}</th>
            {columns.map((column) => {
              const person = row.people[column.key];
              const slot = `${row.label}, ${column.label.toLowerCase()}`;
              const face = person && (
                <>
                  <span className="cd-face" aria-hidden="true">
                    {person[0]?.toUpperCase()}
                  </span>
                  {person}
                </>
              );
              return (
                <td key={column.key} data-heading={column.label}>
                  {onOpen ? (
                    <button
                      type="button"
                      className={`cd-slot${person ? '' : ' is-open'}`}
                      aria-label={person ? `Change ${slot}: ${person}` : `Assign ${slot}`}
                      onClick={() => onOpen(row.id, column.key)}
                    >
                      {face || (
                        <>
                          <Plus size={16} aria-hidden="true" />
                          Assign
                        </>
                      )}
                    </button>
                  ) : (
                    <span className="cd-slot">{face || 'Nobody yet'}</span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

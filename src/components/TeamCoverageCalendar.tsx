import { useCallback, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  CalendarDays,
  Clock,
  Filter,
  RotateCcw,
} from 'lucide-react';
import { formatDate, getSubtypeLabel } from '../lib/constants';
import { StatusBadge } from './StatusBadges';
import {
  TearOffCalendar,
  type CalendarNotes,
  type NoteColor,
} from './ui/tear-off-calendar';
import type { FormRequest } from '../types/database';

interface TeamCoverageCalendarProps {
  requests: FormRequest[];
  onInspect: (req: FormRequest) => void;
}

const CUSTOM_NOTES_STORAGE_KEY = 'mediq-team-calendar-custom-notes-v1';

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function getRequestDateRange(r: FormRequest): { start: string; end: string } | null {
  const start = r.start_date?.slice(0, 10);
  if (!start) return null;
  const end =
    (r.end_date?.slice(0, 10) || start) >= start ? r.end_date?.slice(0, 10) || start : start;
  return { start, end };
}

function loadCustomNotes(): CalendarNotes {
  try {
    const raw = localStorage.getItem(CUSTOM_NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CalendarNotes;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function TeamCoverageCalendar({ requests, onInspect }: TeamCoverageCalendarProps) {
  const now = new Date();
  const todayIso = toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());

  const [cursorMonthDate, setCursorMonthDate] = useState<Date>(
    () => new Date(now.getFullYear(), now.getMonth(), 1)
  );
  const [typeFilter, setTypeFilter] = useState<'all' | 'leave' | 'official_business' | 'pending'>(
    'all'
  );
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [selectedIso, setSelectedIso] = useState<string>(todayIso);
  const [customNotes, setCustomNotes] = useState<CalendarNotes>(loadCustomNotes);

  const cursorYear = cursorMonthDate.getFullYear();
  const cursorMonth = cursorMonthDate.getMonth();

  const calendarEvents = useMemo(() => {
    return requests.filter((r) => {
      if (r.request_type !== 'leave' && r.request_type !== 'official_business') return false;
      if (['draft', 'cancelled', 'rejected'].includes(r.status)) return false;
      if (!r.start_date) return false;
      return true;
    });
  }, [requests]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const r of calendarEvents) {
      if (r.employee?.department) set.add(r.employee.department);
    }
    return Array.from(set).sort();
  }, [calendarEvents]);

  const filteredEvents = useMemo(() => {
    return calendarEvents.filter((r) => {
      if (deptFilter !== 'all' && r.employee?.department !== deptFilter) return false;
      if (typeFilter === 'leave' && r.request_type !== 'leave') return false;
      if (typeFilter === 'official_business' && r.request_type !== 'official_business')
        return false;
      if (
        typeFilter === 'pending' &&
        !['pending', 'hr_endorsed', 'accounting_verified', 'needs_revision'].includes(r.status)
      ) {
        return false;
      }
      return true;
    });
  }, [calendarEvents, deptFilter, typeFilter]);

  const { eventsByDate, conflictsByDate, monthStats, scheduleNotes } = useMemo(() => {
    const map = new Map<string, FormRequest[]>();

    for (const req of filteredEvents) {
      const range = getRequestDateRange(req);
      if (!range) continue;

      const cur = new Date(`${range.start}T00:00:00`);
      const stop = new Date(`${range.end}T00:00:00`);
      // Guard against runaway multi-year spans
      let guard = 0;
      while (cur <= stop && guard < 90) {
        const key = toIsoDate(cur.getFullYear(), cur.getMonth(), cur.getDate());
        const arr = map.get(key) ?? [];
        arr.push(req);
        map.set(key, arr);
        cur.setDate(cur.getDate() + 1);
        guard += 1;
      }
    }

    // Detect department coverage overlaps (2+ distinct employees in the same department out on the same day)
    const conflicts = new Map<string, string[]>();
    for (const [iso, list] of map.entries()) {
      const byDept = new Map<string, Set<string>>();
      for (const req of list) {
        const dept = req.employee?.department || 'Operations';
        const set = byDept.get(dept) ?? new Set<string>();
        set.add(req.employee_id);
        byDept.set(dept, set);
      }
      const overlappingDepts: string[] = [];
      for (const [dept, empSet] of byDept.entries()) {
        if (empSet.size >= 2) overlappingDepts.push(`${dept} (${empSet.size})`);
      }
      if (overlappingDepts.length > 0) {
        conflicts.set(iso, overlappingDepts);
      }
    }

    // Auto-generate sticky notes from live Leave & Field/OB schedule
    const generatedNotes: CalendarNotes = {};
    for (const [iso, list] of map.entries()) {
      const hasOverlap = conflicts.has(iso);
      const hasPending = list.some((r) => !['approved', 'paid'].includes(r.status));
      const allOb = list.every((r) => r.request_type === 'official_business');

      const color: NoteColor = hasOverlap
        ? 'pink'
        : hasPending
          ? 'yellow'
          : allOb
            ? 'mint'
            : 'sky';

      const summaryParts = list.slice(0, 2).map((r) => {
        const first = (r.employee?.full_name || 'Staff').split(/\s+/)[0];
        const tag = r.request_type === 'leave' ? 'Leave' : 'OB';
        return `${first} (${tag})`;
      });
      const extra = list.length > 2 ? ` +${list.length - 2}` : '';
      const prefix = hasOverlap ? '⚠ ' : '';
      generatedNotes[iso] = {
        text: `${prefix}${summaryParts.join(', ')}${extra}`.slice(0, 82),
        color,
      };
    }

    const daysInMonth = new Date(cursorYear, cursorMonth + 1, 0).getDate();
    const monthStart = toIsoDate(cursorYear, cursorMonth, 1);
    const monthEnd = toIsoDate(cursorYear, cursorMonth, daysInMonth);
    const inMonthEvents = filteredEvents.filter((r) => {
      const range = getRequestDateRange(r);
      return Boolean(range && range.end >= monthStart && range.start <= monthEnd);
    });

    let conflictDaysInMonth = 0;
    for (const iso of conflicts.keys()) {
      if (iso >= monthStart && iso <= monthEnd) conflictDaysInMonth += 1;
    }

    return {
      eventsByDate: map,
      conflictsByDate: conflicts,
      scheduleNotes: generatedNotes,
      monthStats: {
        leaveCount: inMonthEvents.filter((r) => r.request_type === 'leave').length,
        obCount: inMonthEvents.filter((r) => r.request_type === 'official_business').length,
        pendingCount: inMonthEvents.filter((r) =>
          ['pending', 'hr_endorsed', 'accounting_verified'].includes(r.status)
        ).length,
        conflictDaysInMonth,
      },
    };
  }, [cursorYear, cursorMonth, filteredEvents]);

  // Combine live schedule notes + user-pinned custom notes (user edits override a day cleanly)
  const mergedNotes = useMemo<CalendarNotes>(() => {
    return {
      ...scheduleNotes,
      ...customNotes,
    };
  }, [scheduleNotes, customNotes]);

  const handleNotesChange = useCallback(
    (nextAll: CalendarNotes) => {
      setCustomNotes((prev) => {
        const nextCustom = { ...prev };
        const allKeys = new Set([...Object.keys(nextAll), ...Object.keys(mergedNotes)]);
        for (const key of allKeys) {
          const nextVal = nextAll[key];
          const baseVal = scheduleNotes[key];
          if (!nextVal) {
            delete nextCustom[key];
          } else if (
            !baseVal ||
            baseVal.text !== nextVal.text ||
            (baseVal.color ?? 'yellow') !== (nextVal.color ?? 'yellow')
          ) {
            nextCustom[key] = nextVal;
          }
        }
        try {
          localStorage.setItem(CUSTOM_NOTES_STORAGE_KEY, JSON.stringify(nextCustom));
        } catch {
          // ignore storage errors
        }
        return nextCustom;
      });
    },
    [mergedNotes, scheduleNotes]
  );

  const selectedDayEvents = eventsByDate.get(selectedIso) ?? [];
  const selectedDayConflicts = conflictsByDate.get(selectedIso) ?? [];
  const customNoteCount = Object.keys(customNotes).length;

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-[20px] border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
              On Leave (Month)
            </span>
            <CalendarDays className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-[var(--foreground)] tabular-nums">
            {monthStats.leaveCount}
          </p>
        </div>
        <div className="rounded-[20px] border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
              Field / OB (Month)
            </span>
            <Briefcase className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-[var(--foreground)] tabular-nums">
            {monthStats.obCount}
          </p>
        </div>
        <div className="rounded-[20px] border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
              Pending Approval
            </span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-1.5 text-2xl font-extrabold text-[var(--fy-amber)] tabular-nums">
            {monthStats.pendingCount}
          </p>
        </div>
        <div className="rounded-[20px] border border-[var(--border)] bg-[var(--card)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
              Overlap Days
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${
                monthStats.conflictDaysInMonth > 0 ? 'text-rose-500' : 'text-emerald-500'
              }`}
            />
          </div>
          <p
            className={`mt-1.5 text-2xl font-extrabold tabular-nums ${
              monthStats.conflictDaysInMonth > 0
                ? 'text-[var(--fy-rose)]'
                : 'text-emerald-500'
            }`}
          >
            {monthStats.conflictDaysInMonth}
          </p>
        </div>
      </div>

      {/* Filter & Sticky-Note Legend Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[var(--border)] bg-[var(--card)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--muted)] p-0.5 text-xs">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'leave', label: 'Leave' },
                { id: 'official_business', label: 'Field / OB' },
                { id: 'pending', label: 'Pending' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`cursor-pointer rounded-full px-3 py-1 font-semibold transition ${
                  typeFilter === t.id
                    ? 'bg-[var(--primary)] text-[var(--primary-foreground)] shadow-xs'
                    : 'text-[var(--muted-foreground)] hover:text-[var(--foreground)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--muted)] px-3 py-1.5">
            <Filter className="h-3.5 w-3.5 text-[var(--muted-foreground)]" />
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="cursor-pointer bg-transparent text-xs font-semibold text-[var(--foreground)] focus:outline-none"
            >
              <option value="all" className="bg-[var(--card)] text-[var(--foreground)]">
                All Departments
              </option>
              {departments.map((d) => (
                <option key={d} value={d} className="bg-[var(--card)] text-[var(--foreground)]">
                  {d}
                </option>
              ))}
            </select>
          </div>

          {customNoteCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setCustomNotes({});
                try {
                  localStorage.removeItem(CUSTOM_NOTES_STORAGE_KEY);
                } catch {
                  // ignore
                }
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1.5 text-[11px] font-semibold text-[var(--muted-foreground)] transition hover:border-[var(--ring)] hover:text-[var(--foreground)]"
              title="Clear custom pinned notes"
            >
              <RotateCcw className="h-3 w-3" />
              Reset {customNoteCount} Custom {customNoteCount === 1 ? 'Note' : 'Notes'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium text-[var(--muted-foreground)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#9bcdff]" />
            Leave
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#8ee5b0]" />
            Field / OB
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#ffd83d]" />
            Pending
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#ff9dc3]" />
            Dept Overlap
          </span>
        </div>
      </div>

      {/* Interactive Tear-Off Calendar */}
      <div className="py-1">
        <TearOffCalendar
          notes={mergedNotes}
          onNotesChange={handleNotesChange}
          onDaySelect={setSelectedIso}
          onMonthChange={(m) => setCursorMonthDate(m)}
          accent="#1f4fa8"
          className="max-w-none"
        />
        <p className="mt-2.5 text-center text-xs text-[var(--muted-foreground)]">
          Grab any edge of the sheet and pull down to tear off the month — or click any date to zoom
          in, inspect schedule notes, or pin your own reminder.
        </p>
      </div>

      {/* Selected Day Agenda Detail Panel */}
      <div className="rounded-[24px] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold tracking-wider text-[var(--muted-foreground)] uppercase">
              Daily Coverage Breakdown
            </p>
            <h4 className="mt-0.5 text-base font-bold text-[var(--foreground)]">
              {formatDate(selectedIso)} · {selectedDayEvents.length}{' '}
              {selectedDayEvents.length === 1 ? 'Team Member' : 'Team Members'} Scheduled Out
            </h4>
          </div>
          {selectedDayConflicts.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--fy-rose-bg)] px-3 py-1 text-xs font-bold text-[var(--fy-rose)]">
              <AlertTriangle className="h-3.5 w-3.5" />
              Coverage Overlap: {selectedDayConflicts.join(', ')}
            </span>
          )}
        </div>

        {selectedDayEvents.length === 0 ? (
          <p className="mt-3 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--muted)] px-4 py-5 text-center text-xs text-[var(--muted-foreground)]">
            Full team attendance — no Leave or Official Business filings on {formatDate(selectedIso)}.
          </p>
        ) : (
          <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {selectedDayEvents.map((req) => {
              const isLeave = req.request_type === 'leave';
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => onInspect(req)}
                  className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--muted)] p-3.5 text-left transition hover:border-[var(--ring)] hover:bg-[var(--accent)]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isLeave
                            ? 'bg-sky-500/20 text-sky-400'
                            : 'bg-emerald-500/20 text-emerald-400'
                        }`}
                      >
                        {isLeave ? 'Leave' : 'Official Business'}
                      </span>
                      <span className="font-mono text-[10.5px] font-bold text-[var(--muted-foreground)]">
                        {req.reference_no}
                      </span>
                    </div>
                    <p className="mt-1.5 truncate text-sm font-bold text-[var(--foreground)]">
                      {req.employee?.full_name ?? 'Employee'}{' '}
                      <span className="font-normal text-[var(--muted-foreground)]">
                        · {req.employee?.department ?? 'Operations'}
                      </span>
                    </p>
                    <p className="mt-0.5 truncate text-xs text-[var(--muted-foreground)]">
                      {getSubtypeLabel(req.request_type, req.subtype)} — {req.title}
                    </p>
                    {req.destination && (
                      <p className="mt-0.5 text-[11px] font-medium text-emerald-500">
                        Location: {req.destination}
                      </p>
                    )}
                    {req.metadata?.cover_person && (
                      <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                        Reliever: {req.metadata.cover_person}
                      </p>
                    )}
                  </div>
                  <div className="shrink-0">
                    <StatusBadge status={req.status} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

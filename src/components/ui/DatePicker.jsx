import { useEffect, useRef, useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const parseLocalYMD = (value) => {
  if (typeof value !== 'string') return null;
  const parts = value.split('-').map((part) => Number(part));
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return null;
  const [year, month, day] = parts;
  if (month < 1 || month > 12 || day < 1) return null;
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
};

const formatLocalYMD = (date) => {
  if (!date) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const friendlyLocal = (date) => {
  if (!date) return '';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
};

const numericLocal = (date) => {
  if (!date) return '';
  return `${String(date.getMonth() + 1).padStart(2, '0')}/${String(date.getDate()).padStart(2, '0')}/${date.getFullYear()}`;
};

const localToday = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

const daysInMonth = (year, month) => new Date(year, month + 1, 0).getDate();

export default function DatePicker({
  id,
  value,
  onChange,
  maxDate,
  minDate,
  highlightedDates = [],
  placeholder = 'Select date',
  disabled = false,
  ariaLabel,
  ariaInvalid,
  ariaDescribedBy,
  className = '',
  triggerClassName = '',
  triggerContentClassName = '',
  triggerDateFormat = 'long',
}) {
  const shouldReduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const containerRef = useRef(null);

  const selected = parseLocalYMD(value);
  const today = localToday();
  const todayYMD = formatLocalYMD(today);

  const [viewYear, setViewYear] = useState(() => {
    if (selected) return selected.getFullYear();
    return today.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState(() => {
    if (selected) return selected.getMonth();
    return today.getMonth();
  });

  const highlightedSet = new Set(
    (Array.isArray(highlightedDates) ? highlightedDates : []).map((d) => String(d))
  );

  const maxDateObj = parseLocalYMD(maxDate);
  const minDateObj = parseLocalYMD(minDate);
  const minDateYMD = minDateObj ? formatLocalYMD(minDateObj) : '';
  const maxDateYMD = maxDateObj ? formatLocalYMD(maxDateObj) : '';

  const inBounds = (dateObj) => {
    if (!dateObj) return false;
    const ymd = formatLocalYMD(dateObj);
    if (maxDateYMD && ymd > maxDateYMD) return false;
    if (minDateYMD && ymd < minDateYMD) return false;
    return true;
  };

  const handleSelect = (dateObj) => {
    if (!dateObj || !inBounds(dateObj)) return;
    onChange(formatLocalYMD(dateObj));
    setOpen(false);
    triggerRef.current?.focus();
  };

  const handleToday = () => {
    if (!inBounds(today)) return;
    handleSelect(today);
  };

  const blankDays = new Date(viewYear, viewMonth, 1).getDay();
  const totalDays = daysInMonth(viewYear, viewMonth);
  const prevMonthLastYMD = formatLocalYMD(new Date(viewYear, viewMonth, 0));
  const nextMonthFirstYMD = formatLocalYMD(new Date(viewYear, viewMonth + 1, 1));
  const isPrevMonthDisabled = Boolean(minDateYMD) && prevMonthLastYMD < minDateYMD;
  const isNextMonthDisabled = Boolean(maxDateYMD) && nextMonthFirstYMD > maxDateYMD;

  const prevMonth = () => {
    if (isPrevMonthDisabled) return;
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((prev) => prev - 1);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const nextMonth = () => {
    if (isNextMonthDisabled) return;
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  useEffect(() => {
    const handleOutside = (event) => {
      if (
        open &&
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (open && event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const triggerValue = value
    ? (triggerDateFormat === 'numeric' ? numericLocal(parseLocalYMD(value)) : friendlyLocal(parseLocalYMD(value)))
    : '';
  const isTodayDisabled = !inBounds(today);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid}
        aria-describedby={ariaDescribedBy}
        disabled={disabled}
        onClick={() => {
          if (selected) {
            setViewYear(selected.getFullYear());
            setViewMonth(selected.getMonth());
          }
          setOpen((prev) => !prev);
        }}
        className={`${triggerClassName || 'w-full px-4 py-3 rounded-lg border border-border-default bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:border-red-500 focus:ring-2 focus:ring-red-500/15 transition-colors'} ${
          disabled ? 'opacity-60 cursor-not-allowed' : ''
        }`}
      >
        <span className={`flex items-center justify-between gap-2 ${triggerContentClassName}`}>
          <span className={`tabular-nums truncate ${value ? 'text-text-primary' : 'text-text-muted'}`}>
            {triggerValue || placeholder}
          </span>
          <Calendar className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        </span>
      </button>

      <AnimatePresence>
        {open ? (
          <Motion.div
            ref={popoverRef}
            key="datepicker-popover"
            initial={shouldReduce ? {} : { opacity: 0, y: -6 }}
            animate={shouldReduce ? {} : { opacity: 1, y: 0 }}
            exit={shouldReduce ? {} : { opacity: 0, y: -6 }}
            transition={shouldReduce ? undefined : { duration: 0.15 }}
            className="absolute left-0 top-full mt-2 w-[18rem] rounded-2xl border border-border-subtle bg-surface p-3.5 shadow-2xl z-50"
            role="dialog"
            aria-modal="true"
            aria-label="Select a date"
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <button
                type="button"
                aria-label="Previous month"
                disabled={isPrevMonthDisabled}
                onClick={prevMonth}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-text-secondary"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="text-sm font-semibold tabular-nums text-text-primary">
                {MONTHS[viewMonth]} {viewYear}
              </span>
              <button
                type="button"
                aria-label="Next month"
                disabled={isNextMonthDisabled}
                onClick={nextMonth}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-subtle hover:text-text-primary transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-text-secondary"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 mb-2">
              {WEEKDAYS.map((wd) => (
                <div key={wd} className="text-center text-[10px] font-semibold uppercase tracking-wide text-text-muted">
                  {wd}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: blankDays }).map((_, i) => (
                <div key={`blank-${i}`} className="h-9 w-9" />
              ))}
              {Array.from({ length: totalDays }, (_, i) => {
                const day = i + 1;
                const dateObj = new Date(viewYear, viewMonth, day);
                const ymd = formatLocalYMD(dateObj);
                const isSelected = selected ? formatLocalYMD(selected) === ymd : false;
                const isToday = ymd === todayYMD;
                const isLogged = highlightedSet.has(ymd);
                const disabledDay = !inBounds(dateObj);
                const friendly = friendlyLocal(dateObj);
                return (
                  <button
                    key={ymd}
                    type="button"
                    aria-label={`Select ${friendly}`}
                    aria-pressed={isSelected}
                    disabled={disabledDay}
                    onClick={() => handleSelect(dateObj)}
                    className={`h-9 w-9 rounded-xl text-sm tabular-nums transition-colors flex items-center justify-center relative ${
                      isSelected
                        ? 'bg-red-600 text-white font-semibold shadow-sm'
                        : isToday
                          ? 'ring-1 ring-red-500/45 font-semibold text-text-primary hover:bg-surface-muted'
                          : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary'
                    } ${disabledDay ? 'opacity-30 cursor-not-allowed' : ''}`}
                  >
                    {day}
                    {isLogged ? (
                      <span
                        aria-hidden="true"
                        className={`absolute bottom-1 left-1/2 h-1 w-1 rounded-full -translate-x-1/2 ${
                          isSelected ? 'bg-white' : 'bg-red-500'
                        }`}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="mt-3 pt-3 border-t border-border-subtle flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Jump to today"
                disabled={isTodayDisabled}
                onClick={handleToday}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-accent transition-colors hover:bg-surface-subtle disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Today
              </button>
              <button
                type="button"
                aria-label="Close date picker"
                onClick={() => {
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-text-secondary border border-border-default transition-colors hover:bg-surface-muted hover:text-text-primary"
              >
                Close
              </button>
            </div>
          </Motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

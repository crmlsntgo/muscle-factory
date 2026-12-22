import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion as Motion, useReducedMotion } from 'motion/react';
import { Check, ChevronDown } from 'lucide-react';

const activeDescendantId = (listboxId, index) => `${listboxId}-option-${index}`;

export default function FilterSelect({
  value,
  onChange,
  options = [],
  ariaLabel,
  icon: Icon,
  placeholder,
  disabled = false,
  align = 'left',
  placement = 'auto',
  minMenuWidth = 156,
  className,
  id,
}) {
  const shouldReduce = useReducedMotion();
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(null);
  const [opensUp, setOpensUp] = useState(false);
  const [menuStyle, setMenuStyle] = useState({});
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const generatedId = useId();
  const listboxId = useMemo(() => id || `filter-select-${generatedId}`, [id, generatedId]);

  const selectedLabel = useMemo(() => {
    const matched = options.find((option) => option.value === value && !option.disabled);
    if (matched) return matched.label;
    if (placeholder) return placeholder;
    const fallback = options.find((option) => option.value === value);
    return fallback ? fallback.label : '';
  }, [options, value, placeholder]);

  const enabledIndexes = useMemo(
    () => options.map((option, index) => (option.disabled ? -1 : index)).filter((index) => index >= 0),
    [options]
  );

  const selectedEnabledIndex = useMemo(() => {
    const matched = options.findIndex((option) => option.value === value && !option.disabled);
    return matched >= 0 ? matched : enabledIndexes[0] ?? null;
  }, [options, value, enabledIndexes]);

  const openMenu = () => {
    if (disabled) return;
    const triggerRect = triggerRef.current?.getBoundingClientRect();
    if (!triggerRect) return;
    const viewportH = window.innerHeight;
    const spaceBelow = viewportH - triggerRect.bottom;
    const spaceAbove = triggerRect.top;
    let upward = false;
    if (placement === 'top') upward = true;
    else if (placement === 'bottom') upward = false;
    else upward = spaceBelow < 210 && spaceAbove > spaceBelow;
    setOpensUp(upward);
    setActiveIndex(selectedEnabledIndex);
    const width = Math.max(triggerRect.width, minMenuWidth);
    let left = align === 'right' ? triggerRect.right - width : triggerRect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    const gap = 6;
    const top = upward ? triggerRect.top - gap : triggerRect.bottom + gap;
    setMenuStyle({ width, left, top });
    setIsOpen(true);
  };

  const closeMenu = (restoreFocus = true) => {
    setIsOpen(false);
    setActiveIndex(null);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const selectOption = (option) => {
    if (option.disabled) return;
    onChange(option.value);
    closeMenu(true);
  };

  const handleTriggerClick = () => {
    if (disabled) return;
    if (isOpen) {
      closeMenu(true);
      return;
    }
    openMenu();
  };

  const handleTriggerKeyDown = (event) => {
    if (disabled) return;
    if (isOpen) {
      handleMenuKeyDown(event);
      return;
    }
    if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      openMenu();
    }
  };

  const handleMenuKeyDown = (event) => {
    if (!isOpen) return;
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'Enter', ' ', 'Escape', 'Tab'];
    if (!keys.includes(event.key)) return;
    if (event.key === 'Tab') {
      closeMenu(false);
      return;
    }
    event.preventDefault();
    if (event.key === 'Escape') {
      closeMenu(true);
      return;
    }
    if (event.key === 'Tab') {
      closeMenu(true);
      return;
    }
    if (event.key === 'ArrowDown') {
      setActiveIndex((prev) => {
        const current = prev ?? selectedEnabledIndex;
        const enabled = enabledIndexes.filter((index) => index > current);
        const next = enabled.length ? enabled[0] : enabledIndexes[0];
        return next ?? current;
      });
      return;
    }
    if (event.key === 'ArrowUp') {
      setActiveIndex((prev) => {
        const current = prev ?? selectedEnabledIndex;
        const enabled = enabledIndexes.filter((index) => index < current);
        const next = enabled.length ? enabled[enabled.length - 1] : enabledIndexes[enabledIndexes.length - 1];
        return next ?? current;
      });
      return;
    }
    if (event.key === 'Home') {
      setActiveIndex(enabledIndexes[0] ?? null);
      return;
    }
    if (event.key === 'End') {
      setActiveIndex(enabledIndexes[enabledIndexes.length - 1] ?? null);
      return;
    }
    const active = activeIndex ?? selectedEnabledIndex;
    const option = options[active];
    if (option && !option.disabled) {
      selectOption(option);
    }
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    const reposition = () => {
      const nextRect = triggerRef.current?.getBoundingClientRect();
      if (!nextRect || !menuRef.current) return;
      const viewportH = window.innerHeight;
      const spaceBelow = viewportH - nextRect.bottom;
      const spaceAbove = nextRect.top;
      let upward = opensUp;
      if (placement === 'auto') upward = spaceBelow < 210 && spaceAbove > spaceBelow;
      setOpensUp(upward);
      const width = Math.max(nextRect.width, minMenuWidth);
      let left = align === 'right' ? nextRect.right - width : nextRect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
      const gap = 6;
      const top = upward ? nextRect.top - gap : nextRect.bottom + gap;
      setMenuStyle((prev) => ({ ...prev, width, left, top }));
    };
    const handleScroll = () => {
      const nextRect = triggerRef.current?.getBoundingClientRect();
      if (!nextRect) return;
      const inside =
        nextRect.top >= -10 && nextRect.bottom <= window.innerHeight + 10 && nextRect.left >= -10 && nextRect.right <= window.innerWidth + 10;
      if (!inside) {
        closeMenu(false);
        return;
      }
      reposition();
    };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', handleScroll, { capture: true });
    document.addEventListener('scroll', handleScroll, { capture: true });
    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', handleScroll, { capture: true });
      document.removeEventListener('scroll', handleScroll, { capture: true });
    };
    // reposition listeners
  }, [isOpen, opensUp, placement, align, minMenuWidth]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handlePointerDown = (event) => {
      const triggerHit = triggerRef.current?.contains(event.target);
      const menuHit = menuRef.current?.contains(event.target);
      if (triggerHit || menuHit) return;
      closeMenu(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || activeIndex == null) return undefined;
    const optionEl = document.getElementById(activeDescendantId(listboxId, activeIndex));
    optionEl?.scrollIntoView?.({ block: 'nearest' });
    return undefined;
  }, [isOpen, activeIndex, listboxId]);

  const chevronRotation = opensUp ? 'rotate-180' : 'rotate-0';

  return (
    <div className={`relative inline-flex ${className ?? ''}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        id={id ? `${id}-trigger` : undefined}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        className={`inline-flex items-center gap-1.5 rounded-full border border-border-default bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary whitespace-nowrap tabular-nums transition-colors ${
          isOpen ? 'border-red-500 ring-2 ring-red-500/25' : 'focus-visible:outline-none focus-visible:border-red-500 focus-visible:ring-2 focus-visible:ring-red-500/25'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
      >
        {Icon ? <Icon size={14} className="shrink-0 text-text-muted" aria-hidden="true" /> : null}
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-text-muted transition-transform duration-150 ${chevronRotation}`}
          aria-hidden="true"
        />
      </button>
      {typeof document !== 'undefined'
        ? createPortal(
            <AnimatePresence>
              {isOpen ? (
                <Motion.div
                  ref={menuRef}
                  id={listboxId}
                  role="listbox"
                  aria-label={ariaLabel}
                  aria-activedescendant={
                    activeIndex == null ? undefined : activeDescendantId(listboxId, activeIndex)
                  }
                  style={menuStyle}
                  className="fixed z-[350] rounded-xl border border-border-default bg-surface p-1 shadow-xl outline-none"
                  initial={shouldReduce ? { opacity: 0 } : { opacity: 0, y: opensUp ? 6 : -6, scale: 0.98 }}
                  animate={
                    shouldReduce ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1, transition: { duration: 0.12, ease: 'easeOut' } }
                  }
                  exit={
                    shouldReduce ? { opacity: 0 } : { opacity: 0, y: opensUp ? 6 : -6, scale: 0.98, transition: { duration: 0.12, ease: 'easeOut' } }
                  }
                  onKeyDown={handleMenuKeyDown}
                  tabIndex={-1}
                >
                  <div className="max-h-[260px] overflow-y-auto">
                    {options.map((option, index) => {
                      const isSelected = option.value === value && !option.disabled;
                      const isActive = activeIndex === index;
                      return (
                        <button
                          key={`${option.value}-${index}`}
                          type="button"
                          id={activeDescendantId(listboxId, index)}
                          role="option"
                          aria-selected={isSelected}
                          aria-disabled={Boolean(option.disabled)}
                          disabled={Boolean(option.disabled)}
                          onClick={() => selectOption(option)}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors tabular-nums ${
                            option.disabled
                              ? 'opacity-40 cursor-not-allowed'
                              : isActive || isSelected
                                ? isSelected
                                  ? 'bg-accent-subtle text-accent font-semibold'
                                  : 'bg-surface-muted text-text-primary'
                                : 'text-text-secondary hover:bg-surface-muted hover:text-text-primary'
                          }`}
                        >
                          <span className="truncate">{option.label}</span>
                          {isSelected ? <Check size={14} className="shrink-0 text-accent" aria-hidden="true" /> : null}
                        </button>
                      );
                    })}
                  </div>
                </Motion.div>
              ) : null}
            </AnimatePresence>,
            document.body
          )
        : null}
    </div>
  );
}

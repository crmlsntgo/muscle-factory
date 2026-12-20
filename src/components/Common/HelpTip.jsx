import { useEffect, useId, useRef, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { getGlossaryEntry } from '../../utils/glossary';

export default function HelpTip({ term, title, explanation, example }) {
  const entry = getGlossaryEntry(term);
  const resolvedTitle = title || entry?.title || 'this term';
  const resolvedExplanation = explanation || entry?.explanation || '';
  const resolvedExample = example || entry?.example || '';

  const [open, setOpen] = useState(false);
  const [align, setAlign] = useState('left');
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const tooltipId = useId();

  useEffect(() => {
    if (!open) return undefined;

    const handleOutside = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target) &&
        buttonRef.current &&
        !buttonRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    };

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const handleToggle = (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (!open && buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const viewportWidth = window.innerWidth || 0;
      setAlign(rect.left > viewportWidth * 0.62 ? 'right' : 'left');
    }
    setOpen((prev) => !prev);
  };

  if (!resolvedExplanation) return null;

  return (
    <span ref={containerRef} className="relative inline-flex shrink-0 align-middle">
      <button
        ref={buttonRef}
        type="button"
        onClick={handleToggle}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            handleToggle(event);
          }
        }}
        aria-label={`What is ${resolvedTitle}?`}
        aria-expanded={open}
        aria-controls={tooltipId}
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-text-muted transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        <HelpCircle size={15} aria-hidden="true" />
      </button>

      {open ? (
        <span
          id={tooltipId}
          role="tooltip"
          className={`absolute top-full z-[130] mt-1.5 w-64 max-w-[calc(100vw-1.5rem)] rounded-xl border border-border-subtle bg-surface p-3 text-left shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
          onClick={(event) => event.stopPropagation()}
        >
          <span className="block text-xs font-semibold text-text-primary">{resolvedTitle}</span>
          <span className="mt-1 block text-xs leading-relaxed text-text-secondary">
            {resolvedExplanation}
          </span>
          {resolvedExample ? (
            <span className="mt-1.5 block text-[11px] leading-relaxed text-text-muted">
              {resolvedExample}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}

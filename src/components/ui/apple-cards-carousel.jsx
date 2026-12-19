"use client";
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  createContext,
  useContext,
} from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";
import { useOutsideClick } from "@/hooks/use-outside-click";

const MotionDiv = motion.div;
const MotionParagraph = motion.p;
const MotionButton = motion.button;

// eslint-disable-next-line react-refresh/only-export-components
export const CarouselContext = createContext({
  onCardClose: () => {},
  currentIndex: 0,
});

// eslint-disable-next-line react-refresh/only-export-components
export const CardModalContext = createContext({ closeModal: () => {} });

const ARROW_BUTTON_CLASS =
  "flex h-11 w-11 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-700 shadow-sm transition-colors hover:border-red-500 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-300 disabled:hover:bg-white disabled:hover:text-slate-700";

export const Carousel = ({
  items,
  initialScroll = 0
}) => {
  const carouselRef = React.useRef(null);
  const [canScrollLeft, setCanScrollLeft] = React.useState(false);
  const [canScrollRight, setCanScrollRight] = React.useState(true);
  const [currentIndex, setCurrentIndex] = useState(0);
  const reduceMotion = useReducedMotion();

  const checkScrollability = useCallback(() => {
    if (carouselRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = carouselRef.current;
      setCanScrollLeft(scrollLeft > 0);
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 1);
    }
  }, []);

  useEffect(() => {
    if (carouselRef.current) {
      carouselRef.current.scrollLeft = initialScroll;
      checkScrollability();
    }
  }, [initialScroll, checkScrollability]);

  useEffect(() => {
    window.addEventListener("resize", checkScrollability);
    return () => window.removeEventListener("resize", checkScrollability);
  }, [checkScrollability]);

  const scrollLeft = () => {
    if (carouselRef.current) {
      carouselRef.current.scrollBy({ left: -360, behavior: "smooth" });
    }
  };

  const scrollRight = () => {
    if (carouselRef.current) {
      carouselRef.current.scrollBy({ left: 360, behavior: "smooth" });
    }
  };

  const handleCardClose = useCallback((index) => {
    setCurrentIndex(index);
  }, []);

  return (
    <CarouselContext.Provider
      value={{ onCardClose: handleCardClose, currentIndex }}
    >
      <div className="relative w-full">
        <div
          className="flex w-full overflow-x-scroll overscroll-x-auto scroll-smooth py-6 [scrollbar-width:none] md:py-8"
          ref={carouselRef}
          onScroll={checkScrollability}
        >
          <div
            className="mx-auto flex max-w-7xl flex-row justify-start gap-4 px-4 sm:gap-5 sm:px-6 lg:px-8"
          >
            {items.map((item, index) => (
              <MotionDiv
                initial={
                  reduceMotion
                    ? { opacity: 1 }
                    : { opacity: 0, y: 20 }
                }
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{
                  duration: reduceMotion ? 0 : 0.5,
                  delay: reduceMotion ? 0 : 0.08 * index,
                  ease: "easeOut",
                }}
                key={"card" + index}
                className="rounded-3xl last:pr-6 md:last:pr-[18%]"
              >
                {item}
              </MotionDiv>
            ))}
          </div>
        </div>
        <div className="mx-auto mt-4 flex max-w-7xl justify-end gap-2.5 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            aria-label="Previous feature"
            className={ARROW_BUTTON_CLASS}
            onClick={scrollLeft}
            disabled={!canScrollLeft}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Next feature"
            className={ARROW_BUTTON_CLASS}
            onClick={scrollRight}
            disabled={!canScrollRight}
          >
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </CarouselContext.Provider>
  );
};

export const Card = ({
  card,
  index,
  layout = false
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const { onCardClose } = useContext(CarouselContext);

  const handleOpen = () => {
    setOpen(true);
  };

  const handleClose = useCallback(() => {
    setOpen(false);
    onCardClose(index);
  }, [index, onCardClose]);

  useEffect(() => {
    if (!open) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        handleClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, handleClose]);

  useOutsideClick(containerRef, () => {
    if (open) handleClose();
  });

  const modal =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {open && (
              <div className="fixed inset-0 z-[1600] overflow-y-auto">
                <MotionDiv
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  aria-hidden="true"
                  className="fixed inset-0 bg-black/75 backdrop-blur-md"
                />
                <div className="relative z-[1610] flex min-h-full items-center justify-center p-4 sm:p-6 md:p-8">
                  <MotionDiv
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    ref={containerRef}
                    role="dialog"
                    aria-modal="true"
                    aria-label={card.title}
                    layoutId={layout ? `card-${card.title}` : undefined}
                    className="relative w-full max-w-3xl overflow-hidden rounded-3xl border border-white/15 bg-[#0b0b10] p-6 text-white shadow-2xl shadow-black/80 sm:p-8 md:p-10"
                  >
                    <button
                      type="button"
                      aria-label="Close details"
                      onClick={handleClose}
                      className="absolute right-4 top-4 z-20 flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-white/80 transition-colors hover:border-red-500/50 hover:bg-red-500/15 hover:text-white sm:right-6 sm:top-6"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <div className="pr-12">
                      <MotionParagraph
                        layoutId={layout ? `category-${card.title}` : undefined}
                        className="text-[11px] font-semibold uppercase tracking-[0.2em] text-red-400"
                      >
                        {card.category}
                      </MotionParagraph>
                      <MotionParagraph
                        layoutId={layout ? `title-${card.title}` : undefined}
                        className="mt-3 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl md:text-4xl"
                      >
                        {card.title}
                      </MotionParagraph>
                    </div>
                    <div className="pt-6">
                      <CardModalContext.Provider value={{ closeModal: handleClose }}>
                        {card.content}
                      </CardModalContext.Provider>
                    </div>
                  </MotionDiv>
                </div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <>
      {modal}
      <MotionButton
        type="button"
        layoutId={layout ? `card-${card.title}` : undefined}
        onClick={handleOpen}
        className="group relative z-10 flex h-[24rem] w-[17.5rem] cursor-pointer flex-col items-start justify-between overflow-hidden rounded-3xl border border-slate-900/10 bg-[#09090d] text-left shadow-lg shadow-slate-900/10 transition-shadow hover:shadow-2xl hover:shadow-slate-900/20 sm:h-[28rem] sm:w-[20.5rem] md:h-[31rem] md:w-[22rem]"
      >
        <BlurImage
          src={card.src}
          alt={card.title}
          className="absolute inset-0 z-0 object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-black/80 via-black/25 to-black/85"
        />
        <div className="relative z-20 w-full p-6">
          <MotionParagraph
            layoutId={layout ? `category-${card.title}` : undefined}
            className="text-left text-[11px] font-semibold uppercase tracking-[0.2em] text-red-400"
          >
            {card.category}
          </MotionParagraph>
          <MotionParagraph
            layoutId={layout ? `title-${card.title}` : undefined}
            className="mt-2 text-left text-xl font-extrabold leading-tight tracking-tight text-white [text-wrap:balance] sm:text-2xl"
          >
            {card.title}
          </MotionParagraph>
        </div>
        <span className="relative z-20 inline-flex items-center gap-1.5 p-6 pt-0 text-xs font-semibold text-white/85 transition-colors group-hover:text-red-400">
          Read breakdown
          <span aria-hidden="true">&rarr;</span>
        </span>
      </MotionButton>
    </>
  );
};

export const BlurImage = ({
  height,
  width,
  src,
  className,
  alt,
  onError,
  ...rest
}) => {
  const [isLoading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  return (
    <img
      className={cn(
        "h-full w-full transition duration-300",
        isLoading ? "blur-sm" : "blur-0",
        failed ? "opacity-0" : "opacity-100",
        className,
      )}
      onLoad={() => setLoading(false)}
      onError={(event) => {
        setFailed(true);
        setLoading(false);
        onError?.(event);
      }}
      src={src}
      width={width}
      height={height}
      loading="lazy"
      decoding="async"
      alt={alt ? alt : "Feature preview"}
      {...rest}
    />
  );
};

'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { AnimatePresence, motion } from 'motion/react';
import {
  HERO_CAROUSEL_INTERVAL_MS,
  HERO_CAROUSEL_SLIDES,
  clampSlideIndex,
  getNextSlideIndex,
  type HeroCarouselSlide,
} from '@/lib/carousel';

interface LoginHeroCarouselProps {
  slides?: readonly HeroCarouselSlide[];
  intervalMs?: number;
}

export function LoginHeroCarousel({
  slides = HERO_CAROUSEL_SLIDES,
  intervalMs = HERO_CAROUSEL_INTERVAL_MS,
}: LoginHeroCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const total = slides.length;
  const safeIndex = clampSlideIndex(activeIndex, total);
  const currentSlide = slides[safeIndex];
  const nextIndex = getNextSlideIndex(safeIndex, total);
  const nextSlide = slides[nextIndex];

  useEffect(() => {
    if (total <= 1) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => getNextSlideIndex(prev, total));
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [total, intervalMs, safeIndex]);

  if (!currentSlide) return null;

  return (
    <div
      data-testid="login-hero-carousel"
      data-active-index={safeIndex}
      className="absolute inset-0 overflow-hidden bg-[#04331d]"
    >
      {/* Pré-carregamento silencioso do próximo slide para evitar piscadas na transição */}
      {nextSlide && nextSlide.id !== currentSlide.id && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-0">
          <Image
            src={nextSlide.src}
            alt=""
            fill
            sizes="(min-width: 1024px) 58vw, 100vw"
            referrerPolicy="no-referrer"
            className="object-cover"
          />
        </div>
      )}

      {/* Transição cinematográfica: crossfade suave com efeito Ken Burns */}
      <AnimatePresence initial={false} mode="sync">
        <motion.div
          key={currentSlide.id}
          initial={{ opacity: 0, scale: 1.07 }}
          animate={{
            opacity: 1,
            scale: 1,
            transition: {
              opacity: { duration: 0.95, ease: [0.22, 1, 0.36, 1] },
              scale: { duration: intervalMs / 1000, ease: 'easeOut' },
            },
          }}
          exit={{
            opacity: 0,
            scale: 1.02,
            transition: {
              opacity: { duration: 0.85, ease: [0.22, 1, 0.36, 1] },
              scale: { duration: 0.85, ease: 'easeOut' },
            },
          }}
          className="absolute inset-0 will-change-transform"
        >
          <Image
            src={currentSlide.src}
            alt={currentSlide.alt}
            fill
            sizes="(min-width: 1024px) 58vw, 100vw"
            priority={safeIndex === 0}
            referrerPolicy="no-referrer"
            className={`object-cover ${currentSlide.objectPositionClass}`}
          />
        </motion.div>
      </AnimatePresence>

      {/* Vinheta superior sutil para legibilidade dos indicadores em fotos diurnas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#032414]/55 via-[#032414]/20 to-transparent"
      />

      {/* Indicadores discretos de progresso no topo esquerdo do painel */}
      {total > 1 && (
        <div
          role="tablist"
          aria-label="Galeria de operações Casagrande"
          className="absolute top-7 left-12 z-20 flex items-center gap-2 pr-20"
        >
          {slides.map((slide, index) => {
            const isActive = index === safeIndex;
            return (
              <button
                key={slide.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Ver imagem ${index + 1} de ${total}: ${slide.alt}`}
                onClick={() => setActiveIndex(index)}
                className="group py-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#a3c628] rounded-sm"
              >
                <span
                  className={`relative block h-[3px] overflow-hidden rounded-full shadow-sm transition-all duration-300 ${
                    isActive
                      ? 'w-10 bg-white/45'
                      : 'w-5 bg-white/45 group-hover:bg-white/75'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      key={`${slide.id}-${safeIndex}`}
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: intervalMs / 1000, ease: 'linear' }}
                      className="absolute inset-0 origin-left rounded-full bg-[#a3c628]"
                    />
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

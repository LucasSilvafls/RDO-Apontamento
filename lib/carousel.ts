export interface HeroCarouselSlide {
  id: string;
  src: string;
  alt: string;
  objectPositionClass: string;
}

export const HERO_CAROUSEL_INTERVAL_MS = 5000;

export const HERO_CAROUSEL_SLIDES: readonly HeroCarouselSlide[] = [
  {
    id: 'night-loading',
    src: '/assets/aistudio/WhatsApp_Image_2026-11-16_at_17.30.17_bfde177d.jpeg',
    alt: 'Operação noturna Casagrande com pá carregadeira abastecendo caminhão basculante',
    objectPositionClass: 'object-[50%_55%]',
  },
  {
    id: 'excavator-forest',
    src: '/assets/aistudio/WhatsApp_Image_2026-11-02_at_15.23.24_fc69900c.jpeg',
    alt: 'Escavadeira e caminhão Casagrande em frente de terraplenagem em área florestal',
    objectPositionClass: 'object-[50%_60%]',
  },
  {
    id: 'cat-loader-road',
    src: '/assets/aistudio/WhatsApp_Image_2026-11-02_at_15.23.23_7322d10d.jpeg',
    alt: 'Pá carregadeira CAT 924 Casagrande operando na manutenção de estrada de terra',
    objectPositionClass: 'object-[50%_45%]',
  },
  {
    id: 'cat-grader-eucalyptus',
    src: '/assets/aistudio/WhatsApp_Image_2026-11-02_at_15.23.23__1__d843f9ac.jpeg',
    alt: 'Motoniveladora CAT 140 Casagrande nivelando estrada florestal entre eucaliptos',
    objectPositionClass: 'object-[50%_52%]',
  },
  {
    id: 'cat-loader-gravel',
    src: '/assets/aistudio/WhatsApp_Image_2026-11-02_at_15.23.26_bdf95154.jpeg',
    alt: 'Pá carregadeira CAT carregando brita em caminhão basculante na obra',
    objectPositionClass: 'object-center',
  },
  {
    id: 'cat-grader-gravel',
    src: '/assets/aistudio/WhatsApp_Image_2026-11-19_at_16.13.46_a2c13444.jpeg',
    alt: 'Motoniveladora CAT 140 Casagrande espalhando cascalho em estrada florestal',
    objectPositionClass: 'object-[50%_45%]',
  },
];

export function clampSlideIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return ((index % total) + total) % total;
}

export function getNextSlideIndex(currentIndex: number, total: number): number {
  if (total <= 1) return 0;
  return (clampSlideIndex(currentIndex, total) + 1) % total;
}

export function getPrevSlideIndex(currentIndex: number, total: number): number {
  if (total <= 1) return 0;
  return (clampSlideIndex(currentIndex, total) - 1 + total) % total;
}

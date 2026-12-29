import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HERO_CAROUSEL_INTERVAL_MS,
  HERO_CAROUSEL_SLIDES,
  clampSlideIndex,
  getNextSlideIndex,
  getPrevSlideIndex,
} from './carousel';

test('carousel interval is configured to 5 seconds', () => {
  assert.equal(HERO_CAROUSEL_INTERVAL_MS, 5000);
});

test('carousel includes all 6 attached operational images with unique ids', () => {
  assert.equal(HERO_CAROUSEL_SLIDES.length, 6);
  const ids = new Set(HERO_CAROUSEL_SLIDES.map((slide) => slide.id));
  const sources = new Set(HERO_CAROUSEL_SLIDES.map((slide) => slide.src));
  assert.equal(ids.size, 6);
  assert.equal(sources.size, 6);
  for (const slide of HERO_CAROUSEL_SLIDES) {
    assert.ok(slide.src.startsWith('/assets/aistudio/WhatsApp_Image_'));
    assert.ok(slide.alt.length > 10);
  }
});

test('getNextSlideIndex wraps around cleanly', () => {
  assert.equal(getNextSlideIndex(0, 6), 1);
  assert.equal(getNextSlideIndex(4, 6), 5);
  assert.equal(getNextSlideIndex(5, 6), 0);
  assert.equal(getNextSlideIndex(0, 1), 0);
  assert.equal(getNextSlideIndex(0, 0), 0);
});

test('getPrevSlideIndex wraps around cleanly', () => {
  assert.equal(getPrevSlideIndex(0, 6), 5);
  assert.equal(getPrevSlideIndex(3, 6), 2);
  assert.equal(getPrevSlideIndex(0, 1), 0);
});

test('clampSlideIndex normalizes negative and out-of-bounds indices', () => {
  assert.equal(clampSlideIndex(-1, 6), 5);
  assert.equal(clampSlideIndex(6, 6), 0);
  assert.equal(clampSlideIndex(7, 6), 1);
  assert.equal(clampSlideIndex(2, 0), 0);
});

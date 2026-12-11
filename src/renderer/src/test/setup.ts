import '@testing-library/jest-dom/vitest'
import { beforeAll } from 'vitest'

// Components use useTranslation() — ensure a configured i18n instance exists in
// tests (main.tsx normally initializes it). Pin to 'zh' so tests that assert
// Chinese copy behave deterministically regardless of the jsdom navigator
// language.
import i18n from '@/lib/i18n'

beforeAll(async () => {
  await i18n.changeLanguage('zh')
})

// jsdom lacks a few layout APIs used by Radix primitives (Select / Slider).
// Stub only the missing pieces; real browsers keep their implementations.
if (typeof globalThis.ResizeObserver === 'undefined') {
  class ResizeObserverMock implements ResizeObserver {
    observe(): void {
      // jsdom does not perform layout; nothing to observe.
    }
    unobserve(): void {
      // jsdom does not perform layout; nothing to observe.
    }
    disconnect(): void {
      // jsdom does not perform layout; nothing to observe.
    }
  }
  globalThis.ResizeObserver = ResizeObserverMock
}

if (typeof Element !== 'undefined') {
  if (!Element.prototype.hasPointerCapture) {
    Element.prototype.hasPointerCapture = () => false
  }
  if (!Element.prototype.setPointerCapture) {
    Element.prototype.setPointerCapture = () => undefined
  }
  if (!Element.prototype.releasePointerCapture) {
    Element.prototype.releasePointerCapture = () => undefined
  }
  if (!Element.prototype.scrollIntoView) {
    Element.prototype.scrollIntoView = () => undefined
  }
}

import { ComponentFixture, TestBed } from '@angular/core/testing';

import { VerticalSplit, clampFraction, VERTICAL_SPLIT_STORAGE_PREFIX } from './vertical-split';

const STORAGE_KEY = 'test';
const FULL_KEY = VERTICAL_SPLIT_STORAGE_PREFIX + STORAGE_KEY;

function leftColumn(fixture: ComponentFixture<VerticalSplit>): HTMLElement {
  return fixture.nativeElement.querySelector('.page-column') as HTMLElement;
}

function createComponent(storageKey?: string): ComponentFixture<VerticalSplit> {
  const fixture = TestBed.createComponent(VerticalSplit);
  if (storageKey !== undefined) {
    fixture.componentRef.setInput('storageKey', storageKey);
  }
  return fixture;
}

describe('clampFraction', () => {
  it('applies the 15%-85% clamps', () => {
    expect(clampFraction(0.05)).toBe(0.15);
    expect(clampFraction(0.95)).toBe(0.85);
    expect(clampFraction(0.42)).toBe(0.42);
  });

  it('applies the 160px pane floors for narrow containers', () => {
    expect(clampFraction(0.2, 400)).toBeCloseTo(0.4);   // 160/400 = 0.4
    expect(clampFraction(0.9, 400)).toBeCloseTo(0.6);   // 1 - 160/400 = 0.6
  });

  it('falls back to the default split when both floors cannot fit', () => {
    expect(clampFraction(0.2, 200)).toBe(0.5);          // 160 + 160 > 200
  });
});

describe('VerticalSplit', () => {
  beforeEach(() => {
    localStorage.removeItem(FULL_KEY);
  });

  afterEach(() => {
    // Tests that attach the host to the document must not leak it into other tests.
    document.querySelectorAll('lib-vertical-split').forEach(el => el.remove());
  });

  it('should create', () => {
    const fixture = createComponent();
    fixture.detectChanges();
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('splits 50/50 by default', () => {
    const fixture = createComponent();
    fixture.detectChanges();
    expect(leftColumn(fixture).style.flex).toContain('50%');
  });

  it('restores the persisted split when storageKey is set', () => {
    localStorage.setItem(FULL_KEY, '0.3');
    const fixture = createComponent(STORAGE_KEY);
    fixture.detectChanges();
    expect(leftColumn(fixture).style.flex).toContain('30%');
  });

  it('clamps an out-of-range persisted split', () => {
    localStorage.setItem(FULL_KEY, '4');
    const fixture = createComponent(STORAGE_KEY);
    fixture.detectChanges();
    expect(leftColumn(fixture).style.flex).toContain('85%');
  });

  it('falls back to 50/50 on a corrupt persisted value', () => {
    localStorage.setItem(FULL_KEY, 'abc');
    const fixture = createComponent(STORAGE_KEY);
    fixture.detectChanges();
    expect(leftColumn(fixture).style.flex).toContain('50%');
  });

  it('falls back to 50/50 when localStorage access is blocked', () => {
    spyOn(localStorage, 'getItem').and.throwError('blocked');
    const fixture = createComponent(STORAGE_KEY);
    fixture.detectChanges();
    expect(leftColumn(fixture).style.flex).toContain('50%');
  });

  it('does not touch localStorage without a storageKey', () => {
    const getItem = spyOn(localStorage, 'getItem');
    const setItem = spyOn(localStorage, 'setItem');
    const fixture = createComponent();
    fixture.detectChanges();
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it('resizes via arrow keys and persists', () => {
    const fixture = createComponent(STORAGE_KEY);
    fixture.nativeElement.style.width = '1000px';
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();

    const gutter = fixture.nativeElement.querySelector('.gutter') as HTMLElement;
    gutter.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    fixture.detectChanges(); // no auto-CD: render the signal-driven template

    expect(leftColumn(fixture).style.flex).toContain('52%');
    expect(localStorage.getItem(FULL_KEY)).toBe('0.52');
  });

  it('resizes by dragging the gutter', () => {
    const fixture = createComponent();
    fixture.nativeElement.style.width = '1000px';
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();

    const gutter = fixture.nativeElement.querySelector('.gutter') as HTMLElement;
    gutter.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 500, bubbles: true }));
    gutter.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 650, bubbles: true }));
    gutter.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 650, bubbles: true }));
    fixture.detectChanges(); // no auto-CD: render the signal-driven template

    expect(leftColumn(fixture).style.flex).toContain('65%');   // 0.5 + 150/1000
  });
});

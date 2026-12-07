import { describe, it, expect } from 'vitest';
import { numField } from '../src/ui/components.js';

describe('numField', () => {
  it('une année ne prend pas d\'espace des milliers', () => {
    expect(numField({ value: 1991, decimals: 0, plain: true }).value).toBe('1991');
  });
  it('un nombre de pas, si', () => {
    expect(numField({ value: 12000, decimals: 0 }).value).toBe('12 000');
  });
  it('renvoie la valeur lue avec la virgule', () => {
    let got;
    const f = numField({ value: null, onChange: v => (got = v) });
    f.value = '82,5';
    f.dispatchEvent(new Event('input'));
    expect(got).toBe(82.5);
  });
});

import { fill, h } from '../src/ui/dom.js';
describe('fill', () => {
  it('ignore null et false', () => {
    const d = fill(document.createElement('div'), 'a', null, false, h('b', {}, 'x'));
    expect(d.textContent).toBe('ax');
  });
});

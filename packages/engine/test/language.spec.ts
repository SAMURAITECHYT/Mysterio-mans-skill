import { builtinCatalog, indexCatalog } from '@contentskills/library';
import { describe, expect, it } from 'vitest';
import { checkProject, type Storyboard } from '../src';
import { languageOf } from '../vendor/timeline.js';
import faceless from './fixtures/faceless-ai-voice.storyboard.json' with { type: 'json' };

const catalog = indexCatalog(builtinCatalog);
const check = (storyboard: Storyboard) => checkProject({ themes: (slug: string) => catalog.get(slug), shared: catalog.get('shared')!, safeZone: builtinCatalog.safeZone, storyboard });

describe('the language a video is written and spoken in', () => {
  it('is the storyboard’s own, else the user’s, else English', () => {
    expect(languageOf({ language: 'es-MX' }, { me: { language: 'pt-BR' } })).toBe('es-MX');
    expect(languageOf({}, { me: { language: 'pt-BR' } })).toBe('pt-BR');
    expect(languageOf({}, { me: { language: '' } })).toBe('en-US');
    expect(languageOf({}, undefined)).toBe('en-US');
  });

  it('is checked on every save: a code like pt-BR passes, a word like "portuguese" is named', () => {
    const ok = structuredClone(faceless) as Storyboard;
    Object.assign(ok, { language: 'pt-BR' });
    expect(check(ok).problems).toEqual([]);
    const bad = structuredClone(faceless) as Storyboard;
    Object.assign(bad, { language: 'portuguese' });
    expect(check(bad).problems).toEqual(['"language" is a locale code such as "en-US" or "pt-BR" (language, a dash, country in capitals), not "portuguese".']);
  });
});

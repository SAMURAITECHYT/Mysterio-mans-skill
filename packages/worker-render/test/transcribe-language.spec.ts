import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error untyped ESM pipeline module
import { spokenCode, transcriptMatchesLanguage } from '../../../pipeline/cut.mjs';
// @ts-expect-error untyped ESM pipeline module
import { languageForPaths, parseTranscribeArgs } from '../../../pipeline/transcribe.mjs';

describe('transcribe.mjs project language discovery', () => {
  it('reads storyboard.language from the project folder containing the media or output file', () => {
    const root = mkdtempSync(join(tmpdir(), 'cs-transcribe-lang-'));
    try {
      const proj = join(root, 'projects', 'meu-video');
      const rawDir = join(proj, 'raw');
      mkdirSync(rawDir, { recursive: true });
      writeFileSync(join(proj, 'storyboard.json'), JSON.stringify({ title: 'Teste', language: 'pt-BR' }));

      expect(languageForPaths(join(rawDir, 'clip.mp4'), join(proj, 'words.json'))).toBe('pt-BR');
      expect(languageForPaths(join(root, 'outside.wav'), join(proj, 'words.json'))).toBe('pt-BR');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('returns undefined when there is no storyboard or no language field', () => {
    const root = mkdtempSync(join(tmpdir(), 'cs-transcribe-nolang-'));
    try {
      const proj = join(root, 'projects', 'en-video');
      mkdirSync(proj, { recursive: true });
      writeFileSync(join(proj, 'storyboard.json'), JSON.stringify({ title: 'English' }));

      expect(languageForPaths(join(proj, 'footage.mp4'), join(proj, 'words.json'))).toBeUndefined();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('parses CLI args both with and without --language', () => {
    expect(parseTranscribeArgs(['raw/clip.mp4', 'words.json'])).toEqual({
      media: 'raw/clip.mp4',
      output: 'words.json',
      explicitLang: undefined,
    });
    expect(parseTranscribeArgs(['raw/clip.mp4', 'words.json', '--language', 'pt-BR'])).toEqual({
      media: 'raw/clip.mp4',
      output: 'words.json',
      explicitLang: 'pt-BR',
    });
    expect(parseTranscribeArgs(['--language', 'es', 'raw/clip.mp4', 'words.json'])).toEqual({
      media: 'raw/clip.mp4',
      output: 'words.json',
      explicitLang: 'es',
    });
    expect(() => parseTranscribeArgs(['raw/clip.mp4', 'words.json', '--language'])).toThrow(/Usage:/);
    expect(() => parseTranscribeArgs(['raw/clip.mp4'])).toThrow(/Usage:/);
  });

  it('gives the transcriber its own code for a language, and refuses in a sentence a code that is not one', () => {
    expect(spokenCode('pt-BR')).toBe('pt');
    expect(spokenCode('en-GB')).toBe('en');
    expect(spokenCode('nl-NL')).toBe('nl'); // not listed in pipeline/languages.json: the transcriber's own code
    for (const bad of ['zz-ZZ', 'pt_br', 'pt', '-x', '../x', '--model', '__proto__', '_about', 'pt-BR\n', ' pt-BR', '']) {
      expect(() => spokenCode(bad, '--language')).toThrow(/^"--language" /);
    }
    expect(() => spokenCode('pt_br', '--language')).toThrow('"--language" is a locale code such as "en-US" or "pt-BR" (language, a dash, country in capitals), not "pt_br".');
    expect(() => spokenCode('zz-ZZ')).toThrow(/"language" \("zz-ZZ"\) is not in pipeline\/languages\.json or supported by Whisper/);
  });

  it('keeps user-supplied transcripts without a language field while re-transcribing legacy small.en caches for non-English', () => {
    const root = mkdtempSync(join(tmpdir(), 'cs-transcript-match-'));
    try {
      const manual = join(root, 'manual.json');
      writeFileSync(manual, JSON.stringify({ words: [{ text: 'Olá', start: 0, end: 0.4 }] }));
      expect(transcriptMatchesLanguage(manual, 'pt-BR')).toBe(true);
      expect(transcriptMatchesLanguage(manual, 'en-US')).toBe(true);

      const legacyEn = join(root, 'legacy-en.json');
      writeFileSync(legacyEn, JSON.stringify({ transcriber: 'faster-whisper small.en (local)', words: [] }));
      expect(transcriptMatchesLanguage(legacyEn, 'en-US')).toBe(true);
      expect(transcriptMatchesLanguage(legacyEn, 'pt-BR')).toBe(false);

      // The instant draft's own model, before it wrote a language: English only.
      const legacyDraft = join(root, 'legacy-draft.json');
      writeFileSync(legacyDraft, JSON.stringify({ transcriber: 'parakeet-tdt-0.6b-v2 (local, Apple GPU)', words: [] }));
      expect(transcriptMatchesLanguage(legacyDraft, 'en-GB')).toBe(true);
      expect(transcriptMatchesLanguage(legacyDraft, 'pt-BR')).toBe(false);

      const taggedPt = join(root, 'pt.json');
      writeFileSync(taggedPt, JSON.stringify({ language: 'pt', words: [] }));
      expect(transcriptMatchesLanguage(taggedPt, 'pt-BR')).toBe(true);
      expect(transcriptMatchesLanguage(taggedPt, 'en-US')).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

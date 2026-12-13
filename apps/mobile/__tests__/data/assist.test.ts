import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_COMMODITIES, DEFAULT_INDORE_RATE_CARD } from '@parchi/core';
import { runLlmAssistParse } from '../../src/data/assist';
import { DEFAULT_GEMINI_MODEL, resolveGeminiModel } from '../../src/data/config';
import { SEED_FARMERS } from '../../src/data/seed';

const FARMERS = SEED_FARMERS.map((f) => ({ ...f, createdAt: '2026-12-01T00:00:00Z' }));

describe('Mobile Standalone Gemini & Backend AI Client', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('uses the Gemini default for legacy Claude model settings', () => {
    expect(resolveGeminiModel('claude-haiku-5-5')).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveGeminiModel(' gemini-2.5-flash ')).toBe('gemini-2.5-flash');
  });

  it('calls Gemini 3.5 Flash-Lite directly on standalone APK mode when apiKey is set in build env', async () => {
    const geminiLogs = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    let capturedUrl = '';
    let capturedInit: RequestInit | undefined;

    globalThis.fetch = vi.fn(async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      farmerId: 'f_01_ramlal_dep',
                      farmerName: 'रामलाल पाटीदार',
                      village: 'Depalpur',
                      commodity: 'soyabean',
                      quintals: 42,
                      kilos: 30,
                      bags: 50,
                      bhavRupees: 4650,
                      cashAdvanceRupees: 4000,
                      deductions: [
                        { key: 'dharmakanta', action: 'set', basis: 'flat', rate: 100 },
                        { key: 'karda', action: 'set', basis: 'percent_of_weight', rate: 1.5 },
                        { key: 'tulai', action: 'remove' },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const res = await runLlmAssistParse(
      'रामलाल देपालपुर वाले का सोयाबीन 42 क्विंटल 30 किलो 50 बोरी भाव 4650 धर्मकांटा 100 करदा 1.5 प्रतिशत बिना तुलाई के 4000 नकद, फोन 9826011111 ramlal@upi',
      {
        llmAssistEnabled: true,
        apiKey: 'AIzaStandaloneBuildKey123',
        backendUrl: '',
        llmModel: DEFAULT_GEMINI_MODEL,
        llmTimeoutMs: 4000,
      },
      {
        farmers: FARMERS,
        commodities: DEFAULT_COMMODITIES,
        rateCard: DEFAULT_INDORE_RATE_CARD,
      },
    );

    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(capturedUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect((capturedInit?.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'AIzaStandaloneBuildKey123',
    );

    const parsedBody = JSON.parse(String(capturedInit?.body)) as {
      systemInstruction: { parts: Array<{ text: string }> };
      contents: Array<{ parts: Array<{ text: string }> }>;
      generationConfig: { responseMimeType: string; temperature: number };
    };
    expect(parsedBody.generationConfig.responseMimeType).toBe('application/json');
    expect(parsedBody.generationConfig.temperature).toBe(0);

    const sysPrompt = parsedBody.systemInstruction.parts[0]!.text;
    for (const head of DEFAULT_INDORE_RATE_CARD.heads) {
      expect(sysPrompt).toContain(head.key);
    }
    expect(sysPrompt).not.toContain('9826011111');
    expect(sysPrompt).not.toContain('ramlal@upi');

    const userText = parsedBody.contents[0]!.parts[0]!.text;
    expect(userText).toContain('[PHONE]');
    expect(userText).toContain('[VPA]');
    expect(userText).not.toContain('9826011111');

    expect(res.provider).toBe('gemini');
    expect(res.model).toBe('gemini-3.5-flash-lite');
    expect(res.suggestion.farmerId).toBe('f_01_ramlal_dep');
    expect(res.suggestion.deductions).toEqual([
      { key: 'dharmakanta', action: 'set', basis: 'flat', rate: 100 },
      { key: 'karda', action: 'set', basis: 'percent_of_weight', rate: 1.5 },
      { key: 'tulai', action: 'remove' },
    ]);
    expect(geminiLogs).toHaveBeenCalledWith(
      '[Gemini] API call',
      expect.objectContaining({
        model: 'gemini-3.5-flash-lite',
        route: 'direct',
      }),
    );
    expect(geminiLogs).toHaveBeenCalledWith(
      '[Gemini] Schema filled',
      expect.objectContaining({
        model: 'gemini-3.5-flash-lite',
        route: 'direct',
        status: 200,
        ok: true,
        suggestion: expect.objectContaining({
          farmerName: 'रामलाल पाटीदार',
          commodity: 'soyabean',
          quintals: 42,
          bags: 50,
        }),
      }),
    );
    const loggedOutput = JSON.stringify(geminiLogs.mock.calls);
    expect(loggedOutput).not.toContain('9826011111');
    expect(loggedOutput).not.toContain('ramlal@upi');
    expect(loggedOutput).not.toContain('AIzaStandaloneBuildKey123');
  });

  it('calls backend /api/assist-parse directly when backendUrl is configured', async () => {
    const geminiLogs = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};

    globalThis.fetch = vi.fn(async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      return new Response(
        JSON.stringify({
          ok: true,
          provider: 'gemini',
          model: 'gemini-3.5-flash-lite',
          suggestion: {
            farmerId: 'f_01_ramlal_dep',
            commodity: 'gehu',
            quintals: 10,
            bhavRupees: 2550,
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    const res = await runLlmAssistParse(
      'Ramlal Depalpur ka gehu 10 quintal bhav 2550',
      {
        llmAssistEnabled: true,
        backendUrl: 'https://parchi-api.example.com',
        llmModel: DEFAULT_GEMINI_MODEL,
        llmTimeoutMs: 4000,
      },
      { farmers: FARMERS, commodities: DEFAULT_COMMODITIES, rateCard: DEFAULT_INDORE_RATE_CARD },
    );

    expect(res.ok).toBe(true);
    expect(capturedUrl).toBe('https://parchi-api.example.com/api/assist-parse');
    expect(capturedHeaders['x-goog-api-key']).toBeUndefined();
    expect(geminiLogs).toHaveBeenCalledWith('[Gemini] API call', {
      model: 'gemini-3.5-flash-lite',
      route: 'backend',
    });
    expect(geminiLogs).toHaveBeenCalledWith(
      '[Gemini] Schema filled',
      expect.objectContaining({
        route: 'backend',
        status: 200,
        ok: true,
        suggestion: expect.objectContaining({
          commodity: 'gehu',
          quintals: 10,
          bhavRupees: 2550,
        }),
      }),
    );
  });

  it('rejects hallucinated farmerId or ambiguous names locally', async () => {
    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      farmerId: 'f_03_ramesh_ind',
                      farmerName: 'Rajesh',
                      commodity: 'soyabean',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const r1 = await runLlmAssistParse(
      'Rajesh ka soyabean',
      {
        llmAssistEnabled: true,
        apiKey: 'AIzaStandaloneKey',
        llmModel: DEFAULT_GEMINI_MODEL,
        llmTimeoutMs: 4000,
      },
      { farmers: FARMERS, commodities: DEFAULT_COMMODITIES, rateCard: DEFAULT_INDORE_RATE_CARD },
    );
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.suggestion.farmerId).toBeUndefined();
      expect(r1.suggestion.farmerName).toBe('Rajesh');
    }

    globalThis.fetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      farmerId: 'f_01_ramlal_dep',
                      farmerName: 'Ramlal',
                      commodity: 'gehu',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const r2 = await runLlmAssistParse(
      'Ramlal ka gehu',
      {
        llmAssistEnabled: true,
        apiKey: 'AIzaStandaloneKey',
        llmModel: DEFAULT_GEMINI_MODEL,
        llmTimeoutMs: 4000,
      },
      { farmers: FARMERS, commodities: DEFAULT_COMMODITIES, rateCard: DEFAULT_INDORE_RATE_CARD },
    );
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.suggestion.farmerId).toBeUndefined();
    }
  });

  it('returns key_not_set when unconfigured/503, and unavailable on offline/5xx/bad JSON', async () => {
    const unconfigured = await runLlmAssistParse('Ramlal ka soyabean', {
      llmAssistEnabled: true,
      apiKey: '',
      backendUrl: '',
      llmModel: DEFAULT_GEMINI_MODEL,
      llmTimeoutMs: 4000,
    });
    expect(unconfigured).toEqual({ ok: false, code: 'key_not_set' });

    globalThis.fetch = vi.fn(async () => {
      throw new Error('Network request failed');
    }) as typeof fetch;
    const netErr = await runLlmAssistParse('Ramlal ka soyabean', {
      llmAssistEnabled: true,
      apiKey: 'AIzaStandaloneKey',
      llmModel: DEFAULT_GEMINI_MODEL,
      llmTimeoutMs: 4000,
    });
    expect(netErr).toEqual({ ok: false, code: 'unavailable' });

    globalThis.fetch = vi.fn(async () => new Response('Server error', { status: 500 })) as typeof fetch;
    const httpErr = await runLlmAssistParse('Ramlal ka soyabean', {
      llmAssistEnabled: true,
      apiKey: 'AIzaStandaloneKey',
      llmModel: DEFAULT_GEMINI_MODEL,
      llmTimeoutMs: 4000,
    });
    expect(httpErr).toEqual({ ok: false, code: 'unavailable' });

    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not-json' }] } }] }), {
        status: 200,
      }),
    ) as typeof fetch;
    const jsonErr = await runLlmAssistParse('Ramlal ka soyabean', {
      llmAssistEnabled: true,
      apiKey: 'AIzaStandaloneKey',
      llmModel: DEFAULT_GEMINI_MODEL,
      llmTimeoutMs: 4000,
    });
    expect(jsonErr).toEqual({ ok: false, code: 'unavailable' });
  });
});

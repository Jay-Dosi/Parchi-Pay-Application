import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import { DEFAULT_COMMODITIES, DEFAULT_INDORE_RATE_CARD } from '@parchi/core';
import { createAssistServer, DEFAULT_GEMINI_MODEL } from '../src/server.js';
import { SEED_FARMERS } from '../../mobile/src/data/seed';

const FARMERS = SEED_FARMERS.map((f) => ({ ...f, createdAt: '2026-12-01T00:00:00Z' }));

describe('Parchi AI Backend Server (Gemini 3.5 Flash-Lite)', () => {
  const servers: Array<ReturnType<typeof createAssistServer>> = [];

  afterEach(async () => {
    while (servers.length > 0) {
      const s = servers.pop()!;
      await new Promise<void>((resolve) => s.close(() => resolve()));
    }
    vi.restoreAllMocks();
  });

  async function listen(srv: ReturnType<typeof createAssistServer>): Promise<string> {
    servers.push(srv);
    await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', () => resolve()));
    const addr = srv.address() as AddressInfo;
    return `http://127.0.0.1:${addr.port}`;
  }

  it('exposes /health with server configuration status without leaking key', async () => {
    const url = await listen(createAssistServer({ geminiApiKey: 'AIzaServerSecretKey' }));
    const resp = await fetch(`${url}/health`);
    expect(resp.status).toBe(200);
    const body = (await resp.json()) as Record<string, unknown>;
    expect(body).toEqual({
      ok: true,
      provider: 'gemini',
      model: DEFAULT_GEMINI_MODEL,
      configured: true,
    });
    expect(JSON.stringify(body)).not.toContain('AIzaServerSecretKey');
  });

  it('calls Gemini 3.5 Flash-Lite using pre-configured server key and returns validated schemas', async () => {
    const geminiLogs = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody = '';

    const mockFetch = vi.fn(async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = String(init?.body ?? '');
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
                      bhavRupees: 4650,
                      deductions: [
                        { key: 'dharmakanta', action: 'set', basis: 'flat', rate: 100 },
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

    const url = await listen(
      createAssistServer({
        geminiApiKey: 'AIzaBackendOnlyKey',
        fetchImpl: mockFetch,
      }),
    );

    const resp = await fetch(`${url}/api/assist-parse`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        text: 'रामलाल देपालपुर सोयाबीन 42 क्विंटल 30 किलो भाव 4650 धर्मकांटा 100 बिना तुलाई के 9826011111 ramlal@upi',
        context: {
          farmers: FARMERS,
          commodities: DEFAULT_COMMODITIES,
          rateCard: DEFAULT_INDORE_RATE_CARD,
        },
      }),
    });

    expect(resp.status).toBe(200);
    const data = (await resp.json()) as {
      ok: boolean;
      provider: string;
      model: string;
      suggestion: { farmerId?: string; commodity?: string; deductions?: unknown[] };
    };
    expect(data.ok).toBe(true);
    expect(data.provider).toBe('gemini');
    expect(data.model).toBe('gemini-3.5-flash-lite');
    expect(data.suggestion.farmerId).toBe('f_01_ramlal_dep');
    expect(data.suggestion.commodity).toBe('soyabean');
    expect(data.suggestion.deductions).toEqual([
      { key: 'dharmakanta', action: 'set', basis: 'flat', rate: 100 },
      { key: 'tulai', action: 'remove' },
    ]);
    expect(geminiLogs).toHaveBeenCalledWith('[Gemini] API call', {
      model: 'gemini-3.5-flash-lite',
    });
    expect(geminiLogs).toHaveBeenCalledWith(
      '[Gemini] Schema filled',
      expect.objectContaining({
        model: 'gemini-3.5-flash-lite',
        suggestion: expect.objectContaining({
          farmerName: 'रामलाल पाटीदार',
          commodity: 'soyabean',
          quintals: 42,
        }),
      }),
    );
    const loggedOutput = JSON.stringify(geminiLogs.mock.calls);
    expect(loggedOutput).not.toContain('9826011111');
    expect(loggedOutput).not.toContain('ramlal@upi');
    expect(loggedOutput).not.toContain('AIzaBackendOnlyKey');

    expect(capturedUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(capturedHeaders['x-goog-api-key']).toBe('AIzaBackendOnlyKey');
    expect(capturedBody).not.toContain('9826011111');
    expect(capturedBody).not.toContain('ramlal@upi');
  });

  it('returns 503 key_not_set when GEMINI_API_KEY is missing and 502 on Gemini upstream failure', async () => {
    const noKeyUrl = await listen(createAssistServer({ geminiApiKey: '' }));
    const r1 = await fetch(`${noKeyUrl}/api/assist-parse`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Ramlal ka soyabean' }),
    });
    expect(r1.status).toBe(503);
    expect(await r1.json()).toMatchObject({ ok: false, code: 'key_not_set' });

    const failUrl = await listen(
      createAssistServer({
        geminiApiKey: 'AIzaValidKey',
        fetchImpl: (async () => new Response('upstream err', { status: 500 })) as typeof fetch,
      }),
    );
    const r2 = await fetch(`${failUrl}/api/assist-parse`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: 'Ramlal ka soyabean' }),
    });
    expect(r2.status).toBe(502);
    expect(await r2.json()).toMatchObject({ ok: false, code: 'unavailable' });
  });
});

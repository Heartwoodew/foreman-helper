import { AIError } from 'firebase/ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FORM_MODEL, FORM_MODEL_FALLBACK, fallbackModel, formPrompt, formReadMessage, modelNotFound } from './formread.ts';

describe('form read errors', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names an App Check rejection and keeps the photo', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const blocked = new AIError('fetch-error', '401 UNAUTHENTICATED Firebase App Check token is invalid', { status: 401 });
    expect(formReadMessage(blocked)).toBe('Form reading blocked by App Check. The photo is saved.');
    expect(formReadMessage(new AIError('fetch-error', 'HTTP 403', { status: 403 }))).toBe('Form reading blocked by App Check. The photo is saved.');
    expect(error).toHaveBeenCalledWith(expect.stringContaining('401 UNAUTHENTICATED'));
  });

  it('separates a busy service, a timeout, and any other HTTP status', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(formReadMessage(new AIError('fetch-error', 'slow down', { status: 429 }))).toBe('Too many reads, try again shortly. The photo is saved.');
    expect(formReadMessage(new AIError('fetch-error', 'The request timed out'))).toBe('No connection. The photo is saved.');
    expect(formReadMessage(new AIError('fetch-error', 'upstream failed', { status: 500 }))).toBe('Could not read that form (HTTP 500). The photo is saved.');
    expect(formReadMessage(new Error('no status here'))).toBe('Could not read that form. The photo is saved.');
  });

  it('asks a prestart for sign-on names and machines, and refuses prices', () => {
    const prestart = formPrompt('prestart');
    expect(prestart).toMatch(/signed or is named/);
    expect(prestart).toMatch(/fleet number/);
    expect(prestart).toMatch(/registration/);
    expect(prestart).toMatch(/Do not copy rates, prices, or dollar amounts/);
    expect(formPrompt('costing')).toMatch(/Do not copy rates, prices, or dollar amounts/);
  });

  it('retries a missing model once, and only from the primary alias', () => {
    expect(FORM_MODEL).toBe('gemini-flash-latest');
    expect(FORM_MODEL_FALLBACK).toBe('gemini-flash-lite-latest');
    const missing = new AIError('fetch-error', 'models/gemini-2.5-flash is not found', { status: 404 });
    expect(modelNotFound(missing)).toBe(true);
    expect(fallbackModel(FORM_MODEL, missing)).toBe(FORM_MODEL_FALLBACK);
    expect(fallbackModel(FORM_MODEL_FALLBACK, missing)).toBeNull();
    expect(fallbackModel(FORM_MODEL, new AIError('fetch-error', 'blocked', { status: 401 }))).toBeNull();
  });
});

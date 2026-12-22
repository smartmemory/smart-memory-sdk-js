// WS-NOTE-EDIT-REVIEW-SDK-1: a held note edit (202) is passed through and recognisable; the 503 is a typed error.
import { describe, it, expect, vi } from 'vitest';
import { BaseAPI } from '../../../src/api/BaseAPI.js';
import { MemoryAPI } from '../../../src/api/MemoryAPI.js';
import { APIError, ReviewSettingUnavailableError, isHeldForReview } from '../../../src/index.js';

const reply = (status, body) => ({
  status,
  headers: new Headers({ 'content-type': 'application/json' }),
  json: async () => body,
});

const HELD = { status: 'held_for_review', review_id: 'rev-1', item_id: 'note-1', user_id: 'u1' };

describe('held note edit', () => {
  it('update resolves to the 202 body unchanged and isHeldForReview is true', async () => {
    const baseAPI = { patch: vi.fn().mockResolvedValue(HELD) };
    const result = await new MemoryAPI(baseAPI).update('note-1', { content: 'opens at 9' });
    expect(result).toEqual(HELD);
    expect(isHeldForReview(result)).toBe(true);
  });

  it('an applied edit (200 body) is not held; neither are empty answers', async () => {
    expect(isHeldForReview({ item_id: 'note-1', status: 'updated' })).toBe(false);
    expect(isHeldForReview({ item_id: 'note-1' })).toBe(false);
    expect(isHeldForReview(null)).toBe(false);
    expect(isHeldForReview(undefined)).toBe(false);
    expect(isHeldForReview('held_for_review')).toBe(false);
  });

  it('a held decision answer is not a held note edit', () => {
    const decision = { status: 'held_for_review', old_decision_id: 'd1', new_decision_id: null, review_id: 'r1' };
    expect(isHeldForReview(decision)).toBe(false);
  });

  it('a held answer without both string ids is false', () => {
    expect(isHeldForReview({ status: 'held_for_review', item_id: 'note-1' })).toBe(false);
    expect(isHeldForReview({ status: 'held_for_review', review_id: 'rev-1' })).toBe(false);
    expect(isHeldForReview({ status: 'held_for_review', item_id: 'note-1', review_id: 7 })).toBe(false);
  });
});

describe('503 review_setting_unavailable', () => {
  const BODY = { error_code: 'review_setting_unavailable', setting: 'review.note_edits', message: 'setting could not be read' };

  it('maps to ReviewSettingUnavailableError, still an APIError, with error_code and setting', async () => {
    const error = await new BaseAPI({})._handleError(reply(503, BODY));
    expect(error).toBeInstanceOf(ReviewSettingUnavailableError);
    expect(error).toBeInstanceOf(APIError);
    expect(error.status).toBe(503);
    expect(error.error_code).toBe('review_setting_unavailable');
    expect(error.setting).toBe('review.note_edits');
  });

  it('a 503 with another code stays a plain APIError', async () => {
    const error = await new BaseAPI({})._handleError(reply(503, { error_code: 'other' }));
    expect(error).not.toBeInstanceOf(ReviewSettingUnavailableError);
    expect(error).toBeInstanceOf(APIError);
  });
});

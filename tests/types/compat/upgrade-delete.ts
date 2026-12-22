// A 2.0.23 consumer of `memories.delete` (BUG-SDK-JS-RELEASE-REVIEW-2028-1, review M2). Every line compiled against
// `delete(id: any): Promise<any>`, so it must compile against the candidate too.
import { SmartMemoryClient } from '@smartmemory/sdk-js';
import { MemoryAPI } from '@smartmemory/sdk-js/core';

interface OwnDeleteResult { status: string; item_id: string; erasure_incomplete: boolean; note_count: number }

declare const client: SmartMemoryClient;
declare const coreMemories: MemoryAPI;
declare const maybeId: string | undefined;

export async function readsTheResult(): Promise<string[]> {
  const result = await client.memories.delete('mem_1');
  const status: string = result.status;
  const id: string = result.item_id;
  const incomplete: boolean = result.erasure_incomplete;
  const queued: boolean = result.cleanup_queued;
  const pending: string[] = result.erasure_pending.map((name: string) => name.trim());
  const collected = result.garbage_collection.removed;
  const other = result.anything_else;
  void incomplete; void queued; void collected; void other;
  return [status, id, ...pending];
}
export const wrapped = (id: string): Promise<OwnDeleteResult> => client.memories.delete(id);
export const fromCore = async (): Promise<boolean> => (await coreMemories.delete('mem_1')).status === 'deleted';
export const looseId = () => client.memories.delete(maybeId);

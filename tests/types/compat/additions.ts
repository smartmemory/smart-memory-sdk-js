// Members the 2.0.11 build did not infer but the runtime has (SDK-JS-NODE-CALLER-1 fix r3, delta M1 "additional value
// members"). Compiled against the candidate only: the 2.0.11 inference rejected `DecisionConflictError.code`.
import {
  DecisionConflictError, DecisionHistoryProtectedError, ConflictCheckUndecidedError, APIError, SaveReceipt,
  UnsupportedReceiptError,
} from '@smartmemory/sdk-js';

const codes: string[] = [DecisionConflictError.code, DecisionHistoryProtectedError.code, ConflictCheckUndecidedError.code];
declare const err: APIError;
const key: string | undefined = err.idempotencyKey;
const retry: number | undefined = err.retryAfterMs;
declare const receipt: SaveReceipt;
const runId: string | null | undefined = receipt.run_id;
declare const unsupported: UnsupportedReceiptError;
const field: string | null = unsupported.field;
void [codes, key, retry, runId, field];

/**
 * What a workspace export writes and an import takes (EXPORT-IMPORT-FILTERS-1). One object for both directions, with
 * the server's own names. Every name is optional, and a note must match all given.
 * @typedef {Object} OkfFilters
 * @property {string | string[]} [kinds] Memory types such as `decision`, plus `entity`, `reference` and `ontology`.
 * @property {string | Date} [from_date] This day or ISO 8601 time on (UTC without a zone).
 * @property {string | Date} [to_date] Up to and including this day or time (UTC without a zone).
 * @property {'created_at' | 'valid_start_time'} [date_field] The date compared (default `created_at`).
 * @property {string | string[]} [tags] Notes with any of these tags.
 * @property {string | string[]} [sources] Notes whose origin or source is one of these.
 * @property {string | string[]} [note_ids] These notes, by their id in the exported workspace.
 * @property {'keep' | 'leave_out'} [withheld_fields] The fields normal reads hide (default `keep`).
 * @property {string | string[]} [leave_out] Whole parts: `graph`, `grounding`, `evolution`, `ontology`.
 */

/**
 * The query parameters of `filters`. A list goes out as a repeated parameter. The server refuses a name it does not
 * know (422), so every name is sent as given.
 * @param {OkfFilters | null | undefined} filters
 * @returns {URLSearchParams}
 * @throws {TypeError} A list is empty: it would send no parameter, so the answer would be the full copy.
 */
export function okfFilterQuery(filters) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(filters ?? {})) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value) && value.length === 0) {
      throw new TypeError(`filters.${name} is empty: leave it out for no filter`);
    }
    if (name === 'leave_out') {
      query.set(name, String(value));
      continue;
    }
    for (const one of Array.isArray(value) ? value : [value]) {
      query.append(name, one instanceof Date ? one.toISOString() : String(one));
    }
  }
  return query;
}

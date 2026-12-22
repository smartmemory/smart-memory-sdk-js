// Upgrade consumer, nullable optional arguments (SDK-JS-NODE-CALLER-1 fix r4, delta 3 M1). Every call below
// compiled against the 2.0.11 build; the first seven are the delta review's, the last one the assignability pass's.
import { SmartMemoryClient } from '@smartmemory/sdk-js';
import { SmartMemoryClient as CoreClient } from '@smartmemory/sdk-js/core';

const config = { apiKey: 'k', apiBaseUrl: 'http://localhost', storage: 'memory' };
for (const client of [new SmartMemoryClient(config), new CoreClient(config)]) {
  void client.memories.feedback(['item'], 'helpful', null);
  void client.memories.supersedeLink('old', 'new', null);
  void client.memories.update('item', { content: 'x', metadata: undefined });
  void client.ontology.getSnapshot('type', null);
  void client.ontology.exportRegistry('type', null);
  void client.pipeline.getState('item', null);
  void client.procedureMatches.submitFeedback('match', 'positive', null);
  void client.procedureDrift.resolve('drift', null);
  void client.decisions.supersede('decision', {});
  void client.decisions.supersede('decision', { new_content: 'x', reason: 'y' });
}

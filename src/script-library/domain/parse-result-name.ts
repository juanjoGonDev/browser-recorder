import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import { RESULT_NAME_PATTERN } from '../../shared/domain/result-step.ts';
import { pathOf, type Node } from './parse-leaves.ts';

export function readResultName(node: Node): string {
  const value = node.fields['name'];
  return typeof value === 'string' && RESULT_NAME_PATTERN.test(value)
    ? value
    : fail(pathOf(node, 'name'), 'a result name such as price or isAvailable');
}

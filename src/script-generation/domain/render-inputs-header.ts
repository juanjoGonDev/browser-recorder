import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';
import { inputsPrelude } from './inputs-prelude.ts';
import { jsJson } from './js-literal.ts';

const HAND_RUN = `// Run it by hand with the inputs as JSON: BROWSER_RECORDER_INPUTS='{"name":"value"}' node script.mjs`;

// Names follow a pattern and types are a closed set, so both are safe in a
// comment; a description is free text and stays out of the script.
export function renderInputsComment(
  inputs: readonly InputDeclaration[],
): string[] {
  if (inputs.length === 0) return [];
  const lines = inputs.map(
    (input) =>
      `// Input ${input.name}: ${input.type}, ${input.isRequired ? 'required' : 'optional'}.`,
  );
  return [...lines, HAND_RUN];
}

export function renderReadInputs(
  inputs: readonly InputDeclaration[],
): string[] {
  if (inputs.length === 0) return [];
  const declarations = inputs.map(
    ({ description: _description, ...declaration }) => declaration,
  );
  return [
    inputsPrelude,
    `const inputs = await readInputs(${jsJson(declarations)});`,
  ];
}

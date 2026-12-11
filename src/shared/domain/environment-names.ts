/**
 * Windows environment names are case-insensitive, so `debug` and `DEBUG` are
 * one variable: a name is in the set when its uppercase form is. The set holds
 * uppercase names.
 */
export function isEnvironmentNameIn(
  names: ReadonlySet<string>,
  name: string,
): boolean {
  return names.has(name.toUpperCase());
}

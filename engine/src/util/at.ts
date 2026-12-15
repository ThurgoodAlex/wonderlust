/** `items[index]`, or a RangeError for an index the caller has already guaranteed is valid. */
export function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new RangeError(`index ${index} out of range`);
  return item;
}

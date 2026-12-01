export function getNumericInputDisplayValue(
  value: number,
  draft: string | undefined
): string {
  return draft ?? String(value);
}

export function parseNumericInputDraft(
  draft: string | undefined,
  currentValue: number
): number {
  if (draft === undefined) return currentValue;
  if (draft.trim() === "") return 0;

  const parsed = Number(draft);
  return Number.isFinite(parsed) ? parsed : currentValue;
}

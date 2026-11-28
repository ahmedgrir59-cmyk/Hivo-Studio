/** A failed transport request must not erase the user's draft. Never auto-replay. */
export function recoverUnsentDraft(composerValue: string, submittedText: string): string {
  return composerValue.trim() ? composerValue : submittedText;
}

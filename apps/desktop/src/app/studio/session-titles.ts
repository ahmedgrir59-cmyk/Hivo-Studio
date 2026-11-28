/** Title suggestions must come from the user's request, not errors or tool output. */
export function isUsableChatTitle(value: string): boolean {
  const title = value.trim();
  return title.length > 2 && /[\p{L}\p{N}]/u.test(title)
    && !/^(?:[{\[}\]`"'\s]+|at least one requested|command finished|error:|session failed|failed with status|runtime disconnected|traceback)/i.test(title);
}

export function chooseSessionTitle(messages: ReadonlyArray<{role: string; content: string}>, fallback: string): string {
  const request = messages.find(message => message.role === 'user' && isUsableChatTitle(message.content))?.content ?? '';
  const original = request || (isUsableChatTitle(fallback) ? fallback : 'New conversation');
  const stripped = original.split(/\r?\n/)[0]!.replace(/^(?:[#*\-\s])+/, '').replace(/\s+/g, ' ').trim();
  const words = stripped.split(/\s+/).slice(0, 8).join(' ');
  return words.length > 65 ? `${words.slice(0, 62).trimEnd()}…` : words;
}

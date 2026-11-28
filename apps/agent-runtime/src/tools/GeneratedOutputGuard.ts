// Reject high-confidence prose/markup in command slots. Never extract and execute a substring.
// This is a shape check, not a shell parser, executable lookup, or permission policy.
export function commandExecutionContext(platform: string = process.platform): string {
  const shell = platform === "win32" ? "Windows cmd.exe /C" : "POSIX sh -lc";
  const incompatible = platform === "win32"
    ? "Do not use POSIX builtins such as touch, mkdir -p, export, source, or if [ ... ]; then ...; fi in Windows CMD."
    : "Use POSIX syntax and do not assume Windows CMD builtins are available.";
  return `Host command shell: ${shell}. Every Rust command starts in a FRESH shell with the request cwd (normally the workspace root); a standalone cd never changes the cwd of a later command. Create and edit source files via grounded patch proposals, not shell file-creation commands. Use shell commands for verified build, test, installation, or launch steps. ${incompatible}`;
}

// The platform argument is injectable for cross-platform contract tests; production
// uses the platform of the running Agent Runtime, matching the Rust desktop host.
export function generatedCommandProblem(command: string, platform: string = process.platform): string | undefined {
  const text = command.trim();
  if (!text || /[\r\n\0]/.test(text)) return "Expected one non-empty command on a single line.";
  if (/^(?:```|<\/?[a-z!]|https?:\/\/|[-*]\s|\d+\.\s)/i.test(text)) {
    return "Command contains markup, a URL, or a list item rather than a shell invocation.";
  }
  if (/^(?:learn\s+about|create\s+(?:a|an|the|new)\s|install\s+.+?\s+using\s|review\s+(?:the|a)\s|read\s+(?:the|about)\s|write\s+(?:a|an|the)\s|add\s+(?:a|an|the)\s|run\s+the\s|execute\s+the\s|open\s+the\s|test\s+the\s)/i.test(text)) {
    return "Command contains a natural-language instruction; put explanation in reason and only the executable invocation in command.";
  }
  // Conditional/procedural prose is not shell input. Preserve actual CMD/Bash/PowerShell
  // `if` constructs, which use syntax rather than an English comma + imperative.
  if (/^(?:if|when|unless|before|after)\b.{0,300}?,\s*(?:then\s+)?(?:please\s+)?(?:run|install|execute|type|use|try|open|check)\b/i.test(text)
    || /^to\s+(?:install|run|start|test|build|check|verify|configure|set\s+up)\b.{0,300}?,\s*(?:run|execute|use|type|try)\b/i.test(text)
    || /^(?:please\s+(?:run|install|execute|open|try)|make\s+sure\b)/i.test(text)) {
    return "Command contains procedural prose; request a literal shell invocation instead.";
  }
  if (/^(?:install|create|learn|review|write|add|run|execute|open|test)\s+[^:]+:\s+/i.test(text)) {
    return "Command includes an instruction prefix; supply only the intended shell invocation.";
  }
  if (/^(?:إذا|اذا|لو|يرجى|من فضلك|فضلاً|فضلا)(?:[\s،,:]|$)/u.test(text)) {
    return "Command contains Arabic procedural prose; supply a literal shell command instead.";
  }
  // Each Rust command is its own process. A standalone directory change is
  // a no-op for future commands, even when the target already exists.
  if (/^(?:cd|chdir)(?:\s|$)/i.test(text)
    && !(platform === "win32" ? /(?:&&|\|\||&)/ : /(?:&&|\|\||[;&])/).test(text)) {
    return "Standalone cd does not persist across fresh Rust shell commands; use the command request cwd or chain commands in one invocation.";
  }
  if (platform === "win32") {
    if (/^mkdir\s+(?:-p|--parents)(?:\s|$)/i.test(text)) {
      return "POSIX mkdir -p is not a portable Windows CMD invocation; create directories through approved patches or use CMD mkdir with explicit cwd.";
    }
    if (/^(?:touch|export|source|chmod|chown|pwd)(?:\s|$)/i.test(text) || /^if\s+\[/i.test(text)) {
      return "POSIX shell syntax or builtin is not supported by the Windows CMD command runner; generate a platform-compatible command or use a patch for file creation.";
    }
  }
  return undefined;
}

// New-file diff lines are authoritative, not the optional artifact preview.
// This only checks obvious foreign markup and fenced responses, not full syntax.
export function newSourceFileProblem(filePath: string, content: string): string | undefined {
  if (!/\.(?:py|pyw|js|mjs|cjs|ts|java|rs|go|cs|cpp|c|h|rb|sh|ps1)$/i.test(filePath)) return undefined;
  const first = content.replace(/^\uFEFF/, "").split(/\r?\n/).find(line => line.trim() && !/^\s*(?:#|\/\/)/.test(line))?.trim();
  if (!first) return undefined;
  if (/^```/.test(first)) return `${filePath}: source file begins with a Markdown code fence; emit source only.`;
  // A model sometimes writes an HTML document into a code file. This is not
  // Python-specific: reject obvious HTML document/script openers in any *new*
  // non-HTML/JSX source, leaving legitimate comparison operators untouched.
  if (/^<(?:!doctype\s+html|html(?:\s|>)|script(?:\s|>)|style(?:\s|>)|head(?:\s|>)|body(?:\s|>))/i.test(first)) {
    return `${filePath}: raw HTML markup is not valid as this source file; write code matching its language.`;
  }
  return undefined;
}

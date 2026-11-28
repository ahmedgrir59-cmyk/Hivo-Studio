/**
 * Command execution *lifetime* is separate from authorization and verification.
 * This deliberately conservative classifier recognises common service launchers
 * at the command position only. Unknown framework launchers must specify an
 * explicit service intent; mere elapsed time is not evidence of a healthy server.
 */
export type CommandExecutionMode = 'foreground' | 'service';

export function inferCommandExecutionMode(command: string): CommandExecutionMode {
  const input = command.trim();
  // A compound shell command is not one service. Never hide its exit status.
  if (!input || /(?:&&|\|\||[;|\r\n])/.test(input)) return 'foreground';
  let parts = (input.match(/"[^"]*"|'[^']*'|\S+/g) ?? [])
    .map(part => part.replace(/^["']|["']$/g, '').toLowerCase());
  if (!parts.length) return 'foreground';
  // Common package-environment wrappers: only a leading executable is evidence.
  for (let i = 0; i < 2; i++) {
    if (['uv', 'poetry', 'pipenv'].includes(basename(parts[0])) && parts[1] === 'run') {
      parts = parts.slice(2);
    } else if (['npx', 'bunx'].includes(basename(parts[0]))) {
      parts = parts[1] === '--yes' || parts[1] === '-y' ? parts.slice(2) : parts.slice(1);
    } else break;
  }
  const executable = basename(parts[0]);
  const rest = parts.slice(1);
  const python = /^python(?:3(?:\.\d+)?)?(?:\.exe)?$/.test(executable) || executable === 'py';
  if (python) {
    let args = rest;
    if (executable === 'py' && /^-\d+(?:\.\d+)?$/.test(args[0] ?? '')) args = args.slice(1);
    if (args[0] === '-m') return serviceModule(args[1] ?? '', args.slice(2));
    if (basename(args[0] ?? '') === 'manage.py' && args[1] === 'runserver') return 'service';
    return 'foreground';
  }
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(executable)) {
    const task = rest[0] === 'run' ? rest[1] : rest[0];
    return ['dev', 'start', 'serve', 'preview'].includes(task ?? '') ? 'service' : 'foreground';
  }
  if (executable === 'dotnet') return rest[0] === 'watch' && rest[1] === 'run' ? 'service' : 'foreground';
  if (executable === 'flask') return rest[0] === 'run' ? 'service' : 'foreground';
  if (executable === 'fastapi') return ['dev', 'run'].includes(rest[0] ?? '') ? 'service' : 'foreground';
  if (executable === 'streamlit') return rest[0] === 'run' ? 'service' : 'foreground';
  if (['uvicorn', 'gunicorn', 'hypercorn', 'gradio', 'vite', 'webpack-dev-server'].includes(executable)) return 'service';
  if (executable === 'next') return rest[0] === 'dev' || rest[0] === 'start' ? 'service' : 'foreground';
  if (executable === 'ng') return rest[0] === 'serve' ? 'service' : 'foreground';
  if (executable === 'react-scripts') return rest[0] === 'start' ? 'service' : 'foreground';
  if (executable === 'parcel' || executable === 'astro' || executable === 'vue-cli-service') {
    return ['dev', 'serve', 'start'].includes(rest[0] ?? '') ? 'service' : 'foreground';
  }
  return 'foreground';
}

function serviceModule(module: string, args: string[]): CommandExecutionMode {
  if (module === 'streamlit' || module === 'flask') return args[0] === 'run' ? 'service' : 'foreground';
  if (module === 'fastapi') return ['dev', 'run'].includes(args[0] ?? '') ? 'service' : 'foreground';
  if (['uvicorn', 'gunicorn', 'hypercorn', 'http.server'].includes(module)) return 'service';
  return 'foreground';
}

function basename(program: string) {
  return program.replace(/^.*[\\/]/, '').replace(/\.exe$/, '');
}

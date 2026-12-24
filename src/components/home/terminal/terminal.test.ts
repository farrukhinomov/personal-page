import { describe, expect, it } from 'vitest';
import { buildCommandTable, COMMAND_NAMES, type TerminalContext } from './commands';
import { completeInput, History, resolveInput } from './session';

const de: TerminalContext = { locale: 'de', alternatePath: '/en', now: new Date(2026, 9, 25) };
const en: TerminalContext = { locale: 'en', alternatePath: '/', now: new Date(2026, 9, 25) };

/** What a Visitor gets for typed input: looked up in the table the page ships. */
const run = (input: string, ctx: TerminalContext) => resolveInput(input, buildCommandTable(ctx));

const texts = (input: string, ctx: TerminalContext) => run(input, ctx).lines.map((l) => l.text);

describe('terminal commands', () => {
  it('lists every command in help', () => {
    const output = texts('help', en).join('\n');
    for (const name of COMMAND_NAMES) expect(output).toContain(name);
  });

  it('answers whoami with name and computed years', () => {
    expect(texts('whoami', de)).toContain('7 Jahre Berufserfahrung als Entwickler');
    expect(texts('WhoAmI', en)[0]).toBe('Farrukh Inomov');
  });

  it('links each project to its detail page in the current locale', () => {
    const links = run('projects', en).lines.filter((l) => l.kind === 'link');
    expect(links.map((l) => l.href)).toContain('/en/projects/kritis-grc');
  });

  it('navigates with open and explains usage for unknown pages', () => {
    expect(run('open contact', de).effect).toEqual({ type: 'navigate', href: '/kontakt' });
    expect(run('open nowhere', de).effect).toBeUndefined();
  });

  it('prints skills one group per line and never mentions availability', () => {
    const lines = texts('skills', en);
    expect(lines[0]).toContain('Professional experience: C#');
    expect(lines[1]).toContain('Own projects – in progress (From FlowPro and KRITIS GRC): React');
    expect(lines.join('\n')).toContain('Ways of working: AI First Development');
    expect(texts('help', en).join('\n')).not.toMatch(/availability/i);
    expect(run('availability', en).lines[0]?.kind).toBe('error');
  });

  it('shows the MCP endpoint, its tools and the Server Card', () => {
    const lines = run('mcp', de).lines;

    expect(lines[0]?.text).toBe('MCP-Server für KI-Assistenten, ohne Anmeldung:');
    expect(lines.map((line) => line.text.trim())).toEqual(
      expect.arrayContaining(['https://inomov.online/api/mcp', 'get_profile', 'book_call']),
    );
    expect(lines.at(-2)).toEqual({ kind: 'link', text: 'Anleitung', href: '/verbinden' });
    expect(lines.at(-1)).toEqual({
      kind: 'link',
      text: 'Server Card',
      href: '/api/mcp/server-card',
    });
  });

  it('switches language to the alternate path', () => {
    expect(run('lang', de).effect).toEqual({ type: 'navigate', href: '/en' });
  });

  it('clears and ignores empty input', () => {
    expect(run('clear', en).effect).toEqual({ type: 'clear' });
    expect(run('   ', en).lines).toEqual([]);
  });

  it('reports unknown commands as errors', () => {
    const [line] = run('sudo rm', en).lines;
    expect(line).toEqual({ kind: 'error', text: 'Command not found: sudo. Type help.' });
  });
});

describe('command table (browser side)', () => {
  const table = buildCommandTable(en);

  it('ignores case and extra spaces', () => {
    expect(resolveInput('  Projects ', table)).toBe(table.results['projects']);
    expect(resolveInput('open   about', table)).toBe(table.results['open about']);
  });

  it('falls back to the bare command for unknown arguments', () => {
    expect(resolveInput('open moon', table)).toBe(table.results['open']);
  });

  it('builds the not-found message for unknown input', () => {
    expect(resolveInput('rm -rf', table).lines[0]?.text).toBe('Command not found: rm. Type help.');
  });

  it.each(['constructor', '__proto__', 'constructor now'])(
    'does not mistake %s, which every object has, for a command',
    (input) => {
      const [line] = resolveInput(input, table).lines;
      expect(line?.kind).toBe('error');
    },
  );

  it('returns nothing for empty input', () => {
    expect(resolveInput('', table)).toEqual({ lines: [] });
  });
});

describe('completeInput', () => {
  it('completes a unique prefix', () => {
    expect(completeInput('who', COMMAND_NAMES)).toBe('whoami ');
  });

  it('leaves ambiguous, empty and argument input alone', () => {
    expect(completeInput('c', COMMAND_NAMES)).toBe('c');
    expect(completeInput('', COMMAND_NAMES)).toBe('');
    expect(completeInput('open ab', COMMAND_NAMES)).toBe('open ab');
  });
});

describe('History', () => {
  it('walks back and forward like a shell', () => {
    const history = new History();
    expect(history.previous()).toBeUndefined();
    history.push('help');
    history.push('whoami');
    history.push('whoami');
    expect(history.previous()).toBe('whoami');
    expect(history.previous()).toBe('help');
    expect(history.previous()).toBe('help');
    expect(history.next()).toBe('whoami');
    expect(history.next()).toBe('');
  });

  it('ignores blank entries', () => {
    const history = new History();
    history.push('   ');
    expect(history.previous()).toBeUndefined();
  });
});

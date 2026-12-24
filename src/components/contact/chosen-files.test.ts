import { describe, expect, it } from 'vitest';
import { ATTACHMENT_LIMITS } from '@/server/attachments';
import { addFiles, problemWith } from './chosen-files';

const file = (name: string, size = 1) => new File([new Uint8Array(size)], name);

describe('addFiles', () => {
  it('adds files and keeps one of the same file chosen twice', () => {
    const files = addFiles([file('a.pdf')], [file('a.pdf'), file('b.pdf'), file('a.pdf', 2)]);

    expect(files.map(({ name, size }) => [name, size])).toEqual([
      ['a.pdf', 1],
      ['b.pdf', 1],
      ['a.pdf', 2],
    ]);
  });
});

describe('problemWith', () => {
  it('has none with files the server takes, or without files', () => {
    expect(problemWith([])).toBeUndefined();
    expect(problemWith([file('a.pdf'), file('b.PNG')])).toBeUndefined();
  });

  it('names files of another type and empty ones, until they are removed', () => {
    const files = [file('setup.exe'), file('a.pdf'), file('empty.pdf', 0)];

    expect(problemWith(files)).toEqual({ kind: 'type', names: ['setup.exe', 'empty.pdf'] });
    expect(problemWith(files.slice(1, 2))).toBeUndefined();
  });

  it('reports too many files and too much together', () => {
    const many = Array.from({ length: ATTACHMENT_LIMITS.files + 1 }, (_, i) => file(`${i}.pdf`));

    expect(problemWith(many)).toEqual({ kind: 'count' });
    expect(problemWith([file('a.pdf', ATTACHMENT_LIMITS.totalBytes + 1)])).toEqual({
      kind: 'size',
    });
  });
});

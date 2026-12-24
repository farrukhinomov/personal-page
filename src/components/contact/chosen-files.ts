/**
 * The files chosen for a Message and what keeps them from being sent. A file of the wrong type
 * stays in the list like any other, so the Visitor sees what is wrong and can remove it.
 */
import { checkAttachmentLimits, extensionOf } from '@/server/attachments';

export type FilesProblem = { kind: 'type'; names: string[] } | { kind: 'count' } | { kind: 'size' };

/** Whether a file can be sent at all: a type the server takes, and not empty. */
export function isSendable(file: File): boolean {
  return extensionOf(file.name) !== undefined && file.size > 0;
}

/** The files with the added ones; choosing the same file twice keeps one. */
export function addFiles(files: readonly File[], added: Iterable<File>): File[] {
  const all = [...files];
  for (const file of added) {
    if (!all.some((kept) => kept.name === file.name && kept.size === file.size)) all.push(file);
  }
  return all;
}

/** The first thing to put right, or undefined when the files can be sent. */
export function problemWith(files: readonly File[]): FilesProblem | undefined {
  const refused = files.filter((file) => !isSendable(file));
  if (refused.length > 0) return { kind: 'type', names: refused.map((file) => file.name) };
  const limits = checkAttachmentLimits(files);
  if (limits === 'ok') return undefined;
  return { kind: limits === 'too_large' ? 'size' : 'count' };
}

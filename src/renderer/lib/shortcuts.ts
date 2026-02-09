export interface QuickBriefShortcutEvent {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  target?: EventTarget | null;
}

function isEditableTarget(target: EventTarget | null | undefined): boolean {
  const node = target as { tagName?: string; isContentEditable?: boolean; closest?: (selector: string) => unknown } | null;
  if (!node) return false;
  const tag = (node.tagName ?? '').toLowerCase();
  if (tag === 'input' || tag === 'textarea') return true;
  if (Boolean(node.isContentEditable)) return true;
  if (typeof node.closest === 'function' && node.closest('[contenteditable="true"]')) return true;
  return false;
}

export function shouldTriggerQuickBriefShortcut(event: QuickBriefShortcutEvent): boolean {
  if (event.altKey) return false;
  if (isEditableTarget(event.target)) return false;
  const hotkey = event.key.toLowerCase() === 'b';
  return hotkey && Boolean(event.metaKey || event.ctrlKey);
}

export function handleQuickBriefShortcut(event: QuickBriefShortcutEvent, onTrigger: () => void): boolean {
  if (!shouldTriggerQuickBriefShortcut(event)) return false;
  onTrigger();
  return true;
}

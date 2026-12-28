export function getAtPath(source: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((current, key) => {
    if (current && typeof current === 'object') {
      return (current as Record<string, unknown>)[key];
    }
    return undefined;
  }, source);
}

export function setAtPath<T>(source: T, path: string, value: unknown): T {
  const keys = path.split('.');
  const clone = (node: unknown, index: number): unknown => {
    const key = keys[index];
    const isLast = index === keys.length - 1;
    const base =
      node && typeof node === 'object'
        ? Array.isArray(node)
          ? [...node]
          : { ...(node as Record<string, unknown>) }
        : {};

    if (Array.isArray(base)) {
      const numeric = Number(key);
      base[numeric] = isLast ? value : clone(base[numeric], index + 1);
    } else {
      (base as Record<string, unknown>)[key] = isLast
        ? value
        : clone((base as Record<string, unknown>)[key], index + 1);
    }
    return base;
  };

  return clone(source, 0) as T;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export function formatStatus(value: string | null | undefined): string {
  if (!value) return 'Unknown';
  return value.replace(/[_-]/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function relativeTime(value: string | null | undefined): string {
  if (!value) return 'Not saved yet';
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 10) return 'Saved just now';
  if (seconds < 60) return `Saved ${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `Saved ${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  return `Saved ${hours}h ago`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function titleCase(value: string): string {
  return value.replace(/[_-]/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

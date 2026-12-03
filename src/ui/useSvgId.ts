import { useId } from 'react';

// React's useId output contains characters that are not safe in SVG url(#id) references.
export function useSvgId(prefix: string): string {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
}

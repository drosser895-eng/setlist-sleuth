import { useEffect } from 'react';

const BASE = 'BlazeTV: music videos you can play';
export function usePageTitle(title) {
  useEffect(() => { document.title = title ? `${title} | BlazeTV` : BASE; }, [title]);
}

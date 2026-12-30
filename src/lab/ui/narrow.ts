// Ecrãs em que o painel do Lab fica por baixo do palco (ou ao lado, com o telemóvel deitado) e tem de ocupar pouco.
import { useSyncExternalStore } from 'react';

const Q = '(max-width:899px)';
const mq = () => (typeof matchMedia === 'function' ? matchMedia(Q) : null);
export const isNarrow = () => !!mq()?.matches;
export const useNarrow = () => useSyncExternalStore((cb) => { const m = mq(); m?.addEventListener?.('change', cb); return () => m?.removeEventListener?.('change', cb); }, isNarrow);

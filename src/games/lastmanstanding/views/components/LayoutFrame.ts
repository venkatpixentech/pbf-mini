import type { ReactNode } from 'react';

/** Pieces every screen puts into its GameLayout: the header, the error notice (controls) and the footer (info). */
export type LayoutFrame = { header: ReactNode; notice: ReactNode; footer: ReactNode };

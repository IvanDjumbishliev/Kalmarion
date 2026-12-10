import type { Metadata, Viewport } from 'next';
import './ocean.css';

export const metadata: Metadata = {
  title: 'AbyssIQ — Think rarer. Dive deeper.',
  description: 'Timed, free-text ocean trivia with unlimited dives.',
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, interactiveWidget: 'resizes-content', themeColor: '#0a3038' };

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

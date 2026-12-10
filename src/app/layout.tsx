import type { Metadata } from 'next';
import './ocean.css';

export const metadata: Metadata = {
  title: 'AbyssIQ — Think rarer. Dive deeper.',
  description: 'Timed, free-text ocean trivia with unlimited dives.',
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}

import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { AppStateProvider } from '@/context/AppStateContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TokenDesk — Smart Clinic Token Booking & Live Queue OS',
  description:
    'Modern outpatient token booking, doctor session configuration, and live queue tracking platform built with Next.js, TypeScript, Tailwind CSS, and Supabase.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} h-full`}
    >
      <body className="min-h-full flex flex-col overflow-x-clip bg-[#F8FAFC] text-slate-900 antialiased">
        <ToastProvider>
          <AppStateProvider>{children}</AppStateProvider>
        </ToastProvider>
      </body>
    </html>
  );
}

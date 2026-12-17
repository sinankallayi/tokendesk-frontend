import type { Metadata, Viewport } from 'next';
import { DM_Sans, IBM_Plex_Mono, Manrope } from 'next/font/google';
import { AppStateProvider } from '@/context/AppStateContext';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { PublicNavbar } from '@/components/layout/PublicNavbar';
import './globals.css';

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
});

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-plex-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'TokenDesk — Smart Clinic Token Booking & Live Queue OS',
  description:
    'Modern outpatient token booking, doctor OPD session management, and real-time live queue tracking for clinics and patients.',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${dmSans.variable} ${manrope.variable} ${ibmPlexMono.variable} h-full`}
    >
      <body className="min-h-full flex flex-col overflow-x-clip bg-[#EEF2F6] text-slate-900 antialiased">
        <ToastProvider>
          <AppStateProvider>
            <PublicNavbar />
            {children}
          </AppStateProvider>
        </ToastProvider>
      </body>
    </html>
  );
}

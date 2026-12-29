import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Casagrande RDO — Estradas Florestais',
  description:
    'Sistema de Apontamento Diário de Produção de Estradas Florestais (RDO) da Casagrande para o Contrato Arauco — Proposta 11.136 Rev 006.',
  openGraph: {
    title: 'Casagrande RDO — Estradas Florestais',
    description:
      'Apontamento diário de produção em campo e gestão administrativa em tempo real — Contrato Arauco.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Casagrande RDO — Estradas Florestais',
    description:
      'Apontamento diário de produção em campo e gestão administrativa em tempo real — Contrato Arauco.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@500;600;700&family=Public+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body suppressHydrationWarning className="min-h-screen bg-[#f4f6f5] text-[#0f1f17]">
        {children}
      </body>
    </html>
  );
}

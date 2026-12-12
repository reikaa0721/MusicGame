import type { Metadata, Viewport } from 'next'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import './style.css'

export const metadata: Metadata = {
  title: '星潮回路 · STARWAVE CIRCUIT',
  description: '在人类迁入环轨城之后，用演奏找回遗失的讯号。',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: '星潮回路' },
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' },
}
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#100a22',
}
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}

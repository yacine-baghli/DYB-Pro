import type { Metadata } from 'next'
import 'molstar/build/viewer/molstar.css'
import './globals.css'

export const metadata: Metadata = {
  title: 'MoleculePilot — local molecular workbench',
  description: 'An independent, local molecular workbench with optional OpenAI research support.',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}

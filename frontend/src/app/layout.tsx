import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ask Service Public",
  description: "Posez vos questions sur le service public",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}

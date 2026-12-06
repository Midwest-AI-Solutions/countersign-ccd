import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Countersign-CCD | Inalienable Human-in-the-Loop for Concordium Agents",
  description:
    "Hardware-enforced I-HITL payment guard for Concordium CIS-8004 Trusted Agents & VNX VCHF x402 payments (implementing Juels et al. arXiv:2610.35835).",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#090b10",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090b10] text-slate-100 antialiased">{children}</body>
    </html>
  );
}

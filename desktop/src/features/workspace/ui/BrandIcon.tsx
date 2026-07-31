import {
  siFigma,
  siGithub,
  siGoogledrive,
  siHubspot,
  siNotion,
} from "simple-icons";
import type { SimpleIcon } from "simple-icons";
import { Cloud, MessageSquare, Palette } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/shared/lib/cn";

/**
 * Brand marks for connected apps.
 *
 * Real logos come from `simple-icons` (CC0). Slack, Canva and Salesforce were
 * withdrawn from that set over trademark requests, so they fall back to a
 * genuine Lucide glyph tinted with the brand colour — never a fabricated logo
 * or a letter placeholder.
 */

type BrandDefinition =
  | { kind: "brand"; icon: SimpleIcon }
  | { kind: "lucide"; icon: LucideIcon; hex: string };

const BRANDS: Record<string, BrandDefinition> = {
  Notion: { kind: "brand", icon: siNotion },
  HubSpot: { kind: "brand", icon: siHubspot },
  GitHub: { kind: "brand", icon: siGithub },
  Figma: { kind: "brand", icon: siFigma },
  "Google Drive": { kind: "brand", icon: siGoogledrive },
  Slack: { kind: "lucide", icon: MessageSquare, hex: "4A154B" },
  Canva: { kind: "lucide", icon: Palette, hex: "00C4CC" },
  Salesforce: { kind: "lucide", icon: Cloud, hex: "00A1E0" },
};

export function hasBrandIcon(name: string): boolean {
  return name in BRANDS;
}

export function BrandIcon({
  name,
  className,
  tinted = true,
}: {
  name: string;
  className?: string;
  /** Render in the brand colour; otherwise inherit `currentColor`. */
  tinted?: boolean;
}) {
  const brand = BRANDS[name];
  if (!brand) {
    return null;
  }

  if (brand.kind === "lucide") {
    const Icon = brand.icon;
    return (
      <Icon
        aria-hidden
        className={cn("size-4", className)}
        style={tinted ? { color: `#${brand.hex}` } : undefined}
      />
    );
  }

  return (
    <svg
      aria-hidden
      className={cn("size-4", className)}
      fill={tinted ? `#${brand.icon.hex}` : "currentColor"}
      role="presentation"
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
    >
      <path d={brand.icon.path} />
    </svg>
  );
}

"use client";

import { useState } from "react";
import { ImageIcon, ExternalLink } from "lucide-react";
import { Card } from "@/components/shared/card";
import { formatImageUrl } from "@/utils/helpers";
import { cn } from "@/utils/cn";

export interface VenueGalleryProps {
  venueName: string;
  images?: string[] | null;
  className?: string;
}

/** Displays uploaded venue photos with thumbnail switching and full-size view link. */
export function VenueGallery({ venueName, images, className }: VenueGalleryProps) {
  const validImages = (images ?? []).filter((img): img is string => Boolean(img && img.trim()));
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (validImages.length === 0) return null;

  const activeIndex = selectedIndex < validImages.length ? selectedIndex : 0;
  const activeUrl = formatImageUrl(validImages[activeIndex]);

  return (
    <Card className={cn("overflow-hidden p-5 sm:p-6 animate-fade-in-up", className)}>
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <ImageIcon className="h-4 w-4 text-accent" />
          Venue Photos
          <span className="text-xs font-semibold text-muted-foreground">
            ({validImages.length})
          </span>
        </h2>
        <a
          href={activeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-accent transition-opacity hover:opacity-80"
        >
          Open full image
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      <div className="relative aspect-[16/9] w-full overflow-hidden rounded-2xl border border-border/60 bg-muted/20">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={activeUrl}
          alt={`${venueName} photo ${activeIndex + 1}`}
          className="h-full w-full object-cover"
        />
      </div>

      {validImages.length > 1 && (
        <div className="mt-3 flex gap-2.5 overflow-x-auto pb-1">
          {validImages.map((img, idx) => {
            const isSelected = idx === activeIndex;
            return (
              <button
                key={`${img}-${idx}`}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                aria-label={`View photo ${idx + 1}`}
                aria-pressed={isSelected}
                className={cn(
                  "relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border-2 transition-all",
                  isSelected
                    ? "border-accent shadow-sm"
                    : "border-transparent opacity-70 hover:opacity-100"
                )}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={formatImageUrl(img)}
                  alt={`${venueName} thumbnail ${idx + 1}`}
                  className="h-full w-full object-cover"
                />
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );
}

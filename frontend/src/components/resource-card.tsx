"use client";
import { Bookmark, BookmarkCheck, Clock, ExternalLink } from "lucide-react";
import Link from "next/link";
import type { Resource } from "@/lib/types";
import { cn, formatDuration, providerName } from "@/lib/utils";
import { Button } from "./ui/button";
import { Badge, Card } from "./ui/misc";

const diffTone = { beginner: "success", intermediate: "warn", advanced: "primary" } as const;

interface Props {
  resource: Resource;
  /** Omit when the visitor is signed out — the bookmark button is then hidden. */
  onToggleBookmark?: (r: Resource) => void;
  onOpen?: (r: Resource) => void;
  compact?: boolean;
}

export function ResourceCard({ resource: r, onToggleBookmark, onOpen, compact }: Props) {
  return (
    <Card className="flex flex-col gap-3 p-4" data-testid="resource-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/resources/${r.id}`} className="line-clamp-2 font-semibold leading-snug hover:text-primary">
            {r.title}
          </Link>
          <p className="mt-0.5 text-xs text-muted-foreground">{providerName(r.provider)}</p>
        </div>
        {onToggleBookmark && (
          <Button
            variant="ghost"
            size="icon"
            aria-label={r.is_bookmarked ? `Remove bookmark: ${r.title}` : `Bookmark: ${r.title}`}
            aria-pressed={r.is_bookmarked}
            onClick={() => onToggleBookmark(r)}
          >
            {r.is_bookmarked ? <BookmarkCheck className="h-5 w-5 text-primary" /> : <Bookmark className="h-5 w-5" />}
          </Button>
        )}
      </div>
      {!compact && <p className="line-clamp-2 text-sm text-muted-foreground">{r.description}</p>}
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={diffTone[r.difficulty]}>{r.difficulty}</Badge>
        <Badge tone={r.is_free ? "success" : "muted"}>{r.is_free ? "Free" : "Paid"}</Badge>
        <Badge>{r.resource_type}</Badge>
        <Badge className="gap-1">
          <Clock className="h-3 w-3" />
          {formatDuration(r.duration_minutes)}
        </Badge>
        {r.progress_status && <Badge tone="primary">{r.progress_status}</Badge>}
      </div>
      <div className={cn("mt-auto flex items-center justify-between pt-1", compact && "pt-0")}>
        {r.relevance != null ? (
          <span className="text-xs text-muted-foreground">Relevance {Math.round(r.relevance * 100)}%</span>
        ) : (
          <span />
        )}
        <a
          href={r.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => onOpen?.(r)}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
        >
          Open <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>
    </Card>
  );
}

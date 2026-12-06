import React, { useState } from 'react';
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

interface SearchBarProps {
  initialQuery?: string;
  className?: string;
  size?: "default" | "lg";
  autoFocus?: boolean;
}

export default function SearchBar({ initialQuery = "", className = "", size = "default", autoFocus }: SearchBarProps) {
  const [query, setQuery] = useState(initialQuery);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      window.location.href = `/search?q=${encodeURIComponent(query.trim())}`;
    }
  };

  return (
    <form onSubmit={handleSubmit} role="search" className={cn("relative", className)}>
      <Search
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground",
          size === "lg" ? "left-4 h-5 w-5" : "left-3 h-4 w-4"
        )}
      />
      <input
        type="search"
        aria-label="Search arXiv"
        placeholder={size === "lg" ? "Search titles, authors, abstracts, or arXiv IDs" : "Search arXiv"}
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => setQuery(e.target.value)}
        className={cn(
          "w-full rounded-md border border-input bg-background placeholder:text-muted-foreground focus:outline-none focus:border-foreground/40 focus:ring-2 focus:ring-ring/20",
          size === "lg" ? "h-12 pl-12 pr-4 text-base" : "h-9 pl-9 pr-3 text-sm"
        )}
      />
    </form>
  );
}

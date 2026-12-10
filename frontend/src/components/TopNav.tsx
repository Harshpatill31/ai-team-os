import { Clock, Loader2, Plus, Search, Sparkles, X } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { semanticSearch } from '../lib/api';
import type { SemanticSearchResponse } from '../types/database';

interface TopNavProps {
  projectId: string | null;
  workspaceName?: string | null;
  projectTitle?: string | null;
  realtimeConnected: boolean;
  onOpenNewBrief: () => void;
}

export function TopNav({
  projectId,
  workspaceName,
  projectTitle,
  realtimeConnected,
  onOpenNewBrief,
}: TopNavProps) {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [searchResult, setSearchResult] = useState<SemanticSearchResponse | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setPopoverOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setPopoverOpen(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  async function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setPopoverOpen(true);
    setIsSearching(true);
    setSearchError(null);
    setSearchResult(null);

    try {
      const data = await semanticSearch(
        {
          project_id: projectId,
          query: trimmed,
        },
        controller.signal,
      );
      setSearchResult(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setSearchError(
        err instanceof Error ? err.message : 'Unable to complete semantic search.',
      );
    } finally {
      setIsSearching(false);
    }
  }

  const answerText =
    searchResult?.answer ||
    searchResult?.response ||
    searchResult?.result ||
    (searchResult ? JSON.stringify(searchResult, null, 2) : '');

  return (
    <header className="sticky top-0 z-30 border-b border-[#EAE6DD] bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-5 py-3.5 lg:px-7">
        {/* Left: Brand & Active Context */}
        <div className="flex items-center gap-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED] text-white shadow-sm shadow-purple-500/20">
            <Sparkles className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-[16px] font-semibold tracking-tight text-stone-900">
                AI Operating System for Teams
              </h1>
              <span
                title={
                  realtimeConnected
                    ? 'Connected to Supabase Realtime'
                    : 'Realtime standby'
                }
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                  realtimeConnected
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80'
                    : 'bg-stone-100 text-stone-500 ring-1 ring-stone-200'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    realtimeConnected ? 'bg-emerald-500 animate-pulse' : 'bg-stone-400'
                  }`}
                />
                {realtimeConnected ? 'Live' : 'Sync'}
              </span>
            </div>
            {(workspaceName || projectTitle) && (
              <p className="text-xs text-stone-500">
                {workspaceName ?? 'Workspace'}
                {projectTitle ? ` · ${projectTitle}` : ''}
              </p>
            )}
          </div>
        </div>

        {/* Center: Semantic Search Bar + AI Answer Popover */}
        <div ref={searchContainerRef} className="relative flex-1 max-w-xl min-w-[260px]">
          <form onSubmit={handleSearchSubmit} className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-stone-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onFocus={() => {
                if (searchResult || searchError || isSearching) {
                  setPopoverOpen(true);
                }
              }}
              placeholder="Ask anything across tasks, chats & blockers..."
              aria-label="Semantic search across tasks, chats and blockers"
              className="w-full rounded-xl border border-[#E5E0D5] bg-[#FAF8F4] py-2 pl-10 pr-20 text-sm text-stone-800 placeholder:text-stone-400 transition focus:border-[#7C3AED] focus:bg-white focus:outline-none focus:ring-3 focus:ring-purple-500/15"
            />
            <button
              type="submit"
              disabled={isSearching || !query.trim()}
              className="absolute right-1.5 rounded-lg bg-white px-2.5 py-1 text-xs font-medium text-stone-700 shadow-xs ring-1 ring-[#E5E0D5] transition hover:bg-purple-50 hover:text-[#7C3AED] hover:ring-purple-200 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              {isSearching ? 'Asking…' : 'Ask AI'}
            </button>
          </form>

          {popoverOpen && (
            <div className="absolute left-0 right-0 top-full mt-2 overflow-hidden rounded-2xl border border-[#E5E0D5] bg-white shadow-xl shadow-stone-900/8 z-50">
              <div className="flex items-center justify-between border-b border-[#F1EDE4] bg-[#FAF8F4] px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#7C3AED]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>AI Semantic Answer</span>
                </div>
                <div className="flex items-center gap-2">
                  {!isSearching &&
                    !searchError &&
                    typeof searchResult?.latency_ms === 'number' && (
                      <span
                        title="End-to-end RAG query latency"
                        className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80"
                      >
                        <Clock className="h-3 w-3" />
                        {searchResult.latency_ms}ms
                      </span>
                    )}
                  <button
                    type="button"
                    onClick={() => setPopoverOpen(false)}
                    className="rounded-md p-1 text-stone-400 hover:bg-stone-200/60 hover:text-stone-700 cursor-pointer"
                    aria-label="Close search answer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto p-4 text-sm">
                {isSearching && (
                  <div className="flex items-center gap-2.5 text-stone-500 py-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[#7C3AED]" />
                    <span>Searching across tasks, chat history, and blockers…</span>
                  </div>
                )}

                {!isSearching && searchError && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900">
                    <p className="font-semibold mb-0.5">Search service unavailable</p>
                    <p>{searchError}</p>
                  </div>
                )}

                {!isSearching && !searchError && searchResult && (
                  <div className="space-y-3">
                    <p className="whitespace-pre-wrap leading-relaxed text-stone-800">
                      {answerText || 'No answer returned.'}
                    </p>
                    {searchResult.sources && searchResult.sources.length > 0 && (
                      <div className="border-t border-[#F1EDE4] pt-2.5">
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                          Cited Sources
                        </p>
                        <ul className="space-y-1.5">
                          {searchResult.sources.map((src, idx) => {
                            const showContent =
                              src.content &&
                              src.title &&
                              src.content.trim() !== src.title.trim();

                            return (
                              <li
                                key={src.id ?? `${src.title ?? src.type ?? 'src'}-${idx}`}
                                className="rounded-lg border border-[#EFECE4] bg-[#FAF8F4] px-2.5 py-2 text-xs text-stone-600"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[10px] font-bold text-stone-400">
                                      [{idx + 1}]
                                    </span>
                                    {src.type && (
                                      <span className="shrink-0 rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[#7C3AED]">
                                        {src.type}
                                      </span>
                                    )}
                                    <span className="truncate font-semibold text-stone-800">
                                      {src.title || src.content}
                                    </span>
                                  </div>
                                  {typeof src.similarity === 'number' && src.similarity > 0 && (
                                    <span className="shrink-0 text-[10px] font-medium text-stone-400">
                                      {Math.round(src.similarity * 100)}% match
                                    </span>
                                  )}
                                </div>
                                {showContent && (
                                  <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-stone-600">
                                    {src.content}
                                  </p>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Right: Primary Action */}
        <button
          type="button"
          onClick={onOpenNewBrief}
          className="inline-flex items-center gap-2 rounded-xl bg-[#7C3AED] px-4 py-2 text-sm font-semibold text-white shadow-sm shadow-purple-600/20 transition hover:bg-[#6D28D9] active:scale-[0.99] cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>New Launch Brief</span>
        </button>
      </div>
    </header>
  );
}

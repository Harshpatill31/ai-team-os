import { Loader2, MessageSquare, Send } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { Message } from '../types/database';

interface TeamChatProps {
  messages: Message[];
  projectId: string | null;
  isAnalyzing?: boolean;
  onSendMessage: (content: string, sender: string) => Promise<void>;
}

const TEAM_SENDERS = ['Alex (PM)', 'Maya (Eng)', 'Sam (Mktg)'];

export function TeamChat({
  messages,
  projectId,
  isAnalyzing = false,
  onSendMessage,
}: TeamChatProps) {
  const [draft, setDraft] = useState('');
  const [sender, setSender] = useState(TEAM_SENDERS[0]);
  const [isSending, setIsSending] = useState(false);

  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !projectId || isSending) return;

    setIsSending(true);
    setDraft('');
    try {
      await onSendMessage(trimmed, sender);
    } catch {
      // Restore draft if Supabase insert failed
      setDraft(trimmed);
    } finally {
      setIsSending(false);
    }
  }

  return (
    <section
      aria-label="Live Team Chat"
      className="flex min-h-[380px] flex-1 flex-col overflow-hidden rounded-2xl border border-[#E7E3DA] bg-white shadow-xs"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#F1EDE4] bg-[#FAF8F4] px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#7C3AED]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-stone-700">
            Live Team Chat
          </h2>
          {isAnalyzing && (
            <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-semibold text-[#7C3AED]">
              <Loader2 className="h-3 w-3 animate-spin" />
              AI analyzing…
            </span>
          )}
        </div>
        <select
          value={sender}
          onChange={(e) => setSender(e.target.value)}
          aria-label="Chat sender"
          className="rounded-lg border border-[#E5E0D5] bg-white px-2 py-1 text-[11px] font-medium text-stone-600 focus:border-[#7C3AED] focus:outline-none"
        >
          {TEAM_SENDERS.map((person) => (
            <option key={person} value={person}>
              {person}
            </option>
          ))}
        </select>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 max-h-[360px]">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-[#E5E0D5] bg-[#FAF8F4]/60 p-4 text-center">
            <p className="text-xs font-medium text-stone-500">
              No messages yet
            </p>
            <p className="mt-1 text-[11px] text-stone-400">
              Post a blocker or status update — AI automatically watches chat for launch risks.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isAi = msg.sender.toLowerCase().includes('ai');

            return (
              <div
                key={msg.id}
                className={`rounded-xl px-3.5 py-2.5 text-xs ${
                  isAi
                    ? 'border border-purple-200 bg-purple-50/70 text-stone-800'
                    : 'border border-[#EFECE4] bg-[#FAF8F4] text-stone-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-semibold ${
                      isAi ? 'text-[#7C3AED]' : 'text-stone-900'
                    }`}
                  >
                    {msg.sender}
                  </span>
                  <span className="text-[10px] text-stone-400">
                    {new Date(msg.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap leading-relaxed text-stone-700">
                  {msg.content}
                </p>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-[#F1EDE4] bg-[#FAF8F4]/70 p-3"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={!projectId || isSending}
            placeholder={
              projectId
                ? 'Share an update or blocker (e.g. Auth service is blocked...)'
                : 'Waiting for active project...'
            }
            aria-label="Team chat message"
            className="flex-1 rounded-xl border border-[#E5E0D5] bg-white px-3 py-2 text-xs text-stone-800 placeholder:text-stone-400 focus:border-[#7C3AED] focus:outline-none focus:ring-3 focus:ring-purple-500/15 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!projectId || isSending || !draft.trim()}
            aria-label="Send message"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#7C3AED] text-white shadow-xs transition hover:bg-[#6D28D9] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </section>
  );
}

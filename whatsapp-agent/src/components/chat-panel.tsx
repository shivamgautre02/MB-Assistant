"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Avatar } from "@/components/avatar";
import { api } from "@/lib/client-api";
import { bubbleTime, dayLabel } from "@/lib/format";
import { MESSAGE_PAGE_SIZE, type Conversation, type Message, type Mode } from "@/lib/types";

const DAY = 24 * 60 * 60 * 1000;

function merge(a: Message[], b: Message[]) {
  const byId = new Map([...a, ...b].map((m) => [m.id, m]));
  return [...byId.values()].sort((x, y) => Date.parse(x.created_at) - Date.parse(y.created_at));
}

type Props = {
  conversation: Conversation;
  incoming: Message[];
  syncKey: number;
  onBack: () => void;
  onModeChange: (mode: Mode) => Promise<void>;
};

export function ChatPanel({ conversation, incoming, syncKey, onBack, onModeChange }: Props) {
  const { id, mode } = conversation;
  const [fetched, setFetched] = useState<Message[] | null>(null);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const loadedOnce = useRef(false);

  const add = useCallback((list: Message[]) => setFetched((old) => merge(old ?? [], list)), []);

  useEffect(() => {
    let current = true;
    api<Message[]>(`/api/conversations/${id}/messages`)
      .then((page) => {
        if (!current) return;
        add(page);
        // Only this chat's first load decides this; reloads after a reconnect just fill gaps.
        if (!loadedOnce.current) {
          loadedOnce.current = true;
          setHasEarlier(page.length === MESSAGE_PAGE_SIZE);
        }
      })
      .catch((e: Error) => current && setError(e.message));
    return () => {
      current = false;
    };
  }, [id, syncKey, add]);

  // Copy pushed messages for this chat into its own list.
  const [lastIncoming, setLastIncoming] = useState(incoming);
  if (incoming !== lastIncoming) {
    setLastIncoming(incoming);
    const mine = incoming.filter((m) => m.conversation_id === id);
    if (mine.length) setFetched((old) => merge(old ?? [], mine));
  }

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(tick);
  }, []);

  // Follow new messages unless the reader has scrolled up.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [fetched]);

  // Also when the area shrinks: phone keyboard, a growing draft, a notice.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (atBottom.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  async function loadEarlier() {
    if (!fetched?.length) return;
    const el = scroller.current;
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
    try {
      const page = await api<Message[]>(
        `/api/conversations/${id}/messages?before=${encodeURIComponent(fetched[0].created_at)}`,
      );
      add(page);
      setHasEarlier(page.length === MESSAGE_PAGE_SIZE);
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - fromBottom;
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    try {
      const sent = await api<Message[]>(`/api/conversations/${id}/send`, "POST", { text });
      atBottom.current = true;
      add(sent);
      setDraft("");
    } catch (e) {
      setError(`Not sent: ${(e as Error).message}`);
    } finally {
      setSending(false);
    }
  }

  async function switchMode(next: Mode) {
    if (next === mode) return;
    setSwitching(true);
    setError("");
    try {
      await onModeChange(next);
    } catch (e) {
      setError(`Mode not changed: ${(e as Error).message}`);
    } finally {
      setSwitching(false);
    }
  }

  const lastUserAt = conversation.last_user_message_at;
  const windowClosed = !lastUserAt || now - Date.parse(lastUserAt) > DAY;

  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-panel px-4 py-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to conversations"
          className="rounded-md px-2 py-1 text-xl leading-none hover:bg-raised md:hidden"
        >
          ←
        </button>
        <Avatar name={conversation.name} phone={conversation.phone} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{conversation.name || `+${conversation.phone}`}</h2>
          {conversation.name && <p className="truncate text-sm text-muted">+{conversation.phone}</p>}
        </div>
        <div role="group" aria-label="Who replies" className="flex rounded-full bg-raised p-1 text-sm font-medium">
          {(["agent", "human"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              disabled={switching}
              onClick={() => switchMode(m)}
              className={`rounded-full px-3 py-1 ${
                mode !== m
                  ? "text-muted hover:text-ink"
                  : m === "agent"
                    ? "bg-agent-soft text-agent"
                    : "bg-human-soft text-human"
              }`}
            >
              {m === "agent" ? "AI agent" : "Human"}
            </button>
          ))}
        </div>
      </header>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-10"
      >
        {hasEarlier && (
          <button
            type="button"
            onClick={loadEarlier}
            className="mx-auto mb-3 block rounded-full bg-panel px-3 py-1 text-sm hover:bg-raised"
          >
            Load earlier messages
          </button>
        )}
        {!fetched && !error && <p className="text-center text-sm text-muted">Loading…</p>}
        <ol className="flex flex-col gap-1.5">
          {fetched?.map((m, i) => {
            const day = dayLabel(m.created_at);
            const newDay = i === 0 || dayLabel(fetched[i - 1].created_at) !== day;
            const fromUser = m.role === "user";
            return (
              <li key={m.id} className="flex flex-col">
                {newDay && (
                  <span className="my-2 self-center rounded-md bg-panel px-2 py-1 text-xs text-muted">{day}</span>
                )}
                <div
                  className={`max-w-[85%] rounded-lg px-3 py-2 md:max-w-[65%] ${
                    fromUser ? "self-start rounded-tl-none bg-raised" : "self-end rounded-tr-none bg-sent"
                  }`}
                >
                  {!fromUser && (
                    <p className={`text-xs font-semibold ${m.sent_by === "ai" ? "text-agent" : "text-human"}`}>
                      {m.sent_by === "ai" ? "AI" : "You"}
                    </p>
                  )}
                  <p className="wrap-anywhere whitespace-pre-wrap">{m.content}</p>
                  <time dateTime={m.created_at} className="block text-right text-xs opacity-70">
                    {bubbleTime(m.created_at)}
                  </time>
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <form onSubmit={send} className="shrink-0 border-t border-line bg-panel px-4 py-3">
        {error && <p role="alert" className="mb-2 text-sm text-danger">{error}</p>}
        {windowClosed && (
          <p className="mb-2 text-sm text-human">
            It has been over 24 hours since this customer wrote, so WhatsApp will likely reject a normal reply.
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            aria-label="Message"
            placeholder={mode === "agent" ? "Send a message yourself (the AI stays on)" : "Write a reply"}
            className="field-sizing-content max-h-40 min-h-11 min-w-0 flex-1 resize-none rounded-lg bg-raised px-3 py-2.5 placeholder:text-muted"
          />
          <button
            disabled={sending || !draft.trim()}
            className="h-11 shrink-0 rounded-lg bg-accent px-4 font-medium text-white disabled:opacity-50"
          >
            {sending ? "Sending…" : "Send"}
          </button>
        </div>
      </form>
    </main>
  );
}

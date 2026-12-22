"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/avatar";
import { ChatPanel } from "@/components/chat-panel";
import { SignOutButton } from "@/components/sign-out-button";
import { api } from "@/lib/client-api";
import { listTime } from "@/lib/format";
import { browserClient } from "@/lib/supabase-browser";
import type { Conversation, Message, Mode } from "@/lib/types";

export function Dashboard() {
  const [conversations, setConversations] = useState<Conversation[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [live, setLive] = useState(true);
  const [error, setError] = useState("");
  // Recent messages pushed by Realtime (several can arrive at once), and a counter that asks the open
  // chat to reload after a reconnect, when pushes may have been missed.
  const [incoming, setIncoming] = useState<Message[]>([]);
  const [syncKey, setSyncKey] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Counts list loads and mode changes, so a load that started earlier can't overwrite newer data.
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++generation.current;
    try {
      const list = await api<Conversation[]>("/api/conversations");
      if (mine !== generation.current) return;
      setConversations(list);
      setError("");
    } catch (e) {
      if (mine === generation.current) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const supabase = browserClient();
    const refreshSoon = () => {
      clearTimeout(timer.current);
      timer.current = setTimeout(refresh, 150);
    };
    const channel = supabase
      .channel("dashboard")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (change) => {
        setIncoming((list) => [...list.slice(-49), change.new as Message]);
        refreshSoon();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, refreshSoon);

    let cancelled = false;
    refreshSoon();
    // Realtime must know who we are before subscribing, or RLS hides every row.
    supabase.realtime.setAuth().then(() => {
      if (cancelled) return;
      channel.subscribe((status) => {
        if (cancelled) return;
        setLive(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") {
          refreshSoon();
          setSyncKey((k) => k + 1);
        }
      });
    });
    return () => {
      cancelled = true;
      clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [refresh]);

  const selected = conversations?.find((c) => c.id === selectedId) ?? null;

  // Reading a conversation clears its unread count.
  const unreadOpen = selected?.unread ? selected.id : null;
  const latestUnread = selected?.last_user_message_at;
  useEffect(() => {
    if (!unreadOpen) return;
    api(`/api/conversations/${unreadOpen}`, "PATCH", { read: true }).catch(() => {});
  }, [unreadOpen, latestUnread]);

  async function changeMode(id: string, mode: Mode) {
    await api(`/api/conversations/${id}`, "PATCH", { mode });
    generation.current++;
    setConversations((list) => list?.map((c) => (c.id === id ? { ...c, mode } : c)) ?? null);
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside
        className={`${selected ? "hidden md:flex" : "flex"} w-full shrink-0 flex-col border-r border-line bg-panel md:w-80 lg:w-96`}
      >
        <header className="flex h-16 shrink-0 items-center justify-between px-4">
          <div>
            <h1 className="font-semibold">WhatsApp AI Agent</h1>
            {conversations && (
              <p className="text-sm text-muted">
                {conversations.length} conversation{conversations.length === 1 ? "" : "s"}
              </p>
            )}
          </div>
          <SignOutButton />
        </header>
        {!live && (
          <p role="status" className="bg-human-soft px-4 py-2 text-sm text-human">
            Live updates are disconnected. Reconnecting…
          </p>
        )}
        {error && (
          <p role="alert" className="px-4 py-2 text-sm text-danger">
            {error}{" "}
            <button type="button" onClick={refresh} className="underline">
              Try again
            </button>
          </p>
        )}
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {conversations?.map((c) => {
            const showUnread = c.mode === "human" && c.unread > 0 && c.id !== selectedId;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  aria-current={c.id === selectedId}
                  onClick={() => setSelectedId(c.id)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left -outline-offset-2 hover:bg-raised aria-[current=true]:bg-raised"
                >
                  <Avatar name={c.name} phone={c.phone} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-medium">{c.name || `+${c.phone}`}</span>
                      <time
                        dateTime={c.updated_at}
                        className={`shrink-0 text-xs ${showUnread ? "font-semibold text-human" : "text-muted"}`}
                      >
                        {listTime(c.updated_at)}
                      </time>
                    </span>
                    <span className="mt-0.5 flex items-center justify-between gap-3">
                      <span className={`min-w-0 flex-1 truncate text-sm ${showUnread ? "font-medium" : "text-muted"}`}>
                        {c.last_message_role === "assistant" && "↪ "}
                        {c.last_message}
                      </span>
                      {showUnread && (
                        <span
                          aria-label={`${c.unread} unread`}
                          className="min-w-5 shrink-0 rounded-full bg-human px-1.5 text-center text-xs leading-5 font-semibold text-panel"
                        >
                          {c.unread}
                        </span>
                      )}
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${
                          c.mode === "agent" ? "bg-agent-soft text-agent" : "bg-human-soft text-human"
                        }`}
                      >
                        {c.mode === "agent" ? "AI" : "Human"}
                      </span>
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          {conversations?.length === 0 && (
            <li className="px-4 py-6 text-sm text-muted">
              No conversations yet. They appear here when someone messages your WhatsApp number.
            </li>
          )}
          {!conversations && !error && <li className="px-4 py-6 text-sm text-muted">Loading…</li>}
        </ul>
      </aside>

      {selected ? (
        <ChatPanel
          key={selected.id}
          conversation={selected}
          incoming={incoming}
          syncKey={syncKey}
          onBack={() => setSelectedId(null)}
          onModeChange={(mode) => changeMode(selected.id, mode)}
        />
      ) : (
        <main className="hidden flex-1 items-center justify-center p-6 text-muted md:flex">
          Choose a conversation to read it.
        </main>
      )}
    </div>
  );
}

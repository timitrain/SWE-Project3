'use client';

import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api-client';
import { Notice } from '../components/StatusText';

interface Message {
  messageId: string;
  to: string;
  subject: string;
  body: string;
  kind: string;
  sentAt: string;
}

/** The mock email outbox (DEMO_MODE only), so security codes can be read in a demo. */
export function DemoMailbox() {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [off, setOff] = useState(false);

  const fetchMessages = useCallback(() => api<{ messages: Message[] }>('/api/demo/mailbox'), []);
  const onError = useCallback((e: unknown) => {
    if (e instanceof ApiError && e.status === 404) setOff(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetchMessages()
      .then((r) => !cancelled && setMessages(r.messages))
      .catch((e) => !cancelled && onError(e));
    return () => {
      cancelled = true;
    };
  }, [fetchMessages, onError]);

  if (off) return <Notice tone="warning">Demo mode is off, so the demo mailbox is not available.</Notice>;
  if (!messages) return <p>Loading messages…</p>;

  return (
    <div>
      <button type="button" className="pf-btn pf-btn-secondary mb-4" onClick={() => void fetchMessages().then((r) => setMessages(r.messages)).catch(onError)}>
        Refresh messages
      </button>
      {messages.length === 0 ? (
        <p>No emails have been sent yet.</p>
      ) : (
        <ul className="list-none p-0" data-testid="mailbox">
          {messages.map((m) => (
            <li key={m.messageId} className="pf-card mb-3">
              <h2 className="mb-1 text-lg font-bold">{m.subject}</h2>
              <p className="mb-1 text-sm">
                To: {m.to} · {new Date(m.sentAt).toLocaleString()}
              </p>
              <p className="m-0 whitespace-pre-wrap">{m.body}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

import type { AgentCard } from './types';

/**
 * Conversations live on this device, per account, keyed by the account address
 * that the vault already records. `0007` D-6 chose client-held history so the
 * server never stores what the owner asked their agent; the trade-off is
 * explicit: another device starts empty.
 */
export type ChatMessage = {
    id: number;
    from: 'me' | 'agent';
    text?: string;
    /** Each role's own reasoning for this turn, kept apart: the supervisor's
     *  thinking is not the analyzer's. */
    thinking?: { role: string; text: string }[];
    /** 'analyzer_only' and friends, when the supervisor decided one. */
    route?: string;
    cards?: AgentCard[];
};

export type ChatThread = {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    messages: ChatMessage[];
};

const LIMIT = 20;

const storageKey = (account: string) => `philaepay.chat.v1:${account.toLowerCase()}`;

const read = (account: string): ChatThread[] => {
    if (typeof window === 'undefined' || !account) {
        return [];
    }
    try {
        const raw = window.localStorage.getItem(storageKey(account));
        const parsed = raw ? JSON.parse(raw) : [];
        if (!Array.isArray(parsed)) {
            return [];
        }
        return parsed.filter((thread): thread is ChatThread => Boolean(thread && typeof thread.id === 'string' && Array.isArray(thread.messages)));
    } catch {
        return [];
    }
};

const write = (account: string, threads: ChatThread[]): void => {
    if (typeof window === 'undefined' || !account) {
        return;
    }
    window.localStorage.setItem(storageKey(account), JSON.stringify(threads.slice(0, LIMIT)));
};

const titleOf = (thread: ChatThread): string => {
    const first = thread.messages.find((message) => message.from === 'me' && (message.text ?? '').trim());
    if (!first?.text) {
        return 'New chat';
    }
    const clean = first.text.trim().replace(/\s+/g, ' ');
    return clean.length > 48 ? `${clean.slice(0, 48)}…` : clean;
};

export function loadThreads(account: string): ChatThread[] {
    return read(account).sort((left, right) => right.updatedAt - left.updatedAt);
}

export function loadThread(account: string, id: string): ChatThread | null {
    return read(account).find((thread) => thread.id === id) ?? null;
}

export function saveThread(account: string, thread: ChatThread): void {
    const threads = read(account).filter((item) => item.id !== thread.id);
    write(account, [{ ...thread, title: titleOf(thread), updatedAt: Date.now() }, ...threads]);
}

export function deleteThread(account: string, id: string): void {
    write(account, read(account).filter((thread) => thread.id !== id));
}

export function newThreadId(): string {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** A thread only exists once the owner has sent something. */
export function isRealThread(thread: ChatThread): boolean {
    return thread.messages.some((message) => message.from === 'me' && Boolean((message.text ?? '').trim()));
}

/** Drops the empty conversations an earlier build created on open. */
export function pruneEmptyThreads(account: string): void {
    const threads = read(account);
    const kept = threads.filter(isRealThread);
    if (kept.length !== threads.length) {
        write(account, kept);
    }
}

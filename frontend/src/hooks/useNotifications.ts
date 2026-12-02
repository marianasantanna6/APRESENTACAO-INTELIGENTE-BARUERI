import { useCallback, useEffect, useState } from "react";
import { authFetch } from "../lib/apiClient";

export type Notification = {
  id: string;
  action: "aprovou" | "rejeitou";
  project: string;
  projectName: string | null;
  actorName: string | null;
  moment: string;
  read: boolean;
};

type ApiLog = {
  id: string;
  action: string;
  project: string;
  moment: string;
  project_name?: string | null;
  user_name?: string | null;
};

// Busca de novo de tempos em tempos e ao voltar para a aba: uma aprovação feita em outra
// sessão aparece sem precisar recarregar a página.
const REFRESH_INTERVAL_MS = 30_000;

// Guardado por usuário: no mesmo navegador, quem entra com outra conta não herda o
// "já lidas" de quem saiu.
function storageKey(userId: string) {
  return `barueri:last_seen_notification:${userId}`;
}

function getLastSeenId(userId: string): string | null {
  try {
    return localStorage.getItem(storageKey(userId));
  } catch {
    return null;
  }
}

function setLastSeenId(userId: string, id: string) {
  try {
    localStorage.setItem(storageKey(userId), id);
  } catch {
    // ignore
  }
}

/** Aprovações e rejeições dos projetos criados pelo usuário logado. */
export function useNotifications(userId: string) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [res, resR] = await Promise.all([
        authFetch("/api/projects-logs?mine_projects=true&action=aprovou"),
        authFetch("/api/projects-logs?mine_projects=true&action=rejeitou"),
      ]);
      if (!res.ok || !resR.ok) return;

      const approved: ApiLog[] = await res.json();
      const rejected: ApiLog[] = await resR.json();

      const all = [...approved, ...rejected].sort(
        (a, b) => new Date(b.moment).getTime() - new Date(a.moment).getTime(),
      );

      const lastSeen = getLastSeenId(userId);
      const lastSeenNum = lastSeen ? BigInt(lastSeen) : 0n;

      const mapped: Notification[] = all.map((log) => ({
        id: log.id,
        action: log.action as "aprovou" | "rejeitou",
        project: log.project,
        projectName: log.project_name ?? null,
        actorName: log.user_name ?? null,
        moment: log.moment,
        read: BigInt(log.id) <= lastSeenNum,
      }));

      setNotifications(mapped);
      setUnreadCount(mapped.filter((n) => !n.read).length);
    } catch {
      // silently fail
    }
  }, [userId]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, REFRESH_INTERVAL_MS);
    function handleVisibility() {
      if (document.visibilityState === "visible") refresh();
    }
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  function markAllRead() {
    if (notifications.length === 0) return;
    const maxId = notifications.reduce(
      (max, n) => (BigInt(n.id) > BigInt(max) ? n.id : max),
      "0",
    );
    setLastSeenId(userId, maxId);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
  }

  function open() {
    setIsOpen(true);
    markAllRead();
  }

  function close() {
    setIsOpen(false);
  }

  return { notifications, unreadCount, isOpen, open, close, refresh };
}

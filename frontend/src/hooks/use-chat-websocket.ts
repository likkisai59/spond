import { useEffect, useRef } from "react";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { messageReceived } from "@/store/sports/messages-slice";
import { siteConfig } from "@/config/site";
import type { ChatMessage } from "@/types";

export function useChatWebSocket(conversationId: string | null) {
  const dispatch = useAppDispatch();
  const currentUserId = useAppSelector((state) => state.auth.user?.id);
  const ws = useRef<WebSocket | null>(null);

  useEffect(() => {
    if (!conversationId) return;

    const wsBase = siteConfig.apiUrl.replace(/^http/, "ws");
    const wsUrl = `${wsBase}/api/v1/messages/ws/${conversationId}`;
    ws.current = new WebSocket(wsUrl);

    ws.current.onopen = () => {
      console.log("WebSocket connected for conversation:", conversationId);
    };

    ws.current.onmessage = (event) => {
      try {
        const raw = JSON.parse(event.data);
        const msg = raw?.data ?? raw;
        const normalized: ChatMessage = {
          id: msg.id || msg._id || raw.id,
          senderId: msg.senderId || msg.sender_id || raw.senderId || "",
          senderName: msg.senderName || msg.sender_name || raw.senderName || "Member",
          content: msg.content ?? raw.content ?? "",
          sentAt: msg.sentAt || msg.created_at || raw.sentAt || new Date().toISOString(),
          isMine: Boolean(msg.isMine || raw.isMine || (currentUserId && (msg.senderId || msg.sender_id) === currentUserId)),
        };
        dispatch(
          messageReceived({
            conversationId: msg.conversationId || msg.conversation_id || conversationId,
            groupId: msg.groupId || raw.groupId,
            currentUserId,
            message: normalized,
          })
        );
      } catch (e) {
        console.error("Failed to parse websocket message", e);
      }
    };

    ws.current.onclose = () => {
      console.log("WebSocket disconnected");
    };

    return () => {
      ws.current?.close();
    };
  }, [conversationId, currentUserId, dispatch]);

  const sendMessage = (content: string, senderId = "me", senderName = "You") => {
    if (ws.current?.readyState === WebSocket.OPEN) {
      ws.current.send(
        JSON.stringify({
          content,
          senderId,
          senderName,
        })
      );
    }
  };

  return { sendMessage };
}

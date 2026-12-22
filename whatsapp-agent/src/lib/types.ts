export type Mode = "agent" | "human";

export type Conversation = {
  id: string;
  phone: string;
  name: string | null;
  mode: Mode;
  updated_at: string;
  last_message: string | null;
  last_message_role: "user" | "assistant" | null;
  unread: number;
  last_user_message_at: string | null;
};

export type Message = {
  id: string;
  conversation_id: string;
  role: "user" | "assistant";
  sent_by: "ai" | "human" | null;
  content: string;
  created_at: string;
};

export const MESSAGE_COLUMNS = "id, conversation_id, role, sent_by, content, created_at";
export const MESSAGE_PAGE_SIZE = 100;

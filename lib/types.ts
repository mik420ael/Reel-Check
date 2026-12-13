// Shapes of the Instagram messaging webhook (only the fields we use).

export interface WebhookBody {
  object: string;
  entry?: WebhookEntry[];
}

export interface WebhookEntry {
  id: string; // our Instagram account ID
  time: number;
  messaging?: MessagingEvent[];
}

export interface MessagingEvent {
  sender: { id: string }; // Instagram scoped ID (IGSID) of the person
  recipient: { id: string };
  timestamp: number;
  message?: {
    mid: string;
    text?: string;
    is_echo?: boolean;
    is_deleted?: boolean;
    is_unsupported?: boolean;
    attachments?: Attachment[];
  };
}

export interface Attachment {
  type: string; // ig_reel, reel, video, image, share, ig_post, story_mention, ...
  payload?: {
    url?: string;
    reel_video_id?: string;
    title?: string;
    id?: string;
  };
}

// Stage 1 output (Gemini)
export interface Extraction {
  language: string;
  summary: string;
  transcript: string;
  on_screen_text: string;
  claims: { claim: string; importance: number }[];
}

// Stage 2 output (Grok)
export type Verdict =
  | "true"
  | "mostly_true"
  | "misleading"
  | "mostly_false"
  | "false"
  | "unverifiable";

export interface ClaimVerdict {
  claim: string;
  verdict: Verdict;
  explanation: string;
  sources: { title: string; url: string }[];
}

export interface CheckResult {
  summary: string;
  verdicts: ClaimVerdict[];
}

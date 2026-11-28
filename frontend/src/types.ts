export type Role = 'user' | 'admin';
export type MeetingStatus = 'scheduled' | 'live' | 'ended' | 'cancelled';
export type ParticipantStatus = 'waiting' | 'admitted' | 'joined' | 'left' | 'denied' | 'removed';

export interface User {
  id: number;
  email: string;
  display_name: string;
  avatar_url: string | null;
  role: Role;
  timezone: string;
  created_at?: string;
}

export interface PublicConfig {
  app_name: string;
  site_name: string;
  site_tagline: string;
  brand_primary: string;
  brand_accent: string;
  logo_url: string | null;
  allow_registration: boolean;
  features: Record<string, boolean>;
  base_url: string;
  realtime_url: string;
  authenticated: boolean;
  csrf: string;
}

export interface Meeting {
  id: number;
  code: string;
  title: string;
  description: string | null;
  status: MeetingStatus;
  type: 'instant' | 'scheduled';
  start_at: string | null;
  duration_min: number;
  timezone: string;
  host_name: string;
  waiting_room: boolean;
  require_auth: boolean;
  mute_on_entry: boolean;
  locked: boolean;
  has_passcode: boolean;
  allow_chat: boolean;
  allow_screen_share: boolean;
  allow_whiteboard: boolean;
  allow_recording: boolean;
  max_participants: number;
  is_host: boolean;
  is_cohost: boolean;
  join_url: string;
}

export interface MeetingListItem {
  id: number;
  code: string;
  title: string;
  status: MeetingStatus;
  type: 'instant' | 'scheduled';
  start_at: string | null;
  duration_min: number;
  ended_at: string | null;
  host_name: string;
  is_host: boolean;
  participant_count: number;
  has_passcode: boolean;
}

export interface Participant {
  id: number;
  display_name: string;
  role: 'host' | 'cohost' | 'participant';
  status: ParticipantStatus;
  livekit_identity: string;
  hand_raised?: boolean | number;
  joined_at?: string | null;
  created_at?: string;
}

export interface ChatFile {
  id: number;
  name: string;
  mime: string;
  size: number;
}

export interface ChatMessage {
  id: number;
  meeting_id?: number;
  sender_participant_id: number | null;
  sender_name: string;
  body: string;
  visibility: 'public' | 'private';
  recipient_participant_id: number | null;
  file: ChatFile | null;
  created_at: string;
}

export interface Poll {
  id: number;
  meeting_id?: number;
  question: string;
  options: string[];
  anonymous: boolean;
  status: 'open' | 'closed';
  counts: number[];
  total_votes: number;
  my_vote?: number | null;
  created_at?: string;
}

export interface Question {
  id: number;
  meeting_id?: number;
  participant_id: number | null;
  author_name: string;
  body: string;
  answered: boolean;
  upvotes: number;
  my_upvote?: boolean;
  created_at: string;
}

export interface Recording {
  id: number;
  meeting_id: number;
  meeting_title: string;
  meeting_code: string;
  host_name: string;
  size: number;
  duration_sec: number;
  status: 'recording' | 'uploading' | 'ready' | 'failed';
  started_at: string;
  ended_at: string | null;
  download_url: string;
}

export interface AttendanceRow {
  participant_id: number;
  display_name: string;
  role: string;
  status: string;
  first_joined_at: string | null;
  last_left_at: string | null;
  seconds: number;
  sessions: number;
}

export interface IntelligenceItem {
  text: string;
  speaker: string;
  at_ms: number;
}

export interface MeetingInsights {
  meeting: Meeting;
  generated_at: string;
  transcript_available: boolean;
  confidence: 'low' | 'medium' | 'high';
  summary: string;
  stats: {
    captions: number;
    words: number;
    speakers: number;
    duration_sec: number;
    chat_messages: number;
    polls: number;
    questions: number;
    sentiment: number;
    engagement: number;
  };
  talk_time: Array<{ name: string; seconds: number; percent: number }>;
  topics: Array<{ term: string; count: number }>;
  action_items: IntelligenceItem[];
  decisions: IntelligenceItem[];
  questions: IntelligenceItem[];
  signals: Array<{ tone: 'good' | 'warn' | 'info'; title: string; detail: string }>;
  timeline: Array<{ at_sec: number; speaker: string; text: string }>;
  attendance: Array<{ name: string; role: string; status: string; seconds: number }>;
}

export interface PrejoinData {
  meeting: Meeting;
  my_participant: Participant | null;
  authenticated: boolean;
}

export interface LobbyGuest {
  id: number;
  display_name: string;
  role: string;
  status: string;
  created_at: string;
}

export interface RoomToken {
  token: string;
  url: string;
  room: string;
  identity: string;
  participant: Participant;
  meeting: Meeting;
}

export interface RealtimeToken {
  token: string;
  url: string;
  scope: 'lobby' | 'room';
  meeting: Meeting;
  participant: Participant;
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  timezone: string;
  created_at?: string;
}

export interface Preferences {
  theme: "light" | "dark" | "system";
  daily_study_target_minutes: number;
  weekly_study_target_minutes: number;
  notifications_enabled: boolean;
  browser_notifications_enabled: boolean;
  reminder_lead_minutes: number;
  ai_provider: string;
  ai_model: string;
}

export interface AuthPayload {
  user: User;
  preferences: Preferences;
  access_token?: string;
}

export interface Subtask {
  id: number;
  title: string;
  is_done: boolean;
  sort_order: number;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  due_date: string | null;
  start_at: string | null;
  end_at: string | null;
  estimated_minutes: number;
  actual_minutes: number;
  recurrence: string;
  reminder_at: string | null;
  tags: string[];
  notes: string;
  sort_order: number;
  completed_at: string | null;
  exam_id: number | null;
  job_application_id: number | null;
  goal_id: number | null;
  habit_id: number | null;
  interview_id: number | null;
  created_at?: string;
  updated_at?: string;
  subtasks: Subtask[];
}

export interface TaskList {
  items: Task[];
  total: number;
  page: number;
  page_size: number;
}

export interface HabitLog {
  id: number;
  date: string;
  status: string;
  note: string;
}

export interface HabitStats {
  current_streak: number;
  longest_streak: number;
  completion_percent_30d: number;
  weekly_completed: number;
  weekly_percent: number;
  today_status: string | null;
  paused?: boolean;
}

export interface Habit {
  id: number;
  name: string;
  description: string;
  category: string;
  icon: string;
  frequency: string;
  target_per_week: number;
  preferred_time: string | null;
  reminder_at: string | null;
  start_date: string;
  is_active: boolean;
  paused_until?: string | null;
  logs: HabitLog[];
  stats: HabitStats;
}

export interface HabitHistoryLog {
  date: string;
  status: string;
}

export interface HabitHistory {
  habit_id: number;
  name: string;
  today: string;
  start: string;
  end: string;
  paused_until: string | null;
  stats: HabitStats;
  logs: HabitHistoryLog[];
}

export interface HabitList {
  items: Habit[];
  today: string;
  summary: { active: number; completed_today: number; percent: number };
}

export interface RoutineActivity {
  id: number;
  title: string;
  start_time: string;
  end_time: string;
  sort_order: number;
}

export interface Routine {
  id: number;
  name: string;
  description: string;
  weekdays: number[];
  is_active: boolean;
  activities: RoutineActivity[];
}

export interface TodayRoutineItem {
  id: number;
  routine_id: number;
  routine_name: string;
  title: string;
  start_time: string;
  end_time: string;
  completed: boolean;
}

export interface TodayRoutine {
  date: string;
  items: TodayRoutineItem[];
  summary: { total: number; completed: number; percent: number };
}

export interface ExamTopic {
  id: number;
  subject_id: number;
  name: string;
  priority: string;
  learning_status: string;
  study_minutes: number;
  completion_percentage: number;
  revision_status: string;
  notes: string;
  resource_links: string[];
}

export interface ExamSubject {
  id: number;
  name: string;
  sort_order: number;
  coverage_percentage?: number;
  completed_topics?: number;
  total_topics?: number;
  topics: ExamTopic[];
}

export interface ExamStats {
  subjects: number;
  topics: number;
  completed_topics: number;
  topic_progress: number;
  study_minutes: number;
  mock_count: number;
  best_mock_percent: number;
  avg_mock_percent: number;
  days_remaining: number | null;
  next_date: string | null;
}

export interface Exam {
  id: number;
  name: string;
  organization: string;
  notification_date: string | null;
  application_deadline: string | null;
  exam_date: string | null;
  admit_card_date: string | null;
  stage: string;
  eligibility_notes: string;
  preparation_status: string;
  important_links: { label?: string; url?: string }[];
  notes: string;
  created_at?: string;
  subjects: ExamSubject[];
  stats: ExamStats;
}

export interface StudySession {
  id: number;
  exam_id: number | null;
  subject_id: number | null;
  topic_id: number | null;
  started_at: string;
  ended_at: string | null;
  duration_minutes: number;
  mode: string;
  notes: string;
  created_at?: string;
}

export interface MockScore {
  id?: number;
  subject_id: number | null;
  subject_name: string;
  marks_obtained: number;
  total_marks: number;
}

export interface MockTest {
  id: number;
  exam_id: number;
  name: string;
  taken_on: string;
  total_marks: number;
  marks_obtained: number;
  attempted: number;
  correct: number;
  incorrect: number;
  accuracy: number;
  time_minutes: number;
  mistakes: string;
  improvement_notes: string;
  scores: MockScore[];
}

export interface Job {
  id: number;
  company: string;
  job_title: string;
  job_description: string;
  job_url: string;
  location: string;
  work_mode: string;
  salary_range: string;
  required_skills: string;
  application_date: string | null;
  resume_version: string;
  cover_letter: string;
  recruiter_name: string;
  recruiter_contact: string;
  follow_up_date: string | null;
  notes: string;
  status: string;
  created_at?: string;
  updated_at?: string;
}

export interface Interview {
  id: number;
  job_application_id: number | null;
  company: string;
  role: string;
  round: string;
  interview_date: string;
  interview_time: string;
  mode: string;
  meeting_link: string;
  interviewer_name: string;
  contact_details: string;
  preparation_notes: string;
  expected_questions: string;
  actual_questions: string;
  feedback: string;
  result: string;
  next_round_date: string | null;
  status: string;
  notes: { id: number; content: string; created_at: string }[];
  prep_tasks?: { id: number; title: string; status: string }[];
}

export interface CalendarItem {
  key?: string;
  id: number;
  source: string;
  title: string;
  date: string;
  start: string | null;
  end: string | null;
  all_day: boolean;
  category: string;
  description?: string;
  status?: string;
  priority?: string;
  recurrence?: string;
  reminder_at?: string | null;
}

export interface Reminder {
  id: number;
  key?: string;
  title: string;
  subtitle?: string;
  remind_at: string;
  is_done: boolean;
  related_type: string;
  related_id: number | null;
  source?: string;
  overdue?: boolean;
}

export interface Milestone {
  id: number;
  title: string;
  is_done: boolean;
  target_date: string | null;
  sort_order: number;
  completed_at?: string | null;
}

export interface Goal {
  id: number;
  title: string;
  description: string;
  category: string;
  start_date: string | null;
  target_date: string | null;
  progress_percentage: number;
  manual_progress: number;
  status: string;
  notes: string;
  milestones: Milestone[];
  created_at?: string;
}

export interface Note {
  id: number;
  title: string;
  content: string;
  category: string;
  tags: string[];
  is_pinned: boolean;
  linked_type: string;
  linked_id: number | null;
  created_at?: string;
  updated_at?: string;
}

export interface JournalEntry {
  id: number | null;
  entry_date: string;
  achievements: string;
  challenges: string;
  lessons: string;
  tomorrow_priorities: string;
  updated_at?: string;
}

export interface DashboardData {
  date: string;
  day: string;
  greeting: string;
  motivational_message: string;
  progress: {
    percent: number;
    tasks_completed: number;
    tasks_total: number;
    habits_completed: number;
    habits_total: number;
    study_minutes: number;
    study_target: number;
    pending_priorities: number;
  };
  tasks: {
    items: { id: number; title: string; priority: string; status: string; category: string; due_date: string | null; estimated_minutes: number }[];
    completed: number;
    pending: number;
    overdue: number;
    total: number;
  };
  habits: {
    items: { id: number; name: string; icon: string; category: string; status: string | null; streak: number }[];
    completed: number;
    total: number;
  };
  study: { today_minutes: number; week_minutes: number; daily_target: number; weekly_target: number };
  upcoming_exams: { id: number; name: string; exam_date: string | null; days_left: number; application_deadline: string | null; status: string }[];
  upcoming_interviews: { id: number; company: string; role: string; round: string; interview_date: string; interview_time: string; days_left: number }[];
  followups: { id: number; company: string; job_title: string; follow_up_date: string; status: string }[];
  reminders: { id: number; title: string; remind_at: string }[];
  goals: Goal[];
  routine: { items: { id: number; title: string; start_time: string; end_time: string; completed: boolean }[]; date: string };
  priorities: { id: number; title: string; priority: string; due_date: string | null; status: string }[];
  alerts: { type: string; title: string; link: string }[];
  tomorrow_task_count: number;
}

export interface AnalyticsData {
  range: number;
  start: string;
  end: string;
  summary: {
    tasks_completed: number;
    tasks_created: number;
    task_completion_rate: number;
    study_minutes: number;
    habit_consistency: number;
    applications: number;
    interviews: number;
    mock_tests: number;
    goals: number;
  };
  productivity: { date: string; completed: number; created: number }[];
  study_hours: { date: string; minutes: number }[];
  habit_trend: { date: string; percent: number }[];
  task_distribution: { status: string; count: number }[];
  applications_monthly: { month: string; count: number }[];
  mock_trend: { date: string; name: string; percent: number; accuracy: number }[];
  goals: { id: number; title: string; progress: number; status: string }[];
  focus_subjects: { subject: string; minutes: number }[];
}

export interface CareerSummary {
  total: number;
  this_month: number;
  active: number;
  upcoming_interviews: number;
  pending_followups: number;
  offers: number;
  rejections: number;
  conversion_rate: number;
  status_counts: { status: string; count: number }[];
  monthly_applications: { month: string; count: number }[];
  interview_count: number;
  next_interview: Interview | null;
}

export interface AIStatus {
  provider: string;
  requested: string;
  configured: Record<string, boolean>;
  fallback_available: boolean;
  model: string;
  pending_actions: number;
}

export interface AIAction {
  id: number;
  action_type: string;
  payload: Record<string, unknown>;
  status: string;
  result: string;
  source?: string;
  trigger_key?: string | null;
  created_at?: string;
}

export interface ChatResponse {
  conversation_id: number;
  reply: string;
  provider: string;
  actions: AIAction[];
  suggestions?: string[];
}

export interface AICheckin {
  message: string;
  suggestions: string[];
  provider: string;
}

export interface AIConversation {
  id: number;
  title: string;
  updated_at: string;
  message_count: number;
}

export interface AIConversationDetail {
  id: number;
  title: string;
  messages: { id: number; role: string; content: string; created_at: string }[];
  actions: AIAction[];
}

export interface TimelineEntry {
  id: number;
  source: "youtube" | "manual";
  title: string;
  url: string;
  summary: string;
  published_at: string | null;
  is_read: boolean;
  is_saved: boolean;
  tags: string[];
  channel_id: number | null;
  channel_name: string;
  created_at?: string;
}

export interface TimelineList {
  items: TimelineEntry[];
  total: number;
  unread: number;
  saved: number;
}

export interface TimelineChannel {
  id: number;
  name: string;
  channel_id: string;
  handle: string;
  filter_mode: "all" | "keywords";
  keywords: string[];
  is_active: boolean;
  last_checked_at: string | null;
  last_error: string;
}

export interface ReviewHabit {
  id: number;
  name: string;
  completed: number;
  eligible: number;
  percent: number;
  current_streak: number;
  longest_streak: number;
}

export interface ReviewData {
  period: "week" | "month";
  start: string;
  end: string;
  tasks: { completed: number; created: number; overdue: number; completion_rate: number };
  study: { minutes: number; target_minutes: number; percent: number };
  habits: ReviewHabit[];
  habit_percent: number;
  career: { applications: number; interviews: number; followups_due: number };
  goals: { id: number; title: string; progress: number }[];
  previous: { tasks_completed: number; study_minutes: number; habit_percent: number };
  highlights: string[];
  summary: string;
}

export interface AgentRunResult {
  proposed: AIAction[];
  count: number;
  skipped: number;
}

export interface PushStatus {
  subscribed: boolean;
  count: number;
  configured: boolean;
}

export interface ResumeVersion {
  id: number;
  name: string;
  link: string;
  notes: string;
  is_default: boolean;
  updated_at?: string;
}

export interface Offer {
  id: number;
  company: string;
  role: string;
  ctc: string;
  location: string;
  offer_date: string | null;
  status: "Pending" | "Accepted" | "Declined" | "Negotiating";
  notes: string;
  updated_at?: string;
}

export interface RevisionQueueItem {
  id: number;
  name: string;
  subject: string;
  exam_id: number;
  exam_name: string;
  days_left: number | null;
  priority: string;
  learning_status: string;
  revision_status: string;
  completion_percentage: number;
}

export interface Flashcard {
  id: number;
  topic_id: number | null;
  exam_id: number | null;
  front: string;
  back: string;
  ease: number;
  interval_days: number;
  repetitions: number;
  lapses: number;
  due_date: string;
  tags: string[];
}

export interface StudyCalendarData {
  days: { date: string; minutes: number }[];
  streak_days: number;
  total_minutes: number;
  active_days: number;
  end: string;
}

export interface MockAnalyticsData {
  total_minutes: number;
  daily_minutes: { date: string; minutes: number }[];
  subject_minutes: { subject: string; minutes: number }[];
  mock_trend: { date: string; name: string; percent: number; accuracy: number }[];
  weak_subjects: { subject: string; percent: number }[];
  mocks_v2: {
    id: number;
    name: string;
    date: string;
    percent: number;
    accuracy: number;
    time_per_question_sec: number;
    attempted: number;
    correct: number;
    incorrect: number;
    time_minutes: number;
  }[];
  subjects_v2: {
    subject: string;
    avg_percent: number;
    latest_percent: number;
    delta_percent: number;
    mocks: number;
    sparkline: number[];
  }[];
  weak_areas: { subject: string; avg_percent: number; advice: string }[];
}

export interface PushDevice {
  id: number;
  host: string;
  user_agent: string;
  created_at?: string;
}



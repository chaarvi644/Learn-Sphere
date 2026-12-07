export type Role = "user" | "admin";

export interface User {
  id: number;
  email: string;
  name: string;
  role: Role;
  is_verified: boolean;
  is_active: boolean;
  goal: string;
  interests: string[];
  skills: string[];
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  user: User;
}

export interface Resource {
  id: number;
  title: string;
  description: string;
  url: string;
  provider: string;
  resource_type: string;
  difficulty: "beginner" | "intermediate" | "advanced";
  is_free: boolean;
  duration_minutes: number | null;
  category_id: number | null;
  category_name: string | null;
  tags: string[];
  thumbnail: string;
  is_active: boolean;
  relevance: number | null;
  is_bookmarked: boolean;
  progress_status: string | null;
}

export interface SearchResult {
  items: Resource[];
  total: number;
  page: number;
  page_size: number;
  warnings: string[];
}

export interface Meta {
  providers: { slug: string; name: string }[];
  categories: { id: number; name: string; slug: string }[];
  types: string[];
  difficulties: string[];
}

export interface Collection {
  id: number;
  name: string;
  description: string;
  resources: Resource[];
}

export interface ProgressItem {
  resource: Resource;
  status: "started" | "ongoing" | "completed";
  minutes_spent: number;
  updated_at: string;
  completed_at: string | null;
}

export interface Stage {
  title: string;
  description: string;
  duration_weeks: number;
  prerequisites: string[];
  skills: string[];
  project: string;
  resources: Resource[];
}

export interface Roadmap {
  id: number;
  title: string;
  goal: string;
  summary: string;
  generated_by: "ollama" | "fallback";
  total_weeks: number;
  stages: Stage[];
  completed_stages: number[];
  progress_percent: number;
}

export interface Recommendations {
  items: { resource: Resource; reason: string }[];
  generated_by: "ollama" | "fallback";
  needs_profile: boolean;
}

export interface SkillGap {
  role: string;
  required: string[];
  have: string[];
  missing: string[];
  match_percent: number;
  summary: string;
  learning_path: { skill: string; resources: Resource[] }[];
}

export interface AiStatus {
  available: boolean;
  model: string;
  model_installed: boolean;
  installed_models: string[];
}

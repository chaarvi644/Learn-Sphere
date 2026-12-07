import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export function formatDuration(minutes: number | null | undefined): string {
  if (!minutes) return "Self-paced";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

const PROVIDER_NAMES: Record<string, string> = {
  youtube: "YouTube",
  coursera: "Coursera",
  udemy: "Udemy",
  nptel: "NPTEL",
  "microsoft-learn": "Microsoft Learn",
  "aws-skill-builder": "AWS Skill Builder",
  "google-skills": "Google Skills",
  freecodecamp: "freeCodeCamp",
  "cisco-skills": "Cisco Skills for All",
  "infosys-springboard": "Infosys Springboard",
};

export const providerName = (slug: string) =>
  PROVIDER_NAMES[slug] ?? slug.split("-").map((s) => s[0].toUpperCase() + s.slice(1)).join(" ");

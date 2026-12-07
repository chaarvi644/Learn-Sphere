import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Resource } from "@/lib/types";
import { ResourceCard } from "./resource-card";

const base: Resource = {
  id: 7, title: "Docker Tutorial", description: "Containers explained", url: "https://example.com/docker",
  provider: "freecodecamp", resource_type: "video", difficulty: "beginner", is_free: true, duration_minutes: 125,
  category_id: 1, category_name: "Cloud", tags: ["docker"], thumbnail: "", is_active: true,
  relevance: 0.82, is_bookmarked: false, progress_status: null,
};

describe("ResourceCard", () => {
  it("renders the key facts", () => {
    render(<ResourceCard resource={base} />);
    expect(screen.getByRole("link", { name: "Docker Tutorial" })).toHaveAttribute("href", "/resources/7");
    expect(screen.getByText("freeCodeCamp")).toBeInTheDocument();
    expect(screen.getByText("beginner")).toBeInTheDocument();
    expect(screen.getByText("2h 5m")).toBeInTheDocument();
    expect(screen.getByText("Relevance 82%")).toBeInTheDocument();
  });

  it("opens the external link safely in a new tab", () => {
    render(<ResourceCard resource={base} />);
    const link = screen.getByRole("link", { name: /open/i });
    expect(link).toHaveAttribute("href", base.url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("hides the bookmark button for signed-out visitors", () => {
    render(<ResourceCard resource={base} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("toggles bookmarks and reflects state via aria-pressed", async () => {
    const onToggle = vi.fn();
    const { rerender } = render(<ResourceCard resource={base} onToggleBookmark={onToggle} />);
    const btn = screen.getByRole("button", { name: /bookmark: docker tutorial/i });
    expect(btn).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(btn);
    expect(onToggle).toHaveBeenCalledWith(base);
    rerender(<ResourceCard resource={{ ...base, is_bookmarked: true }} onToggleBookmark={onToggle} />);
    expect(screen.getByRole("button", { name: /remove bookmark/i })).toHaveAttribute("aria-pressed", "true");
  });

  it("calls onOpen when the link is clicked", async () => {
    const onOpen = vi.fn();
    render(<ResourceCard resource={{ ...base, url: "#" }} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole("link", { name: /open/i }));
    expect(onOpen).toHaveBeenCalledOnce();
  });
});

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpeechStore } from "../lib/speechStore";
import type { useSpeech } from "../hooks/useSpeech";
import { AssistantDock } from "./AssistantDock";
import { HighlightedText } from "./HighlightedText";
import { RobotMascot } from "./RobotMascot";

afterEach(cleanup);

function fakeSpeech(over: Partial<ReturnType<typeof useSpeech>> = {}): ReturnType<typeof useSpeech> {
  return { supported: true, speaking: false, speak: vi.fn(), stop: vi.fn(), store: new SpeechStore(), ...over };
}

describe("RobotMascot", () => {
  it("exposes its mood and alternates a phase on each spoken word so CSS can restart the motion", () => {
    const onClick = vi.fn();
    const { rerender } = render(<RobotMascot mood="speaking" pulse={0} hasBoundaries label="Assistant" onClick={onClick} />);
    const robot = screen.getByRole("button", { name: "Assistant" });
    expect(robot.getAttribute("data-mood")).toBe("speaking");
    const first = robot.getAttribute("data-phase");
    rerender(<RobotMascot mood="speaking" pulse={1} hasBoundaries label="Assistant" onClick={onClick} />);
    expect(robot.getAttribute("data-phase")).not.toBe(first);
    fireEvent.click(robot);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe("HighlightedText", () => {
  it("lights the spoken sentence and the current word", () => {
    const text = "Hello there. Second one.";
    const { container } = render(<HighlightedText text={text} sentenceStart={0} sentenceEnd={13} wordStart={6} wordEnd={12} />);
    expect(container.textContent).toBe(text);
    expect(container.querySelector(".hl-word")?.textContent).toBe("there.");
    expect(container.querySelector(".hl-sentence")?.textContent).toBe("Hello there. ");
  });
  it("renders plain text when no progress is known", () => {
    const { container } = render(<HighlightedText text="plain" sentenceStart={-1} sentenceEnd={-1} wordStart={-1} wordEnd={-1} />);
    expect(container.querySelector(".hl-word")).toBeNull();
    expect(container.textContent).toBe("plain");
  });
});

describe("AssistantDock", () => {
  it("greets by default and only reports state that really exists", () => {
    render(<AssistantDock speech={fakeSpeech()} status={null} globalProblem={null} />);
    expect(screen.getByRole("status").textContent).toContain("Hi! I'm your Smart Visual Assistant");
    expect(document.querySelector(".dock")?.getAttribute("data-mood")).toBe("idle");
  });

  it("shows API problems in alert mood instead of pretending everything works", () => {
    render(<AssistantDock speech={fakeSpeech()} status={null} globalProblem="I can't reach my local API right now." />);
    expect(screen.getByRole("status").textContent).toContain("can't reach my local API");
    expect(document.querySelector(".dock")?.getAttribute("data-mood")).toBe("alert");
  });

  it("thinks while a page reports work in progress and asks the page when clicked", () => {
    const onAsk = vi.fn();
    render(<AssistantDock speech={fakeSpeech()} status={{ phase: "describing", message: "Looking closely…", onAsk }} globalProblem={null} />);
    expect(document.querySelector(".dock")?.getAttribute("data-mood")).toBe("thinking");
    fireEvent.click(screen.getByRole("button"));
    expect(onAsk).toHaveBeenCalledTimes(1);
  });

  it("speaks: shows the spoken sentence with the current word highlighted and stops on click", () => {
    const speech = fakeSpeech({ speaking: true });
    speech.store.set({ text: "Hello there. Bye.", sentenceStart: 0, sentenceEnd: 13, wordStart: 6, wordEnd: 12, pulse: 1, hasBoundaries: true });
    render(<AssistantDock speech={speech} status={null} globalProblem={null} />);
    expect(document.querySelector(".dock")?.getAttribute("data-mood")).toBe("speaking");
    expect(document.querySelector(".bubble .hl-word")?.textContent).toBe("there.");
    fireEvent.click(screen.getByRole("button"));
    expect(speech.stop).toHaveBeenCalledTimes(1);
    act(() => speech.store.set({ wordStart: 0, wordEnd: 5, pulse: 2 }));
    expect(document.querySelector(".bubble .hl-word")?.textContent).toBe("Hello");
  });

  it("speaks the greeting when clicked with nothing to describe", () => {
    const speech = fakeSpeech();
    render(<AssistantDock speech={speech} status={null} globalProblem={null} />);
    fireEvent.click(screen.getByRole("button"));
    expect(speech.speak).toHaveBeenCalledWith(expect.stringContaining("Smart Visual Assistant"));
  });
});

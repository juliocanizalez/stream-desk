import { limits } from "@stream-desk/contracts";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, expect, it } from "vitest";
import { Composer } from "./Composer.tsx";

afterEach(cleanup);

it("hides only the keyboard help on touch screens, never the length warning", () => {
  render(<Composer ref={createRef()} busy={false} onSend={() => {}} onStop={() => {}} />);
  const hint = () => screen.getByText(/Enter sends|characters left/);

  expect(hint().classList).toContain("hint-keys");

  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "a".repeat(limits.questionChars - 10) },
  });

  expect(hint().textContent).toBe("10 characters left");
  expect(hint().classList).not.toContain("hint-keys");
});

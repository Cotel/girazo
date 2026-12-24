/** A finger down this long looks at the card, and lifting it is not a tap. */
const LONG_PRESS_MS = 380;

/** Looking at a card without playing it: hover, focus or a long press. */
export const watch = (
  button: HTMLButtonElement,
  {
    canHold,
    hold,
    leave,
    look,
  }: {
    readonly canHold: () => boolean;
    /** With a finger. */
    readonly hold: () => void;
    readonly leave: () => void;
    /** With the mouse or the keyboard. */
    readonly look: () => void;
  }
) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isLongPress = false;

  const stop = () => {
    globalThis.clearTimeout(timer);
    leave();
  };

  button.addEventListener("pointerenter", ({ pointerType }) => {
    if (pointerType === "mouse") {
      look();
    }
  });
  button.addEventListener("pointerdown", ({ pointerType }) => {
    isLongPress = false;

    if (pointerType !== "mouse" && canHold()) {
      timer = globalThis.setTimeout(() => {
        isLongPress = true;
        hold();
      }, LONG_PRESS_MS);
    }
  });
  button.addEventListener("pointerup", ({ pointerType }) => {
    if (pointerType !== "mouse") {
      stop();
    }
  });
  button.addEventListener("pointercancel", stop);
  button.addEventListener("pointerleave", stop);
  button.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });
  button.addEventListener("focus", () => {
    if (button.matches(":focus-visible")) {
      look();
    }
  });
  button.addEventListener("blur", stop);

  return { wasLongPress: () => isLongPress };
};

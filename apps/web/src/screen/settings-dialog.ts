import { Array } from "effect";
import { gsap } from "gsap";

import * as Catalogs from "../language/catalogs.ts";
import * as Settings from "../settings.ts";
import { byId, dialogById, element } from "./element.ts";
import * as Motion from "./motion.ts";

type Change = (change: Settings.Change) => void;

const { cases } = Settings.ChangeSchema;

const words = Catalogs.words.settings;

const STEP = 5;

/** The new volume takes a moment to settle: the sample plays after it. */
const SAMPLE_DELAY = 0.08;

const makeChannel = (
  name: Settings.Name,
  { change, onSettled }: { change: Change; onSettled?: () => void }
) => {
  const label = element("label", "", words[name]);
  const slider = element("input", "");
  const amount = element("output", "");
  const mute = element("button", "plain", words.mute);

  slider.id = `volume-${name}`;
  slider.type = "range";
  slider.min = "0";
  slider.max = `${Settings.LOUDEST}`;
  slider.step = `${STEP}`;
  label.htmlFor = slider.id;
  mute.type = "button";
  mute.setAttribute("aria-label", words.muteChannel[name]);

  slider.addEventListener("input", () => {
    change(cases.SetsVolume.make({ name, volume: slider.valueAsNumber }));
  });
  slider.addEventListener("change", () => {
    onSettled?.();
  });
  mute.addEventListener("click", () => {
    const isMuted = mute.getAttribute("aria-pressed") !== "true";

    change(cases.Silences.make({ isMuted, name }));
    onSettled?.();
  });

  return {
    node: element("div", "channel", label, amount, slider, mute),
    show: (channel: Settings.Channel) => {
      const spoken = channel.isMuted
        ? words.muted
        : words.volume(channel.volume);

      slider.value = `${channel.volume}`;
      slider.setAttribute("aria-valuetext", spoken);
      amount.textContent = spoken;
      mute.setAttribute("aria-pressed", `${channel.isMuted}`);
    },
  };
};

const makeMotion = (change: Change) => {
  const system = element("span", "");

  const choice = (motion: Settings.Motion, label: Node | string) => {
    const input = element("input", "");

    input.type = "radio";
    input.name = "motion";
    input.addEventListener("change", () => {
      change(cases.SetsMotion.make({ motion }));
    });

    return { input, motion, node: element("label", "", input, label) };
  };

  const choices = [
    choice("System", system),
    choice("Full", words.full),
    choice("Reduced", words.reduced),
  ];

  return {
    node: element(
      "fieldset",
      "motion",
      element("legend", "", words.motion),
      ...Array.map(choices, ({ node }) => node)
    ),
    show: (chosen: Settings.Motion) => {
      system.textContent = words.system(Motion.isReducedBySystem());

      for (const { input, motion } of choices) {
        input.checked = motion === chosen;
      }
    },
  };
};

/** Music and effects volume, and how much the table moves. */
export const make = ({
  change,
  playSample,
}: {
  change: Change;
  playSample: () => void;
}) => {
  const node = dialogById("audio");
  const opener = byId("sound");
  const title = element("h2", "", words.title);
  const close = element("button", "primary", words.done);

  const music = makeChannel("music", {
    change,
  });

  const effects = makeChannel("effects", {
    change,
    onSettled: () => {
      gsap.delayedCall(SAMPLE_DELAY, playSample);
    },
  });

  const motion = makeMotion(change);

  title.id = "audio-title";
  close.type = "button";
  close.addEventListener("click", () => {
    node.close();
  });
  node.append(
    title,
    music.node,
    effects.node,
    motion.node,
    element("div", "buttons", close)
  );
  opener.addEventListener("click", () => {
    node.showModal();
  });

  return {
    show: (settings: Settings.Settings) => {
      const isSilent =
        Settings.isSilent(settings.effects) &&
        Settings.isSilent(settings.music);

      music.show(settings.music);
      effects.show(settings.effects);
      motion.show(settings.motion);
      opener.classList.toggle("silent", isSilent);
      opener.setAttribute(
        "aria-label",
        isSilent ? words.titleSilent : words.title
      );
    },
  };
};

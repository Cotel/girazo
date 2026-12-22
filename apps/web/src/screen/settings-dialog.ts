import { Array } from "effect";
import { gsap } from "gsap";

import * as Settings from "../settings.ts";
import { byId, dialogById, element } from "./element.ts";
import * as Motion from "./motion.ts";

type Change = (change: Settings.Change) => void;

const { cases } = Settings.ChangeSchema;

const STEP = 5;

/** El volumen nuevo tarda un suspiro en entrar: la muestra va detrás. */
const SAMPLE_DELAY = 0.08;

const makeChannel = (
  name: Settings.Name,
  {
    change,
    label: text,
    onSettled,
  }: { change: Change; label: string; onSettled?: () => void }
) => {
  const label = element("label", "", text);
  const slider = element("input", "");
  const amount = element("output", "");
  const mute = element("button", "plain", "Silenciar");

  slider.id = `volume-${name}`;
  slider.type = "range";
  slider.min = "0";
  slider.max = `${Settings.LOUDEST}`;
  slider.step = `${STEP}`;
  label.htmlFor = slider.id;
  mute.type = "button";
  mute.setAttribute("aria-label", `Silenciar ${text.toLowerCase()}`);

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
      const spoken = channel.isMuted ? "en silencio" : `${channel.volume} %`;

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
    choice("Full", "Completo"),
    choice("Reduced", "Reducido"),
  ];

  return {
    node: element(
      "fieldset",
      "motion",
      element("legend", "", "Movimiento"),
      ...Array.map(choices, ({ node }) => node)
    ),
    show: (chosen: Settings.Motion) => {
      system.textContent = `Como el sistema (ahora, ${Motion.isReducedBySystem() ? "reducido" : "completo"})`;

      for (const { input, motion } of choices) {
        input.checked = motion === chosen;
      }
    },
  };
};

/** Volumen de la música y de los efectos, y cuánto se mueve la mesa. */
export const make = ({
  change,
  playSample,
}: {
  change: Change;
  playSample: () => void;
}) => {
  const node = dialogById("audio");
  const opener = byId("sound");
  const title = element("h2", "", "Sonido y movimiento");
  const close = element("button", "primary", "Listo");

  const music = makeChannel("music", {
    change,
    label: "Música",
  });

  const effects = makeChannel("effects", {
    change,
    label: "Efectos",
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
  node.append(title, music.node, effects.node, motion.node, close);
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
        isSilent
          ? "Sonido y movimiento: todo en silencio"
          : "Sonido y movimiento"
      );
    },
  };
};

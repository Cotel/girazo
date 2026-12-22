import { gsap } from "gsap";

import * as AudioSettings from "../audio-settings.ts";
import { byId, dialogById, element } from "./element.ts";

type Change = (change: AudioSettings.Change) => void;

const { cases } = AudioSettings.ChangeSchema;

const STEP = 5;

/** El volumen nuevo tarda un suspiro en entrar: la muestra va detrás. */
const SAMPLE_DELAY = 0.08;

const makeChannel = (
  name: AudioSettings.Name,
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
  slider.max = `${AudioSettings.LOUDEST}`;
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
    show: (channel: AudioSettings.Channel) => {
      const spoken = channel.isMuted ? "en silencio" : `${channel.volume} %`;

      slider.value = `${channel.volume}`;
      slider.setAttribute("aria-valuetext", spoken);
      amount.textContent = spoken;
      mute.setAttribute("aria-pressed", `${channel.isMuted}`);
    },
  };
};

/** Volumen y silencio de la música y de los efectos, por separado. */
export const make = ({
  change,
  playSample,
}: {
  change: Change;
  playSample: () => void;
}) => {
  const node = dialogById("audio");
  const opener = byId("sound");
  const title = element("h2", "", "Sonido");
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

  title.id = "audio-title";
  close.type = "button";
  close.addEventListener("click", () => {
    node.close();
  });
  node.append(title, music.node, effects.node, close);
  opener.addEventListener("click", () => {
    node.showModal();
  });

  return {
    show: (settings: AudioSettings.Settings) => {
      const isSilent =
        AudioSettings.isSilent(settings.effects) &&
        AudioSettings.isSilent(settings.music);

      music.show(settings.music);
      effects.show(settings.effects);
      opener.classList.toggle("silent", isSilent);
      opener.setAttribute(
        "aria-label",
        isSilent ? "Sonido: todo en silencio" : "Sonido"
      );
    },
  };
};
